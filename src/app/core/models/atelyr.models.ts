export type AppView = 'docs' | 'kanban' | 'focus' | 'assets';
export type DocViewMode = 'read' | 'edit' | 'split';
export type AssetStatus = 'Placeholder' | 'Final';
export type SaveState = 'idle' | 'saving' | 'saved' | 'error';
export type DocTemplate = 'blank' | 'level' | 'character' | 'mechanic' | 'note';

export interface WorkspaceConfig {
  project_name: string;
  kanban_columns: string[];
  milestones: string[];
  next_task_id: number;
  asset_dirs: string[];
  default_author: string;
}

export interface BacklinkRef {
  doc_id: string;
  doc_title: string;
  rel_path: string;
}

export interface DocSummary {
  id: string;
  rel_path: string;
  folder: string;
  title: string;
  status: string;
  milestone: string;
  priority: string;
  linked_assets: string[];
  wikilinks: string[];
  backlinks: BacklinkRef[];
  updated_at: string;
  yaml_warning: string | null;
}

export interface DocFile extends DocSummary {
  content: string;
}

export interface TaskComment {
  timestamp: string;
  author: string;
  body: string;
}

export interface TaskItem {
  id: string;
  rel_path: string;
  title: string;
  column: string;
  priority: string;
  milestone: string;
  doc_ref: string | null;
  focus_today: boolean;
  done: boolean;
  linked_assets: string[];
  created_at: string;
  spec: string;
  comments: TaskComment[];
  yaml_warning: string | null;
}

export interface AssetEntry {
  rel_path: string;
  name: string;
  extension: string;
  category: string;
  status: AssetStatus;
  size_bytes: number;
  linked_docs: string[];
  linked_tasks: string[];
  exists: boolean;
}

export interface WorkspaceInspectResult {
  path: string;
  exists: boolean;
  has_atelyr: boolean;
  project_name_suggestion: string;
}

export interface WorkspaceSnapshot {
  workspace_root: string;
  config: WorkspaceConfig;
  docs: DocSummary[];
  folders: string[];
  tasks: TaskItem[];
  assets: AssetEntry[];
}

export interface PreferencesFile {
  last_workspace: string | null;
  recent_workspaces: string[];
}

export interface FsChangedEvent {
  kind: 'doc' | 'task' | 'config' | 'assets';
  id: string | null;
  rel_path: string;
}

export interface SaveDocPayload {
  id: string;
  title: string;
  status: string;
  milestone: string;
  priority: string;
  linked_assets: string[];
  content: string;
}

export interface CreateDocPayload {
  folder: string;
  title: string;
  template: DocTemplate;
}

export interface CreateTaskPayload {
  title: string;
  column?: string;
  priority?: string;
  milestone?: string;
  doc_ref?: string | null;
  focus_today?: boolean;
  spec?: string;
  linked_assets?: string[];
}

export interface UpdateTaskPayload {
  id: string;
  title: string;
  column: string;
  priority: string;
  milestone: string;
  doc_ref: string | null;
  focus_today: boolean;
  done: boolean;
  linked_assets: string[];
  spec: string;
  comments: TaskComment[];
}

export interface ToastMessage {
  id: number;
  tone: 'info' | 'success' | 'warning' | 'error';
  text: string;
}

export interface DocFolderNode {
  name: string;
  path: string;
  folders: DocFolderNode[];
  docs: DocSummary[];
}

export const DOC_STATUSES = ['Borrador', 'En revisión', 'Aprobado', 'Obsoleto'] as const;
export const PRIORITIES = ['Alta', 'Media', 'Baja'] as const;

export const DOC_TEMPLATES: { id: DocTemplate; label: string; description: string }[] = [
  { id: 'blank', label: 'En blanco', description: 'Solo encabezado inicial' },
  { id: 'level', label: 'Nivel', description: 'Resumen, ritmo y checklist de producción' },
  { id: 'character', label: 'Personaje', description: 'Rol, habilidades y checklist de arte' },
  { id: 'mechanic', label: 'Mecánica', description: 'Reglas, parámetros y criterios de prueba' },
  { id: 'note', label: 'Nota libre', description: 'Apuntes rápidos e ideas' },
];
