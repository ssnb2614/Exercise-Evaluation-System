import { getSavedFirebaseConfig } from './firebaseConfig';
import { firebaseApi } from './services/firebaseBackend';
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

let activeProjectIdContext = 0;

export function setActiveProjectIdContext(projectId: number) {
  activeProjectIdContext = projectId;
}

export function isFirebaseMode(): boolean {
  return getSavedFirebaseConfig() !== null;
}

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
  listProjects: () =>
    isFirebaseMode()
      ? firebaseApi.listProjects()
      : request<ProjectListItem[]>('/api/projects'),

  createProject: (body: {
    name: string;
    start_time: string;
    end_time: string;
    location: string;
    director: string;
    status?: ProjectStatus;
    access_code?: string;
    visitor_access_code?: string;
    description?: string;
  }) =>
    isFirebaseMode()
      ? firebaseApi.createProject(body)
      : request<ProjectDetail>('/api/projects', { method: 'POST', body: JSON.stringify(body) }),

  getProjectSnapshot: (projectId: number) =>
    request<ProjectSnapshot>(`/api/projects/${projectId}`),

  verifyAccessCode: (projectId: number, accessCode: string) =>
    isFirebaseMode()
      ? firebaseApi.verifyAccessCode(projectId, accessCode)
      : request<{ verified: boolean; access_mode?: 'editor' | 'visitor' }>(
          `/api/projects/${projectId}/verify-code`,
          {
            method: 'POST',
            body: JSON.stringify({ access_code: accessCode }),
          }
        ),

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
      visitor_access_code: string;
      description: string;
    }>,
    actor?: ActorIdentity
  ) =>
    isFirebaseMode()
      ? firebaseApi.updateProject(projectId, body, actor).then(() => ({} as ProjectDetail))
      : request<ProjectDetail>(`/api/projects/${projectId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            ...body,
            actor_name: actor?.actor_name || '總場控',
            actor_role: actor?.actor_role || 'chief_controller',
          }),
        }),

  deleteProject: (projectId: number) =>
    isFirebaseMode()
      ? firebaseApi.deleteProject(projectId)
      : request<void>(`/api/projects/${projectId}`, { method: 'DELETE' }),

  cloneProject: (
    projectId: number,
    body: { name: string; start_time?: string; end_time?: string; director?: string }
  ) =>
    isFirebaseMode()
      ? firebaseApi.cloneProject(projectId, body)
      : request<ProjectDetail>(`/api/projects/${projectId}/clone`, {
          method: 'POST',
          body: JSON.stringify(body),
        }),

  // Units
  createUnit: (
    projectId: number,
    body: {
      name: string;
      code: string;
      group_type?: 'white' | 'red' | 'blue';
      is_control_group?: boolean;
      contact_name: string;
      controller_ids?: number[];
      color_tag: string;
      notes: string;
    },
    actor?: ActorIdentity
  ) =>
    isFirebaseMode()
      ? firebaseApi.createUnit(projectId, body, actor).then(() => ({} as ParticipatingUnit))
      : request<ParticipatingUnit>(`/api/projects/${projectId}/units`, {
          method: 'POST',
          body: JSON.stringify({
            ...body,
            actor_name: actor?.actor_name || '總場控',
            actor_role: actor?.actor_role || 'chief_controller',
          }),
        }),

  updateUnit: (
    unitId: number,
    body: Partial<{
      name: string;
      code: string;
      group_type: 'white' | 'red' | 'blue';
      is_control_group: boolean;
      contact_name: string;
      controller_ids: number[];
      color_tag: string;
      notes: string;
    }>,
    actor?: ActorIdentity
  ) =>
    isFirebaseMode()
      ? firebaseApi
          .updateUnit(activeProjectIdContext, unitId, body, actor)
          .then(() => ({} as ParticipatingUnit))
      : request<ParticipatingUnit>(`/api/units/${unitId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            ...body,
            actor_name: actor?.actor_name || '總場控',
            actor_role: actor?.actor_role || 'chief_controller',
          }),
        }),

  batchUpdateUnits: async (
    projectId: number,
    items: Array<{
      id: number;
      name: string;
      code: string;
      group_type: 'white' | 'red' | 'blue';
      is_control_group: boolean;
      contact_name: string;
      controller_ids: number[];
      color_tag: string;
      notes: string;
    }>,
    actor?: ActorIdentity
  ) => {
    if (isFirebaseMode()) {
      await firebaseApi.batchUpdateUnits(projectId, items, actor);
      return;
    }
    await Promise.all(
      items.map((item) =>
        request<ParticipatingUnit>(`/api/units/${item.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: item.name,
            code: item.code,
            group_type: item.group_type,
            is_control_group: item.is_control_group,
            contact_name: item.contact_name,
            controller_ids: item.controller_ids,
            color_tag: item.color_tag,
            notes: item.notes,
            actor_name: actor?.actor_name || '總場控',
            actor_role: actor?.actor_role || 'chief_controller',
          }),
        })
      )
    );
  },

  reorderUnits: async (projectId: number, orderedIds: number[], actor?: ActorIdentity) => {
    if (isFirebaseMode()) {
      await firebaseApi.reorderUnits(projectId, orderedIds);
      return;
    }
    await Promise.all(
      orderedIds.map((id, idx) =>
        request<ParticipatingUnit>(`/api/units/${id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            sort_order: idx + 1,
            actor_name: actor?.actor_name || '總場控',
            actor_role: actor?.actor_role || 'chief_controller',
          }),
        })
      )
    );
  },

  deleteUnit: (unitId: number) =>
    isFirebaseMode()
      ? firebaseApi.deleteUnit(activeProjectIdContext, unitId)
      : request<void>(`/api/units/${unitId}`, { method: 'DELETE' }),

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
    isFirebaseMode()
      ? firebaseApi.createStaff(projectId, body, actor).then(() => ({} as StaffMember))
      : request<StaffMember>(`/api/projects/${projectId}/staff`, {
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
    isFirebaseMode()
      ? firebaseApi
          .updateStaff(activeProjectIdContext, staffId, body, actor)
          .then(() => ({} as StaffMember))
      : request<StaffMember>(`/api/staff/${staffId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            ...body,
            actor_name: actor?.actor_name || '總場控',
            actor_role: actor?.actor_role || 'chief_controller',
          }),
        }),

  batchUpdateStaff: async (
    projectId: number,
    items: Array<{
      id: number;
      name: string;
      role: StaffRole;
      unit_id: number | null;
      phone: string;
      radio_channel: string;
      notes: string;
    }>,
    actor?: ActorIdentity
  ) => {
    if (isFirebaseMode()) {
      await firebaseApi.batchUpdateStaff(projectId, items, actor);
      return;
    }
    await Promise.all(
      items.map((item) =>
        request<StaffMember>(`/api/staff/${item.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: item.name,
            role: item.role,
            unit_id: item.unit_id,
            phone: item.phone,
            radio_channel: item.radio_channel,
            notes: item.notes,
            actor_name: actor?.actor_name || '總場控',
            actor_role: actor?.actor_role || 'chief_controller',
          }),
        })
      )
    );
  },

  deleteStaff: (staffId: number) =>
    isFirebaseMode()
      ? firebaseApi.deleteStaff(activeProjectIdContext, staffId)
      : request<void>(`/api/staff/${staffId}`, { method: 'DELETE' }),

  // Scenes
  createScene: (
    projectId: number,
    body: {
      title: string;
      planned_start: string;
      planned_end: string;
      participating_unit_ids?: number[];
      description: string;
      sort_order?: number;
    },
    actor?: ActorIdentity
  ) =>
    isFirebaseMode()
      ? firebaseApi.createScene(projectId, body, actor).then((r) => r as SceneItem)
      : request<SceneItem>(`/api/projects/${projectId}/scenes`, {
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
      participating_unit_ids: number[];
      description: string;
      sort_order: number;
    }>,
    actor?: ActorIdentity
  ) =>
    isFirebaseMode()
      ? firebaseApi
          .updateScene(activeProjectIdContext, sceneId, body, actor)
          .then(() => ({} as SceneItem))
      : request<SceneItem>(`/api/scenes/${sceneId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            ...body,
            actor_name: actor?.actor_name || '總場控',
            actor_role: actor?.actor_role || 'chief_controller',
          }),
        }),

  batchUpdateScenes: async (
    projectId: number,
    items: Array<{
      id: number;
      sort_order: number;
      title: string;
      planned_start: string;
      planned_end: string;
      participating_unit_ids: number[];
      description: string;
    }>,
    actor?: ActorIdentity
  ) => {
    if (isFirebaseMode()) {
      await firebaseApi.batchUpdateScenes(projectId, items, actor);
      return;
    }
    await Promise.all(
      items.map((item) =>
        request<SceneItem>(`/api/scenes/${item.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            sort_order: item.sort_order,
            title: item.title,
            planned_start: item.planned_start,
            planned_end: item.planned_end,
            participating_unit_ids: item.participating_unit_ids,
            description: item.description,
            actor_name: actor?.actor_name || '總場控',
            actor_role: actor?.actor_role || 'chief_controller',
          }),
        })
      )
    );
  },

  reorderScenes: async (projectId: number, orderedIds: number[], actor?: ActorIdentity) => {
    if (isFirebaseMode()) {
      await firebaseApi.reorderScenes(projectId, orderedIds);
      return;
    }
    await Promise.all(
      orderedIds.map((id, idx) =>
        request<SceneItem>(`/api/scenes/${id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            sort_order: idx + 1,
            actor_name: actor?.actor_name || '總場控',
            actor_role: actor?.actor_role || 'chief_controller',
          }),
        })
      )
    );
  },

  changeSceneStatus: (sceneId: number, status: SceneStatus, actor?: ActorIdentity) =>
    isFirebaseMode()
      ? firebaseApi
          .changeSceneStatus(activeProjectIdContext, sceneId, status, actor)
          .then(() => ({} as SceneItem))
      : request<SceneItem>(`/api/scenes/${sceneId}/status`, {
          method: 'POST',
          body: JSON.stringify({
            status,
            actor_name: actor?.actor_name || '總場控',
            actor_role: actor?.actor_role || 'chief_controller',
          }),
        }),

  deleteScene: (sceneId: number) =>
    isFirebaseMode()
      ? firebaseApi.deleteScene(activeProjectIdContext, sceneId)
      : request<void>(`/api/scenes/${sceneId}`, { method: 'DELETE' }),

  // Readiness
  updateReadiness: (
    sceneId: number,
    unitId: number,
    body: { status: ReadinessStatus; note?: string },
    actor?: ActorIdentity
  ) =>
    isFirebaseMode()
      ? firebaseApi
          .updateReadiness(activeProjectIdContext, sceneId, unitId, body, actor)
          .then(() => ({} as ReadinessRecord))
      : request<ReadinessRecord>(`/api/scenes/${sceneId}/readiness/${unitId}`, {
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
    isFirebaseMode()
      ? firebaseApi
          .createChecklistItem(activeProjectIdContext, sceneId, body, actor)
          .then(() => ({} as ChecklistItem))
      : request<ChecklistItem>(`/api/scenes/${sceneId}/checklists`, {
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
    isFirebaseMode()
      ? firebaseApi
          .batchCreateChecklistItems(activeProjectIdContext, sceneId, body, actor)
          .then(() => [] as ChecklistItem[])
      : request<ChecklistItem[]>(`/api/scenes/${sceneId}/checklists/batch`, {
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
    isFirebaseMode()
      ? firebaseApi
          .updateChecklistItem(activeProjectIdContext, itemId, body, actor)
          .then(() => ({} as ChecklistItem))
      : request<ChecklistItem>(`/api/checklists/${itemId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            ...body,
            actor_name: actor?.actor_name || '場控教官',
            actor_role: actor?.actor_role || 'instructor',
          }),
        }),

  deleteChecklistItem: (itemId: number) =>
    isFirebaseMode()
      ? firebaseApi.deleteChecklistItem(activeProjectIdContext, itemId)
      : request<void>(`/api/checklists/${itemId}`, { method: 'DELETE' }),

  batchUpdateChecklistItems: async (
    projectId: number,
    items: Array<{ id: number; title: string; unit_id: number | null; is_critical: boolean }>,
    actor?: ActorIdentity
  ) => {
    if (isFirebaseMode()) {
      await firebaseApi.batchUpdateChecklistItems(projectId, items, actor);
      return;
    }
    await Promise.all(
      items.map((item) =>
        request<ChecklistItem>(`/api/checklists/${item.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            title: item.title,
            unit_id: item.unit_id,
            is_critical: item.is_critical,
            actor_name: actor?.actor_name || '總場控',
            actor_role: actor?.actor_role || 'chief_controller',
          }),
        })
      )
    );
  },

  reorderChecklistItems: async (
    projectId: number,
    orderedIds: number[],
    actor?: ActorIdentity
  ) => {
    if (isFirebaseMode()) {
      await firebaseApi.reorderChecklistItems(projectId, orderedIds);
      return;
    }
    await Promise.all(
      orderedIds.map((id, idx) =>
        request<ChecklistItem>(`/api/checklists/${id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            sort_order: idx + 1,
            actor_name: actor?.actor_name || '總場控',
            actor_role: actor?.actor_role || 'chief_controller',
          }),
        })
      )
    );
  },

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
    isFirebaseMode()
      ? firebaseApi.createProp(projectId, body, actor).then(() => ({} as PropItem))
      : request<PropItem>(`/api/projects/${projectId}/props`, {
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
    isFirebaseMode()
      ? firebaseApi
          .updateProp(activeProjectIdContext, propId, body, actor)
          .then(() => ({} as PropItem))
      : request<PropItem>(`/api/props/${propId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            ...body,
            actor_name: actor?.actor_name || '後勤道具組',
            actor_role: actor?.actor_role || 'logistics',
          }),
        }),

  batchUpdateProps: async (
    projectId: number,
    items: Array<{
      id: number;
      name: string;
      category: string;
      total_quantity: number;
      storage_location: string;
      notes: string;
    }>,
    actor?: ActorIdentity
  ) => {
    if (isFirebaseMode()) {
      await firebaseApi.batchUpdateProps(projectId, items, actor);
      return;
    }
    await Promise.all(
      items.map((item) =>
        request<PropItem>(`/api/props/${item.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: item.name,
            category: item.category,
            total_quantity: item.total_quantity,
            storage_location: item.storage_location,
            notes: item.notes,
            actor_name: actor?.actor_name || '後勤道具組',
            actor_role: actor?.actor_role || 'logistics',
          }),
        })
      )
    );
  },

  deleteProp: (propId: number) =>
    isFirebaseMode()
      ? firebaseApi.deleteProp(activeProjectIdContext, propId)
      : request<void>(`/api/props/${propId}`, { method: 'DELETE' }),

  checkoutProp: (
    propId: number,
    body: { unit_id: number | null; borrower_name: string; quantity_out: number; condition_note: string },
    actor?: ActorIdentity
  ) =>
    isFirebaseMode()
      ? firebaseApi
          .checkoutProp(activeProjectIdContext, propId, body, actor)
          .then(() => ({} as PropItem))
      : request<PropItem>(`/api/props/${propId}/checkouts`, {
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
    isFirebaseMode()
      ? firebaseApi
          .returnProp(activeProjectIdContext, checkoutId, body, actor)
          .then(() => ({} as PropItem))
      : request<PropItem>(`/api/checkouts/${checkoutId}/return`, {
          method: 'PATCH',
          body: JSON.stringify({
            ...body,
            actor_name: actor?.actor_name || '後勤道具組',
            actor_role: actor?.actor_role || 'logistics',
          }),
        }),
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
