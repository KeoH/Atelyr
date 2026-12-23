import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  DOC_STATUSES,
  PRIORITIES,
  type DocFolderNode,
  type DocViewMode,
} from '../../core/models/atelyr.models';
import { MarkdownService } from '../../core/services/markdown.service';
import { AssetsStore } from '../../core/state/assets.store';
import { DocsStore } from '../../core/state/docs.store';
import { TasksStore } from '../../core/state/tasks.store';
import { WorkspaceStore } from '../../core/state/workspace.store';

@Component({
  selector: 'app-docs-view',
  imports: [FormsModule, NgTemplateOutlet],
  template: `
    <div class="w-full h-full flex min-h-0 overflow-hidden">
      <!-- Left: folder tree -->
      <aside class="w-60 shrink-0 flex flex-col bg-[var(--bg-panel)] border-r border-[var(--border-subtle)] min-h-0">
        <div class="h-10 px-3 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <span class="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Documentos GDD
          </span>
          <div class="flex items-center gap-1">
            <button
              type="button"
              class="px-1.5 py-0.5 rounded text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
              title="Nueva carpeta"
              (click)="addingFolder.set(!addingFolder())"
            >
              + Carpeta
            </button>
            <button
              type="button"
              class="px-2 py-0.5 rounded text-[11px] font-semibold bg-[var(--accent-dim)] text-[var(--accent-hover)] border border-[var(--accent-border)] hover:bg-[var(--accent)] hover:text-[var(--accent-text)] transition-colors"
              title="Nuevo documento"
              (click)="workspace.createDocOpen.set(true)"
            >
              + Doc
            </button>
          </div>
        </div>

        @if (addingFolder()) {
          <form class="p-2 border-b border-[var(--border-subtle)] flex gap-1.5" (ngSubmit)="submitFolder()">
            <input
              type="text"
              class="flex-1 min-w-0 px-2 py-1 rounded text-[11.5px] font-mono bg-[var(--bg-input)] border border-[var(--border-strong)] text-[var(--text-primary)]"
              placeholder="carpeta/subcarpeta"
              [ngModel]="newFolderName()"
              (ngModelChange)="newFolderName.set($event)"
              name="folderName"
            />
            <button
              type="submit"
              class="px-2 py-1 rounded text-[11px] font-semibold bg-[var(--accent)] text-[var(--accent-text)]"
            >
              Crear
            </button>
          </form>
        }

        <div class="flex-1 overflow-y-auto studio-scroll p-2 flex flex-col gap-0.5">
          @if (workspace.docs().length === 0 && workspace.folders().length === 0) {
            <div class="p-4 text-center text-[12px] text-[var(--text-muted)]">
              Aún no hay documentos. Crea el primero con <strong>+ Doc</strong>.
            </div>
          } @else {
            <ng-template #treeNode let-node let-depth="depth">
              @for (folder of node.folders; track folder.path) {
                <div>
                  <button
                    type="button"
                    class="w-full flex items-center gap-1.5 py-1.5 pr-2 rounded-[var(--radius-sm)] text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] text-left"
                    [style.padding-left.px]="8 + depth * 12"
                    (click)="docs.toggleFolder(folder.path)"
                  >
                    <span class="text-[10px] text-[var(--text-muted)] w-3">
                      {{ docs.isFolderExpanded(folder.path) ? '▾' : '▸' }}
                    </span>
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" class="text-[var(--accent)] shrink-0">
                      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
                    </svg>
                    <span class="truncate font-medium">{{ folder.name }}</span>
                  </button>
                  @if (docs.isFolderExpanded(folder.path)) {
                    <ng-container
                      [ngTemplateOutlet]="treeNode"
                      [ngTemplateOutletContext]="{ $implicit: folder, depth: depth + 1 }"
                    />
                  }
                </div>
              }
              @for (doc of node.docs; track doc.id) {
                <button
                  type="button"
                  class="w-full flex items-center gap-1.5 py-1.5 pr-2 rounded-[var(--radius-sm)] text-[12px] text-left transition-colors"
                  [style.padding-left.px]="20 + depth * 12"
                  [class]="docs.activeDocId() === doc.id ? 'bg-[var(--accent-dim)] text-[var(--accent-hover)] border border-[var(--accent-border)] font-medium' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] border border-transparent'"
                  (click)="docs.selectDoc(doc.id, false)"
                >
                  <span class="truncate flex-1">{{ doc.title }}</span>
                  @if (doc.yaml_warning) {
                    <span class="text-[10px] text-[var(--accent)]" title="YAML inválido">⚠</span>
                  }
                </button>
              }
            </ng-template>
            <ng-container
              [ngTemplateOutlet]="treeNode"
              [ngTemplateOutletContext]="{ $implicit: docs.folderTree(), depth: 0 }"
            />
          }
        </div>
      </aside>

      <!-- Center: document header + editor/preview -->
      <section class="flex-1 min-w-0 flex flex-col bg-[var(--bg-app)] min-h-0">
        @if (docs.activeDoc(); as doc) {
          @if (docs.activeYamlWarning(); as warning) {
            <div
              role="alert"
              class="shrink-0 px-4 py-2 bg-[var(--accent-dim)] border-b border-[var(--accent-border)] text-[11.5px] text-[#fde68a]"
            >
              ⚠ {{ warning }} — Al guardar desde Atelyr se reconstruirá un frontmatter válido sin perder tu texto.
            </div>
          }

          <!-- Title & YAML chips -->
          <div class="shrink-0 px-4 pt-3 pb-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-panel)]/40 flex flex-col gap-2.5">
            <div class="flex items-center gap-3">
              <input
                type="text"
                class="flex-1 min-w-0 bg-transparent text-[18px] font-bold tracking-tight text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-border)] rounded px-1 -ml-1"
                [ngModel]="docs.draftTitle()"
                (ngModelChange)="docs.updateTitle($event)"
                placeholder="Título del documento"
                aria-label="Título del documento"
              />
              <span class="hidden lg:inline text-[11px] font-mono text-[var(--text-muted)] shrink-0">
                [[{{ doc.id }}]]
              </span>
              <div class="flex items-center rounded-[var(--radius-sm)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-0.5 shrink-0" role="group" aria-label="Modo de visualización">
                @for (m of viewModes; track m.id) {
                  <button
                    type="button"
                    class="px-2.5 py-1 rounded-[4px] text-[11px] font-medium transition-colors"
                    [class]="docs.docMode() === m.id ? 'bg-[var(--accent)] text-[var(--accent-text)] font-semibold' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'"
                    (click)="docs.setMode(m.id)"
                  >
                    {{ m.label }}
                  </button>
                }
              </div>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <label class="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                Estado
                <select
                  class="px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11.5px] text-[var(--text-primary)]"
                  [ngModel]="docs.draftStatus()"
                  (ngModelChange)="docs.updateStatus($event)"
                >
                  @for (s of docStatuses; track s) {
                    <option [value]="s">{{ s }}</option>
                  }
                </select>
              </label>

              <label class="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                Prioridad
                <select
                  class="px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11.5px] text-[var(--text-primary)]"
                  [ngModel]="docs.draftPriority()"
                  (ngModelChange)="docs.updatePriority($event)"
                >
                  @for (p of priorities; track p) {
                    <option [value]="p">{{ p }}</option>
                  }
                </select>
              </label>

              <label class="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                Hito
                <select
                  class="px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11.5px] text-[var(--text-primary)]"
                  [ngModel]="docs.draftMilestone()"
                  (ngModelChange)="docs.updateMilestone($event)"
                >
                  <option value="">Sin hito</option>
                  @for (m of workspace.milestones(); track m) {
                    <option [value]="m">{{ m }}</option>
                  }
                </select>
              </label>

              <button
                type="button"
                class="ml-auto text-[11px] px-2 py-0.5 rounded text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-dim)] transition-colors"
                (click)="confirmDelete()"
              >
                Eliminar
              </button>
            </div>
          </div>

          <!-- Formatting toolbar (edit / split modes) -->
          @if (docs.docMode() !== 'read') {
            <div class="shrink-0 px-3 py-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-panel)] flex flex-wrap items-center gap-1">
              <button type="button" class="px-2 py-1 rounded text-[11px] font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]" (click)="insertSnippet('\n## ', '')">H2</button>
              <button type="button" class="px-2 py-1 rounded text-[11px] font-bold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]" (click)="wrapSelection('**', '**', 'texto')">B</button>
              <button type="button" class="px-2 py-1 rounded text-[11px] italic text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]" (click)="wrapSelection('*', '*', 'énfasis')">I</button>
              <span class="w-px h-4 bg-[var(--border-subtle)] mx-1"></span>
              <button type="button" class="px-2 py-1 rounded text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]" (click)="insertSnippet('\n- ', '')">• Lista</button>
              <button type="button" class="px-2 py-1 rounded text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]" (click)="insertSnippet('\n- [ ] ', '')">☑ Checklist</button>
              <button type="button" class="px-2 py-1 rounded text-[11px] font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]" (click)="insertCodeBlock()">&lt;/&gt;</button>
              <button type="button" class="px-2 py-1 rounded text-[11px] font-mono text-[#f2a48d] bg-[var(--terracotta-dim)] border border-[var(--terracotta-border)] hover:opacity-90" (click)="wrapSelection('[[', ']]', 'id_documento')">[[Wikilink]]</button>
              <button type="button" class="px-2 py-1 rounded text-[11px] text-[var(--accent-hover)] bg-[var(--accent-dim)] border border-[var(--accent-border)] hover:opacity-90 ml-auto" (click)="convertSelectionToTask()">
                + Texto → Tarea
              </button>
            </div>
          }

          <!-- Content panes -->
          <div class="flex-1 flex min-h-0 overflow-hidden">
            @if (docs.docMode() === 'edit' || docs.docMode() === 'split') {
              <div
                class="flex-1 min-w-0 flex flex-col min-h-0"
                [class.border-r]="docs.docMode() === 'split'"
                [class.border-[var(--border-subtle)]]="docs.docMode() === 'split'"
              >
                <textarea
                  #editorArea
                  class="flex-1 w-full h-full p-5 bg-[var(--bg-input)] text-[var(--text-primary)] font-mono text-[12.5px] leading-relaxed resize-none focus:outline-none studio-scroll"
                  [ngModel]="docs.draftContent()"
                  (ngModelChange)="docs.updateContent($event)"
                  (keydown)="onEditorKeydown($event)"
                  placeholder="Escribe en Markdown. Usa [[doc_id]] para enlazar otros documentos o > Nota: para citas convertibles en tarea."
                  spellcheck="false"
                ></textarea>
              </div>
            }

            @if (docs.docMode() === 'read' || docs.docMode() === 'split') {
              <div class="flex-1 min-w-0 overflow-y-auto studio-scroll p-6">
                <article
                  #previewEl
                  class="atelyr-prose max-w-3xl"
                  (click)="onPreviewClick($event)"
                ></article>
              </div>
            }
          </div>
        } @else {
          <div class="flex-1 flex flex-col items-center justify-center p-8 text-center gap-3">
            <p class="text-[14px] text-[var(--text-secondary)]">
              Selecciona un documento del árbol o crea uno nuevo.
            </p>
            <button
              type="button"
              class="px-4 py-2 rounded-[var(--radius-sm)] text-[12.5px] font-semibold bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)]"
              (click)="workspace.createDocOpen.set(true)"
            >
              + Nuevo documento
            </button>
          </div>
        }
      </section>

      <!-- Right: Inspector (Backlinks, Linked Tasks, Linked Assets) -->
      @if (docs.activeDoc(); as doc) {
        <aside class="w-64 shrink-0 hidden xl:flex flex-col bg-[var(--bg-panel)] border-l border-[var(--border-subtle)] overflow-y-auto studio-scroll p-3.5 gap-5">
          <!-- Backlinks -->
          <section class="flex flex-col gap-2">
            <h2 class="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Backlinks ({{ docs.activeBacklinks().length }})
            </h2>
            @if (docs.activeBacklinks().length === 0) {
              <p class="text-[11.5px] text-[var(--text-muted)]">
                Ningún otro documento enlaza a <code class="font-mono text-[10.5px]">[[{{ doc.id }}]]</code> todavía.
              </p>
            } @else {
              <div class="flex flex-col gap-1">
                @for (bl of docs.activeBacklinks(); track bl.doc_id) {
                  <button
                    type="button"
                    class="w-full px-2.5 py-1.5 rounded-[var(--radius-sm)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] text-left transition-colors"
                    (click)="docs.selectDoc(bl.doc_id, false)"
                  >
                    <div class="text-[12px] font-medium text-[#f2a48d] truncate">{{ bl.doc_title }}</div>
                    <div class="text-[10px] font-mono text-[var(--text-muted)] truncate">{{ bl.rel_path }}</div>
                  </button>
                }
              </div>
            }
          </section>

          <!-- Linked tasks -->
          <section class="flex flex-col gap-2">
            <div class="flex items-center justify-between">
              <h2 class="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Tareas ({{ docs.activeDocLinkedTasks().length }})
              </h2>
              <button
                type="button"
                class="text-[10.5px] font-medium text-[var(--accent-hover)] hover:underline"
                (click)="createLinkedTask(doc.id)"
              >
                + Añadir
              </button>
            </div>
            @if (docs.activeDocLinkedTasks().length === 0) {
              <p class="text-[11.5px] text-[var(--text-muted)]">
                Sin tareas vinculadas a este documento.
              </p>
            } @else {
              <div class="flex flex-col gap-1">
                @for (t of docs.activeDocLinkedTasks(); track t.id) {
                  <button
                    type="button"
                    class="w-full px-2.5 py-1.5 rounded-[var(--radius-sm)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] text-left transition-colors"
                    (click)="tasks.openDrawer(t.id)"
                  >
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-[10px] font-mono font-semibold text-[var(--accent-hover)]">{{ t.id }}</span>
                      <span class="text-[10px] text-[var(--text-muted)]">{{ t.column }}</span>
                    </div>
                    <div class="text-[11.5px] text-[var(--text-primary)] line-clamp-2 mt-0.5">{{ t.title }}</div>
                  </button>
                }
              </div>
            }
          </section>

          <!-- Linked assets -->
          <section class="flex flex-col gap-2">
            <h2 class="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Assets ({{ docs.draftLinkedAssets().length }})
            </h2>
            @for (rel of docs.draftLinkedAssets(); track rel) {
              <div class="p-2 rounded-[var(--radius-sm)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex flex-col gap-1.5">
                <div class="text-[11px] font-mono text-[var(--text-primary)] truncate" [title]="rel">
                  {{ rel }}
                </div>
                <div class="flex items-center gap-1.5 text-[10.5px]">
                  <button type="button" class="text-[var(--info)] hover:underline" (click)="assets.openFile(rel)">Abrir</button>
                  <span class="text-[var(--border-strong)]">·</span>
                  <button type="button" class="text-[var(--text-secondary)] hover:underline" (click)="assets.revealFile(rel)">Mostrar</button>
                  <button type="button" class="ml-auto text-[var(--text-muted)] hover:text-[var(--danger)]" (click)="docs.unlinkAssetFromActiveDoc(rel)">Quitar</button>
                </div>
              </div>
            }
            @if (availableAssets().length > 0) {
              <select
                class="w-full px-2 py-1 rounded-[var(--radius-sm)] bg-[var(--bg-input)] border border-[var(--border-subtle)] text-[11px] font-mono text-[var(--text-secondary)]"
                [ngModel]="''"
                (ngModelChange)="onPickAsset($event)"
                aria-label="Vincular asset al documento"
              >
                <option value="">+ Vincular asset…</option>
                @for (a of availableAssets(); track a.rel_path) {
                  <option [value]="a.rel_path">{{ a.rel_path }}</option>
                }
              </select>
            }
          </section>
        </aside>
      }
    </div>
  `,
})
export class DocsViewComponent {
  protected readonly workspace = inject(WorkspaceStore);
  protected readonly docs = inject(DocsStore);
  protected readonly tasks = inject(TasksStore);
  protected readonly assets = inject(AssetsStore);
  private readonly markdown = inject(MarkdownService);

