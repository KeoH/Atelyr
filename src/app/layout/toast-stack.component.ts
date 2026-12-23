import { Component, inject } from '@angular/core';
import type { ToastMessage } from '../core/models/atelyr.models';
import { WorkspaceStore } from '../core/state/workspace.store';

@Component({
  selector: 'app-toast-stack',
  template: `
    @if (workspace.toasts().length > 0) {
      <div
        aria-live="polite"
        class="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm pointer-events-none"
      >
        @for (toast of workspace.toasts(); track toast.id) {
          <div
            class="pointer-events-auto flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-[var(--radius-md)] border shadow-xl text-[12px]"
            [class]="toneClass(toast.tone)"
          >
            <span class="leading-snug">{{ toast.text }}</span>
            <button
              type="button"
              aria-label="Cerrar notificación"
              class="text-current opacity-70 hover:opacity-100 px-1"
              (click)="workspace.dismissToast(toast.id)"
            >
              ✕
            </button>
          </div>
        }
      </div>
    }
  `,
})
export class ToastStackComponent {
  protected readonly workspace = inject(WorkspaceStore);

  protected toneClass(tone: ToastMessage['tone']): string {
    switch (tone) {
      case 'success':
        return 'bg-[#10261f] border-[var(--emerald-border)] text-[#a7f3d0]';
      case 'warning':
        return 'bg-[#2a1f0e] border-[var(--accent-border)] text-[#fde68a]';
      case 'error':
        return 'bg-[#2a1215] border-[var(--danger-border)] text-[#fecaca]';
      default:
        return 'bg-[var(--bg-surface)] border-[var(--border-strong)] text-[var(--text-primary)]';
    }
  }
}
