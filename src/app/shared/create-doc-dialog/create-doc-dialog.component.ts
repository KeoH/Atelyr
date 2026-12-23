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
import { DOC_TEMPLATES, type DocTemplate } from '../../core/models/atelyr.models';
import { DocsStore } from '../../core/state/docs.store';
import { WorkspaceStore } from '../../core/state/workspace.store';
import { attachDialogLightDismissFallback } from '../../core/utils/dialog-light-dismiss';

@Component({
  selector: 'app-create-doc-dialog',
  imports: [FormsModule],
  template: `
    <dialog
      #dialogEl
      closedby="any"
      aria-labelledby="create-doc-title"
      class="studio-dialog max-w-[480px]"
      (close)="onNativeClose()"
    >
      <div class="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between">
        <h1 id="create-doc-title" class="text-[14px] font-semibold text-[var(--text-primary)]">
          Nuevo documento GDD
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
            placeholder="Ej. Nivel 02 — Cripta de Bronce"
            [ngModel]="title()"
            (ngModelChange)="title.set($event)"
          />
        </label>

        <label class="flex flex-col gap-1 text-[11.5px] font-medium text-[var(--text-secondary)]">
          Carpeta (opcional, dentro de .atelyr/docs/)
          <input
            type="text"
            name="folder"
            list="atelyr-folders-list"
            class="px-3 py-2 rounded-[var(--radius-sm)] bg-[var(--bg-input)] border border-[var(--border-subtle)] text-[12.5px] font-mono text-[var(--text-primary)]"
            placeholder="Ej. niveles, personajes, mecanicas"
            [ngModel]="folder()"
            (ngModelChange)="folder.set($event)"
          />
          <datalist id="atelyr-folders-list">
            @for (f of workspace.folders(); track f) {
              <option [value]="f"></option>
            }
          </datalist>
        </label>

        <div class="flex flex-col gap-1.5">
          <span class="text-[11.5px] font-medium text-[var(--text-secondary)]">Plantilla</span>
          <div class="grid grid-cols-2 gap-2">
            @for (tpl of templates; track tpl.id) {
              <button
                type="button"
                class="p-2.5 rounded-[var(--radius-sm)] border text-left transition-colors"
                [class]="template() === tpl.id ? 'bg-[var(--accent-dim)] border-[var(--accent-border)] text-[var(--accent-hover)]' : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]'"
                (click)="template.set(tpl.id)"
              >
                <div class="text-[12px] font-semibold">{{ tpl.label }}</div>
                <div class="text-[10.5px] text-[var(--text-muted)] leading-snug mt-0.5">
                  {{ tpl.description }}
                </div>
              </button>
            }
          </div>
        </div>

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
            Crear documento
          </button>
        </div>
      </form>
    </dialog>
  `,
})
export class CreateDocDialogComponent implements AfterViewInit, OnDestroy {
  protected readonly workspace = inject(WorkspaceStore);
  private readonly docs = inject(DocsStore);

  private readonly dialogEl = viewChild<ElementRef<HTMLDialogElement>>('dialogEl');
  private readonly titleInput = viewChild<ElementRef<HTMLInputElement>>('titleInput');
  private detachFallback: (() => void) | null = null;

  protected readonly templates = DOC_TEMPLATES;
  protected readonly title = signal('');
  protected readonly folder = signal('');
  protected readonly template = signal<DocTemplate>('mechanic');

  constructor() {
    effect(() => {
      const open = this.workspace.createDocOpen();
      const dialog = this.dialogEl()?.nativeElement;
      if (!dialog) return;
      if (open && !dialog.open) {
        this.title.set('');
        this.folder.set('');
        this.template.set('mechanic');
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
    await this.docs.createDoc(this.folder(), t, this.template());
    this.close();
  }

  protected close(): void {
    this.workspace.createDocOpen.set(false);
  }

  protected onNativeClose(): void {
    if (this.workspace.createDocOpen()) {
      this.workspace.createDocOpen.set(false);
    }
  }
}