  private readonly editorArea = viewChild<ElementRef<HTMLTextAreaElement>>('editorArea');
  private readonly previewEl = viewChild<ElementRef<HTMLElement>>('previewEl');

  protected readonly docStatuses = DOC_STATUSES;
  protected readonly priorities = PRIORITIES;
  protected readonly viewModes: { id: DocViewMode; label: string }[] = [
    { id: 'read', label: 'Lectura' },
    { id: 'edit', label: 'Editar' },
    { id: 'split', label: 'Dividido' },
  ];

  protected readonly addingFolder = signal(false);
  protected readonly newFolderName = signal('');

  protected readonly availableAssets = computed(() => {
    const linked = new Set(this.docs.draftLinkedAssets());
    return this.workspace.assets().filter((a) => !linked.has(a.rel_path));
  });

  // Type helper kept for clarity when templates reference DocFolderNode.
  protected readonly _folderTypeHint: DocFolderNode | null = null;

  constructor() {
    effect(() => {
      const content = this.docs.draftContent();
      const mode = this.docs.docMode();
      const el = this.previewEl()?.nativeElement;
      if (!el || mode === 'edit') return;
      void this.markdown.renderInto(el, content);
    });
  }

  protected async submitFolder(): Promise<void> {
    const name = this.newFolderName().trim();
    if (!name) return;
    await this.docs.createFolder(name);
    this.newFolderName.set('');
    this.addingFolder.set(false);
  }

