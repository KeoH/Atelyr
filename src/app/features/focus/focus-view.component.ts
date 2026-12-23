import { Component, inject } from '@angular/core';
import { DocsStore } from '../../core/state/docs.store';
import { TasksStore } from '../../core/state/tasks.store';
import { WorkspaceStore } from '../../core/state/workspace.store';

@Component({
  selector: 'app-focus-view',
  template: `
    <div class="w-full h-full overflow-y-auto studio-scroll p-6 md:p-10">
      <div class="max-w-2xl mx-auto flex flex-col gap-6">
        <!-- Header & progress -->
        <header class="flex flex-col gap-3">
          <div class="flex items-start justify-between gap-4">
            <div>
              <h1 class="text-[22px] font-bold tracking-tight text-[var(--text-primary)]">
                Enfoque de hoy
              </h1>
              <p class="mt-0.5 text-[13px] text-[var(--text-secondary)]">
                Concéntrate en pocas tareas concretas (recomendado máximo 3 activas).
              </p>
            </div>
            <button
              type="button"
              class="px-3 py-1.5 rounded-[var(--radius-sm)] text-[12px] font-semibold bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)] shrink-0"
              (click)="workspace.quickCaptureOpen.set(true)"
            >
              + Nueva tarea
            </button>
          </div>

          <div class="p-4 rounded-[var(--radius-lg)] bg-[var(--bg-panel)] border border-[var(--border-subtle)] flex flex-col gap-2">
            <div class="flex items-center justify-between text-[12px]">
              <span class="text-[var(--text-secondary)]">Progreso del día</span>
              <span class="font-mono font-semibold text-[var(--emerald)]">
                {{ tasks.focusProgress().completed }} / {{ tasks.focusProgress().total }} ({{ tasks.focusProgress().percent }}%)
              </span>
            </div>
            <div class="w-full h-2 rounded-full bg-[var(--bg-surface)] overflow-hidden">
              <div
                class="h-full bg-[var(--emerald)] transition-all duration-300"
                [style.width.%]="tasks.focusProgress().percent"
              ></div>
            </div>
            @if (tasks.focusActiveTasks().length > 3) {
              <p class="text-[11px] text-[var(--accent-hover)] pt-1">
                Tienes {{ tasks.focusActiveTasks().length }} tareas activas hoy. Considera dejar solo 3 para mantener el foco.
              </p>
            }
          </div>
        </header>

        <!-- Active focus tasks -->
        <section class="flex flex-col gap-2.5">
          <h2 class="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Activas ({{ tasks.focusActiveTasks().length }})
          </h2>

          @for (task of tasks.focusActiveTasks(); track task.id) {
            <article class="p-4 rounded-[var(--radius-md)] bg-[var(--bg-panel)] hover:bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] transition-colors flex items-start gap-3.5">
              <button
                type="button"
                aria-label="Marcar como completada"
                class="mt-0.5 w-5 h-5 rounded-full border-2 border-[var(--accent)] hover:bg-[var(--emerald)] hover:border-[var(--emerald)] shrink-0 transition-colors"
                (click)="tasks.toggleTaskDone(task)"
              ></button>

              <div class="min-w-0 flex-1 cursor-pointer" (click)="tasks.openDrawer(task.id)">
                <div class="flex items-center gap-2">
                  <span class="font-mono text-[11px] font-semibold text-[var(--accent-hover)]">{{ task.id }}</span>
                  <span class="text-[10.5px] text-[var(--text-muted)]">{{ task.column }}</span>
                  @if (task.milestone) {
                    <span class="text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--text-secondary)]">
                      {{ task.milestone }}
                    </span>
                  }
                </div>
                <h3 class="mt-1 text-[14px] font-semibold text-[var(--text-primary)]">{{ task.title }}</h3>
                @if (task.spec) {
                  <p class="mt-1 text-[12px] text-[var(--text-secondary)] line-clamp-2">{{ task.spec }}</p>
                }
                <div class="mt-2 flex items-center gap-3 text-[11px]">
                  @if (task.doc_ref) {
                    <button
                      type="button"
                      class="font-mono text-[#f2a48d] hover:underline"
                      (click)="$event.stopPropagation(); docs.selectDoc(task.doc_ref, true)"
                    >
                      [[{{ task.doc_ref }}]]
                    </button>
                  }
                  <span class="text-[var(--text-muted)]">💬 {{ task.comments.length }} comentarios</span>
                </div>
              </div>

              <button
                type="button"
                class="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] px-2 py-1 rounded hover:bg-[var(--bg-surface-hover)] shrink-0"
                title="Quitar de Enfoque de hoy"
                (click)="tasks.toggleFocusToday(task)"
              >
                Quitar
              </button>
            </article>
          } @empty {
            <div class="p-6 rounded-[var(--radius-md)] border border-dashed border-[var(--border-subtle)] text-center text-[13px] text-[var(--text-muted)]">
              No hay tareas activas para hoy. Añade una desde la lista inferior.
            </div>
          }
        </section>

        <!-- Completed today -->
        @if (tasks.focusCompletedTasks().length > 0) {
          <section class="flex flex-col gap-2">
            <h2 class="text-[11px] font-semibold uppercase tracking-wider text-[var(--emerald)]">
              Completadas hoy ({{ tasks.focusCompletedTasks().length }})
            </h2>
            @for (task of tasks.focusCompletedTasks(); track task.id) {
              <div class="px-4 py-3 rounded-[var(--radius-md)] bg-[var(--emerald-dim)] border border-[var(--emerald-border)] flex items-center gap-3">
                <button
                  type="button"
                  aria-label="Reabrir tarea"
                  class="w-5 h-5 rounded-full bg-[var(--emerald)] text-[#0a0d13] flex items-center justify-center text-[12px] font-bold shrink-0"
                  (click)="tasks.toggleTaskDone(task)"
                >
                  ✓
                </button>
                <div class="min-w-0 flex-1 cursor-pointer" (click)="tasks.openDrawer(task.id)">
                  <span class="font-mono text-[11px] text-[var(--emerald)] mr-2">{{ task.id }}</span>
                  <span class="text-[13px] text-[var(--text-primary)] line-through opacity-80">{{ task.title }}</span>
                </div>
              </div>
            }
          </section>
        }

        <!-- Candidate backlog tasks -->
        @if (tasks.candidateTasksForFocus().length > 0) {
          <section class="pt-2 border-t border-[var(--border-subtle)] flex flex-col gap-2">
            <h2 class="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Añadir del tablero
            </h2>
            <div class="flex flex-col gap-1.5">
              @for (t of tasks.candidateTasksForFocus().slice(0, 6); track t.id) {
                <div class="px-3 py-2 rounded-[var(--radius-sm)] bg-[var(--bg-panel)] border border-[var(--border-subtle)] flex items-center justify-between gap-3">
                  <div class="min-w-0 flex-1">
                    <span class="font-mono text-[11px] text-[var(--accent-hover)] mr-2">{{ t.id }}</span>
                    <span class="text-[12.5px] text-[var(--text-primary)]">{{ t.title }}</span>
                  </div>
                  <button
                    type="button"
                    class="px-2.5 py-1 rounded text-[11px] font-medium bg-[var(--bg-surface)] hover:bg-[var(--accent-dim)] text-[var(--text-secondary)] hover:text-[var(--accent-hover)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] shrink-0"
                    (click)="tasks.toggleFocusToday(t)"
                  >
                    + Hoy
                  </button>
                </div>
              }
            </div>
          </section>
        }
      </div>
    </div>
  `,
})
export class FocusViewComponent {
  protected readonly workspace = inject(WorkspaceStore);
  protected readonly tasks = inject(TasksStore);
  protected readonly docs = inject(DocsStore);
}
