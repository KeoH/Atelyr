import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PRIORITIES } from '../../core/models/atelyr.models';
import { AssetsStore } from '../../core/state/assets.store';
import { DocsStore } from '../../core/state/docs.store';
import { TasksStore } from '../../core/state/tasks.store';
import { WorkspaceStore } from '../../core/state/workspace.store';

@Component({
  selector: 'app-task-drawer',
  imports: [FormsModule],
  template: `
    @if (tasks.activeDrawerTask(); as task) {
      <!-- Soft backdrop -->
      <div
        class="fixed inset-0 z-30 bg-black/45 backdrop-blur-[1px]"
        (click)="tasks.closeDrawer()"
      ></div>

      <!-- Slide-over panel -->
      <aside
        aria-label="Detalle de tarea"
        class="fixed top-10 right-0 bottom-0 z-40 w-full max-w-[500px] bg-[var(--bg-panel)] border-l border-[var(--border-strong)] shadow-2xl flex flex-col min-h-0"
      >
        <!-- Header -->
        <header class="shrink-0 px-5 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
          <div class="flex items-center gap-2 min-w-0">
            <span class="font-mono text-[12px] font-semibold px-2 py-0.5 rounded bg-[var(--accent-dim)] text-[var(--accent-hover)] border border-[var(--accent-border)]">
              {{ task.id }}
            </span>
            <button
              type="button"
              class="text-[11px] px-2 py-0.5 rounded border transition-colors"
              [class]="task.focus_today ? 'bg-[var(--accent-dim)] text-[var(--accent-hover)] border-[var(--accent-border)]' : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]'"
              (click)="tasks.toggleFocusToday(task)"
            >
              {{ task.focus_today ? '★ En enfoque de hoy' : '☆ Enfocar hoy' }}
            </button>
          </div>
          <div class="flex items-center gap-1.5">
            <button
              type="button"
              class="px-2 py-1 rounded text-[11px] text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-dim)]"
              (click)="confirmDelete(task.id)"
            >
              Eliminar
            </button>
            <button
              type="button"
              aria-label="Cerrar detalle"
              class="w-7 h-7 rounded flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
              (click)="tasks.closeDrawer()"
            >
              ✕
            </button>
          </div>
        </header>

        <!-- Body -->
        <div class="flex-1 overflow-y-auto studio-scroll p-5 flex flex-col gap-5">
          @if (task.yaml_warning) {
            <div class="p-2.5 rounded bg-[var(--accent-dim)] border border-[var(--accent-border)] text-[11.5px] text-[#fde68a]">
              ⚠ {{ task.yaml_warning }}
            </div>
          }

          <!-- Title -->
          <input
            type="text"
            class="w-full bg-transparent text-[16px] font-bold text-[var(--text-primary)] border-b border-transparent focus:border-[var(--accent-border)] pb-1 focus:outline-none"
            [ngModel]="task.title"
            (ngModelChange)="tasks.updateTask(task, { title: $event })"
            aria-label="Título de la tarea"
          />

          <!-- Metadata grid -->
          <div class="grid grid-cols-2 gap-3 p-3.5 rounded-[var(--radius-md)] bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
            <label class="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
              Columna / Estado
              <select
                class="px-2 py-1.5 rounded bg-[var(--bg-input)] border border-[var(--border-subtle)] text-[12px] text-[var(--text-primary)]"
                [ngModel]="task.column"
                (ngModelChange)="tasks.moveTaskColumn(task.id, $event)"
              >
                @for (col of workspace.kanbanColumns(); track col) {
                  <option [value]="col">{{ col }}</option>
                }
              </select>
            </label>

            <label class="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
              Prioridad
              <select
                class="px-2 py-1.5 rounded bg-[var(--bg-input)] border border-[var(--border-subtle)] text-[12px] text-[var(--text-primary)]"
                [ngModel]="task.priority"
                (ngModelChange)="tasks.updateTask(task, { priority: $event })"
              >
                @for (p of priorities; track p) {
                  <option [value]="p">{{ p }}</option>
                }
              </select>
            </label>

            <label class="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
              Hito
              <select
                class="px-2 py-1.5 rounded bg-[var(--bg-input)] border border-[var(--border-subtle)] text-[12px] text-[var(--text-primary)]"
                [ngModel]="task.milestone"
                (ngModelChange)="tasks.updateTask(task, { milestone: $event })"
              >
                <option value="">Sin hito</option>
                @for (m of workspace.milestones(); track m) {
                  <option [value]="m">{{ m }}</option>
                }
              </select>
            </label>

            <div class="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
              <div class="flex items-center justify-between">
                <span>Documento GDD</span>
                @if (task.doc_ref) {
                  <button
                    type="button"
                    class="text-[10.5px] text-[var(--accent-hover)] hover:underline"
                    (click)="openDoc(task.doc_ref)"
                  >
                    Abrir →
                  </button>
                }
              </div>
              <select
                class="px-2 py-1.5 rounded bg-[var(--bg-input)] border border-[var(--border-subtle)] text-[12px] text-[var(--text-primary)]"
                [ngModel]="task.doc_ref ?? ''"
                (ngModelChange)="tasks.updateTask(task, { doc_ref: $event || null })"
              >
                <option value="">Ninguno</option>
                @for (d of workspace.docs(); track d.id) {
                  <option [value]="d.id">{{ d.title }}</option>
                }
              </select>
            </div>
          </div>

          <!-- Specification textarea -->
          <section class="flex flex-col gap-1.5">
            <label for="task-spec-area" class="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Especificación / Descripción técnica
            </label>
            <textarea
              id="task-spec-area"
              rows="7"
              class="w-full p-3 rounded-[var(--radius-md)] bg-[var(--bg-input)] border border-[var(--border-subtle)] focus:border-[var(--accent-border)] text-[12.5px] font-mono leading-relaxed text-[var(--text-primary)] studio-scroll resize-y focus:outline-none"
              [ngModel]="task.spec"
              (ngModelChange)="tasks.scheduleSpecSave(task, $event)"
              placeholder="Criterios de aceptación, notas técnicas, referencias…"
            ></textarea>
            <span class="text-[10.5px] text-[var(--text-muted)]">
              Se guarda automáticamente en <code class="font-mono">.atelyr/tasks/{{ task.rel_path }}</code>
            </span>
          </section>

          <!-- Linked assets -->
          <section class="flex flex-col gap-2">
            <h2 class="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Assets vinculados ({{ task.linked_assets.length }})
            </h2>
            @for (rel of task.linked_assets; track rel) {
              <div class="flex items-center justify-between gap-2 px-2.5 py-2 rounded-[var(--radius-sm)] bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                <span class="font-mono text-[11px] text-[var(--text-primary)] truncate" [title]="rel">{{ rel }}</span>
                <div class="flex items-center gap-2 shrink-0 text-[10.5px]">
                  <button type="button" class="text-[var(--info)] hover:underline" (click)="assets.openFile(rel)">Abrir</button>
                  <button type="button" class="text-[var(--text-secondary)] hover:underline" (click)="assets.revealFile(rel)">Mostrar</button>
                  <button type="button" class="text-[var(--text-muted)] hover:text-[var(--danger)]" (click)="tasks.unlinkAsset(task, rel)">✕</button>
                </div>
              </div>
            }
            @if (availableAssets().length > 0) {
              <select
                class="px-2.5 py-1.5 rounded-[var(--radius-sm)] bg-[var(--bg-input)] border border-[var(--border-subtle)] text-[11.5px] font-mono text-[var(--text-secondary)]"
                [ngModel]="''"
                (ngModelChange)="onLinkAsset($event)"
                aria-label="Vincular asset a la tarea"
              >
                <option value="">+ Vincular asset del proyecto…</option>
                @for (a of availableAssets(); track a.rel_path) {
                  <option [value]="a.rel_path">{{ a.rel_path }}</option>
                }
              </select>
            }
          </section>

          <!-- Comments -->
          <section class="flex flex-col gap-3">
            <h2 class="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Comentarios ({{ task.comments.length }})
            </h2>

            @if (task.comments.length === 0) {
              <p class="text-[12px] text-[var(--text-muted)]">
                No hay comentarios todavía. Registra avances o pruebas aquí.
              </p>
            } @else {
              <div class="flex flex-col gap-2">
                @for (comment of task.comments; track $index; let i = $index) {
                  <div class="p-3 rounded-[var(--radius-sm)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex flex-col gap-1">
                    <div class="flex items-center justify-between gap-2 text-[10.5px]">
                      <div class="flex items-center gap-2">
                        <span class="font-semibold text-[var(--text-primary)]">{{ comment.author }}</span>
                        <span class="font-mono text-[var(--text-muted)]">{{ comment.timestamp }}</span>
                      </div>
                      <button
                        type="button"
                        aria-label="Eliminar comentario"
                        class="text-[var(--text-muted)] hover:text-[var(--danger)]"
                        (click)="tasks.deleteComment(task, i)"
                      >
                        Eliminar
                      </button>
                    </div>
                    <p class="text-[12.5px] text-[#d6dde6] whitespace-pre-wrap">{{ comment.body }}</p>
                  </div>
                }
              </div>
            }

            <div class="flex flex-col gap-2 pt-1">
              <textarea
                rows="3"
                class="w-full p-2.5 rounded-[var(--radius-sm)] bg-[var(--bg-input)] border border-[var(--border-strong)] text-[12.5px] text-[var(--text-primary)] resize-y focus:outline-none focus:border-[var(--accent-border)]"
                placeholder="Añade un comentario… (Ctrl+Enter para enviar)"
                [ngModel]="newComment()"
                (ngModelChange)="newComment.set($event)"
                (keydown)="onCommentKeydown($event)"
              ></textarea>
              <div class="flex justify-end">
                <button
                  type="button"
                  class="px-3 py-1.5 rounded-[var(--radius-sm)] text-[12px] font-semibold bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
                  [disabled]="!newComment().trim()"
                  (click)="submitComment()"
                >
                  Añadir comentario
                </button>
              </div>
            </div>
          </section>
        </div>
      </aside>
    }
  `,
})
export class TaskDrawerComponent {
  protected readonly workspace = inject(WorkspaceStore);
  protected readonly tasks = inject(TasksStore);
  private readonly docs = inject(DocsStore);
  protected readonly assets = inject(AssetsStore);

  protected readonly priorities = PRIORITIES;
  protected readonly newComment = signal('');

  protected readonly availableAssets = computed(() => {
    const task = this.tasks.activeDrawerTask();
    if (!task) return [];
    const linked = new Set(task.linked_assets);
    return this.workspace.assets().filter((a) => !linked.has(a.rel_path));
  });

  protected openDoc(docId: string): void {
    this.tasks.closeDrawer();
    void this.docs.selectDoc(docId, true);
  }

  protected onLinkAsset(relPath: string): void {
    const task = this.tasks.activeDrawerTask();
    if (task && relPath) {
      void this.tasks.linkAsset(task, relPath);
    }
  }

  protected onCommentKeydown(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      void this.submitComment();
    }
  }

  protected async submitComment(): Promise<void> {
    const task = this.tasks.activeDrawerTask();
    const body = this.newComment().trim();
    if (!task || !body) return;
    this.newComment.set('');
    await this.tasks.addComment(task, body);
  }

  protected confirmDelete(taskId: string): void {
    if (typeof confirm === 'function' && confirm(`¿Eliminar la tarea ${taskId}?`)) {
      void this.tasks.deleteTask(taskId);
    }
  }
}
