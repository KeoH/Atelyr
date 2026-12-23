import { Injectable, computed, inject, signal } from '@angular/core';
import type { UnlistenFn } from '@tauri-apps/api/event';
import type {
  AppView,
  AssetEntry,
  DocSummary,
  FsChangedEvent,
  SaveState,
  TaskItem,
  ToastMessage,
  WorkspaceConfig,
  WorkspaceInspectResult,
  WorkspaceSnapshot,
} from '../models/atelyr.models';
import { TauriIpcService } from '../services/tauri-ipc.service';

@Injectable({ providedIn: 'root' })
export class WorkspaceStore {
  private readonly ipc = inject(TauriIpcService);
  private unlistenFs: UnlistenFn | null = null;
  private toastSeq = 1;
  private fsListeners: Array<(event: FsChangedEvent) => void> = [];

  readonly loading = signal(false);
  readonly workspaceRoot = signal<string | null>(null);
  readonly config = signal<WorkspaceConfig | null>(null);
  readonly docs = signal<DocSummary[]>([]);
  readonly folders = signal<string[]>([]);
  readonly tasks = signal<TaskItem[]>([]);
  readonly assets = signal<AssetEntry[]>([]);
  readonly recentWorkspaces = signal<string[]>([]);
  readonly pendingInit = signal<WorkspaceInspectResult | null>(null);

  readonly activeView = signal<AppView>('docs');
  readonly saveState = signal<SaveState>('idle');
  readonly toasts = signal<ToastMessage[]>([]);
  readonly commandPaletteOpen = signal(false);
  readonly quickCaptureOpen = signal(false);
  readonly createDocOpen = signal(false);

  readonly isOpen = computed(() => this.workspaceRoot() !== null && this.config() !== null);
  readonly projectName = computed(() => this.config()?.project_name ?? 'Sin proyecto');
  readonly kanbanColumns = computed(
    () => this.config()?.kanban_columns ?? ['Idea', 'Diseño / Arte', 'Código', 'Pulido / Test', 'Hecho'],
  );
  readonly milestones = computed(() => this.config()?.milestones ?? []);
  readonly defaultAuthor = computed(() => this.config()?.default_author ?? 'Dev');

  readonly focusActiveCount = computed(
    () => this.tasks().filter((t) => t.focus_today && !t.done && t.column !== 'Hecho').length,
  );
  readonly placeholderAssetsCount = computed(
    () => this.assets().filter((a) => a.status === 'Placeholder').length,
  );

  registerFsListener(listener: (event: FsChangedEvent) => void): () => void {
    this.fsListeners.push(listener);
    return () => {
      this.fsListeners = this.fsListeners.filter((l) => l !== listener);
    };
  }

  async initialize(): Promise<void> {
    this.loading.set(true);
    try {
      const prefs = await this.ipc.getRecentWorkspaces();
      this.recentWorkspaces.set(prefs.recent_workspaces);

      if (this.ipc.isNative && prefs.last_workspace) {
        const inspect = await this.ipc.inspectWorkspace(prefs.last_workspace);
        if (inspect.exists && inspect.has_atelyr) {
          await this.openWorkspace(prefs.last_workspace, false);
        }
      }
    } catch {
      // Fall through to welcome screen.
    } finally {
      this.loading.set(false);
    }
  }

  async pickAndInspectWorkspace(): Promise<void> {
    const selected = await this.ipc.pickWorkspaceDirectory();
    if (!selected) return;
    await this.inspectAndOpen(selected);
  }

  async inspectAndOpen(path: string): Promise<void> {
    this.loading.set(true);
    try {
      const info = await this.ipc.inspectWorkspace(path);
      if (!info.exists) {
        this.pushToast('error', `La carpeta no existe: ${path}`);
        return;
      }
      if (!info.has_atelyr) {
        this.pendingInit.set(info);
        return;
      }
      await this.openWorkspace(path, false);
    } catch (err) {
      this.pushToast('error', String(err));
    } finally {
      this.loading.set(false);
    }
  }

  async confirmInitializePending(projectName: string): Promise<void> {
    const pending = this.pendingInit();
    if (!pending) return;
    this.pendingInit.set(null);
    await this.openWorkspace(pending.path, true, projectName.trim() || pending.project_name_suggestion);
  }

  cancelPendingInit(): void {
    this.pendingInit.set(null);
  }

  async openWorkspace(path: string, initialize = false, projectName?: string): Promise<void> {
    this.loading.set(true);
    try {
      const snap = await this.ipc.openWorkspace(path, initialize, projectName);
      this.applySnapshot(snap);
      this.pendingInit.set(null);
      await this.attachWatcher();
      const prefs = await this.ipc.getRecentWorkspaces();
      this.recentWorkspaces.set(prefs.recent_workspaces);
      this.pushToast('success', `Proyecto abierto: ${snap.config.project_name}`);
    } catch (err) {
      this.pushToast('error', `No se pudo abrir el workspace: ${String(err)}`);
    } finally {
      this.loading.set(false);
    }
  }

  closeToWelcome(): void {
    this.workspaceRoot.set(null);
    this.config.set(null);
    this.docs.set([]);
    this.folders.set([]);
    this.tasks.set([]);
    this.assets.set([]);
    this.saveState.set('idle');
    this.pendingInit.set(null);
  }

  applySnapshot(snap: WorkspaceSnapshot): void {
    this.workspaceRoot.set(snap.workspace_root);
    this.config.set(snap.config);
    this.docs.set(snap.docs);
    this.folders.set(snap.folders);
    this.tasks.set(snap.tasks);
    this.assets.set(snap.assets);
  }

  async refreshSnapshot(): Promise<void> {
    if (!this.isOpen()) return;
    try {
      const snap = await this.ipc.getWorkspaceSnapshot();
      this.applySnapshot(snap);
    } catch (err) {
      this.pushToast('error', `Error al refrescar: ${String(err)}`);
    }
  }

  async addMilestone(name: string): Promise<void> {
    const clean = name.trim();
    const cfg = this.config();
    if (!clean || !cfg) return;
    if (cfg.milestones.includes(clean)) {
      this.pushToast('info', `El hito "${clean}" ya existe.`);
      return;
    }
    const next: WorkspaceConfig = { ...cfg, milestones: [...cfg.milestones, clean] };
    try {
      const snap = await this.ipc.updateWorkspaceConfig(next);
      this.applySnapshot(snap);
      this.pushToast('success', `Hito añadido: ${clean}`);
    } catch (err) {
      this.pushToast('error', String(err));
    }
  }

  setView(view: AppView): void {
    this.activeView.set(view);
  }

  setSaveState(state: SaveState): void {
    this.saveState.set(state);
    if (state === 'saved') {
      setTimeout(() => {
        if (this.saveState() === 'saved') {
          this.saveState.set('idle');
        }
      }, 2200);
    }
  }

  pushToast(tone: ToastMessage['tone'], text: string): void {
    const id = this.toastSeq++;
    this.toasts.update((list) => [...list.slice(-4), { id, tone, text }]);
    setTimeout(() => {
      this.dismissToast(id);
    }, tone === 'error' ? 5500 : 3400);
  }

  dismissToast(id: number): void {
    this.toasts.update((list) => list.filter((t) => t.id !== id));
  }

  private async attachWatcher(): Promise<void> {
    if (this.unlistenFs) {
      this.unlistenFs();
      this.unlistenFs = null;
    }
    this.unlistenFs = await this.ipc.listenFsChanged(async (event) => {
      await this.refreshSnapshot();
      for (const listener of this.fsListeners) {
        listener(event);
      }
    });
  }
}
