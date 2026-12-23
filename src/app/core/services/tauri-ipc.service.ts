import { Injectable } from '@angular/core';
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import type {
  AssetEntry,
  AssetStatus,
  CreateDocPayload,
  CreateTaskPayload,
  DocFile,
  DocSummary,
  FsChangedEvent,
  PreferencesFile,
  SaveDocPayload,
  TaskItem,
  UpdateTaskPayload,
  WorkspaceConfig,
  WorkspaceInspectResult,
  WorkspaceSnapshot,
} from '../models/atelyr.models';

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function slugifyClient(input: string, sep: '_' | '-'): string {
  return (
    input
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, sep)
      .replace(new RegExp(`^${sep}+|${sep}+$`, 'g'), '') || (sep === '_' ? 'sin_titulo' : 'sin-titulo')
  );
}

function extractWikilinksClient(md: string): string[] {
  const seen = new Set<string>();
  const re = /\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(md)) !== null) {
    const target = match[1].trim();
    if (target) seen.add(target);
  }
  return Array.from(seen);
}

function templateBody(template: string, title: string): string {
  switch (template) {
    case 'level':
      return `# ${title}\n\n## Resumen del nivel\nDescribe la fantasía y objetivo principal.\n\n## Checklist de producción\n- [ ] Blockout jugable\n- [ ] Enemigos y checkpoints\n\n> Nota: Validar ritmo en primera prueba.\n`;
    case 'character':
      return `# ${title}\n\n## Rol y personalidad\nDefine su función en la historia y el combate.\n\n## Checklist de arte\n- [ ] Silueta base\n- [ ] Sprite idle\n`;
    case 'mechanic':
      return `# ${title}\n\n## Reglas y parámetros\n- Input:\n- Ventana:\n- Feedback:\n\n- [ ] Prototipado\n`;
    case 'note':
      return `# ${title}\n\n- \n`;
    default:
      return `# ${title}\n\n`;
  }
}

