import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TauriIpcService } from '../../core/services/tauri-ipc.service';
import { WorkspaceStore } from '../../core/state/workspace.store';

@Component({
  selector: 'app-welcome',
  imports: [FormsModule],
  template: `
    <div class="w-full h-full flex items-center justify-center p-6 overflow-y-auto studio-scroll">
      <div class="w-full max-w-xl flex flex-col gap-6">
        <!-- Header brand -->
        <div class="flex flex-col items-center text-center gap-3">
          <img src="app-icon.svg" alt="Logotipo de Atelyr" class="w-16 h-16 drop-shadow-xl" />
          <div>
            <h1 class="text-2xl font-bold tracking-tight text-[var(--text-primary)]">Atelyr</h1>
            <p class="mt-1 text-[13px] text-[var(--text-secondary)]">
              Diseño GDD, Kanban y seguimiento de assets 100% local-first y Git-friendly.
            </p>
          </div>
        </div>

        <!-- Pending initialization card -->
        @if (workspace.pendingInit(); as pending) {
          <section class="p-5 rounded-[var(--radius-lg)] bg-[var(--bg-panel)] border border-[var(--accent-border)] flex flex-col gap-4 shadow-xl">
            <div>
              <h2 class="text-[14px] font-semibold text-[var(--accent-hover)]">
                Inicializar carpeta .atelyr/
              </h2>
              <p class="mt-1 text-[12px] text-[var(--text-secondary)] leading-relaxed">
                La carpeta seleccionada aún no tiene estructura de Atelyr. Se crearán
                <code class="font-mono text-[11px] text-[var(--text-primary)]">config.json</code>,
                <code class="font-mono text-[11px] text-[var(--text-primary)]">docs/</code>,
                <code class="font-mono text-[11px] text-[var(--text-primary)]">tasks/</code> y
                <code class="font-mono text-[11px] text-[var(--text-primary)]">captures/</code>.
              </p>
              <p class="mt-1.5 text-[11px] font-mono text-[var(--text-muted)] truncate">
                {{ pending.path }}
              </p>
            </div>

            <label class="flex flex-col gap-1.5 text-[12px] text-[var(--text-secondary)]">
              Nombre del proyecto
              <input
                type="text"
                class="px-3 py-2 rounded-[var(--radius-sm)] bg-[var(--bg-input)] border border-[var(--border-strong)] text-[var(--text-primary)] text-[13px]"
                [ngModel]="initProjectName() || pending.project_name_suggestion"
                (ngModelChange)="initProjectName.set($event)"
                placeholder="Ej. Forja de Cenizas"
              />
            </label>

            <div class="flex items-center justify-end gap-2">
              <button
                type="button"
                class="px-3 py-1.5 rounded-[var(--radius-sm)] text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]"
                (click)="workspace.cancelPendingInit()"
              >
                Cancelar
              </button>
              <button
                type="button"
                class="px-4 py-1.5 rounded-[var(--radius-sm)] text-[12px] font-semibold bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)]"
                (click)="workspace.confirmInitializePending(initProjectName() || pending.project_name_suggestion)"
              >
                Inicializar y abrir
              </button>
            </div>
          </section>
        } @else {
          <!-- Open workspace card -->
          <section class="p-6 rounded-[var(--radius-lg)] bg-[var(--bg-panel)] border border-[var(--border-subtle)] flex flex-col gap-4 shadow-xl">
            <button
              type="button"
              class="w-full py-3 px-4 rounded-[var(--radius-md)] bg-[var(--accent)] text-[var(--accent-text)] font-semibold text-[13.5px] hover:bg-[var(--accent-hover)] transition-colors flex items-center justify-center gap-2"
              [disabled]="workspace.loading()"
              (click)="workspace.pickAndInspectWorkspace()"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
              </svg>
              @if (ipc.isNative) {
                Abrir carpeta de proyecto
              } @else {
                Abrir proyecto de demostración
              }
            </button>

            @if (workspace.recentWorkspaces().length > 0) {
              <div class="pt-3 border-t border-[var(--border-subtle)] flex flex-col gap-2">
                <h2 class="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Proyectos recientes
                </h2>
                <div class="flex flex-col gap-1">
                  @for (path of workspace.recentWorkspaces(); track path) {
                    <button
                      type="button"
                      class="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-[var(--radius-sm)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] text-left transition-colors"
                      (click)="workspace.inspectAndOpen(path)"
                    >
                      <span class="font-mono text-[11.5px] text-[var(--text-primary)] truncate">
                        {{ path }}
                      </span>
                      <span class="text-[11px] text-[var(--accent-hover)] shrink-0">Abrir →</span>
                    </button>
                  }
                </div>
              </div>
            }
          </section>
        }

        <div class="grid grid-cols-3 gap-3 text-center">
          <div class="p-3 rounded-[var(--radius-md)] bg-[var(--bg-panel)] border border-[var(--border-subtle)]">
            <div class="text-[12px] font-semibold text-[var(--text-primary)]">Markdown + YAML</div>
            <div class="mt-0.5 text-[11px] text-[var(--text-muted)]">Sin base de datos oculta</div>
          </div>
          <div class="p-3 rounded-[var(--radius-md)] bg-[var(--bg-panel)] border border-[var(--border-subtle)]">
            <div class="text-[12px] font-semibold text-[var(--text-primary)]">[[Wikilinks]]</div>
            <div class="mt-0.5 text-[11px] text-[var(--text-muted)]">Backlinks automáticos</div>
          </div>
          <div class="p-3 rounded-[var(--radius-md)] bg-[var(--bg-panel)] border border-[var(--border-subtle)]">
            <div class="text-[12px] font-semibold text-[var(--text-primary)]">Puente Nativo</div>
            <div class="mt-0.5 text-[11px] text-[var(--text-muted)]">Aseprite, Godot, VS Code</div>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class WelcomeComponent {
  protected readonly ipc = inject(TauriIpcService);
  protected readonly workspace = inject(WorkspaceStore);
  protected readonly initProjectName = signal('');
}
