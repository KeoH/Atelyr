import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AssetsStore, type AssetStatusFilter } from '../../core/state/assets.store';
import { DocsStore } from '../../core/state/docs.store';
import { TasksStore } from '../../core/state/tasks.store';
import { TauriIpcService } from '../../core/services/tauri-ipc.service';

@Component({
  selector: 'app-assets-view',
  imports: [FormsModule],
  template: `
    <div class="w-full h-full flex flex-col min-h-0 overflow-hidden">
      <!-- Header -->
      <header class="shrink-0 px-5 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-panel)] flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-3">
          <h1 id="assets-table-caption" class="text-[15px] font-bold tracking-tight text-[var(--text-primary)]">
            Assets y Placeholders
          </h1>

          <div class="flex items-center gap-1" role="group" aria-label="Filtrar assets por estado">
            @for (tab of filterTabs; track tab.id) {
              <button
                type="button"
                class="px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors"
                [class]="assets.statusFilter() === tab.id ? 'bg-[var(--accent-dim)] text-[var(--accent-hover)] border-[var(--accent-border)]' : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]'"
                (click)="assets.setFilter(tab.id)"
              >
                {{ tab.label }}
                <span class="font-mono ml-1 opacity-75">
                  @switch (tab.id) {
                    @case ('Placeholder') { {{ assets.stats().placeholders }} }
                    @case ('Final') { {{ assets.stats().finals }} }
                    @default { {{ assets.stats().total }} }
                  }
                </span>
              </button>
            }
          </div>
        </div>

        <div class="flex items-center gap-2">
          <input
            type="search"
            class="w-48 px-2.5 py-1.5 rounded-[var(--radius-sm)] bg-[var(--bg-input)] border border-[var(--border-subtle)] text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            placeholder="Filtrar por ruta o tipo…"
            [ngModel]="assets.searchQuery()"
            (ngModelChange)="assets.setSearch($event)"
            aria-label="Filtrar assets"
          />

          <button
            type="button"
            class="px-3 py-1.5 rounded-[var(--radius-sm)] text-[12px] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] text-[var(--text-primary)] disabled:opacity-50"
            [disabled]="assets.scanning()"
            (click)="assets.rescan()"
          >
            {{ assets.scanning() ? 'Escaneando…' : 'Re-escanear' }}
          </button>

          @if (ipc.isNative) {
            <button
              type="button"
              class="px-3 py-1.5 rounded-[var(--radius-sm)] text-[12px] font-semibold bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)]"
              (click)="assets.registerViaDialog()"
            >
              + Registrar archivo
            </button>
          }
        </div>
      </header>

      <!-- Responsive accessible table -->
      <div
        tabindex="0"
        role="region"
        aria-labelledby="assets-table-caption"
        class="table-wrapper flex-1 min-h-0 studio-scroll p-4"
      >
        <table>
          <thead>
            <tr class="text-[10.5px] uppercase tracking-wider text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
              <th class="px-3 py-2.5 text-left border-b border-[var(--border-subtle)]">Archivo</th>
              <th class="px-3 py-2.5 text-left border-b border-[var(--border-subtle)]">Categoría</th>
              <th class="px-3 py-2.5 text-left border-b border-[var(--border-subtle)]">Estado</th>
              <th class="px-3 py-2.5 text-left border-b border-[var(--border-subtle)]">Vínculos</th>
              <th class="px-3 py-2.5 text-right border-b border-[var(--border-subtle)]">Tamaño</th>
              <th class="px-3 py-2.5 text-right border-b border-[var(--border-subtle)]">Acciones nativas</th>
            </tr>
          </thead>
          <tbody>
            @for (asset of assets.filteredAssets(); track asset.rel_path) {
              <tr class="hover:bg-[var(--bg-panel)] transition-colors">
                <th class="px-3 py-2.5 border-b border-[var(--border-subtle)]">
                  <div class="text-[12.5px] font-medium text-[var(--text-primary)]">{{ asset.name }}</div>
                  <div class="text-[11px] font-mono text-[var(--text-muted)]">{{ asset.rel_path }}</div>
                </th>
                <td data-label="Categoría" class="px-3 py-2.5 border-b border-[var(--border-subtle)] text-[12px] text-[var(--text-secondary)]">
                  {{ asset.category }}
                </td>
                <td data-label="Estado" class="px-3 py-2.5 border-b border-[var(--border-subtle)]">
                  <button
                    type="button"
                    class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold border transition-colors"
                    [class]="asset.status === 'Final' ? 'bg-[var(--emerald-dim)] text-[var(--emerald)] border-[var(--emerald-border)]' : 'bg-[var(--terracotta-dim)] text-[#f2a48d] border-[var(--terracotta-border)]'"
                    title="Clic para alternar entre Placeholder y Final"
                    (click)="assets.toggleStatus(asset.rel_path, asset.status)"
                  >
                    {{ asset.status }}
                  </button>
                </td>
                <td data-label="Vínculos" class="px-3 py-2.5 border-b border-[var(--border-subtle)]">
                  <div class="flex flex-wrap gap-1">
                    @for (docId of asset.linked_docs; track docId) {
                      <button
                        type="button"
                        class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--terracotta-dim)] text-[#f2a48d] border border-[var(--terracotta-border)] hover:opacity-85"
                        (click)="docs.selectDoc(docId, true)"
                      >
                        [[{{ docId }}]]
                      </button>
                    }
                    @for (taskId of asset.linked_tasks; track taskId) {
                      <button
                        type="button"
                        class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--accent-dim)] text-[var(--accent-hover)] border border-[var(--accent-border)] hover:opacity-85"
                        (click)="tasks.openDrawer(taskId)"
                      >
                        {{ taskId }}
                      </button>
                    }
                    @if (asset.linked_docs.length === 0 && asset.linked_tasks.length === 0) {
                      <span class="text-[11px] text-[var(--text-muted)]">–</span>
                    }
                  </div>
                </td>
                <td data-label="Tamaño" class="px-3 py-2.5 border-b border-[var(--border-subtle)] text-right font-mono text-[11.5px] text-[var(--text-secondary)]">
                  {{ formatBytes(asset.size_bytes) }}
                </td>
                <td data-label="Acciones" class="px-3 py-2.5 border-b border-[var(--border-subtle)] text-right">
                  <div class="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      class="px-2 py-1 rounded text-[11px] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] text-[var(--info)]"
                      (click)="assets.openFile(asset.rel_path)"
                    >
                      Abrir
                    </button>
                    <button
                      type="button"
                      class="px-2 py-1 rounded text-[11px] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      (click)="assets.revealFile(asset.rel_path)"
                    >
                      Mostrar
                    </button>
                  </div>
                </td>
              </tr>
            } @empty {
              <tr>
                <td colspan="6" class="px-4 py-12 text-center text-[13px] text-[var(--text-muted)]">
                  No se encontraron assets con el filtro actual.
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </div>
  `,
})
export class AssetsViewComponent {
  protected readonly assets = inject(AssetsStore);
  protected readonly docs = inject(DocsStore);
  protected readonly tasks = inject(TasksStore);
  protected readonly ipc = inject(TauriIpcService);

  protected readonly filterTabs: { id: AssetStatusFilter; label: string }[] = [
    { id: 'all', label: 'Todos' },
    { id: 'Placeholder', label: 'Placeholders' },
    { id: 'Final', label: 'Finales' },
  ];

  protected formatBytes(bytes: number): string {
    if (!bytes) return '0 B';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
}
