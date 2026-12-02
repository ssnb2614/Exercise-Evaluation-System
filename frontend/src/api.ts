import type {
  ActorIdentity,
  ChecklistItem,
  ChecklistStatus,
  ParticipatingUnit,
  ProjectDetail,
  ProjectListItem,
  ProjectSnapshot,
  ProjectStatus,
  PropCheckoutStatus,
  PropItem,
  ReadinessRecord,
  ReadinessStatus,
  SceneItem,
  SceneStatus,
  StaffMember,
  StaffRole,
} from './types';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
    ...options,
  });
  if (!res.ok) {
    let message = `操作失敗（錯誤代碼 ${res.status}）`;
    try {
      const data = await res.json();
      if (typeof data?.detail === 'string') {
        message = data.detail;
      }
    } catch {
      // ignore non-JSON body
    }
    throw new Error(message);
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return res.json() as Promise<T>;
}

export const api = {
  // Projects
  listProjects: () => request<ProjectListItem[]>('/api/projects'),
  createProject: (body: {
    name: string;
    start_time: string;
    end_time: string;
    location: string;
    director: string;
    status?: ProjectStatus;
    access_code?: string;
    description?: string;
  }) => request<ProjectDetail>('/api/projects', { method: 'POST', body: JSON.stringify(body) }),
  getProjectSnapshot: (projectId: number) =>
    request<ProjectSnapshot>(`/api/projects/${projectId}`),
  verifyAccessCode: (projectId: number, accessCode: string) =>
    request<{ verified: boolean }>(`/api/projects/${projectId}/verify-code`, {
      method: 'POST',
      body: JSON.stringify({ access_code: accessCode }),
    }),
  updateProject: (
    projectId: number,
    body: Partial<{
      name: string;
      start_time: string;
      end_time: string;
      location: string;
      director: string;
      status: ProjectStatus;
      access_code: string;
      description: string;
    }>,
    actor?: ActorIdentity
  ) =>
    request<ProjectDetail>(`/api/projects/${projectId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        ...body,
        actor_name: actor?.actor_name || '總場控',
        actor_role: actor?.actor_role || 'chief_controller',
      }),
    }),
  deleteProject: (projectId: number) =>
    request<void>(`/api/projects/${projectId}`, { method: 'DELETE' }),
  cloneProject: (
    projectId: number,
    body: { name: string; start_time?: string; end_time?: string; director?: string }
  ) =>
    request<ProjectDetail>(`/api/projects/${projectId}/clone`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  // Units
  createUnit: (
    projectId: number,
    body: { name: string; code: string; contact_name: string; color_tag: string; notes: string },
    actor?: ActorIdentity
  ) =>
    request<ParticipatingUnit>(`/api/projects/${projectId}/units`, {
      method: 'POST',
      body: JSON.stringify({
        ...body,
        actor_name: actor?.actor_name || '總場控',
        actor_role: actor?.actor_role || 'chief_controller',
      }),
    }),
  updateUnit: (
    unitId: number,
    body: Partial<{ name: string; code: string; contact_name: string; color_tag: string; notes: string }>,
    actor?: ActorIdentity
  ) =>
    request<ParticipatingUnit>(`/api/units/${unitId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        ...body,
        actor_name: actor?.actor_name || '總場控',
        actor_role: actor?.actor_role || 'chief_controller',
      }),
    }),
  deleteUnit: (unitId: number) => request<void>(`/api/units/${unitId}`, { method: 'DELETE' }),

  // Staff
  createStaff: (
    projectId: number,
    body: {
      unit_id: number | null;
      name: string;
      role: StaffRole;
      phone: string;
      radio_channel: string;
      notes: string;
    },
    actor?: ActorIdentity
  ) =>
    request<StaffMember>(`/api/projects/${projectId}/staff`, {
      method: 'POST',
      body: JSON.stringify({
        ...body,
        actor_name: actor?.actor_name || '總場控',
        actor_role: actor?.actor_role || 'chief_controller',
      }),
    }),
  updateStaff: (
    staffId: number,
    body: Partial<{
      unit_id: number | null;
      name: string;
      role: StaffRole;
      phone: string;
      radio_channel: string;
      notes: string;
    }>,
    actor?: ActorIdentity
  ) =>
    request<StaffMember>(`/api/staff/${staffId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        ...body,
        actor_name: actor?.actor_name || '總場控',
        actor_role: actor?.actor_role || 'chief_controller',
      }),
    }),
  deleteStaff: (staffId: number) => request<void>(`/api/staff/${staffId}`, { method: 'DELETE' }),

  // Scenes
  createScene: (
    projectId: number,
    body: {
      title: string;
      planned_start: string;
      planned_end: string;
      description: string;
      sort_order?: number;
    },
    actor?: ActorIdentity
  ) =>
    request<SceneItem>(`/api/projects/${projectId}/scenes`, {
      method: 'POST',
      body: JSON.stringify({
        ...body,
        actor_name: actor?.actor_name || '總場控',
        actor_role: actor?.actor_role || 'chief_controller',
      }),
    }),
  updateScene: (
    sceneId: number,
    body: Partial<{
      title: string;
      planned_start: string;
      planned_end: string;
      description: string;
      sort_order: number;
    }>,
    actor?: ActorIdentity
  ) =>
    request<SceneItem>(`/api/scenes/${sceneId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        ...body,
        actor_name: actor?.actor_name || '總場控',
        actor_role: actor?.actor_role || 'chief_controller',
      }),
    }),
  changeSceneStatus: (sceneId: number, status: SceneStatus, actor?: ActorIdentity) =>
    request<SceneItem>(`/api/scenes/${sceneId}/status`, {
      method: 'POST',
      body: JSON.stringify({
        status,
        actor_name: actor?.actor_name || '總場控',
        actor_role: actor?.actor_role || 'chief_controller',
      }),
    }),
  deleteScene: (sceneId: number) => request<void>(`/api/scenes/${sceneId}`, { method: 'DELETE' }),

  // Readiness
  updateReadiness: (
    sceneId: number,
    unitId: number,
    body: { status: ReadinessStatus; note?: string },
    actor?: ActorIdentity
  ) =>
    request<ReadinessRecord>(`/api/scenes/${sceneId}/readiness/${unitId}`, {
      method: 'PUT',
      body: JSON.stringify({
        ...body,
        actor_name: actor?.actor_name || '場控教官',
        actor_role: actor?.actor_role || 'instructor',
      }),
    }),

  // Checklists
  createChecklistItem: (
    sceneId: number,
    body: { unit_id: number | null; title: string; is_critical: boolean; note?: string },
    actor?: ActorIdentity
  ) =>
    request<ChecklistItem>(`/api/scenes/${sceneId}/checklists`, {
      method: 'POST',
      body: JSON.stringify({
        ...body,
        actor_name: actor?.actor_name || '總場控',
        actor_role: actor?.actor_role || 'chief_controller',
      }),
    }),
  batchCreateChecklistItems: (
    sceneId: number,
    body: { unit_id: number | null; titles: string[]; is_critical: boolean },
    actor?: ActorIdentity
  ) =>
    request<ChecklistItem[]>(`/api/scenes/${sceneId}/checklists/batch`, {
      method: 'POST',
      body: JSON.stringify({
        ...body,
        actor_name: actor?.actor_name || '總場控',
        actor_role: actor?.actor_role || 'chief_controller',
      }),
    }),
  updateChecklistItem: (
    itemId: number,
    body: Partial<{
      unit_id: number | null;
      title: string;
      is_critical: boolean;
      status: ChecklistStatus;
      note: string;
      sort_order: number;
    }>,
    actor?: ActorIdentity
  ) =>
    request<ChecklistItem>(`/api/checklists/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        ...body,
        actor_name: actor?.actor_name || '場控教官',
        actor_role: actor?.actor_role || 'instructor',
      }),
    }),
  deleteChecklistItem: (itemId: number) =>
    request<void>(`/api/checklists/${itemId}`, { method: 'DELETE' }),

  // Props
  createProp: (
    projectId: number,
    body: {
      name: string;
      category: string;
      total_quantity: number;
      storage_location: string;
      notes: string;
    },
    actor?: ActorIdentity
  ) =>
    request<PropItem>(`/api/projects/${projectId}/props`, {
      method: 'POST',
      body: JSON.stringify({
        ...body,
        actor_name: actor?.actor_name || '後勤道具組',
        actor_role: actor?.actor_role || 'logistics',
      }),
    }),
  updateProp: (
    propId: number,
    body: Partial<{
      name: string;
      category: string;
      total_quantity: number;
      storage_location: string;
      notes: string;
    }>,
    actor?: ActorIdentity
  ) =>
    request<PropItem>(`/api/props/${propId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        ...body,
        actor_name: actor?.actor_name || '後勤道具組',
        actor_role: actor?.actor_role || 'logistics',
      }),
    }),
  deleteProp: (propId: number) => request<void>(`/api/props/${propId}`, { method: 'DELETE' }),
  checkoutProp: (
    propId: number,
    body: { unit_id: number | null; borrower_name: string; quantity_out: number; condition_note: string },
    actor?: ActorIdentity
  ) =>
    request<PropItem>(`/api/props/${propId}/checkouts`, {
      method: 'POST',
      body: JSON.stringify({
        ...body,
        actor_name: actor?.actor_name || '後勤道具組',
        actor_role: actor?.actor_role || 'logistics',
      }),
    }),
  returnProp: (
    checkoutId: number,
    body: { quantity_returned: number; status?: PropCheckoutStatus; condition_note: string },
    actor?: ActorIdentity
  ) =>
    request<PropItem>(`/api/checkouts/${checkoutId}/return`, {
      method: 'PATCH',
      body: JSON.stringify({
        ...body,
        actor_name: actor?.actor_name || '後勤道具組',
        actor_role: actor?.actor_role || 'logistics',
      }),
    }),
  deleteCheckout: (checkoutId: number) =>
    request<PropItem>(`/api/checkouts/${checkoutId}`, { method: 'DELETE' }),
};

export function buildWebSocketUrl(
  projectId: number,
  params: {
    actor_name: string;
    actor_role: string;
    unit_id: number | null;
    unit_name: string;
    view: string;
  }
): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const query = new URLSearchParams({
    actor_name: params.actor_name,
    actor_role: params.actor_role,
    unit_name: params.unit_name,
    view: params.view,
  });
  if (params.unit_id !== null) {
    query.set('unit_id', String(params.unit_id));
  }
  return `${protocol}//${window.location.host}/ws/projects/${projectId}?${query.toString()}`;
}
