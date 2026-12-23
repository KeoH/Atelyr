import {
  CdkDrag,
  CdkDropList,
  CdkDropListGroup,
  type CdkDragDrop,
} from '@angular/cdk/drag-drop';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { TaskItem } from '../../core/models/atelyr.models';
import { DocsStore } from '../../core/state/docs.store';
import { TasksStore } from '../../core/state/tasks.store';
import { WorkspaceStore } from '../../core/state/workspace.store';

@Component({
  selector: 'app-kanban-view',
  imports: [FormsModule, CdkDropListGroup, CdkDropList, CdkDrag],
  template: `
    <div class="w-full h-full flex flex-col min-h-0 overflow-hidden">
      <!-- Toolbar -->
      <header class="shrink-0 px-5 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-panel)] flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-2">
          <h1 class="text-[15px] font-bold tracking-tight text-[var(--text-primary)] mr-2">
            Tablero Kanban
          </h1>

          <div class="flex flex-wrap items-center gap-1" role="group" aria-label="Filtrar por hito">
            <button
              type="button"
              class="px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors"
              [class]="tasks.milestoneFilter() === '__all__' ? 'bg-[var(--accent-dim)] text-[var(--accent-hover)] border-[var(--accent-border)]' : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]'"
              (click)="tasks.setMilestoneFilter('__all__')"
            >
              Todos
            </button>
            @for (m of workspace.milestones(); track m) {
              <button
                type="button"
                class="px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors"
                [class]="tasks.milestoneFilter() === m ? 'bg-[var(--accent-dim)] text-[var(--accent-hover)] border-[var(--accent-border)]' : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]'"
                (click)="tasks.setMilestoneFilter(m)"
              >
                {{ m }}
              </button>
            }
          </div>

          @if (addingMilestone()) {
            <form class="flex items-center gap-1" (ngSubmit)="submitMilestone()">
              <input
                type="text"
                name="milestoneName"
                class="w-36 px-2 py-1 rounded text-[11px] bg-[var(--bg-input)] border border-[var(--border-strong)] text-[var(--text-primary)]"
                placeholder="Nuevo hito"
                [ngModel]="newMilestone()"
                (ngModelChange)="newMilestone.set($event)"
              />
              <button
                type="submit"
                class="px-2 py-1 rounded text-[11px] font-semibold bg-[var(--accent)] text-[var(--accent-text)]"
              >
                OK
              </button>
            </form>
          } @else {
            <button
              type="button"
              class="px-2 py-1 rounded-full text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] border border-dashed border-[var(--border-strong)]"
              (click)="addingMilestone.set(true)"
            >
              + Hito
            </button>
          }
        </div>

        <button
          type="button"
          class="px-3 py-1.5 rounded-[var(--radius-sm)] text-[12px] font-semibold bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)] transition-colors"
          (click)="workspace.quickCaptureOpen.set(true)"
        >
          + Nueva tarea
        </button>
      </header>

      <!-- Columns -->
      <div
        cdkDropListGroup
        class="flex-1 min-h-0 overflow-x-auto overflow-y-hidden studio-scroll p-4 flex gap-3.5 items-stretch"
      >
        @for (col of tasks.columnsWithTasks(); track col.name; let colIdx = $index) {
          <section class="w-72 shrink-0 flex flex-col bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-[var(--radius-md)] min-h-0">
            <div class="shrink-0 px-3 py-2.5 border-b border-[var(--border-subtle)] flex items-center justify-between">
              <div class="flex items-center gap-2 min-w-0">
                <span
                  class="w-2 h-2 rounded-full shrink-0"
                  [class]="col.name === 'Hecho' ? 'bg-[var(--emerald)]' : col.name === 'Código' ? 'bg-[var(--accent)]' : col.name === 'Diseño / Arte' ? 'bg-[var(--terracotta)]' : 'bg-[var(--text-muted)]'"
                ></span>
                <h2 class="text-[12.5px] font-semibold text-[var(--text-primary)] truncate">
                  {{ col.name }}
                </h2>
              </div>
              <span class="text-[10.5px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--text-muted)]">
                {{ col.tasks.length }}
              </span>
            </div>

            <div
              cdkDropList
              [id]="col.name"
              [cdkDropListData]="col.tasks"
              (cdkDropListDropped)="onDrop($event, col.name)"
              class="kanban-list flex-1 min-h-0 overflow-y-auto studio-scroll p-2.5 flex flex-col gap-2"
            >
              @for (task of col.tasks; track task.id) {
                <article
                  cdkDrag
                  [cdkDragData]="task"
                  class="kanban-card group p-3 rounded-[var(--radius-md)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] cursor-pointer transition-colors flex flex-col gap-2"
                  (click)="tasks.openDrawer(task.id)"
                >
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-1.5">
                      <span class="text-[10.5px] font-mono font-semibold text-[var(--accent-hover)]">
                        {{ task.id }}
                      </span>
                      <span
                        class="text-[10px] font-medium px-1.5 py-0.5 rounded"
                        [class]="priorityClass(task.priority)"
                      >
                        {{ task.priority }}
                      </span>
                    </div>

                    <div class="flex items-center gap-1 opacity-70 group-hover:opacity-100" (click)="$event.stopPropagation()">
                      @if (task.focus_today) {
                        <span class="text-[11px] text-[var(--accent)]" title="En Enfoque de hoy">★</span>
                      }
                      <button
                        type="button"
                        aria-label="Mover a columna anterior"
                        class="w-5 h-5 rounded text-[11px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-panel)] disabled:opacity-25"
                        [disabled]="colIdx === 0"
                        (click)="tasks.moveTaskStep(task.id, -1)"
                      >
                        ←
                      </button>
                      <button
                        type="button"
                        aria-label="Mover a columna siguiente"
                        class="w-5 h-5 rounded text-[11px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-panel)] disabled:opacity-25"
                        [disabled]="colIdx === tasks.columnsWithTasks().length - 1"
                        (click)="tasks.moveTaskStep(task.id, 1)"
                      >
                        →
                      </button>
                    </div>
                  </div>

                  <h3 class="text-[12.5px] font-medium text-[var(--text-primary)] leading-snug">
                    {{ task.title }}
                  </h3>

                  <div class="flex flex-wrap items-center gap-1.5 pt-0.5">
                    @if (task.milestone) {
                      <span class="text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-panel)] text-[var(--text-secondary)] border border-[var(--border-subtle)] truncate max-w-[140px]">
                        {{ task.milestone }}
                      </span>
                    }
                    @if (task.doc_ref) {
                      <button
                        type="button"
                        class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--terracotta-dim)] text-[#f2a48d] border border-[var(--terracotta-border)] hover:opacity-85 truncate max-w-[120px]"
                        (click)="openLinkedDoc($event, task.doc_ref)"
                      >
                        [[{{ task.doc_ref }}]]
                      </button>
                    }
                  </div>

                  <div class="flex items-center justify-between text-[10.5px] text-[var(--text-muted)] pt-1 border-t border-[var(--border-subtle)]/70">
                    <div class="flex items-center gap-2.5">
                      @if (task.spec.trim().length > 0) {
                        <span title="Tiene especificación">≡ Spec</span>
                      }
                      <span title="Comentarios">💬 {{ task.comments.length }}</span>
                    </div>
                    @if (task.linked_assets.length > 0) {
                      <span class="font-mono">📎 {{ task.linked_assets.length }}</span>
                    }
                  </div>
                </article>
              } @empty {
                <div class="py-8 text-center text-[11.5px] text-[var(--text-muted)] border border-dashed border-[var(--border-subtle)] rounded-[var(--radius-sm)]">
                  Arrastra una tarea aquí
                </div>
              }
            </div>
          </section>
        }
      </div>
    </div>
  `,
})
export class KanbanViewComponent {
  protected readonly workspace = inject(WorkspaceStore);
  protected readonly tasks = inject(TasksStore);
  private readonly docs = inject(DocsStore);

