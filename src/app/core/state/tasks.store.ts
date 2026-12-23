import { Injectable, computed, inject, signal } from '@angular/core';
import type { CreateTaskPayload, TaskComment, TaskItem } from '../models/atelyr.models';
import { TauriIpcService } from '../services/tauri-ipc.service';
import { WorkspaceStore } from './workspace.store';

function formatCommentTimestamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

@Injectable({ providedIn: 'root' })
export class TasksStore {
  private readonly ipc = inject(TauriIpcService);
  private readonly workspace = inject(WorkspaceStore);

  private specSaveTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingDrawerTaskId: string | null = null;

  readonly milestoneFilter = signal<string>('__all__');
  readonly activeDrawerTaskId = signal<string | null>(null);

  readonly filteredTasks = computed(() => {
    const filter = this.milestoneFilter();
    const tasks = this.workspace.tasks();
    if (filter === '__all__') return tasks;
    return tasks.filter((t) => t.milestone === filter);
  });

  readonly columnsWithTasks = computed(() => {
    const cols = this.workspace.kanbanColumns();
    const tasks = this.filteredTasks();
    return cols.map((name) => ({
      name,
      tasks: tasks.filter((t) => t.column === name),
    }));
  });

  readonly activeDrawerTask = computed<TaskItem | null>(() => {
    const id = this.activeDrawerTaskId();
    if (!id) return null;
    return this.workspace.tasks().find((t) => t.id === id) ?? null;
  });

  readonly focusTodayTasks = computed(() =>
    this.workspace.tasks().filter((t) => t.focus_today),
  );

  readonly focusActiveTasks = computed(() =>
    this.focusTodayTasks().filter((t) => !t.done && t.column !== 'Hecho'),
  );

  readonly focusCompletedTasks = computed(() =>
    this.focusTodayTasks().filter((t) => t.done || t.column === 'Hecho'),
  );

  readonly focusProgress = computed(() => {
    const total = this.focusTodayTasks().length;
    const completed = this.focusCompletedTasks().length;
    const percent = total === 0 ? 0 : Math.round((completed / total) * 100);
    return { total, completed, percent };
  });

  readonly candidateTasksForFocus = computed(() =>
    this.workspace.tasks().filter((t) => !t.focus_today && !t.done && t.column !== 'Hecho'),
  );

  setMilestoneFilter(milestone: string): void {
    this.milestoneFilter.set(milestone);
  }

  openDrawer(taskId: string): void {
    this.activeDrawerTaskId.set(taskId);
  }

  closeDrawer(): void {
    if (this.specSaveTimer !== null) {
      clearTimeout(this.specSaveTimer);
      this.specSaveTimer = null;
    }
    this.pendingDrawerTaskId = null;
    this.activeDrawerTaskId.set(null);
  }

  async createTask(payload: CreateTaskPayload, openAfter = false): Promise<TaskItem | null> {
    try {
      const [created, snap] = await this.ipc.createTask(payload);
      this.workspace.applySnapshot(snap);
      this.workspace.pushToast('success', `Tarea creada: ${created.id}`);
      if (openAfter) {
        this.activeDrawerTaskId.set(created.id);
      }
      return created;
    } catch (err) {
      this.workspace.pushToast('error', `Error al crear tarea: ${String(err)}`);
      return null;
    }
  }

  async createTaskFromDocQuote(quoteText: string, docId: string, milestone: string): Promise<void> {
    const clean = quoteText.trim();
    const title = clean.length > 72 ? `${clean.slice(0, 69)}…` : clean || 'Nota desde documento';
    await this.createTask(
      {
        title,
        spec: clean,
        doc_ref: docId,
        milestone: milestone || undefined,
        column: this.workspace.kanbanColumns()[0] ?? 'Idea',
        priority: 'Media',
      },
      true,
    );
  }

  async moveTaskColumn(taskId: string, column: string): Promise<void> {
    try {
      const snap = await this.ipc.moveTaskColumn(taskId, column);
      this.workspace.applySnapshot(snap);
    } catch (err) {
      this.workspace.pushToast('error', `No se pudo mover ${taskId}: ${String(err)}`);
    }
  }

