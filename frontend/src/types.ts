export type ProjectStatus = 'draft' | 'active' | 'completed';
export type SceneStatus = 'pending' | 'in_progress' | 'completed';
export type ReadinessStatus = 'not_ready' | 'preparing' | 'ready' | 'issue';
export type ChecklistStatus = 'pending' | 'in_progress' | 'completed' | 'issue';
export type PropCheckoutStatus =
  | 'checked_out'
  | 'partial_returned'
  | 'returned'
  | 'damaged_or_lost';
export type StaffRole =
  | 'chief_controller'
  | 'instructor'
  | 'logistics'
  | 'participant'
  | 'observer';

export type WorkspaceTab = 'command' | 'field' | 'setup' | 'props' | 'report';

export interface ProjectListItem {
  id: number;
  name: string;
  start_time: string;
  end_time: string;
  location: string;
  director: string;
  status: ProjectStatus;
  requires_access_code: boolean;
  description: string;
  created_at: string;
  scene_count: number;
  unit_count: number;
  checklist_total: number;
  checklist_completed: number;
  issue_count: number;
  props_outstanding: number;
}

export interface ProjectDetail {
  id: number;
  name: string;
  start_time: string;
  end_time: string;
  location: string;
  director: string;
  status: ProjectStatus;
  access_code: string;
  visitor_access_code?: string;
  requires_access_code: boolean;
  description: string;
  created_at: string;
  updated_at: string;
}

export type UnitGroupType = 'white' | 'red' | 'blue';

export interface ParticipatingUnit {
  id: number;
  project_id: number;
  name: string;
  code: string;
  group_type?: UnitGroupType;
  is_control_group?: boolean;
  contact_name: string;
  controller_ids?: number[];
  color_tag: string;
  notes: string;
  sort_order: number;
}

export function isControlGroupUnit(
  u: Pick<ParticipatingUnit, 'group_type' | 'name' | 'is_control_group'>
): boolean {
  if ((u.group_type || 'blue') !== 'white') return false;
  if (typeof u.is_control_group === 'boolean') return u.is_control_group;
  return u.name.includes('場控');
}

export interface StaffMember {
  id: number;
  project_id: number;
  unit_id: number | null;
  name: string;
  role: StaffRole;
  phone: string;
  radio_channel: string;
  notes: string;
}

export interface ReadinessRecord {
  id: number;
  scene_id: number;
  unit_id: number;
  status: ReadinessStatus;
  note: string;
  updated_by: string;
  updated_at: string | null;
}

export interface ChecklistItem {
  id: number;
  scene_id: number;
  unit_id: number | null;
  sort_order: number;
  title: string;
  is_critical: boolean;
  status: ChecklistStatus;
  note: string;
  checked_by: string;
  checked_at: string | null;
  version: number;
}

export interface SceneItem {
  id: number;
  project_id: number;
  sort_order: number;
  title: string;
  planned_start: string;
  planned_end: string;
  actual_start: string | null;
  actual_end: string | null;
  status: SceneStatus;
  participating_unit_ids?: number[];
  description: string;
  readiness_records: ReadinessRecord[];
  checklist_items: ChecklistItem[];
}

export interface PropCheckout {
  id: number;
  prop_item_id: number;
  unit_id: number | null;
  borrower_name: string;
  quantity_out: number;
  checked_out_at: string;
  quantity_returned: number;
  returned_at: string | null;
  status: PropCheckoutStatus;
  condition_note: string;
  verified_by: string;
}

export interface PropItem {
  id: number;
  project_id: number;
  name: string;
  category: string;
  total_quantity: number;
  storage_location: string;
  notes: string;
  checked_out_quantity: number;
  returned_quantity: number;
  outstanding_quantity: number;
  available_quantity: number;
  checkouts: PropCheckout[];
}

export interface ActivityLog {
  id: number;
  project_id: number;
  actor_name: string;
  actor_role: string;
  action_type: string;
  target_summary: string;
  detail_json: string;
  created_at: string;
}

export interface OnlineParticipant {
  connection_id: string;
  actor_name: string;
  actor_role: string;
  unit_id: number | null;
  unit_name: string;
  current_view: string;
  connected_at: string;
}

export interface ProjectSummaryMetrics {
  scene_total: number;
  scene_completed: number;
  active_scene_id: number | null;
  active_scene_title: string;
  checklist_total: number;
  checklist_completed: number;
  checklist_in_progress: number;
  checklist_issues: number;
  readiness_issues: number;
  total_issues: number;
  completion_rate: number;
  props_total_units: number;
  props_outstanding_units: number;
  props_damaged_records: number;
}

export interface ProjectSnapshot {
  project: ProjectDetail;
  units: ParticipatingUnit[];
  staff: StaffMember[];
  scenes: SceneItem[];
  props: PropItem[];
  activities: ActivityLog[];
  online_participants: OnlineParticipant[];
  metrics: ProjectSummaryMetrics;
}

export interface ActorIdentity {
  actor_name: string;
  actor_role: StaffRole;
  unit_id: number | null;
  verified?: boolean;
  read_only?: boolean;
}

export const ROLE_LABELS: Record<StaffRole, string> = {
  chief_controller: '總場控',
  instructor: '場控教官',
  logistics: '後勤道具組',
  participant: '參演人員',
  observer: '觀摩／長官',
};

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  draft: '籌備中',
  active: '演習進行中',
  completed: '已結束',
};

export const SCENE_STATUS_LABELS: Record<SceneStatus, string> = {
  pending: '待命',
  in_progress: '進行中',
  completed: '已完成',
};

export const READINESS_LABELS: Record<ReadinessStatus, string> = {
  not_ready: '未就緒',
  preparing: '準備中',
  ready: '已就緒',
  issue: '異常狀況',
};

export const CHECKLIST_LABELS: Record<ChecklistStatus, string> = {
  pending: '未完成',
  in_progress: '進行中',
  completed: '已完成',
  issue: '異常',
};

export const PROP_CHECKOUT_LABELS: Record<PropCheckoutStatus, string> = {
  checked_out: '已借出未還',
  partial_returned: '部分歸還',
  returned: '已繳回清點',
  damaged_or_lost: '損壞／遺失',
};

export const UNIT_GROUP_LABELS: Record<UnitGroupType, string> = {
  white: 'White（場控組・常駐）',
  red: 'Red（紅軍／狀況組）',
  blue: 'Blue（藍軍／參演組）',
};

export const UNIT_GROUP_SHORT: Record<UnitGroupType, string> = {
  white: 'White 常駐',
  red: 'Red',
  blue: 'Blue',
};

export const UNIT_COLOR_PRESETS = [
  '#1e3a8a',
  '#b91c1c',
  '#0f766e',
  '#b45309',
  '#1d4ed8',
  '#15803d',
  '#475569',
  '#9a3412',
];

export function formatClockTime(iso: string | null | undefined): string {
  if (!iso) return '--:--';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString('zh-TW', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function formatShortDateTime(val: string | null | undefined): string {
  if (!val) return '未設定';
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(val)) {
    return val.replace('T', ' ');
  }
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return val;
  return d.toLocaleString('zh-TW', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function formatPlannedRange(start: string, end: string): string {
  const clean = (s: string) => {
    if (!s) return '';
    const idx = s.indexOf('T');
    return idx >= 0 ? s.slice(idx + 1, idx + 6) : s;
  };
  const a = clean(start);
  const b = clean(end);
  if (a && b) return `${a} – ${b}`;
  if (a) return `${a} 起`;
  return '未排定時間';
}
