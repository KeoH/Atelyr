import { Component, inject } from '@angular/core';
import type { AppView } from '../core/models/atelyr.models';
import { WorkspaceStore } from '../core/state/workspace.store';

@Component({
  selector: 'app-nav-rail',
  template: `
    <aside class="w-56 shrink-0 flex flex-col bg-[var(--bg-panel)] border-r border-[var(--border-subtle)] p-3">
      <nav aria-label="Navegación principal" class="flex flex-col gap-1">
        <button
          type="button"
          class="w-full flex items-center justify-between px-3 py-2 rounded-[var(--radius-sm)] text-[12.5px] font-medium transition-colors"
          [class]="navClass('docs')"
          (click)="go('docs')"
        >
          <span class="flex items-center gap-2.5">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <path d="M14 2v6h6M8 13h8M8 17h5" stroke-linecap="round" />
            </svg>
            Documentación
          </span>
          <span class="text-[10px] font-mono text-[var(--text-muted)]">
            {{ workspace.docs().length }}
          </span>
        </button>

        <button
          type="button"
          class="w-full flex items-center justify-between px-3 py-2 rounded-[var(--radius-sm)] text-[12.5px] font-medium transition-colors"
          [class]="navClass('kanban')"
          (click)="go('kanban')"
        >
          <span class="flex items-center gap-2.5">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <rect x="3" y="4" width="5" height="16" rx="1" />
              <rect x="10" y="4" width="5" height="11" rx="1" />
              <rect x="17" y="4" width="4" height="14" rx="1" />
            </svg>
            Tablero Kanban
          </span>
          <span class="text-[10px] font-mono text-[var(--text-muted)]">
            {{ workspace.tasks().length }}
          </span>
        </button>

        <button
          type="button"
          class="w-full flex items-center justify-between px-3 py-2 rounded-[var(--radius-sm)] text-[12.5px] font-medium transition-colors"
          [class]="navClass('focus')"
          (click)="go('focus')"
        >
          <span class="flex items-center gap-2.5">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <circle cx="12" cy="12" r="9" />
              <circle cx="12" cy="12" r="4" />
              <circle cx="12" cy="12" r="1" fill="currentColor" />
            </svg>
            Enfoque de hoy
          </span>
          @if (workspace.focusActiveCount() > 0) {
            <span class="text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-[var(--accent-dim)] text-[var(--accent-hover)] border border-[var(--accent-border)]">
              {{ workspace.focusActiveCount() }}
            </span>
          }
        </button>

        <button
          type="button"
          class="w-full flex items-center justify-between px-3 py-2 rounded-[var(--radius-sm)] text-[12.5px] font-medium transition-colors"
          [class]="navClass('assets')"
          (click)="go('assets')"
        >
          <span class="flex items-center gap-2.5">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <circle cx="9" cy="9" r="2" />
              <path d="m21 15-4.5-4.5L7 20" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            Assets y Placeholders
          </span>
          @if (workspace.placeholderAssetsCount() > 0) {
            <span class="text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-[var(--terracotta-dim)] text-[#f2a48d] border border-[var(--terracotta-border)]">
              {{ workspace.placeholderAssetsCount() }}
            </span>
          }
        </button>
      </nav>

      <div class="mt-auto pt-3 border-t border-[var(--border-subtle)] flex flex-col gap-2">
        <div class="px-2.5 py-2 rounded-[var(--radius-sm)] bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
          <div class="flex items-center gap-1.5 text-[11px] text-[var(--emerald)] font-medium">
            <span class="w-1.5 h-1.5 rounded-full bg-[var(--emerald)]"></span>
            Local-first (.atelyr/)
          </div>
          <p class="mt-1 text-[10px] font-mono text-[var(--text-muted)] truncate" [title]="workspace.workspaceRoot()">
            {{ workspace.workspaceRoot() }}
          </p>
        </div>

        <button
          type="button"
          class="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-[var(--radius-sm)] text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors"
          (click)="workspace.closeToWelcome()"
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
            <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
          </svg>
          Cambiar proyecto
        </button>

        <div class="px-2.5 text-[10px] font-mono text-[var(--text-muted)]">
          Atelyr v0.1.0 · Game Suite
        </div>
      </div>
    </aside>
  `,
})
export class NavRailComponent {
  protected readonly workspace = inject(WorkspaceStore);

  protected go(view: AppView): void {
    this.workspace.setView(view);
  }

  protected navClass(view: AppView): string {
    return this.workspace.activeView() === view
      ? 'bg-[var(--accent-dim)] text-[var(--accent-hover)] border border-[var(--accent-border)]'
      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] border border-transparent';
  }
}
