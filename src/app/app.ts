import { Component, HostListener, OnInit, effect, inject } from '@angular/core';
import { DocsStore } from './core/state/docs.store';
import { TasksStore } from './core/state/tasks.store';
import { WorkspaceStore } from './core/state/workspace.store';
import { AssetsViewComponent } from './features/assets/assets-view.component';
import { DocsViewComponent } from './features/docs/docs-view.component';
import { FocusViewComponent } from './features/focus/focus-view.component';
import { KanbanViewComponent } from './features/kanban/kanban-view.component';
import { TaskDrawerComponent } from './features/task-drawer/task-drawer.component';
import { WelcomeComponent } from './features/welcome/welcome.component';
import { NavRailComponent } from './layout/nav-rail.component';
import { ToastStackComponent } from './layout/toast-stack.component';
import { TopbarComponent } from './layout/topbar.component';
import { CommandPaletteComponent } from './shared/command-palette/command-palette.component';
import { CreateDocDialogComponent } from './shared/create-doc-dialog/create-doc-dialog.component';
import { QuickCaptureComponent } from './shared/quick-capture/quick-capture.component';

@Component({
  selector: 'app-root',
  imports: [
    TopbarComponent,
    NavRailComponent,
    ToastStackComponent,
    WelcomeComponent,
    DocsViewComponent,
    KanbanViewComponent,
    FocusViewComponent,
    AssetsViewComponent,
    TaskDrawerComponent,
    CommandPaletteComponent,
    QuickCaptureComponent,
    CreateDocDialogComponent,
  ],
  template: `
    <div class="flex flex-col w-full h-full bg-[var(--bg-app)] text-[var(--text-primary)] overflow-hidden">
      <app-topbar />

      @if (!workspace.isOpen()) {
        <main class="flex-1 min-h-0">
          <app-welcome />
        </main>
      } @else {
        <div class="flex flex-1 min-h-0 overflow-hidden">
          <app-nav-rail />

          <main class="flex-1 min-w-0 min-h-0 overflow-hidden">
            @switch (workspace.activeView()) {
              @case ('docs') {
                <app-docs-view />
              }
              @case ('kanban') {
                <app-kanban-view />
              }
              @case ('focus') {
                <app-focus-view />
              }
              @case ('assets') {
                <app-assets-view />
              }
            }
          </main>
        </div>

        <app-task-drawer />
        <app-command-palette />
        <app-quick-capture />
        <app-create-doc-dialog />
      }

      <app-toast-stack />
    </div>
  `,
})
export class App implements OnInit {
  protected readonly workspace = inject(WorkspaceStore);
  private readonly docs = inject(DocsStore);
  private readonly tasks = inject(TasksStore);

  constructor() {
    effect(() => {
      if (this.workspace.isOpen()) {
        this.docs.ensureInitialDocSelected();
      }
    });
  }

  ngOnInit(): void {
    void this.workspace.initialize();
  }

  @HostListener('window:keydown', ['$event'])
  protected onGlobalKeydown(event: KeyboardEvent): void {
    if (!this.workspace.isOpen()) return;
    const mod = event.ctrlKey || event.metaKey;

    if (mod && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      this.workspace.commandPaletteOpen.update((open) => !open);
      return;
    }

    if (mod && event.shiftKey && event.key.toLowerCase() === 'n') {
      event.preventDefault();
      this.workspace.quickCaptureOpen.set(true);
      return;
    }

    if (event.key === 'Escape') {
      const hasOpenModal =
        this.workspace.commandPaletteOpen() ||
        this.workspace.quickCaptureOpen() ||
        this.workspace.createDocOpen();
      if (!hasOpenModal && this.tasks.activeDrawerTaskId()) {
        this.tasks.closeDrawer();
      }
    }
  }
}
