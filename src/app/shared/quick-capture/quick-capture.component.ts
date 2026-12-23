import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PRIORITIES } from '../../core/models/atelyr.models';
import { DocsStore } from '../../core/state/docs.store';
import { TasksStore } from '../../core/state/tasks.store';
import { WorkspaceStore } from '../../core/state/workspace.store';
import { attachDialogLightDismissFallback } from '../../core/utils/dialog-light-dismiss';

@Component({
  selector: 'app-quick-capture',
  imports: [FormsModule],
  template: `
    <dialog
      #dialogEl
      closedby="any"
      aria-labelledby="quick-capture-title"
      class="studio-dialog max-w-[520px]"
      (close)="onNativeClose()"
    >
      <div class="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between">
        <h1 id="quick-capture-title" class="text-[14px] font-semibold text-[var(--text-primary)]">
          Captura rápida de tarea
        </h1>
        <button
          type="button"
          aria-label="Cerrar"
          class="text-[var(--text-muted)] hover:text-[var(--text-primary)] px-1.5 py-0.5"
          (click)="close()"
        >
          ✕
        </button>
      </div>

      <form class="p-5 flex flex-col gap-3.5" (ngSubmit)="submit()">
        <label class="flex flex-col gap-1 text-[11.5px] font-medium text-[var(--text-secondary)]">
          Título
          <input
            #titleInput
            type="text"
            required
            autofocus
            name="title"
            class="px-3 py-2 rounded-[var(--radius-sm)] bg-[var(--bg-input)] border border-[var(--border-strong)] text-[13px] text-[var(--text-primary)]"
            placeholder="Ej. Ajustar hitbox del ataque cargado"
            [ngModel]="title()"
            (ngModelChange)="title.set($event)"
          />
        </label>

        <label class="flex flex-col gap-1 text-[11.5px] font-medium text-[var(--text-secondary)]">
          Especificación / Notas
          <textarea
            name="spec"
            rows="4"
            class="px-3 py-2 rounded-[var(--radius-sm)] bg-[var(--bg-input)] border border-[var(--border-subtle)] text-[12.5px] text-[var(--text-primary)] font-mono studio-scroll resize-y"
            placeholder="Criterios de aceptación o contexto rápido…"
            [ngModel]="spec()"
            (ngModelChange)="spec.set($event)"
          ></textarea>
        </label>

        <div class="grid grid-cols-3 gap-2.5">
          <label class="flex flex-col gap-1 text-[11px] font-medium text-[var(--text-secondary)]">
            Columna
            <select
              name="column"
              class="px-2 py-1.5 rounded-[var(--radius-sm)] bg-[var(--bg-input)] border border-[var(--border-subtle)] text-[12px] text-[var(--text-primary)]"
              [ngModel]="column()"
              (ngModelChange)="column.set($event)"
            >
              @for (col of workspace.kanbanColumns(); track col) {
                <option [value]="col">{{ col }}</option>
              }
            </select>
          </label>

          <label class="flex flex-col gap-1 text-[11px] font-medium text-[var(--text-secondary)]">
            Prioridad
            <select
              name="priority"
              class="px-2 py-1.5 rounded-[var(--radius-sm)] bg-[var(--bg-input)] border border-[var(--border-subtle)] text-[12px] text-[var(--text-primary)]"
              [ngModel]="priority()"
              (ngModelChange)="priority.set($event)"
            >
              @for (p of priorities; track p) {
                <option [value]="p">{{ p }}</option>
              }
            </select>
          </label>

          <label class="flex flex-col gap-1 text-[11px] font-medium text-[var(--text-secondary)]">
            Hito
            <select
              name="milestone"
              class="px-2 py-1.5 rounded-[var(--radius-sm)] bg-[var(--bg-input)] border border-[var(--border-subtle)] text-[12px] text-[var(--text-primary)]"
              [ngModel]="milestone()"
              (ngModelChange)="milestone.set($event)"
            >
              <option value="">Sin hito</option>
              @for (m of workspace.milestones(); track m) {
                <option [value]="m">{{ m }}</option>
              }
            </select>
          </label>
        </div>

        <label class="flex items-center gap-2 text-[12px] text-[var(--text-secondary)] cursor-pointer select-none">
          <input
            type="checkbox"
            name="focusToday"
            [ngModel]="focusToday()"
            (ngModelChange)="focusToday.set($event)"
          />
          Añadir a <span class="text-[var(--accent-hover)] font-medium">Enfoque de hoy</span>
        </label>

        <div class="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-end gap-2">
          <button
            type="button"
            class="px-3 py-1.5 rounded-[var(--radius-sm)] text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]"
            (click)="close()"
          >
            Cancelar
          </button>
          <button
            type="submit"
            class="px-4 py-1.5 rounded-[var(--radius-sm)] text-[12px] font-semibold bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
            [disabled]="!title().trim()"
          >
            Crear tarea
          </button>
        </div>
      </form>
    </dialog>
  `,
})
export class QuickCaptureComponent implements AfterViewInit, OnDestroy {
  protected readonly workspace = inject(WorkspaceStore);
  private readonly docs = inject(DocsStore);
  private readonly tasks = inject(TasksStore);

  private readonly dialogEl = viewChild<ElementRef<HTMLDialogElement>>('dialogEl');
  private readonly titleInput = viewChild<ElementRef<HTMLInputElement>>('titleInput');
  private detachFallback: (() => void) | null = null;

  protected readonly priorities = PRIORITIES;
  protected readonly title = signal('');
  protected readonly spec = signal('');
  protected readonly column = signal('Idea');
  protected readonly priority = signal('Media');
  protected readonly milestone = signal('');
  protected readonly focusToday = signal(false);

  constructor() {
    effect(() => {
      const open = this.workspace.quickCaptureOpen();
      const dialog = this.dialogEl()?.nativeElement;
      if (!dialog) return;
      if (open && !dialog.open) {
        this.title.set('');
        this.spec.set('');
        this.column.set(this.workspace.kanbanColumns()[0] ?? 'Idea');
        this.priority.set('Media');
        this.milestone.set(this.workspace.milestones()[0] ?? '');
        this.focusToday.set(this.workspace.activeView() === 'focus');
        dialog.showModal();
        setTimeout(() => this.titleInput()?.nativeElement.focus(), 0);
      } else if (!open && dialog.open) {
        dialog.close();
      }
    });
  }

  ngAfterViewInit(): void {
    const dialog = this.dialogEl()?.nativeElement;
    if (dialog) {
      this.detachFallback = attachDialogLightDismissFallback(dialog);
    }
  }

  ngOnDestroy(): void {
    this.detachFallback?.();
  }

  protected async submit(): Promise<void> {
    const t = this.title().trim();
    if (!t) return;
    const docRef = this.workspace.activeView() === 'docs' ? this.docs.activeDocId() : null;
    await this.tasks.createTask(
      {
        title: t,
        spec: this.spec(),
        column: this.column(),
        priority: this.priority(),
        milestone: this.milestone(),
        doc_ref: docRef,
        focus_today: this.focusToday(),
      },
      false,
    );
    this.close();
  }

  protected close(): void {
    this.workspace.quickCaptureOpen.set(false);
  }

  protected onNativeClose(): void {
    if (this.workspace.quickCaptureOpen()) {
      this.workspace.quickCaptureOpen.set(false);
    }
  }
}