function createDemoState(): {
  root: string;
  config: WorkspaceConfig;
  folders: string[];
  docs: DocFile[];
  tasks: TaskItem[];
  assets: AssetEntry[];
} {
  const now = new Date().toISOString();
  const config: WorkspaceConfig = {
    project_name: 'Forja de Cenizas',
    kanban_columns: ['Idea', 'Diseño / Arte', 'Código', 'Pulido / Test', 'Hecho'],
    milestones: ['Prototipo Jugable', 'Vertical Slice', 'Nivel 1 Completo'],
    next_task_id: 16,
    asset_dirs: ['assets', 'src', 'scenes', 'audio'],
    default_author: 'Alex M.',
  };

  const docs: DocFile[] = [
    {
      id: 'vision_general',
      rel_path: 'vision_general.md',
      folder: '',
      title: 'Visión general del juego',
      status: 'Aprobado',
      milestone: 'Prototipo Jugable',
      priority: 'Alta',
      linked_assets: ['assets/sprites/hero_idle.aseprite'],
      wikilinks: ['sistema_combate', 'nivel_01_forja', 'herrera_kora'],
      backlinks: [],
      updated_at: now,
      yaml_warning: null,
      content: `# Forja de Cenizas

Un juego de acción 2D compacto centrado en el **desvío preciso (parry)** y el calor de una forja subterránea.

## Pilares
- **Combate legible:** cada golpe enemigo se telegrafía en terracota antes del impacto. Revisa [[sistema_combate]].
- **Un solo escenario memorable:** todo el Vertical Slice transcurre en [[nivel_01_forja]].
- **Acompañamiento narrativo breve:** diálogos cortos con [[herrera_kora]].

## Checklist del Vertical Slice
- [x] Definir paleta ámbar / carbón
- [ ] Cerrar timing de parry de 140ms
- [ ] Reemplazar tileset placeholder de la forja

> Nota: Preparar una build de 5 minutos para playtest externo el viernes.
`,
    },
    {
      id: 'sistema_combate',
      rel_path: 'mecanicas/sistema_combate.md',
      folder: 'mecanicas',
      title: 'Sistema de combate y parry',
      status: 'En revisión',
      milestone: 'Vertical Slice',
      priority: 'Alta',
      linked_assets: ['src/combat_system.gd', 'audio/parry_clang.wav'],
      wikilinks: ['nivel_01_forja'],
      backlinks: [],
      updated_at: now,
      yaml_warning: null,
      content: `# Sistema de combate y parry

La mecánica central recompensa bloquear justo antes del impacto enemigo.

## Parámetros actuales
- Ventana de desvío: \`140ms\`
- Congelación de impacto (*hitstop*): \`110ms\`
- Recuperación de postura tras fallo: \`320ms\`

## Escenarios de prueba
Probar contra el gólem inicial en [[nivel_01_forja]].

- [x] Prototipar input buffer de bloqueo
- [ ] Añadir destello ámbar en impacto perfecto
- [ ] Sincronizar audio metálico \`parry_clang.wav\`

> Nota: Si el jugador pulsa dos veces rápido, penalizar la segunda ventana a 90ms.
`,
    },
    {
      id: 'nivel_01_forja',
      rel_path: 'niveles/nivel_01_forja.md',
      folder: 'niveles',
      title: 'Nivel 01 — La Forja',
      status: 'Borrador',
      milestone: 'Vertical Slice',
      priority: 'Alta',
      linked_assets: ['assets/tilesets/forge_tiles.png', 'scenes/level_01_forja.tscn'],
      wikilinks: ['sistema_combate', 'herrera_kora'],
      backlinks: [],
      updated_at: now,
      yaml_warning: null,
      content: `# Nivel 01 — La Forja

Cámara principal con tres pasarelas conectadas sobre el crisol fundido.

## Ritmo del nivel
1. Zona segura con [[herrera_kora]] y el yunque de guardado.
2. Puente estrecho con dos centinelas para enseñar [[sistema_combate]].
3. Arena del jefe menor junto al fuelle principal.

## Checklist de producción
- [x] Blockout de plataformas
- [ ] Tileset final de piedra volcánica
- [ ] Partículas de brasas ambientales
`,
    },
    {
      id: 'herrera_kora',
      rel_path: 'personajes/herrera_kora.md',
      folder: 'personajes',
      title: 'Herrera Kora',
      status: 'Borrador',
      milestone: 'Nivel 1 Completo',
      priority: 'Media',
      linked_assets: ['assets/sprites/kora_portrait.png'],
      wikilinks: ['nivel_01_forja'],
      backlinks: [],
      updated_at: now,
      yaml_warning: null,
      content: `# Herrera Kora

Mentora del protagonista en [[nivel_01_forja]]. Mejora el temple de la espada al traer esquirlas de brasa.

## Checklist de arte
- [x] Silueta y paleta
- [ ] Retrato de diálogo final
- [ ] Animación de martilleo en bucle
`,
    },
  ];

  const tasks: TaskItem[] = [
    {
      id: 'AT-12',
      rel_path: 'AT-12-ventana-parry.md',
      title: 'Implementar ventana de parry de 140ms con hitstop',
      column: 'Código',
      priority: 'Alta',
      milestone: 'Vertical Slice',
      doc_ref: 'sistema_combate',
      focus_today: true,
      done: false,
      linked_assets: ['src/combat_system.gd', 'audio/parry_clang.wav'],
      created_at: '2026-12-20T10:15:00Z',
      spec: 'Configurar el temporizador de desvío en combat_system.gd.\n\nCriterios de aceptación:\n- Ventana activa de 140ms tras pulsar botón de bloqueo.\n- Al acertar, congelar animación 110ms (hitstop).\n- Disparar destello ámbar y audio parry_clang.wav.',
      comments: [
        {
          timestamp: '2026-12-22 10:30',
          author: 'Alex M.',
          body: 'He probado 120ms y se sentía demasiado estricto. Subido a 140ms.',
        },
        {
          timestamp: '2026-12-22 12:00',
          author: 'Alex M.',
          body: 'Falta conectar el shader de destello ámbar en el impacto.',
        },
      ],
      yaml_warning: null,
    },
    {
      id: 'AT-13',
      rel_path: 'AT-13-tileset-forja.md',
      title: 'Sustituir tileset placeholder de La Forja',
      column: 'Diseño / Arte',
      priority: 'Media',
      milestone: 'Vertical Slice',
      doc_ref: 'nivel_01_forja',
      focus_today: true,
      done: false,
      linked_assets: ['assets/tilesets/forge_tiles.png'],
      created_at: '2026-12-21T09:00:00Z',
      spec: 'Crear variantes de piedra volcánica, bordes con musgo de ceniza y rejas metálicas de 16x16.',
      comments: [],
      yaml_warning: null,
    },
    {
      id: 'AT-14',
      rel_path: 'AT-14-brasas-ambientales.md',
      title: 'Partículas de brasas en el fondo del crisol',
      column: 'Idea',
      priority: 'Baja',
      milestone: 'Nivel 1 Completo',
      doc_ref: 'nivel_01_forja',
      focus_today: false,
      done: false,
      linked_assets: ['scenes/level_01_forja.tscn'],
      created_at: '2026-12-21T14:20:00Z',
      spec: 'Añadir emisor ligero ascendente con opacidad suave para dar profundidad atmosférica.',
      comments: [],
      yaml_warning: null,
    },
    {
      id: 'AT-15',
      rel_path: 'AT-15-shader-destello.md',
      title: 'Pulir feedback visual de impacto y vibración',
      column: 'Pulido / Test',
      priority: 'Alta',
      milestone: 'Vertical Slice',
      doc_ref: 'sistema_combate',
      focus_today: false,
      done: false,
      linked_assets: [],
      created_at: '2026-12-22T08:40:00Z',
      spec: 'Ajustar amplitud de camera shake para que sea contundente sin marear.',
      comments: [],
      yaml_warning: null,
    },
    {
      id: 'AT-11',
      rel_path: 'AT-11-blockout-nivel-1.md',
      title: 'Blockout inicial de las 3 cámaras del nivel 1',
      column: 'Hecho',
      priority: 'Alta',
      milestone: 'Prototipo Jugable',
      doc_ref: 'nivel_01_forja',
      focus_today: true,
      done: true,
      linked_assets: ['scenes/level_01_forja.tscn'],
      created_at: '2026-12-18T11:00:00Z',
      spec: 'Saltos, alturas y distancias entre plataformas verificados en el prototipo.',
      comments: [
        {
          timestamp: '2026-12-19 18:10',
          author: 'Alex M.',
          body: 'Validado con mando y teclado. Se siente fluido.',
        },
      ],
      yaml_warning: null,
    },
  ];

  const assets: AssetEntry[] = [
    {
      rel_path: 'assets/sprites/hero_idle.aseprite',
      name: 'hero_idle.aseprite',
      extension: 'aseprite',
      category: 'Arte / Sprite',
      status: 'Final',
      size_bytes: 28412,
      linked_docs: [],
      linked_tasks: [],
      exists: true,
    },
    {
      rel_path: 'assets/sprites/kora_portrait.png',
      name: 'kora_portrait.png',
      extension: 'png',
      category: 'Arte / Sprite',
      status: 'Placeholder',
      size_bytes: 12490,
      linked_docs: [],
      linked_tasks: [],
      exists: true,
    },
    {
      rel_path: 'assets/tilesets/forge_tiles.png',
      name: 'forge_tiles.png',
      extension: 'png',
      category: 'Arte / Sprite',
      status: 'Placeholder',
      size_bytes: 18420,
      linked_docs: [],
      linked_tasks: [],
      exists: true,
    },
    {
      rel_path: 'audio/parry_clang.wav',
      name: 'parry_clang.wav',
      extension: 'wav',
      category: 'Audio',
      status: 'Final',
      size_bytes: 94210,
      linked_docs: [],
      linked_tasks: [],
      exists: true,
    },
    {
      rel_path: 'scenes/level_01_forja.tscn',
      name: 'level_01_forja.tscn',
      extension: 'tscn',
      category: 'Escena / Mapa',
      status: 'Placeholder',
      size_bytes: 6320,
      linked_docs: [],
      linked_tasks: [],
      exists: true,
    },
    {
      rel_path: 'src/combat_system.gd',
      name: 'combat_system.gd',
      extension: 'gd',
      category: 'Script / Shader',
      status: 'Final',
      size_bytes: 4980,
      linked_docs: [],
      linked_tasks: [],
      exists: true,
    },
  ];

  return {
    root: '/demo/forja-de-cenizas',
    config,
    folders: ['mecanicas', 'niveles', 'personajes'],
    docs,
    tasks,
    assets,
  };
}

