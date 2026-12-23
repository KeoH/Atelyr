import { TestBed } from '@angular/core/testing';
import { AssetsStore } from './assets.store';
import { WorkspaceStore } from './workspace.store';

describe('AssetsStore', () => {
  let workspace: WorkspaceStore;
  let assets: AssetsStore;

  beforeEach(async () => {
    TestBed.configureTestingModule({});
    workspace = TestBed.inject(WorkspaceStore);
    assets = TestBed.inject(AssetsStore);
    await workspace.openWorkspace('/demo/forja-de-cenizas', false);
  });

  it('filters assets by status and search query', () => {
    expect(assets.stats().total).toBe(6);
    expect(assets.stats().placeholders).toBe(3);
    expect(assets.stats().finals).toBe(3);

    assets.setFilter('Placeholder');
    expect(assets.filteredAssets().length).toBe(3);

    assets.setSearch('forge');
    expect(assets.filteredAssets().length).toBe(1);
    expect(assets.filteredAssets()[0].name).toBe('forge_tiles.png');
  });

  it('toggles an asset between Placeholder and Final', async () => {
    await assets.toggleStatus('assets/tilesets/forge_tiles.png', 'Placeholder');
    const updated = workspace.assets().find((a) => a.rel_path === 'assets/tilesets/forge_tiles.png')!;
    expect(updated.status).toBe('Final');
    expect(assets.stats().placeholders).toBe(2);
    expect(assets.stats().finals).toBe(4);
  });
});
