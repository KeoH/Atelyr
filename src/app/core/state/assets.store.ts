import { Injectable, computed, inject, signal } from '@angular/core';
import type { AssetStatus } from '../models/atelyr.models';
import { TauriIpcService } from '../services/tauri-ipc.service';
import { WorkspaceStore } from './workspace.store';

export type AssetStatusFilter = 'all' | AssetStatus;

@Injectable({ providedIn: 'root' })
export class AssetsStore {
  private readonly ipc = inject(TauriIpcService);
  private readonly workspace = inject(WorkspaceStore);

  readonly statusFilter = signal<AssetStatusFilter>('all');
  readonly searchQuery = signal('');
  readonly scanning = signal(false);

  readonly filteredAssets = computed(() => {
    const filter = this.statusFilter();
    const query = this.searchQuery().trim().toLowerCase();
    return this.workspace.assets().filter((asset) => {
      if (filter !== 'all' && asset.status !== filter) return false;
      if (!query) return true;
      return (
        asset.rel_path.toLowerCase().includes(query) ||
        asset.name.toLowerCase().includes(query) ||
        asset.category.toLowerCase().includes(query)
      );
    });
  });

  readonly stats = computed(() => {
    const all = this.workspace.assets();
    const placeholders = all.filter((a) => a.status === 'Placeholder').length;
    const finals = all.filter((a) => a.status === 'Final').length;
    return { total: all.length, placeholders, finals };
  });

  setFilter(filter: AssetStatusFilter): void {
    this.statusFilter.set(filter);
  }

  setSearch(query: string): void {
    this.searchQuery.set(query);
  }

  async rescan(): Promise<void> {
    this.scanning.set(true);
    try {
      const assets = await this.ipc.scanProjectAssets();
      this.workspace.assets.set(assets);
      this.workspace.pushToast('info', `Escaneo completado (${assets.length} archivos)`);
    } catch (err) {
      this.workspace.pushToast('error', `Error al escanear assets: ${String(err)}`);
    } finally {
      this.scanning.set(false);
    }
  }

  async toggleStatus(relPath: string, current: AssetStatus): Promise<void> {
    const next: AssetStatus = current === 'Placeholder' ? 'Final' : 'Placeholder';
    try {
      const snap = await this.ipc.toggleAssetStatus(relPath, next);
      this.workspace.applySnapshot(snap);
    } catch (err) {
      this.workspace.pushToast('error', `Error al actualizar estado: ${String(err)}`);
    }
  }

  async registerViaDialog(): Promise<string | null> {
    const root = this.workspace.workspaceRoot() ?? undefined;
    const absPath = await this.ipc.pickProjectFile(root);
    if (!absPath) return null;
    try {
      const [relPath, snap] = await this.ipc.registerProjectAsset(absPath);
      this.workspace.applySnapshot(snap);
      this.workspace.pushToast('success', `Asset registrado: ${relPath}`);
      return relPath;
    } catch (err) {
      this.workspace.pushToast('error', String(err));
      return null;
    }
  }

  async openFile(relPath: string): Promise<void> {
    if (!this.ipc.isNative) {
      this.workspace.pushToast('info', `Modo demo: abriría "${relPath}" en su app nativa.`);
      return;
    }
    try {
      await this.ipc.openProjectFile(relPath);
    } catch (err) {
      this.workspace.pushToast('error', String(err));
    }
  }

  async revealFile(relPath: string): Promise<void> {
    if (!this.ipc.isNative) {
      this.workspace.pushToast('info', `Modo demo: revelaría "${relPath}" en el explorador.`);
      return;
    }
    try {
      await this.ipc.revealProjectFile(relPath);
    } catch (err) {
      this.workspace.pushToast('error', String(err));
    }
  }
}