  protected onEditorKeydown(event: KeyboardEvent): void {
    if (event.key === 'Tab') {
      event.preventDefault();
      this.insertSnippet('  ', '');
    }
  }

  protected insertSnippet(prefix: string, suffix: string): void {
    const textarea = this.editorArea()?.nativeElement;
    const current = this.docs.draftContent();
    if (!textarea) {
      this.docs.updateContent(current + prefix + suffix);
      return;
    }
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const next = current.slice(0, start) + prefix + current.slice(start, end) + suffix + current.slice(end);
    this.docs.updateContent(next);
    setTimeout(() => {
      textarea.focus();
      textarea.selectionStart = textarea.selectionEnd = start + prefix.length;
    }, 0);
  }

  protected insertCodeBlock(): void {
    this.wrapSelection('\n```\n', '\n```\n', 'código');
  }

  protected wrapSelection(prefix: string, suffix: string, fallback: string): void {
    const textarea = this.editorArea()?.nativeElement;
    const current = this.docs.draftContent();
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = current.slice(start, end) || fallback;
    const next = current.slice(0, start) + prefix + selected + suffix + current.slice(end);
    this.docs.updateContent(next);
    setTimeout(() => {
      textarea.focus();
      textarea.selectionStart = start + prefix.length;
      textarea.selectionEnd = start + prefix.length + selected.length;
    }, 0);
  }