@Injectable({ providedIn: 'root' })
export class TauriIpcService {
  readonly isNative = isTauriRuntime();
  private demo = createDemoState();

  private recomputeDemoSnapshot(): WorkspaceSnapshot {
    const backlinkMap = new Map<string, { doc_id: string; doc_title: string; rel_path: string }[]>();
    for (const d of this.demo.docs) {
      d.wikilinks = extractWikilinksClient(d.content);
      for (const target of d.wikilinks) {
        const list = backlinkMap.get(target) ?? [];
        list.push({ doc_id: d.id, doc_title: d.title, rel_path: d.rel_path });
        backlinkMap.set(target, list);
      }
    }
    const docs: DocSummary[] = this.demo.docs.map((d) => {
      const uniqueBacklinks = (backlinkMap.get(d.id) ?? []).filter(
        (b, i, arr) => arr.findIndex((x) => x.doc_id === b.doc_id) === i,
      );
      d.backlinks = uniqueBacklinks;
      const { content: _c, ...summary } = d;
      return { ...summary, linked_assets: [...d.linked_assets], wikilinks: [...d.wikilinks] };
    });

    const assets = this.demo.assets.map((a) => ({
      ...a,
      linked_docs: this.demo.docs.filter((d) => d.linked_assets.includes(a.rel_path)).map((d) => d.id),
      linked_tasks: this.demo.tasks.filter((t) => t.linked_assets.includes(a.rel_path)).map((t) => t.id),
    }));
    this.demo.assets = assets;

    return {
      workspace_root: this.demo.root,
      config: {
        ...this.demo.config,
        kanban_columns: [...this.demo.config.kanban_columns],
        milestones: [...this.demo.config.milestones],
        asset_dirs: [...this.demo.config.asset_dirs],
      },
      docs,
      folders: [...this.demo.folders].sort(),
      tasks: this.demo.tasks.map((t) => ({
        ...t,
        linked_assets: [...t.linked_assets],
        comments: t.comments.map((c) => ({ ...c })),
      })),
      assets,
    };
  }

