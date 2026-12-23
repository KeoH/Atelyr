import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AssetsStore } from '../../core/state/assets.store';
import { DocsStore } from '../../core/state/docs.store';
import { TasksStore } from '../../core/state/tasks.store';
import { WorkspaceStore } from '../../core/state/workspace.store';
import { attachDialogLightDismissFallback } from '../../core/utils/dialog-light-dismiss';

interface PaletteItem {
  key: string;
  group: string;
  label: string;
  sub: string;
  action: () => void;
}

@Component({
  selector: 'app-command-palette',
  imports: [FormsModule],
  template: `
    <dialog
      #dialogEl
      closedby="any"
      aria-labelledby="cmd-palette-title"
      class="studio-dialog max-w-[580px]"
      (close)="onNativeClose()"
    >
      <div class="p-3 border-b border-[var(--border-subtle)] flex items-center gap-2.5">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-[var(--accent)] shrink-0">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" stroke-linecap="round" />
        </svg>
        <h1 id="cmd-palette-title" class="sr-only">Paleta de comandos</h1>
        <input
          #searchInput
          type="search"
          autofocus
          class="flex-1 bg-transparent text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          placeholder="Buscar documentos, tareas, assets o acciones…"
          [ngModel]="query()"
          (ngModelChange)="onQueryChange($event)"
          (keydown)="onKeydown($event)"
        />
        <button
          type="button"
          class="text-[11px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-subtle)] hover:text-[var(--text-primary)]"
          (click)="close()"
        >
          Esc
        </button>
      </div>

      <div class="max-h-[380px] overflow-y-auto studio-scroll p-2 flex flex-col gap-1">
        @if (results().length === 0) {
          <div class="py-10 text-center text-[12.5px] text-[var(--text-muted)]">
            Sin resultados para "{{ query() }}".
          </div>
        } @else {
          @for (item of results(); track item.key; let i = $index) {
            <button
              type="button"
              class="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-[var(--radius-sm)] text-left transition-colors"
              [class]="i === activeIndex() ? 'bg-[var(--accent-dim)] text-[var(--accent-hover)] border border-[var(--accent-border)]' : 'hover:bg-[var(--bg-surface)] text-[var(--text-primary)] border border-transparent'"
              (mouseenter)="activeIndex.set(i)"
              (click)="runItem(item)"
            >
              <div class="min-w-0 flex-1">
                <div class="text-[12.5px] font-medium truncate">{{ item.label }}</div>
                <div class="text-[11px] font-mono text-[var(--text-muted)] truncate">{{ item.sub }}</div>
              </div>
              <span class="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--text-secondary)] shrink-0">
                {{ item.group }}
              </span>
            </button>
          }
        }
      </div>
    </dialog>
  `,
})
export class CommandPaletteComponent implements AfterViewInit, OnDestroy {
  private readonly workspace = inject(WorkspaceStore);
  private readonly docs = inject(DocsStore);
  private readonly tasks = inject(TasksStore);
  private readonly assets = inject(AssetsStore);

  private readonly dialogEl = viewChild<ElementRef<HTMLDialogElement>>('dialogEl');
  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');
  private detachFallback: (() => void) | null = null;

  protected readonly query = signal('');
  protected readonly activeIndex = signal(0);

  protected readonly results = computed<PaletteItem[]>(() => {
    const q = this.query().trim().toLowerCase();
    const items: PaletteItem[] = [
      {
        key: 'act:new-task',
        group: 'Acción',
        label: 'Nueva tarea (Captura rápida)',
        sub: 'Ctrl+Shift+N',
        action: () => this.workspace.quickCaptureOpen.set(true),
      },
      {
        key: 'act:new-doc',
        group: 'Acción',
        label: 'Nuevo documento GDD',
        sub: 'Crear archivo Markdown en .atelyr/docs/',
        action: () => this.workspace.createDocOpen.set(true),
      },
      {
        key: 'act:go-focus',
        group: 'Vista',
        label: 'Ir a Enfoque de hoy',
        sub: 'Vista diaria sin distracciones',
        action: () => this.workspace.setView('focus'),
      },
      {
        key: 'act:go-kanban',
        group: 'Vista',
        label: 'Ir a Tablero Kanban',
        sub: 'Columnas de producción por hito',
        action: () => this.workspace.setView('kanban'),
      },
    ];

    for (const d of this.workspace.docs()) {
      items.push({
        key: `doc:${d.id}`,
        group: 'Doc',
        label: d.title,
        sub: d.rel_path,
        action: () => void this.docs.selectDoc(d.id, true),
      });
    }

    for (const t of this.workspace.tasks()) {
      items.push({
        key: `task:${t.id}`,
        group: 'Tarea',
        label: `${t.id} — ${t.title}`,
        sub: `${t.column}${t.milestone ? ' · ' + t.milestone : ''}`,
        action: () => this.tasks.openDrawer(t.id),
      });
    }

    for (const a of this.workspace.assets()) {
      items.push({
        key: `asset:${a.rel_path}`,
        group: a.status === 'Placeholder' ? 'Placeholder' : 'Asset',
        label: a.name,
        sub: a.rel_path,
        action: () => {
          this.assets.setSearch(a.name);
          this.workspace.setView('assets');
        },
      });
    }

    if (!q) return items.slice(0, 18);
    return items
      .filter(
        (it) =>
          it.label.toLowerCase().includes(q) ||
          it.sub.toLowerCase().includes(q) ||
          it.group.toLowerCase().includes(q),
      )
      .slice(0, 24);
  });

  constructor() {
    effect(() => {
      const shouldOpen = this.workspace.commandPaletteOpen();
      const dialog = this.dialogEl()?.nativeElement;
      if (!dialog) return;
      if (shouldOpen && !dialog.open) {
        this.query.set('');
        this.activeIndex.set(0);
        dialog.showModal();
        setTimeout(() => this.searchInput()?.nativeElement.focus(), 0);
      } else if (!shouldOpen && dialog.open) {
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

  protected onQueryChange(value: string): void {
    this.query.set(value);
    this.activeIndex.set(0);
  }

  protected onKeydown(event: KeyboardEvent): void {
    const list = this.results();
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (list.length > 0) this.activeIndex.update((i) => (i + 1) % list.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (list.length > 0) this.activeIndex.update((i) => (i - 1 + list.length) % list.length);
    } else if (event.key === 'Enter' && list[this.activeIndex()]) {
      event.preventDefault();
      this.runItem(list[this.activeIndex()]);
    }
  }

  protected runItem(item: PaletteItem): void {
    this.close();
    item.action();
  }

  protected close(): void {
    this.workspace.commandPaletteOpen.set(false);
  }

  protected onNativeClose(): void {
    if (this.workspace.commandPaletteOpen()) {
      this.workspace.commandPaletteOpen.set(false);
    }
  }
}
