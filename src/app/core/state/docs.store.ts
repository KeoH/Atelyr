import { Injectable, computed, inject, signal } from '@angular/core';
import type {
  DocFile,
  DocFolderNode,
  DocSummary,
  DocTemplate,
  DocViewMode,
} from '../models/atelyr.models';
import { MarkdownService } from '../services/markdown.service';
import { TauriIpcService } from '../services/tauri-ipc.service';
import { WorkspaceStore } from './workspace.store';

@Injectable({ providedIn: 'root' })
export class DocsStore {
  private readonly ipc = inject(TauriIpcService);
  private readonly workspace = inject(WorkspaceStore);
  private readonly markdown = inject(MarkdownService);

  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private isLocalEditPending = false;

  readonly activeDocId = signal<string | null>(null);
  readonly activeDoc = signal<DocFile | null>(null);
  readonly docMode = signal<DocViewMode>('split');

  readonly draftTitle = signal('');
  readonly draftStatus = signal('Borrador');
  readonly draftMilestone = signal('');
  readonly draftPriority = signal('Media');
  readonly draftLinkedAssets = signal<string[]>([]);
  readonly draftContent = signal('');
  readonly expandedFolders = signal<Record<string, boolean>>({});

  readonly folderTree = computed<DocFolderNode>(() => {
    const root: DocFolderNode = { name: 'docs', path: '', folders: [], docs: [] };
    const folderMap = new Map<string, DocFolderNode>([['', root]]);

    const ensureFolder = (path: string): DocFolderNode => {
      const existing = folderMap.get(path);
      if (existing) return existing;
      const parts = path.split('/').filter(Boolean);
      const name = parts[parts.length - 1] ?? path;
      const parentPath = parts.slice(0, -1).join('/');
      const parent = ensureFolder(parentPath);
      const node: DocFolderNode = { name, path, folders: [], docs: [] };
      folderMap.set(path, node);
      parent.folders.push(node);
      return node;
    };

    for (const folder of this.workspace.folders()) {
      ensureFolder(folder);
    }

    for (const doc of this.workspace.docs()) {
      const node = ensureFolder(doc.folder);
      node.docs.push(doc);
    }

    const sortNode = (node: DocFolderNode): void => {
      node.folders.sort((a, b) => a.name.localeCompare(b.name, 'es'));
      node.docs.sort((a, b) => a.title.localeCompare(b.title, 'es'));
      for (const child of node.folders) sortNode(child);
    };
    sortNode(root);
    return root;
  });

  readonly activeSummary = computed<DocSummary | null>(() => {
    const id = this.activeDocId();
    if (!id) return null;
    return this.workspace.docs().find((d) => d.id === id) ?? null;
  });

  readonly activeBacklinks = computed(() => this.activeSummary()?.backlinks ?? []);

  readonly activeDocLinkedTasks = computed(() => {
    const id = this.activeDocId();
    if (!id) return [];
    return this.workspace.tasks().filter((t) => t.doc_ref === id);
  });

  readonly activeYamlWarning = computed(() => this.activeDoc()?.yaml_warning ?? null);

  constructor() {
    this.workspace.registerFsListener((event) => {
      if (event.kind === 'doc' && event.id && event.id === this.activeDocId()) {
        if (!this.isLocalEditPending) {
          void this.selectDoc(event.id, false);
        }
      }
    });
  }

  ensureInitialDocSelected(): void {
    const current = this.activeDocId();
    const docs = this.workspace.docs();
    if (docs.length === 0) {
      this.activeDocId.set(null);
      this.activeDoc.set(null);
      return;
    }
    if (!current || !docs.some((d) => d.id === current)) {
      void this.selectDoc(docs[0].id, false);
    }
  }

  async selectDoc(docId: string, navigateToView = true): Promise<void> {
    if (this.isLocalEditPending) {
      await this.flushPendingSave();
    }
    try {
      const doc = await this.ipc.readDoc(docId);
      this.activeDocId.set(doc.id);
      this.activeDoc.set(doc);
      this.draftTitle.set(doc.title);
      this.draftStatus.set(doc.status);
      this.draftMilestone.set(doc.milestone);
      this.draftPriority.set(doc.priority);
      this.draftLinkedAssets.set([...doc.linked_assets]);
      this.draftContent.set(doc.content);
      if (doc.folder) {
        this.expandedFolders.update((map) => ({ ...map, [doc.folder]: true }));
      }
      if (navigateToView) {
        this.workspace.setView('docs');
      }
    } catch (err) {
      this.workspace.pushToast('warning', `No se encontró el documento "${docId}"`);
      console.warn(err);
    }
  }

  setMode(mode: DocViewMode): void {
    this.docMode.set(mode);
  }

  isFolderExpanded(path: string): boolean {
    const state = this.expandedFolders()[path];
    return state !== false; // Expanded by default
  }