  getRecentWorkspaces(): Promise<PreferencesFile> {
    if (!this.isNative) {
      return Promise.resolve({ last_workspace: null, recent_workspaces: [this.demo.root] });
    }
    return invoke<PreferencesFile>('get_recent_workspaces');
  }

  inspectWorkspace(path: string): Promise<WorkspaceInspectResult> {
    if (!this.isNative) {
      return Promise.resolve({
        path,
        exists: true,
        has_atelyr: true,
        project_name_suggestion: 'Forja de Cenizas',
      });
    }
    return invoke<WorkspaceInspectResult>('inspect_workspace', { path });
  }

  openWorkspace(path: string, initialize = false, projectName?: string): Promise<WorkspaceSnapshot> {
    if (!this.isNative) {
      this.demo.root = path || '/demo/forja-de-cenizas';
      return Promise.resolve(this.recomputeDemoSnapshot());
    }
    return invoke<WorkspaceSnapshot>('open_workspace', {
      path,
      initialize,
      projectName: projectName ?? null,
    });
  }

  getWorkspaceSnapshot(): Promise<WorkspaceSnapshot> {
    if (!this.isNative) {
      return Promise.resolve(this.recomputeDemoSnapshot());
    }
    return invoke<WorkspaceSnapshot>('get_workspace_snapshot');
  }

  updateWorkspaceConfig(config: WorkspaceConfig): Promise<WorkspaceSnapshot> {
    if (!this.isNative) {
      this.demo.config = { ...config };
      return Promise.resolve(this.recomputeDemoSnapshot());
    }
    return invoke<WorkspaceSnapshot>('update_workspace_config', { config });
  }

  readDoc(docId: string): Promise<DocFile> {
    if (!this.isNative) {
      const found = this.demo.docs.find((d) => d.id === docId);
      if (!found) return Promise.reject(new Error(`Documento no encontrado: ${docId}`));
      this.recomputeDemoSnapshot();
      return Promise.resolve({
        ...found,
        linked_assets: [...found.linked_assets],
        wikilinks: [...found.wikilinks],
        backlinks: [...found.backlinks],
      });
    }
    return invoke<DocFile>('read_doc', { docId });
  }