  async moveTaskStep(taskId: string, direction: -1 | 1): Promise<void> {
    const task = this.workspace.tasks().find((t) => t.id === taskId);
    const cols = this.workspace.kanbanColumns();
    if (!task) return;
    const idx = cols.indexOf(task.column);
    const nextIdx = idx + direction;
    if (idx === -1 || nextIdx < 0 || nextIdx >= cols.length) return;
    await this.moveTaskColumn(taskId, cols[nextIdx]);
  }

  async updateTask(task: TaskItem, patch: Partial<TaskItem>): Promise<void> {
    const merged: TaskItem = {
      ...task,
      ...patch,
      done: (patch.column ?? task.column) === 'Hecho' || (patch.done ?? task.done),
    };
    this.workspace.setSaveState('saving');
    try {
      const [, snap] = await this.ipc.updateTask({
        id: merged.id,
        title: merged.title,
        column: merged.column,
        priority: merged.priority,
        milestone: merged.milestone,
        doc_ref: merged.doc_ref,
        focus_today: merged.focus_today,
        done: merged.done,
        linked_assets: merged.linked_assets,
        spec: merged.spec,
        comments: merged.comments,
      });
      this.workspace.applySnapshot(snap);
      this.workspace.setSaveState('saved');
    } catch (err) {
      this.workspace.setSaveState('error');
      this.workspace.pushToast('error', `Error al guardar ${task.id}: ${String(err)}`);
    }
  }

  scheduleSpecSave(task: TaskItem, spec: string): void {
    this.workspace.setSaveState('saving');
    if (this.specSaveTimer !== null) {
      clearTimeout(this.specSaveTimer);
    }
    this.pendingDrawerTaskId = task.id;
    const snapshotTask: TaskItem = { ...task, spec };
    this.specSaveTimer = setTimeout(() => {
      this.specSaveTimer = null;
      if (this.pendingDrawerTaskId === snapshotTask.id) {
        this.pendingDrawerTaskId = null;
      }
      void this.updateTask(snapshotTask, { spec });
    }, 450);
  }

  async toggleFocusToday(task: TaskItem): Promise<void> {
    await this.updateTask(task, { focus_today: !task.focus_today });
  }

  async toggleTaskDone(task: TaskItem): Promise<void> {
    const isCurrentlyDone = task.done || task.column === 'Hecho';
    if (isCurrentlyDone) {
      const fallbackCol = this.workspace.kanbanColumns().find((c) => c !== 'Hecho') ?? 'Código';
      await this.updateTask(task, { column: fallbackCol, done: false });
    } else {
      await this.updateTask(task, { column: 'Hecho', done: true });
    }
  }

  async addComment(task: TaskItem, body: string): Promise<void> {
    const clean = body.trim();
    if (!clean) return;
    const comment: TaskComment = {
      timestamp: formatCommentTimestamp(),
      author: this.workspace.defaultAuthor(),
      body: clean,
    };
    await this.updateTask(task, { comments: [...task.comments, comment] });
  }

  async deleteComment(task: TaskItem, index: number): Promise<void> {
    const next = task.comments.filter((_, i) => i !== index);
    await this.updateTask(task, { comments: next });
  }

  async linkAsset(task: TaskItem, relPath: string): Promise<void> {
    const clean = relPath.trim();
    if (!clean || task.linked_assets.includes(clean)) return;
    await this.updateTask(task, { linked_assets: [...task.linked_assets, clean] });
  }

  async unlinkAsset(task: TaskItem, relPath: string): Promise<void> {
    await this.updateTask(task, {
      linked_assets: task.linked_assets.filter((a) => a !== relPath),
    });
  }

  async deleteTask(taskId: string): Promise<void> {
    try {
      const snap = await this.ipc.deleteTask(taskId);
      this.workspace.applySnapshot(snap);
      if (this.activeDrawerTaskId() === taskId) {
        this.closeDrawer();
      }
      this.workspace.pushToast('info', `Tarea eliminada: ${taskId}`);
    } catch (err) {
      this.workspace.pushToast('error', `No se pudo eliminar ${taskId}: ${String(err)}`);
    }
  }
}