  toggleFolder(path: string): void {
    this.expandedFolders.update((map) => ({ ...map, [path]: !this.isFolderExpanded(path) }));
  }

  updateTitle(value: string): void {
    this.draftTitle.set(value);
    this.scheduleSave();
  }

  updateStatus(value: string): void {
    this.draftStatus.set(value);
    this.scheduleSave();
  }

  updateMilestone(value: string): void {
    this.draftMilestone.set(value);
    this.scheduleSave();
  }

  updatePriority(value: string): void {
    this.draftPriority.set(value);
    this.scheduleSave();
  }

  updateContent(value: string): void {
    this.draftContent.set(value);
    this.scheduleSave();
  }

  async toggleCheckbox(index: number): Promise<void> {
    const updated = this.markdown.toggleCheckboxAtIndex(this.draftContent(), index);
    this.draftContent.set(updated);
    await this.flushPendingSave();
  }

  async linkAssetToActiveDoc(relPath: string): Promise<void> {
    const clean = relPath.trim();
    if (!clean || !this.activeDocId()) return;
    if (this.draftLinkedAssets().includes(clean)) return;
    this.draftLinkedAssets.update((list) => [...list, clean]);
    await this.flushPendingSave();
    this.workspace.pushToast('success', 'Asset vinculado al documento');
  }

  async unlinkAssetFromActiveDoc(relPath: string): Promise<void> {
    if (!this.activeDocId()) return;
    this.draftLinkedAssets.update((list) => list.filter((a) => a !== relPath));
    await this.flushPendingSave();
  }

  async createDoc(folder: string, title: string, template: DocTemplate): Promise<void> {
    try {
      const [doc, snap] = await this.ipc.createDoc({ folder, title, template });
      this.workspace.applySnapshot(snap);
      this.activeDocId.set(doc.id);
      this.activeDoc.set(doc);
      this.draftTitle.set(doc.title);
      this.draftStatus.set(doc.status);
      this.draftMilestone.set(doc.milestone);
      this.draftPriority.set(doc.priority);
      this.draftLinkedAssets.set([...doc.linked_assets]);
      this.draftContent.set(doc.content);
      if (doc.folder) {
        this.expandedFolders.update((map) => ({ ...map, [doc.folder]: true }));
      }
      this.workspace.setView('docs');
      this.workspace.pushToast('success', `Documento creado: ${doc.title}`);
    } catch (err) {
      this.workspace.pushToast('error', `Error al crear documento: ${String(err)}`);
    }
  }

  async createFolder(folderPath: string): Promise<void> {
    const clean = folderPath.trim();
    if (!clean) return;
    try {
      const snap = await this.ipc.createDocFolder(clean);
      this.workspace.applySnapshot(snap);
      this.expandedFolders.update((map) => ({ ...map, [clean]: true }));
      this.workspace.pushToast('success', `Carpeta creada: ${clean}`);
    } catch (err) {
      this.workspace.pushToast('error', `Error al crear carpeta: ${String(err)}`);
    }
  }

  async deleteActiveDoc(): Promise<void> {
    const id = this.activeDocId();
    if (!id) return;
    this.cancelTimer();
    try {
      const snap = await this.ipc.deleteDoc(id);
      this.workspace.applySnapshot(snap);
      this.activeDocId.set(null);
      this.activeDoc.set(null);
      this.ensureInitialDocSelected();
      this.workspace.pushToast('info', 'Documento eliminado');
    } catch (err) {
      this.workspace.pushToast('error', `No se pudo eliminar: ${String(err)}`);
    }
  }

  private scheduleSave(): void {
    if (!this.activeDocId()) return;
    this.isLocalEditPending = true;
    this.workspace.setSaveState('saving');
    this.cancelTimer();
    this.saveTimer = setTimeout(() => {
      void this.flushPendingSave();
    }, 450);
  }

  async flushPendingSave(): Promise<void> {
    this.cancelTimer();
    const id = this.activeDocId();
    if (!id) {
      this.isLocalEditPending = false;
      return;
    }
    this.workspace.setSaveState('saving');
    try {
      const [saved, snap] = await this.ipc.saveDoc({
        id,
        title: this.draftTitle().trim() || id,
        status: this.draftStatus(),
        milestone: this.draftMilestone(),
        priority: this.draftPriority(),
        linked_assets: this.draftLinkedAssets(),
        content: this.draftContent(),
      });
      this.workspace.applySnapshot(snap);
      this.activeDoc.set(saved);
      this.isLocalEditPending = false;
      this.workspace.setSaveState('saved');
    } catch (err) {
      this.isLocalEditPending = false;
      this.workspace.setSaveState('error');
      this.workspace.pushToast('error', `Error al guardar doc: ${String(err)}`);
    }
  }

  private cancelTimer(): void {
    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
  }
}