  saveDoc(docPayload: SaveDocPayload): Promise<[DocFile, WorkspaceSnapshot]> {
    if (!this.isNative) {
      const found = this.demo.docs.find((d) => d.id === docPayload.id);
      if (!found) return Promise.reject(new Error(`Documento no encontrado: ${docPayload.id}`));
      found.title = docPayload.title;
      found.status = docPayload.status;
      found.milestone = docPayload.milestone;
      found.priority = docPayload.priority;
      found.linked_assets = [...docPayload.linked_assets];
      found.content = docPayload.content;
      found.updated_at = new Date().toISOString();
      found.yaml_warning = null;
      const snapshot = this.recomputeDemoSnapshot();
      return Promise.resolve([{ ...found }, snapshot]);
    }
    return invoke<[DocFile, WorkspaceSnapshot]>('save_doc', { docPayload });
  }

  createDoc(payload: CreateDocPayload): Promise<[DocFile, WorkspaceSnapshot]> {
    if (!this.isNative) {
      const baseSlug = slugifyClient(payload.title, '_');
      let id = baseSlug;
      let i = 2;
      while (this.demo.docs.some((d) => d.id === id)) {
        id = `${baseSlug}_${i++}`;
      }
      const folder = payload.folder
        .split('/')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => slugifyClient(s, '_'))
        .join('/');
      if (folder && !this.demo.folders.includes(folder)) {
        this.demo.folders.push(folder);
      }
      const doc: DocFile = {
        id,
        rel_path: folder ? `${folder}/${id}.md` : `${id}.md`,
        folder,
        title: payload.title.trim() || 'Nuevo documento',
        status: 'Borrador',
        milestone: this.demo.config.milestones[0] ?? '',
        priority: 'Media',
        linked_assets: [],
        wikilinks: [],
        backlinks: [],
        updated_at: new Date().toISOString(),
        yaml_warning: null,
        content: templateBody(payload.template, payload.title.trim() || 'Nuevo documento'),
      };
      this.demo.docs.push(doc);
      const snapshot = this.recomputeDemoSnapshot();
      return Promise.resolve([{ ...doc }, snapshot]);
    }
    return invoke<[DocFile, WorkspaceSnapshot]>('create_doc', { payload });
  }

  createDocFolder(folderPath: string): Promise<WorkspaceSnapshot> {
    if (!this.isNative) {
      const clean = folderPath
        .split('/')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => slugifyClient(s, '_'))
        .join('/');
      if (clean && !this.demo.folders.includes(clean)) {
        this.demo.folders.push(clean);
      }
      return Promise.resolve(this.recomputeDemoSnapshot());
    }
    return invoke<WorkspaceSnapshot>('create_doc_folder', { folderPath });
  }

  deleteDoc(docId: string): Promise<WorkspaceSnapshot> {
    if (!this.isNative) {
      this.demo.docs = this.demo.docs.filter((d) => d.id !== docId);
      return Promise.resolve(this.recomputeDemoSnapshot());
    }
    return invoke<WorkspaceSnapshot>('delete_doc', { docId });
  }

  createTask(payload: CreateTaskPayload): Promise<[TaskItem, WorkspaceSnapshot]> {
    if (!this.isNative) {
      const num = this.demo.config.next_task_id++;
      const id = `AT-${num}`;
      const column = payload.column || this.demo.config.kanban_columns[0] || 'Idea';
      const task: TaskItem = {
        id,
        rel_path: `${id}-${slugifyClient(payload.title, '-')}.md`,
        title: payload.title.trim() || 'Nueva tarea',
        column,
        priority: payload.priority || 'Media',
        milestone: payload.milestone || this.demo.config.milestones[0] || '',
        doc_ref: payload.doc_ref ?? null,
        focus_today: payload.focus_today ?? false,
        done: column === 'Hecho',
        linked_assets: payload.linked_assets ? [...payload.linked_assets] : [],
        created_at: new Date().toISOString(),
        spec: payload.spec ?? '',
        comments: [],
        yaml_warning: null,
      };
      this.demo.tasks.push(task);
      return Promise.resolve([{ ...task }, this.recomputeDemoSnapshot()]);
    }
    return invoke<[TaskItem, WorkspaceSnapshot]>('create_task', { payload });
  }

  updateTask(taskPayload: UpdateTaskPayload): Promise<[TaskItem, WorkspaceSnapshot]> {
    if (!this.isNative) {
      const found = this.demo.tasks.find((t) => t.id === taskPayload.id);
      if (!found) return Promise.reject(new Error(`Tarea no encontrada: ${taskPayload.id}`));
      Object.assign(found, {
        title: taskPayload.title,
        column: taskPayload.column,
        priority: taskPayload.priority,
        milestone: taskPayload.milestone,
        doc_ref: taskPayload.doc_ref,
        focus_today: taskPayload.focus_today,
        done: taskPayload.done || taskPayload.column === 'Hecho',
        linked_assets: [...taskPayload.linked_assets],
        spec: taskPayload.spec,
        comments: taskPayload.comments.map((c) => ({ ...c })),
        yaml_warning: null,
      });
      return Promise.resolve([{ ...found }, this.recomputeDemoSnapshot()]);
    }
    return invoke<[TaskItem, WorkspaceSnapshot]>('update_task', { taskPayload });
  }

  moveTaskColumn(taskId: string, column: string): Promise<WorkspaceSnapshot> {
    if (!this.isNative) {
      const found = this.demo.tasks.find((t) => t.id === taskId);
      if (found) {
        found.column = column;
        found.done = column === 'Hecho';
      }
      return Promise.resolve(this.recomputeDemoSnapshot());
    }
    return invoke<WorkspaceSnapshot>('move_task_column', { taskId, column });
  }

  deleteTask(taskId: string): Promise<WorkspaceSnapshot> {
    if (!this.isNative) {
      this.demo.tasks = this.demo.tasks.filter((t) => t.id !== taskId);
      return Promise.resolve(this.recomputeDemoSnapshot());
    }
    return invoke<WorkspaceSnapshot>('delete_task', { taskId });
  }

  scanProjectAssets(): Promise<AssetEntry[]> {
    if (!this.isNative) {
      return Promise.resolve(this.recomputeDemoSnapshot().assets);
    }
    return invoke<AssetEntry[]>('scan_project_assets');
  }

  toggleAssetStatus(relPath: string, status: AssetStatus): Promise<WorkspaceSnapshot> {
    if (!this.isNative) {
      const found = this.demo.assets.find((a) => a.rel_path === relPath);
      if (found) found.status = status;
      return Promise.resolve(this.recomputeDemoSnapshot());
    }
    return invoke<WorkspaceSnapshot>('toggle_asset_status', { relPath, status });
  }

  registerProjectAsset(absPath: string): Promise<[string, WorkspaceSnapshot]> {
    if (!this.isNative) {
      return Promise.resolve([absPath, this.recomputeDemoSnapshot()]);
    }
    return invoke<[string, WorkspaceSnapshot]>('register_project_asset', { absPath });
  }

  openProjectFile(relPath: string): Promise<void> {
    if (!this.isNative) {
      return Promise.resolve();
    }
    return invoke<void>('open_project_file', { relPath });
  }

  revealProjectFile(relPath: string): Promise<void> {
    if (!this.isNative) {
      return Promise.resolve();
    }
    return invoke<void>('reveal_project_file', { relPath });
  }

  async pickWorkspaceDirectory(): Promise<string | null> {
    if (!this.isNative) return '/demo/forja-de-cenizas';
    const selected = await openDialog({
      directory: true,
      multiple: false,
      title: 'Seleccionar carpeta del proyecto de juego',
    });
    return typeof selected === 'string' ? selected : null;
  }

  async pickProjectFile(defaultPath?: string): Promise<string | null> {
    if (!this.isNative) return null;
    const selected = await openDialog({
      directory: false,
      multiple: false,
      defaultPath,
      title: 'Vincular archivo del proyecto',
    });
    return typeof selected === 'string' ? selected : null;
  }

  async listenFsChanged(handler: (event: FsChangedEvent) => void): Promise<UnlistenFn | null> {
    if (!this.isNative) return null;
    return listen<FsChangedEvent>('atelyr://fs-changed', (ev) => handler(ev.payload));
  }

  async minimizeWindow(): Promise<void> {
    if (!this.isNative) return;
    await getCurrentWindow().minimize();
  }

  async toggleMaximizeWindow(): Promise<void> {
    if (!this.isNative) return;
    await getCurrentWindow().toggleMaximize();
  }

  async closeWindow(): Promise<void> {
    if (!this.isNative) return;
    await getCurrentWindow().close();
  }
}
