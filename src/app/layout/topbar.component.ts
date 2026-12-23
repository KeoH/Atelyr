import { Component, inject } from '@angular/core';
import { TauriIpcService } from '../core/services/tauri-ipc.service';
import { WorkspaceStore } from '../core/state/workspace.store';

@Component({
  selector: 'app-topbar',
  template: `
    <header
      class="h-10 shrink-0 flex items-center justify-between px-3 bg-[#0a0d13] border-b border-[var(--border-subtle)] select-none"
      data-tauri-drag-region
    >
      <div class="flex items-center gap-2.5 min-w-0" data-tauri-drag-region>
        <img src="app-icon.svg" alt="" class="w-5 h-5 shrink-0 pointer-events-none" />
        <span class="font-semibold text-[13px] tracking-tight text-[var(--text-primary)] pointer-events-none">
          Atelyr
        </span>

        @if (workspace.isOpen()) {
          <span class="text-[var(--border-strong)] pointer-events-none">/</span>
          <button
            type="button"
            class="max-w-[200px] truncate text-[12px] font-medium px-2 py-0.5 rounded-[var(--radius-sm)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] transition-colors"
            title="Cambiar carpeta de proyecto"
            (click)="workspace.closeToWelcome()"
          >
            {{ workspace.projectName() }}
          </button>
        }

        @if (!ipc.isNative) {
          <span
            class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--accent-dim)] text-[var(--accent-hover)] border border-[var(--accent-border)] pointer-events-none"
          >
            DEMO
          </span>
        }
      </div>

      @if (workspace.isOpen()) {
        <div class="flex items-center gap-2">
          <!-- Save status pill -->
          @switch (workspace.saveState()) {
            @case ('saving') {
              <span class="text-[11px] text-[var(--accent-hover)] flex items-center gap-1.5 px-2">
                <span class="w-1.5 h-1.5 rounded-full bg-[var(--accent)] animate-pulse"></span>
                Guardando…
              </span>
            }
            @case ('saved') {
              <span class="text-[11px] text-[var(--emerald)] flex items-center gap-1.5 px-2">
                <span class="w-1.5 h-1.5 rounded-full bg-[var(--emerald)]"></span>
                Guardado
              </span>
            }
            @case ('error') {
              <span class="text-[11px] text-[var(--danger)] flex items-center gap-1.5 px-2">
                <span class="w-1.5 h-1.5 rounded-full bg-[var(--danger)]"></span>
                Error al guardar
              </span>
            }
          }

          <button
            type="button"
            class="h-7 flex items-center gap-2 px-2.5 rounded-[var(--radius-sm)] text-[11.5px] text-[var(--text-secondary)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)] transition-colors"
            (click)="workspace.commandPaletteOpen.set(true)"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" stroke-linecap="round" />
            </svg>
            <span class="hidden sm:inline">Buscar…</span>
            <kbd class="font-mono text-[10px] px-1 py-0.5 rounded bg-[var(--bg-panel)] text-[var(--text-muted)] border border-[var(--border-subtle)]">
              Ctrl+K
            </kbd>
          </button>

          <button
            type="button"
            class="h-7 flex items-center gap-1.5 px-2.5 rounded-[var(--radius-sm)] text-[11.5px] font-semibold bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)] transition-colors"
            title="Captura rápida de tarea (Ctrl+Shift+N)"
            (click)="workspace.quickCaptureOpen.set(true)"
          >
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8">
              <path d="M6 2v8M2 6h8" stroke-linecap="round" />
            </svg>
            <span class="hidden sm:inline">Captura rápida</span>
          </button>
        </div>
      }

      @if (ipc.isNative) {
        <div class="flex items-center gap-1 ml-2">
          <button
            type="button"
            aria-label="Minimizar ventana"
            class="w-7 h-7 rounded flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] transition-colors"
            (click)="ipc.minimizeWindow()"
          >
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
              <path d="M2 6h8" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
            </svg>
          </button>
          <button
            type="button"
            aria-label="Maximizar o restaurar ventana"
            class="w-7 h-7 rounded flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] transition-colors"
            (click)="ipc.toggleMaximizeWindow()"
          >
            <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
              <rect x="2" y="2" width="8" height="8" rx="1" stroke="currentColor" stroke-width="1.3" />
            </svg>
          </button>
          <button
            type="button"
            aria-label="Cerrar ventana"
            class="w-7 h-7 rounded flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--danger-dim)] hover:text-[var(--danger)] transition-colors"
            (click)="ipc.closeWindow()"
          >
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
              <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
            </svg>
          </button>
        </div>
      }
    </header>
  `,
})
export class TopbarComponent {
  protected readonly ipc = inject(TauriIpcService);
  protected readonly workspace = inject(WorkspaceStore);
}