  protected async convertSelectionToTask(): Promise<void> {
    const docId = this.docs.activeDocId();
    if (!docId) return;
    const textarea = this.editorArea()?.nativeElement;
    let selected = '';
    if (textarea && textarea.selectionEnd > textarea.selectionStart) {
      selected = this.docs.draftContent().slice(textarea.selectionStart, textarea.selectionEnd).trim();
    }
    if (!selected) {
      this.workspace.pushToast('info', 'Selecciona un fragmento de texto en el editor para convertirlo en tarea.');
      return;
    }
    await this.tasks.createTaskFromDocQuote(selected, docId, this.docs.draftMilestone());
  }

  protected onPreviewClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    if (!target) return;

    const wikilinkBtn = target.closest('[data-wikilink]') as HTMLElement | null;
    if (wikilinkBtn) {
      const id = wikilinkBtn.getAttribute('data-wikilink');
      if (id) void this.docs.selectDoc(id, false);
      return;
    }

    const checkbox = target.closest('input.md-checkbox') as HTMLInputElement | null;
    if (checkbox) {
      const idx = Number(checkbox.getAttribute('data-checkbox-index'));
      if (!Number.isNaN(idx)) {
        void this.docs.toggleCheckbox(idx);
      }
      return;
    }

    const quoteBtn = target.closest('[data-quote-text]') as HTMLElement | null;
    if (quoteBtn) {
      const text = quoteBtn.getAttribute('data-quote-text') ?? '';
      const docId = this.docs.activeDocId();
      if (docId) {
        void this.tasks.createTaskFromDocQuote(text, docId, this.docs.draftMilestone());
      }
    }
  }

  protected async createLinkedTask(docId: string): Promise<void> {
    await this.tasks.createTask(
      {
        title: `Tarea de ${this.docs.draftTitle()}`,
        doc_ref: docId,
        milestone: this.docs.draftMilestone() || undefined,
      },
      true,
    );
  }

  protected onPickAsset(relPath: string): void {
    if (relPath) {
      void this.docs.linkAssetToActiveDoc(relPath);
    }
  }

  protected confirmDelete(): void {
    const doc = this.docs.activeDoc();
    if (!doc) return;
    if (typeof confirm === 'function' && confirm(`¿Eliminar "${doc.title}" del disco?`)) {
      void this.docs.deleteActiveDoc();
    }
  }
}
