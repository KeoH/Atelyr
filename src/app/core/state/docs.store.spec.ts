import { TestBed } from '@angular/core/testing';
import { DocsStore } from './docs.store';
import { WorkspaceStore } from './workspace.store';

describe('DocsStore', () => {
  let workspace: WorkspaceStore;
  let docs: DocsStore;

  beforeEach(async () => {
    TestBed.configureTestingModule({});
    workspace = TestBed.inject(WorkspaceStore);
    docs = TestBed.inject(DocsStore);
    await workspace.openWorkspace('/demo/forja-de-cenizas', false);
  });

  it('builds a nested folder tree and selects initial document', async () => {
    docs.ensureInitialDocSelected();
    await new Promise((r) => setTimeout(r, 0));

    const tree = docs.folderTree();
    expect(tree.folders.map((f) => f.name)).toContain('mecanicas');
    expect(tree.folders.map((f) => f.name)).toContain('niveles');
    expect(docs.activeDocId()).toBeTruthy();
  });

  it('creates a new doc from template and updates active draft', async () => {
    await docs.createDoc('niveles', 'Nivel 02 Cripta', 'level');
    expect(docs.activeDoc()?.title).toBe('Nivel 02 Cripta');
    expect(docs.draftContent()).toContain('Resumen del nivel');
    expect(docs.activeDoc()?.folder).toBe('niveles');
  });

  it('toggles a checkbox directly in markdown and persists', async () => {
    await docs.selectDoc('vision_general', false);
    const before = docs.draftContent();
    expect(before).toContain('- [ ] Cerrar timing de parry de 140ms');

    await docs.toggleCheckbox(1);
    expect(docs.draftContent()).toContain('- [x] Cerrar timing de parry de 140ms');
  });

  it('exposes backlinks computed from other documents', async () => {
    await docs.selectDoc('nivel_01_forja', false);
    const backlinkIds = docs.activeBacklinks().map((b) => b.doc_id);
    expect(backlinkIds).toContain('sistema_combate');
    expect(backlinkIds).toContain('vision_general');
  });
});
