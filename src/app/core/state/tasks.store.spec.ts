import { TestBed } from '@angular/core/testing';
import { TasksStore } from './tasks.store';
import { WorkspaceStore } from './workspace.store';

describe('TasksStore', () => {
  let workspace: WorkspaceStore;
  let tasks: TasksStore;

  beforeEach(async () => {
    TestBed.configureTestingModule({});
    workspace = TestBed.inject(WorkspaceStore);
    tasks = TestBed.inject(TasksStore);
    await workspace.openWorkspace('/demo/forja-de-cenizas', false);
  });

  it('groups tasks into Kanban columns and filters by milestone', () => {
    const allCols = tasks.columnsWithTasks();
    expect(allCols.length).toBe(5);
    const totalAll = allCols.reduce((sum, c) => sum + c.tasks.length, 0);
    expect(totalAll).toBe(5);

    tasks.setMilestoneFilter('Vertical Slice');
    const filteredTotal = tasks.columnsWithTasks().reduce((sum, c) => sum + c.tasks.length, 0);
    expect(filteredTotal).toBe(3);
  });

  it('moves a task step forward and marks done when entering Hecho', async () => {
    const target = workspace.tasks().find((t) => t.id === 'AT-15')!;
    expect(target.column).toBe('Pulido / Test');

    await tasks.moveTaskStep('AT-15', 1);
    const updated = workspace.tasks().find((t) => t.id === 'AT-15')!;
    expect(updated.column).toBe('Hecho');
    expect(updated.done).toBe(true);
  });

  it('adds and deletes comments on a task', async () => {
    const task = workspace.tasks().find((t) => t.id === 'AT-13')!;
    expect(task.comments.length).toBe(0);

    await tasks.addComment(task, 'Revisado tileset base');
    const withComment = workspace.tasks().find((t) => t.id === 'AT-13')!;
    expect(withComment.comments.length).toBe(1);
    expect(withComment.comments[0].body).toBe('Revisado tileset base');

    await tasks.deleteComment(withComment, 0);
    const cleared = workspace.tasks().find((t) => t.id === 'AT-13')!;
    expect(cleared.comments.length).toBe(0);
  });

  it('creates a task from a document quote and opens its drawer', async () => {
    await tasks.createTaskFromDocQuote('Añadir destello ámbar en impacto', 'sistema_combate', 'Vertical Slice');
    const created = tasks.activeDrawerTask();
    expect(created).not.toBeNull();
    expect(created?.doc_ref).toBe('sistema_combate');
    expect(created?.spec).toBe('Añadir destello ámbar en impacto');
  });

  it('computes daily focus progress accurately', () => {
    const progress = tasks.focusProgress();
    expect(progress.total).toBe(3);
    expect(progress.completed).toBe(1);
    expect(progress.percent).toBe(33);
  });
});