  protected readonly addingMilestone = signal(false);
  protected readonly newMilestone = signal('');

  protected onDrop(event: CdkDragDrop<TaskItem[]>, targetColumn: string): void {
    const item = event.item.data as TaskItem | undefined;
    if (!item || item.column === targetColumn) return;
    void this.tasks.moveTaskColumn(item.id, targetColumn);
  }

  protected openLinkedDoc(event: MouseEvent, docId: string): void {
    event.stopPropagation();
    void this.docs.selectDoc(docId, true);
  }

  protected async submitMilestone(): Promise<void> {
    const name = this.newMilestone().trim();
    if (!name) {
      this.addingMilestone.set(false);
      return;
    }
    await this.workspace.addMilestone(name);
    this.newMilestone.set('');
    this.addingMilestone.set(false);
  }

  protected priorityClass(priority: string): string {
    switch (priority) {
      case 'Alta':
        return 'bg-[var(--terracotta-dim)] text-[#f2a48d] border border-[var(--terracotta-border)]';
      case 'Baja':
        return 'bg-[var(--bg-panel)] text-[var(--text-muted)] border border-[var(--border-subtle)]';
      default:
        return 'bg-[var(--accent-dim)] text-[var(--accent-hover)] border border-[var(--accent-border)]';
    }
  }
}
