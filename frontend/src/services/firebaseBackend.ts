import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  setDoc,
  updateDoc,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { getFirebaseDb } from '../firebaseConfig';
import type {
  ActivityLog,
  ActorIdentity,
  ChecklistItem,
  ChecklistStatus,
  OnlineParticipant,
  ParticipatingUnit,
  ProjectDetail,
  ProjectListItem,
  ProjectSnapshot,
  ProjectStatus,
  PropCheckout,
  PropCheckoutStatus,
  PropItem,
  ReadinessRecord,
  ReadinessStatus,
  SceneItem,
  SceneStatus,
  StaffMember,
  StaffRole,
  UnitGroupType,
} from '../types';

let idCounter = 0;
function genId(): number {
  idCounter = (idCounter + 1) % 1000;
  return Date.now() * 1000 + idCounter;
}

function nowIso(): string {
  return new Date().toISOString();
}

function requireDb(): Firestore {
  const db = getFirebaseDb();
  if (!db) {
    throw new Error('尚未設定 Google Firebase 連線資訊');
  }
  return db;
}

function projDoc(db: Firestore, projectId: number) {
  return doc(db, 'projects', String(projectId));
}

function subCol(db: Firestore, projectId: number, name: string) {
  return collection(db, 'projects', String(projectId), name);
}

async function logActivity(
  db: Firestore,
  projectId: number,
  actor: ActorIdentity | undefined,
  actionType: string,
  targetSummary: string,
  detail: Record<string, unknown> = {}
) {
  const id = genId();
  const entry: ActivityLog = {
    id,
    project_id: projectId,
    actor_name: actor?.actor_name || '場控人員',
    actor_role: actor?.actor_role || 'instructor',
    action_type: actionType,
    target_summary: targetSummary,
    detail_json: JSON.stringify(detail),
    created_at: nowIso(),
  };
  await setDoc(doc(subCol(db, projectId, 'activities'), String(id)), entry);
}

function buildPropOut(
  rawProp: Omit<PropItem, 'checked_out_quantity' | 'returned_quantity' | 'outstanding_quantity' | 'available_quantity' | 'checkouts'>,
  checkouts: PropCheckout[]
): PropItem {
  const propCheckouts = checkouts
    .filter((c) => c.prop_item_id === rawProp.id)
    .sort((a, b) => b.id - a.id);
  const checkedOutQty = propCheckouts.reduce((acc, c) => acc + c.quantity_out, 0);
  const returnedQty = propCheckouts.reduce((acc, c) => acc + c.quantity_returned, 0);
  const outstandingQty = propCheckouts.reduce(
    (acc, c) => acc + Math.max(0, c.quantity_out - c.quantity_returned),
    0
  );
  const availableQty = Math.max(0, rawProp.total_quantity - outstandingQty);
  return {
    ...rawProp,
    checked_out_quantity: checkedOutQty,
    returned_quantity: returnedQty,
    outstanding_quantity: outstandingQty,
    available_quantity: availableQty,
    checkouts: propCheckouts,
  };
}

export function assembleSnapshot(params: {
  project: ProjectDetail;
  units: ParticipatingUnit[];
  staff: StaffMember[];
  scenesRaw: Array<Omit<SceneItem, 'readiness_records' | 'checklist_items'>>;
  readiness: ReadinessRecord[];
  checklists: ChecklistItem[];
  propsRaw: Array<Omit<PropItem, 'checked_out_quantity' | 'returned_quantity' | 'outstanding_quantity' | 'available_quantity' | 'checkouts'>>;
  checkouts: PropCheckout[];
  activities: ActivityLog[];
  onlineParticipants: OnlineParticipant[];
}): ProjectSnapshot {
  const units = [...params.units].sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
  const staff = [...params.staff].sort((a, b) => a.id - b.id);
  const scenes: SceneItem[] = [...params.scenesRaw]
    .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
    .map((sc) => ({
      ...sc,
      readiness_records: params.readiness.filter((r) => r.scene_id === sc.id),
      checklist_items: params.checklists
        .filter((c) => c.scene_id === sc.id)
        .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id),
    }));

  const props = [...params.propsRaw]
    .sort((a, b) => a.id - b.id)
    .map((p) => buildPropOut(p, params.checkouts));

  const activities = [...params.activities].sort((a, b) => b.id - a.id).slice(0, 80);

  const allChecks = scenes.flatMap((s) => s.checklist_items);
  const allReady = scenes.flatMap((s) => s.readiness_records);
  const checklistTotal = allChecks.length;
  const checklistCompleted = allChecks.filter((c) => c.status === 'completed').length;
  const checklistInProgress = allChecks.filter((c) => c.status === 'in_progress').length;
  const checklistIssues = allChecks.filter((c) => c.status === 'issue').length;
  const readinessIssues = allReady.filter((r) => r.status === 'issue').length;

  const activeScene =
    scenes.find((s) => s.status === 'in_progress') ||
    scenes.find((s) => s.status === 'pending') ||
    scenes[0] ||
    null;

  const propsTotalUnits = props.reduce((acc, p) => acc + p.total_quantity, 0);
  const propsOutstandingUnits = props.reduce((acc, p) => acc + p.outstanding_quantity, 0);
  const propsDamagedRecords = props.reduce(
    (acc, p) => acc + p.checkouts.filter((c) => c.status === 'damaged_or_lost').length,
    0
  );

  return {
    project: params.project,
    units,
    staff,
    scenes,
    props,
    activities,
    online_participants: params.onlineParticipants,
    metrics: {
      scene_total: scenes.length,
      scene_completed: scenes.filter((s) => s.status === 'completed').length,
      active_scene_id: activeScene ? activeScene.id : null,
      active_scene_title: activeScene ? activeScene.title : '',
      checklist_total: checklistTotal,
      checklist_completed: checklistCompleted,
      checklist_in_progress: checklistInProgress,
      checklist_issues: checklistIssues,
      readiness_issues: readinessIssues,
      total_issues: checklistIssues + readinessIssues,
      completion_rate: checklistTotal
        ? Math.round((checklistCompleted / checklistTotal) * 1000) / 10
        : 0,
      props_total_units: propsTotalUnits,
      props_outstanding_units: propsOutstandingUnits,
      props_damaged_records: propsDamagedRecords,
    },
  };
}

export const firebaseApi = {
  async seedDemoIfEmpty(): Promise<void> {
    const db = requireDb();
    const existing = await getDocs(collection(db, 'projects'));
    if (!existing.empty) return;

    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const pid = genId();
    const project: ProjectDetail = {
      id: pid,
      name: '115年度跨單位複合式防災救護演練（範例）',
      start_time: `${todayStr}T08:30`,
      end_time: `${todayStr}T12:00`,
      location: '多功能防災演練中心 A 區',
      director: '陳總教官',
      status: 'active',
      access_code: '',
      requires_access_code: false,
      description:
        '整合指揮管制、搶救滅火、緊急救護與後勤疏散四組之跨單位實兵演練，供各位場控教官即時回報進度與道具清點。',
      created_at: nowIso(),
      updated_at: nowIso(),
    };
    const batch = writeBatch(db);
    batch.set(projDoc(db, pid), project);

    const unitsSpec = [
      ['場控組', 'WHT', 'white', true, '陳總教官', '#475569', '常駐場控與總管制（免指派場控負責）'],
      ['演員組', 'ACT', 'white', false, '林副組長', '#64748b', '模擬傷患與民眾角色扮演（需列入參演與準備）'],
      ['狀況誘導組', 'RED', 'red', false, '周組長', '#b91c1c', '突發狀況下達與模擬應變考驗'],
      ['搶救滅火組', 'FIRE', 'blue', false, '王分隊長', '#1d4ed8', '火點壓制、破門搜救與煙霧管制'],
      ['緊急救護組', 'EMS', 'blue', false, '張護理長', '#0f766e', '檢傷分類、急救處置與傷患後送'],
      ['後勤疏散組', 'LOG', 'blue', false, '吳主任', '#b45309', '人員引導、集結清點與道具補給'],
    ] as const;

    const units: ParticipatingUnit[] = unitsSpec.map(([name, code, groupType, isCtrl, contact, color, notes], idx) => {
      const uid = genId();
      const u: ParticipatingUnit = {
        id: uid,
        project_id: pid,
        name,
        code,
        group_type: groupType,
        is_control_group: isCtrl,
        contact_name: contact,
        controller_ids: [],
        color_tag: color,
        notes,
        sort_order: idx + 1,
      };
      batch.set(doc(subCol(db, pid, 'units'), String(uid)), u);
      return u;
    });

    const staffSpec = [
      [units[0].id, '陳總教官', 'chief_controller', '0912-100-001', 'CH-1', '總場控指揮'],
      [units[0].id, '林組長', 'instructor', '0912-100-002', 'CH-1', '現場總場控協調'],
      [units[3].id, '王分隊長', 'instructor', '0912-200-001', 'CH-2', 'A 區火點場控'],
      [units[4].id, '張護理長', 'instructor', '0912-300-001', 'CH-3', '救護站檢傷場控'],
      [units[5].id, '吳主任', 'logistics', '0912-400-001', 'CH-4', '道具借出與繳回清點'],
      [units[5].id, '李助教', 'instructor', '0912-400-002', 'CH-4', '疏散動線場控'],
    ] as const;

    for (const [unitId, name, role, phone, radio, notes] of staffSpec) {
      const sid = genId();
      const member: StaffMember = {
        id: sid,
        project_id: pid,
        unit_id: unitId,
        name,
        role,
        phone,
        radio_channel: radio,
        notes,
      };
      batch.set(doc(subCol(db, pid, 'staff'), String(sid)), member);
    }

    const scenesSpec = [
      [1, '情境一：演前集結與通聯測試', `${todayStr}T08:30`, `${todayStr}T09:00`, 'completed', '確認各組人員報到、無線電全頻道測試與安全規範宣導。'],
      [2, '情境二：地震警報發布與初期避難引導', `${todayStr}T09:00`, `${todayStr}T09:45`, 'in_progress', '模擬強震發生、啟動館內廣播疏散與 A 區煙霧火點處置。'],
      [3, '情境三：傷患檢傷分類與後送處置', `${todayStr}T09:45`, `${todayStr}T10:45`, 'pending', '模擬傷患 8 名送抵救護站，進行 START 檢傷與救護車調度。'],
      [4, '情境四：演後復原與道具繳回清點', `${todayStr}T10:45`, `${todayStr}T11:30`, 'pending', '解除管制、全體人數回報與道具裝備逐項清點歸庫。'],
    ] as const;

    const participatableIds = units.slice(1).map((u) => u.id);
    const scenes = scenesSpec.map(([order, title, ps, pe, status, desc]) => {
      const scId = genId();
      const sc = {
        id: scId,
        project_id: pid,
        sort_order: order,
        title,
        planned_start: ps,
        planned_end: pe,
        actual_start: status !== 'pending' ? nowIso() : null,
        actual_end: status === 'completed' ? nowIso() : null,
        status: status as SceneStatus,
        participating_unit_ids: participatableIds,
        description: desc,
      };
      batch.set(doc(subCol(db, pid, 'scenes'), String(scId)), sc);
      return sc;
    });

    const readinessMap: ReadinessStatus[][] = [
      ['ready', 'ready', 'ready'],
      ['ready', 'preparing', 'issue'],
      ['not_ready', 'preparing', 'not_ready'],
      ['not_ready', 'not_ready', 'not_ready'],
    ];

    scenes.forEach((sc, sIdx) => {
      units.forEach((u, uIdx) => {
        const st = readinessMap[sIdx]?.[uIdx] || 'not_ready';
        const rid = genId();
        const rec: ReadinessRecord = {
          id: rid,
          scene_id: sc.id,
          unit_id: u.id,
          status: st,
          note:
            st === 'issue'
              ? '東側逃生門感應鎖延遲約 15 秒，已派員手動協助開啟'
              : st === 'preparing'
                ? '檢傷區帳篷架設完成，器材定位中'
                : '',
          updated_by: st === 'not_ready' ? '' : u.contact_name,
          updated_at: st === 'not_ready' ? null : nowIso(),
        };
        batch.set(doc(subCol(db, pid, 'readiness'), `${sc.id}_${u.id}`), rec);
      });
    });

    const checklistSpec = [
      [0, null, '全頻道無線電通聯清晰度測試完成', true, 'completed', '林組長', ''],
      [0, units[0].id, '消防車與水線部署位置確認無障礙', true, 'completed', '王分隊長', ''],
      [0, units[1].id, '救護站急救箱與 AED 電量檢查完成', true, 'completed', '張護理長', ''],
      [1, null, '發布地震警報廣播並同步啟動應變指揮所', true, 'completed', '林組長', ''],
      [1, units[2].id, '各樓層引導人員就位並開放疏散通道', true, 'issue', '李助教', '東側出口門鎖延遲，已改手動開啟並加派引導員'],
      [1, units[0].id, 'A 區模擬煙霧啟動與初期滅火小隊入場', true, 'completed', '王分隊長', ''],
      [1, units[1].id, '確認模擬傷患就位並開啟救護收容動線', false, 'in_progress', '張護理長', '尚有 2 名模擬傷患著裝定位中'],
      [2, units[1].id, '完成 8 名模擬傷患檢傷分類掛牌', true, 'pending', '', ''],
      [3, units[2].id, '無線電與演練道具全數繳回清點入庫', true, 'pending', '', ''],
    ] as const;

    checklistSpec.forEach(([sIdx, uid, title, critical, status, by, note], idx) => {
      const cid = genId();
      const item: ChecklistItem = {
        id: cid,
        scene_id: scenes[sIdx].id,
        unit_id: uid,
        sort_order: idx + 1,
        title,
        is_critical: critical,
        status: status as ChecklistStatus,
        note,
        checked_by: by,
        checked_at: by ? nowIso() : null,
        version: 1,
      };
      batch.set(doc(subCol(db, pid, 'checklists'), String(cid)), item);
    });

    const prop1Id = genId();
    batch.set(doc(subCol(db, pid, 'props'), String(prop1Id)), {
      id: prop1Id,
      project_id: pid,
      name: '無線電手扒機 (含耳麥)',
      category: '通訊設備',
      total_quantity: 12,
      storage_location: '器材庫 A-01',
      notes: '歸還時需確認天線與電池扣完整',
    });
    const prop2Id = genId();
    batch.set(doc(subCol(db, pid, 'props'), String(prop2Id)), {
      id: prop2Id,
      project_id: pid,
      name: '場控反光背心',
      category: '識別裝備',
      total_quantity: 15,
      storage_location: '器材庫 B-02',
      notes: '分總場控橘色、外場教官黃色',
    });
    const coId = genId();
    batch.set(doc(subCol(db, pid, 'checkouts'), String(coId)), {
      id: coId,
      prop_item_id: prop1Id,
      unit_id: units[0].id,
      borrower_name: '王分隊長',
      quantity_out: 4,
      checked_out_at: nowIso(),
      quantity_returned: 0,
      returned_at: null,
      status: 'checked_out',
      condition_note: 'A 區搜救小隊領用',
      verified_by: '',
    });

    const actId = genId();
    batch.set(doc(subCol(db, pid, 'activities'), String(actId)), {
      id: actId,
      project_id: pid,
      actor_name: '陳總教官',
      actor_role: 'chief_controller',
      action_type: 'scene.started',
      target_summary: '啟動「情境二：地震警報發布與初期避難引導」',
      detail_json: '{}',
      created_at: nowIso(),
    });

    await batch.commit();
  },

  async listProjects(): Promise<ProjectListItem[]> {
    const db = requireDb();
    await this.seedDemoIfEmpty();
    const snap = await getDocs(collection(db, 'projects'));
    const projects = snap.docs.map((d) => d.data() as ProjectDetail);
    projects.sort((a, b) => b.id - a.id);

    const items = await Promise.all(
      projects.map(async (p) => {
        const [unitsSnap, scenesSnap, checksSnap, readySnap, propsSnap, coSnap] =
          await Promise.all([
            getDocs(subCol(db, p.id, 'units')),
            getDocs(subCol(db, p.id, 'scenes')),
            getDocs(subCol(db, p.id, 'checklists')),
            getDocs(subCol(db, p.id, 'readiness')),
            getDocs(subCol(db, p.id, 'props')),
            getDocs(subCol(db, p.id, 'checkouts')),
          ]);
        const checks = checksSnap.docs.map((d) => d.data() as ChecklistItem);
        const ready = readySnap.docs.map((d) => d.data() as ReadinessRecord);
        const checkouts = coSnap.docs.map((d) => d.data() as PropCheckout);
        const propsOutstanding = checkouts.reduce(
          (acc, c) => acc + Math.max(0, c.quantity_out - c.quantity_returned),
          0
        );
        return {
          id: p.id,
          name: p.name,
          start_time: p.start_time,
          end_time: p.end_time,
          location: p.location,
          director: p.director,
          status: p.status,
          requires_access_code: Boolean(p.access_code?.trim() || p.visitor_access_code?.trim()),
          description: p.description,
          created_at: p.created_at,
          scene_count: scenesSnap.size,
          unit_count: unitsSnap.size,
          checklist_total: checks.length,
          checklist_completed: checks.filter((c) => c.status === 'completed').length,
          issue_count:
            checks.filter((c) => c.status === 'issue').length +
            ready.filter((r) => r.status === 'issue').length,
          props_outstanding: propsOutstanding,
          _propCount: propsSnap.size,
        };
      })
    );
    return items;
  },

  async createProject(body: {
    name: string;
    start_time: string;
    end_time: string;
    location: string;
    director: string;
    status?: ProjectStatus;
    access_code?: string;
    visitor_access_code?: string;
    description?: string;
  }): Promise<ProjectDetail> {
    const db = requireDb();
    const id = genId();
    const project: ProjectDetail = {
      id,
      name: body.name.trim(),
      start_time: body.start_time.trim(),
      end_time: body.end_time.trim(),
      location: body.location.trim(),
      director: body.director.trim(),
      status: body.status || 'draft',
      access_code: (body.access_code || '').trim(),
      visitor_access_code: (body.visitor_access_code || '').trim(),
      requires_access_code: Boolean(
        body.access_code?.trim() || body.visitor_access_code?.trim()
      ),
      description: (body.description || '').trim(),
      created_at: nowIso(),
      updated_at: nowIso(),
    };
    await setDoc(projDoc(db, id), project);
    await logActivity(
      db,
      id,
      { actor_name: project.director || '總場控', actor_role: 'chief_controller', unit_id: null },
      'project.created',
      `建立演習專案「${project.name}」`
    );
    return project;
  },

  async verifyAccessCode(
    projectId: number,
    accessCode: string
  ): Promise<{ verified: boolean; access_mode: 'editor' | 'visitor' }> {
    const db = requireDb();
    const snap = await getDoc(projDoc(db, projectId));
    if (!snap.exists()) throw new Error('找不到此演習專案');
    const p = snap.data() as ProjectDetail;
    const editorCode = (p.access_code || '').trim();
    const visitorCode = (p.visitor_access_code || '').trim();
    const entered = accessCode.trim();
    if (!editorCode && !visitorCode) {
      return { verified: true, access_mode: 'editor' };
    }
    if (editorCode && entered === editorCode) {
      return { verified: true, access_mode: 'editor' };
    }
    if (visitorCode && entered === visitorCode) {
      return { verified: true, access_mode: 'visitor' };
    }
    throw new Error('通關密碼不正確，請重新確認');
  },

  async updateProject(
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
  ): Promise<void> {
    const db = requireDb();
    const snap = await getDoc(projDoc(db, projectId));
    const current = snap.exists() ? (snap.data() as ProjectDetail) : null;
    const clean: Record<string, unknown> = { updated_at: nowIso() };
    for (const [k, v] of Object.entries(body)) {
      if (v !== undefined) {
        clean[k] = typeof v === 'string' ? v.trim() : v;
      }
    }
    const nextEditor =
      'access_code' in clean
        ? String(clean.access_code || '').trim()
        : (current?.access_code || '').trim();
    const nextVisitor =
      'visitor_access_code' in clean
        ? String(clean.visitor_access_code || '').trim()
        : (current?.visitor_access_code || '').trim();
    clean.requires_access_code = Boolean(nextEditor || nextVisitor);
    await updateDoc(projDoc(db, projectId), clean);
    await logActivity(db, projectId, actor, 'project.updated', '更新專案設定');
  },

  async deleteProject(projectId: number): Promise<void> {
    const db = requireDb();
    const subNames = ['units', 'staff', 'scenes', 'readiness', 'checklists', 'props', 'checkouts', 'activities', 'presence'];
    for (const sub of subNames) {
      const snap = await getDocs(subCol(db, projectId, sub));
      const batch = writeBatch(db);
      snap.docs.forEach((d) => batch.delete(d.ref));
      if (!snap.empty) await batch.commit();
    }
    await deleteDoc(projDoc(db, projectId));
  },

  async cloneProject(
    projectId: number,
    body: { name: string; start_time?: string; end_time?: string; director?: string }
  ): Promise<ProjectDetail> {
    const db = requireDb();
    const srcSnap = await getDoc(projDoc(db, projectId));
    if (!srcSnap.exists()) throw new Error('找不到來源演習專案');
    const src = srcSnap.data() as ProjectDetail;

    const newId = genId();
    const newProj: ProjectDetail = {
      ...src,
      id: newId,
      name: body.name.trim(),
      start_time: body.start_time?.trim() || src.start_time,
      end_time: body.end_time?.trim() || src.end_time,
      director: body.director?.trim() || src.director,
      status: 'draft',
      created_at: nowIso(),
      updated_at: nowIso(),
    };

    const [unitsSnap, staffSnap, scenesSnap, checksSnap, propsSnap] = await Promise.all([
      getDocs(subCol(db, projectId, 'units')),
      getDocs(subCol(db, projectId, 'staff')),
      getDocs(subCol(db, projectId, 'scenes')),
      getDocs(subCol(db, projectId, 'checklists')),
      getDocs(subCol(db, projectId, 'props')),
    ]);

    const batch = writeBatch(db);
    batch.set(projDoc(db, newId), newProj);

    const unitIdMap = new Map<number, number>();
    unitsSnap.docs.forEach((d) => {
      const u = d.data() as ParticipatingUnit;
      const nuId = genId();
      unitIdMap.set(u.id, nuId);
      batch.set(doc(subCol(db, newId, 'units'), String(nuId)), {
        ...u,
        id: nuId,
        project_id: newId,
      });
    });

    staffSnap.docs.forEach((d) => {
      const s = d.data() as StaffMember;
      const nsId = genId();
      batch.set(doc(subCol(db, newId, 'staff'), String(nsId)), {
        ...s,
        id: nsId,
        project_id: newId,
        unit_id: s.unit_id ? unitIdMap.get(s.unit_id) ?? null : null,
      });
    });

    const sceneIdMap = new Map<number, number>();
    scenesSnap.docs.forEach((d) => {
      const sc = d.data() as SceneItem;
      const nscId = genId();
      sceneIdMap.set(sc.id, nscId);
      batch.set(doc(subCol(db, newId, 'scenes'), String(nscId)), {
        id: nscId,
        project_id: newId,
        sort_order: sc.sort_order,
        title: sc.title,
        planned_start: sc.planned_start,
        planned_end: sc.planned_end,
        actual_start: null,
        actual_end: null,
        status: 'pending',
        description: sc.description,
      });
      for (const newUid of unitIdMap.values()) {
        const rid = genId();
        batch.set(doc(subCol(db, newId, 'readiness'), `${nscId}_${newUid}`), {
          id: rid,
          scene_id: nscId,
          unit_id: newUid,
          status: 'not_ready',
          note: '',
          updated_by: '',
          updated_at: null,
        });
      }
    });

    checksSnap.docs.forEach((d) => {
      const ci = d.data() as ChecklistItem;
      const targetSceneId = sceneIdMap.get(ci.scene_id);
      if (!targetSceneId) return;
      const nciId = genId();
      batch.set(doc(subCol(db, newId, 'checklists'), String(nciId)), {
        ...ci,
        id: nciId,
        scene_id: targetSceneId,
        unit_id: ci.unit_id ? unitIdMap.get(ci.unit_id) ?? null : null,
        status: 'pending',
        note: '',
        checked_by: '',
        checked_at: null,
        version: 1,
      });
    });

    propsSnap.docs.forEach((d) => {
      const pr = d.data() as PropItem;
      const nprId = genId();
      batch.set(doc(subCol(db, newId, 'props'), String(nprId)), {
        id: nprId,
        project_id: newId,
        name: pr.name,
        category: pr.category,
        total_quantity: pr.total_quantity,
        storage_location: pr.storage_location,
        notes: pr.notes,
      });
    });

    await batch.commit();
    await logActivity(
      db,
      newId,
      { actor_name: newProj.director || '總場控', actor_role: 'chief_controller', unit_id: null },
      'project.cloned',
      `從「${src.name}」複製建立新演習專案`
    );
    return newProj;
  },

  async createUnit(
    projectId: number,
    body: {
      name: string;
      code: string;
      group_type?: UnitGroupType;
      is_control_group?: boolean;
      contact_name: string;
      controller_ids?: number[];
      color_tag: string;
      notes: string;
    },
    actor?: ActorIdentity
  ): Promise<void> {
    const db = requireDb();
    const [unitsSnap, scenesSnap] = await Promise.all([
      getDocs(subCol(db, projectId, 'units')),
      getDocs(subCol(db, projectId, 'scenes')),
    ]);
    const id = genId();
    const gType: UnitGroupType = body.group_type || 'blue';
    const isCtrl = gType === 'white' && Boolean(body.is_control_group);
    const unit: ParticipatingUnit = {
      id,
      project_id: projectId,
      name: body.name.trim(),
      code: body.code.trim().toUpperCase(),
      group_type: gType,
      is_control_group: isCtrl,
      contact_name: body.contact_name.trim(),
      controller_ids: isCtrl ? [] : body.controller_ids || [],
      color_tag: body.color_tag || '#1e40af',
      notes: body.notes.trim(),
      sort_order: unitsSnap.size + 1,
    };
    const batch = writeBatch(db);
    batch.set(doc(subCol(db, projectId, 'units'), String(id)), unit);
    scenesSnap.docs.forEach((d) => {
      const scId = Number(d.id);
      batch.set(doc(subCol(db, projectId, 'readiness'), `${scId}_${id}`), {
        id: genId(),
        scene_id: scId,
        unit_id: id,
        status: 'not_ready',
        note: '',
        updated_by: '',
        updated_at: null,
      });
    });
    await batch.commit();
    await logActivity(db, projectId, actor, 'unit.created', `新增演習編組「${unit.name}」`);
  },

  async updateUnit(
    projectId: number,
    unitId: number,
    body: Partial<{
      name: string;
      code: string;
      group_type: UnitGroupType;
      is_control_group: boolean;
      contact_name: string;
      controller_ids: number[];
      color_tag: string;
      notes: string;
    }>,
    actor?: ActorIdentity
  ): Promise<void> {
    const db = requireDb();
    const ref = doc(subCol(db, projectId, 'units'), String(unitId));
    const updates: Record<string, unknown> = {};
    if (body.name !== undefined) updates.name = body.name.trim();
    if (body.code !== undefined) updates.code = body.code.trim().toUpperCase();
    if (body.group_type !== undefined) updates.group_type = body.group_type;
    if (body.is_control_group !== undefined) {
      updates.is_control_group = body.group_type === 'white' ? body.is_control_group : false;
    } else if (body.group_type && body.group_type !== 'white') {
      updates.is_control_group = false;
    }
    if (body.contact_name !== undefined) updates.contact_name = body.contact_name.trim();
    const isCtrl = body.group_type === 'white' && Boolean(body.is_control_group);
    if (isCtrl) {
      updates.controller_ids = [];
    } else if (body.controller_ids !== undefined) {
      updates.controller_ids = body.controller_ids;
    }
    if (body.color_tag !== undefined) updates.color_tag = body.color_tag.trim() || '#1e40af';
    if (body.notes !== undefined) updates.notes = body.notes.trim();
    await updateDoc(ref, updates);
    await logActivity(
      db,
      projectId,
      actor,
      'unit.updated',
      `更新演習編組「${body.name?.trim() || unitId}」`
    );
  },

  async batchUpdateUnits(
    projectId: number,
    items: Array<{
      id: number;
      name: string;
      code: string;
      group_type: UnitGroupType;
      is_control_group: boolean;
      contact_name: string;
      controller_ids: number[];
      color_tag: string;
      notes: string;
    }>,
    actor?: ActorIdentity
  ): Promise<void> {
    const db = requireDb();
    const batch = writeBatch(db);
    for (const item of items) {
      const ref = doc(subCol(db, projectId, 'units'), String(item.id));
      const gType: UnitGroupType = item.group_type || 'blue';
      const isCtrl = gType === 'white' && Boolean(item.is_control_group);
      batch.update(ref, {
        name: item.name.trim(),
        code: item.code.trim().toUpperCase(),
        group_type: gType,
        is_control_group: isCtrl,
        contact_name: item.contact_name.trim(),
        controller_ids: isCtrl ? [] : item.controller_ids || [],
        color_tag: item.color_tag.trim() || '#1e40af',
        notes: item.notes.trim(),
      });
    }
    await batch.commit();
    await logActivity(
      db,
      projectId,
      actor,
      'unit.batch_updated',
      `批次更新 ${items.length} 個演習編組`
    );
  },

  async reorderUnits(projectId: number, orderedIds: number[]): Promise<void> {
    const db = requireDb();
    const batch = writeBatch(db);
    orderedIds.forEach((id, idx) => {
      batch.update(doc(subCol(db, projectId, 'units'), String(id)), {
        sort_order: idx + 1,
      });
    });
    await batch.commit();
  },

  async deleteUnit(projectId: number, unitId: number): Promise<void> {
    const db = requireDb();
    await deleteDoc(doc(subCol(db, projectId, 'units'), String(unitId)));
    const readySnap = await getDocs(subCol(db, projectId, 'readiness'));
    const batch = writeBatch(db);
    readySnap.docs.forEach((d) => {
      if ((d.data() as ReadinessRecord).unit_id === unitId) batch.delete(d.ref);
    });
    await batch.commit();
  },

  async createStaff(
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
  ): Promise<void> {
    const db = requireDb();
    const id = genId();
    const member: StaffMember = {
      id,
      project_id: projectId,
      unit_id: body.unit_id,
      name: body.name.trim(),
      role: body.role,
      phone: body.phone.trim(),
      radio_channel: body.radio_channel.trim(),
      notes: body.notes.trim(),
    };
    await setDoc(doc(subCol(db, projectId, 'staff'), String(id)), member);
    await logActivity(db, projectId, actor, 'staff.created', `新增工作人員「${member.name}」`);
  },

  async updateStaff(
    projectId: number,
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
  ): Promise<void> {
    const db = requireDb();
    const ref = doc(subCol(db, projectId, 'staff'), String(staffId));
    const updates: Record<string, unknown> = {};
    if (body.name !== undefined) updates.name = body.name.trim();
    if (body.role !== undefined) updates.role = body.role;
    if (body.unit_id !== undefined) updates.unit_id = body.unit_id;
    if (body.phone !== undefined) updates.phone = body.phone.trim();
    if (body.radio_channel !== undefined) updates.radio_channel = body.radio_channel.trim();
    if (body.notes !== undefined) updates.notes = body.notes.trim();
    await updateDoc(ref, updates);
    await logActivity(
      db,
      projectId,
      actor,
      'staff.updated',
      `更新工作人員「${body.name?.trim() || staffId}」`
    );
  },

  async batchUpdateStaff(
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
  ): Promise<void> {
    const db = requireDb();
    const batch = writeBatch(db);
    for (const item of items) {
      const ref = doc(subCol(db, projectId, 'staff'), String(item.id));
      batch.update(ref, {
        name: item.name.trim(),
        role: item.role,
        unit_id: item.unit_id,
        phone: item.phone.trim(),
        radio_channel: item.radio_channel.trim(),
        notes: item.notes.trim(),
      });
    }
    await batch.commit();
    await logActivity(
      db,
      projectId,
      actor,
      'staff.batch_updated',
      `批次更新 ${items.length} 位工作人員`
    );
  },

  async deleteStaff(projectId: number, staffId: number): Promise<void> {
    const db = requireDb();
    await deleteDoc(doc(subCol(db, projectId, 'staff'), String(staffId)));
  },

  async createScene(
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
  ): Promise<{ id: number; title: string }> {
    const db = requireDb();
    const [scenesSnap, unitsSnap] = await Promise.all([
      getDocs(subCol(db, projectId, 'scenes')),
      getDocs(subCol(db, projectId, 'units')),
    ]);
    const id = genId();
    const scene = {
      id,
      project_id: projectId,
      sort_order: body.sort_order ?? scenesSnap.size + 1,
      title: body.title.trim(),
      planned_start: body.planned_start,
      planned_end: body.planned_end,
      actual_start: null,
      actual_end: null,
      status: 'pending' as SceneStatus,
      participating_unit_ids: body.participating_unit_ids || [],
      description: body.description.trim(),
    };
    const batch = writeBatch(db);
    batch.set(doc(subCol(db, projectId, 'scenes'), String(id)), scene);
    unitsSnap.docs.forEach((d) => {
      const uid = Number(d.id);
      batch.set(doc(subCol(db, projectId, 'readiness'), `${id}_${uid}`), {
        id: genId(),
        scene_id: id,
        unit_id: uid,
        status: 'not_ready',
        note: '',
        updated_by: '',
        updated_at: null,
      });
    });
    await batch.commit();
    await logActivity(db, projectId, actor, 'scene.created', `新增演習場景「${scene.title}」`);
    return { id, title: scene.title };
  },

  async updateScene(
    projectId: number,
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
  ): Promise<void> {
    const db = requireDb();
    const ref = doc(subCol(db, projectId, 'scenes'), String(sceneId));
    const updates: Record<string, unknown> = {};
    if (body.title !== undefined) updates.title = body.title.trim();
    if (body.planned_start !== undefined) updates.planned_start = body.planned_start.trim();
    if (body.planned_end !== undefined) updates.planned_end = body.planned_end.trim();
    if (body.participating_unit_ids !== undefined) {
      updates.participating_unit_ids = body.participating_unit_ids;
    }
    if (body.description !== undefined) updates.description = body.description.trim();
    if (body.sort_order !== undefined) updates.sort_order = body.sort_order;
    await updateDoc(ref, updates);
    await logActivity(
      db,
      projectId,
      actor,
      'scene.updated',
      `更新演習場景「${body.title?.trim() || sceneId}」`
    );
  },

  async batchUpdateScenes(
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
  ): Promise<void> {
    const db = requireDb();
    const batch = writeBatch(db);
    for (const item of items) {
      const ref = doc(subCol(db, projectId, 'scenes'), String(item.id));
      batch.update(ref, {
        sort_order: Number(item.sort_order) || 1,
        title: item.title.trim(),
        planned_start: item.planned_start.trim(),
        planned_end: item.planned_end.trim(),
        participating_unit_ids: item.participating_unit_ids || [],
        description: item.description.trim(),
      });
    }
    await batch.commit();
    await logActivity(
      db,
      projectId,
      actor,
      'scene.batch_updated',
      `批次更新 ${items.length} 個演習場景`
    );
  },

  async reorderScenes(projectId: number, orderedIds: number[]): Promise<void> {
    const db = requireDb();
    const batch = writeBatch(db);
    orderedIds.forEach((id, idx) => {
      batch.update(doc(subCol(db, projectId, 'scenes'), String(id)), {
        sort_order: idx + 1,
      });
    });
    await batch.commit();
  },

  async changeSceneStatus(
    projectId: number,
    sceneId: number,
    status: SceneStatus,
    actor?: ActorIdentity
  ): Promise<void> {
    const db = requireDb();
    const ref = doc(subCol(db, projectId, 'scenes'), String(sceneId));
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new Error('找不到場景');
    const sc = snap.data() as SceneItem;
    const now = nowIso();
    const updates: Record<string, unknown> = { status };
    if (status === 'in_progress') {
      if (!sc.actual_start) updates.actual_start = now;
      updates.actual_end = null;
      await updateDoc(projDoc(db, projectId), { status: 'active' });
    } else if (status === 'completed') {
      if (!sc.actual_start) updates.actual_start = now;
      updates.actual_end = now;
    } else {
      updates.actual_start = null;
      updates.actual_end = null;
    }
    await updateDoc(ref, updates);
    const label = status === 'in_progress' ? '進行中' : status === 'completed' ? '已完成' : '待命';
    await logActivity(db, projectId, actor, `scene.${status}`, `將場景「${sc.title}」切換為【${label}】`);
  },

  async deleteScene(projectId: number, sceneId: number): Promise<void> {
    const db = requireDb();
    await deleteDoc(doc(subCol(db, projectId, 'scenes'), String(sceneId)));
    const [checksSnap, readySnap] = await Promise.all([
      getDocs(subCol(db, projectId, 'checklists')),
      getDocs(subCol(db, projectId, 'readiness')),
    ]);
    const batch = writeBatch(db);
    checksSnap.docs.forEach((d) => {
      if ((d.data() as ChecklistItem).scene_id === sceneId) batch.delete(d.ref);
    });
    readySnap.docs.forEach((d) => {
      if ((d.data() as ReadinessRecord).scene_id === sceneId) batch.delete(d.ref);
    });
    await batch.commit();
  },

  async updateReadiness(
    projectId: number,
    sceneId: number,
    unitId: number,
    body: { status: ReadinessStatus; note?: string },
    actor?: ActorIdentity
  ): Promise<void> {
    const db = requireDb();
    const ref = doc(subCol(db, projectId, 'readiness'), `${sceneId}_${unitId}`);
    const existing = await getDoc(ref);
    const prev = existing.exists() ? (existing.data() as ReadinessRecord) : null;
    const rec: ReadinessRecord = {
      id: prev?.id || genId(),
      scene_id: sceneId,
      unit_id: unitId,
      status: body.status,
      note: body.note !== undefined ? body.note.trim() : prev?.note || '',
      updated_by: actor?.actor_name || '場控教官',
      updated_at: nowIso(),
    };
    await setDoc(ref, rec);
    const labelMap: Record<ReadinessStatus, string> = {
      not_ready: '未就緒',
      preparing: '準備中',
      ready: '已就緒',
      issue: '異常狀況',
    };
    await logActivity(
      db,
      projectId,
      actor,
      body.status === 'issue' ? 'readiness.issue' : 'readiness.updated',
      `回報準備狀態為【${labelMap[body.status]}】${rec.note ? `（${rec.note}）` : ''}`
    );
  },

  async createChecklistItem(
    projectId: number,
    sceneId: number,
    body: { unit_id: number | null; title: string; is_critical: boolean; note?: string },
    actor?: ActorIdentity
  ): Promise<void> {
    const db = requireDb();
    const checksSnap = await getDocs(subCol(db, projectId, 'checklists'));
    const id = genId();
    const item: ChecklistItem = {
      id,
      scene_id: sceneId,
      unit_id: body.unit_id,
      sort_order: checksSnap.size + 1,
      title: body.title.trim(),
      is_critical: body.is_critical,
      status: 'pending',
      note: (body.note || '').trim(),
      checked_by: '',
      checked_at: null,
      version: 1,
    };
    await setDoc(doc(subCol(db, projectId, 'checklists'), String(id)), item);
    await logActivity(db, projectId, actor, 'checklist.created', `新增檢核項目「${item.title}」`);
  },

  async batchCreateChecklistItems(
    projectId: number,
    sceneId: number,
    body: { unit_id: number | null; titles: string[]; is_critical: boolean },
    actor?: ActorIdentity
  ): Promise<void> {
    const db = requireDb();
    const checksSnap = await getDocs(subCol(db, projectId, 'checklists'));
    const batch = writeBatch(db);
    const clean = body.titles.map((t) => t.trim()).filter(Boolean);
    clean.forEach((title, idx) => {
      const id = genId();
      const item: ChecklistItem = {
        id,
        scene_id: sceneId,
        unit_id: body.unit_id,
        sort_order: checksSnap.size + idx + 1,
        title,
        is_critical: body.is_critical,
        status: 'pending',
        note: '',
        checked_by: '',
        checked_at: null,
        version: 1,
      };
      batch.set(doc(subCol(db, projectId, 'checklists'), String(id)), item);
    });
    await batch.commit();
    await logActivity(db, projectId, actor, 'checklist.batch_created', `批次新增 ${clean.length} 項檢核項目`);
  },

  async updateChecklistItem(
    projectId: number,
    itemId: number,
    body: Partial<{
      unit_id: number | null;
      title: string;
      is_critical: boolean;
      status: ChecklistStatus;
      note: string;
    }>,
    actor?: ActorIdentity
  ): Promise<void> {
    const db = requireDb();
    const ref = doc(subCol(db, projectId, 'checklists'), String(itemId));
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new Error('找不到檢核項目');
    const prev = snap.data() as ChecklistItem;

    const updates: Record<string, unknown> = {
      version: (prev.version || 1) + 1,
    };
    if (body.title !== undefined) updates.title = body.title.trim();
    if (body.note !== undefined) updates.note = body.note.trim();
    if (body.unit_id !== undefined) updates.unit_id = body.unit_id;
    if (body.is_critical !== undefined) updates.is_critical = body.is_critical;
    if (body.status !== undefined) {
      updates.status = body.status;
      if (body.status === 'pending') {
        updates.checked_by = '';
        updates.checked_at = null;
      } else {
        updates.checked_by = actor?.actor_name || '場控教官';
        updates.checked_at = nowIso();
      }
    }
    await updateDoc(ref, updates);

    const st = body.status || prev.status;
    const labelMap: Record<ChecklistStatus, string> = {
      pending: '未完成',
      in_progress: '進行中',
      completed: '已完成',
      issue: '異常',
    };
    await logActivity(
      db,
      projectId,
      actor,
      st === 'issue' ? 'checklist.issue' : 'checklist.updated',
      `將「${prev.title}」設為【${labelMap[st]}】`
    );
  },

  async batchUpdateChecklistItems(
    projectId: number,
    items: Array<{
      id: number;
      title: string;
      unit_id: number | null;
      is_critical: boolean;
    }>,
    actor?: ActorIdentity
  ): Promise<void> {
    const db = requireDb();
    const batch = writeBatch(db);
    for (const item of items) {
      const ref = doc(subCol(db, projectId, 'checklists'), String(item.id));
      batch.update(ref, {
        title: item.title.trim(),
        unit_id: item.unit_id,
        is_critical: item.is_critical,
      });
    }
    await batch.commit();
    await logActivity(
      db,
      projectId,
      actor,
      'checklist.batch_updated',
      `批次更新 ${items.length} 條檢核項目`
    );
  },

  async reorderChecklistItems(projectId: number, orderedIds: number[]): Promise<void> {
    const db = requireDb();
    const batch = writeBatch(db);
    orderedIds.forEach((id, idx) => {
      batch.update(doc(subCol(db, projectId, 'checklists'), String(id)), {
        sort_order: idx + 1,
      });
    });
    await batch.commit();
  },

  async deleteChecklistItem(projectId: number, itemId: number): Promise<void> {
    const db = requireDb();
    await deleteDoc(doc(subCol(db, projectId, 'checklists'), String(itemId)));
  },

  async createProp(
    projectId: number,
    body: { name: string; category: string; total_quantity: number; storage_location: string; notes: string },
    actor?: ActorIdentity
  ): Promise<void> {
    const db = requireDb();
    const id = genId();
    await setDoc(doc(subCol(db, projectId, 'props'), String(id)), {
      id,
      project_id: projectId,
      name: body.name.trim(),
      category: body.category.trim() || '一般道具',
      total_quantity: body.total_quantity,
      storage_location: body.storage_location.trim(),
      notes: body.notes.trim(),
    });
    await logActivity(
      db,
      projectId,
      actor,
      'prop.created',
      `新增演習道具「${body.name.trim()}」（總數 ${body.total_quantity}）`
    );
  },

  async updateProp(
    projectId: number,
    propId: number,
    body: Partial<{
      name: string;
      category: string;
      total_quantity: number;
      storage_location: string;
      notes: string;
    }>,
    actor?: ActorIdentity
  ): Promise<void> {
    const db = requireDb();
    const ref = doc(subCol(db, projectId, 'props'), String(propId));
    const updates: Record<string, unknown> = {};
    if (body.name !== undefined) updates.name = body.name.trim();
    if (body.category !== undefined) updates.category = body.category.trim() || '一般道具';
    if (body.total_quantity !== undefined) updates.total_quantity = Math.max(1, body.total_quantity);
    if (body.storage_location !== undefined) updates.storage_location = body.storage_location.trim();
    if (body.notes !== undefined) updates.notes = body.notes.trim();
    await updateDoc(ref, updates);
    await logActivity(
      db,
      projectId,
      actor,
      'prop.updated',
      `更新演習道具「${body.name?.trim() || propId}」`
    );
  },

  async batchUpdateProps(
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
  ): Promise<void> {
    const db = requireDb();
    const batch = writeBatch(db);
    for (const item of items) {
      const ref = doc(subCol(db, projectId, 'props'), String(item.id));
      batch.update(ref, {
        name: item.name.trim(),
        category: item.category.trim() || '一般道具',
        total_quantity: Math.max(1, Number(item.total_quantity) || 1),
        storage_location: item.storage_location.trim(),
        notes: item.notes.trim(),
      });
    }
    await batch.commit();
    await logActivity(
      db,
      projectId,
      actor,
      'prop.batch_updated',
      `批次更新 ${items.length} 項演習道具`
    );
  },

  async deleteProp(projectId: number, propId: number): Promise<void> {
    const db = requireDb();
    await deleteDoc(doc(subCol(db, projectId, 'props'), String(propId)));
    const coSnap = await getDocs(subCol(db, projectId, 'checkouts'));
    const batch = writeBatch(db);
    coSnap.docs.forEach((d) => {
      if ((d.data() as PropCheckout).prop_item_id === propId) batch.delete(d.ref);
    });
    await batch.commit();
  },

  async checkoutProp(
    projectId: number,
    propId: number,
    body: { unit_id: number | null; borrower_name: string; quantity_out: number; condition_note: string },
    actor?: ActorIdentity
  ): Promise<void> {
    const db = requireDb();
    const propSnap = await getDoc(doc(subCol(db, projectId, 'props'), String(propId)));
    if (!propSnap.exists()) throw new Error('找不到道具項目');
    const propRaw = propSnap.data() as PropItem;
    const coSnap = await getDocs(subCol(db, projectId, 'checkouts'));
    const checkouts = coSnap.docs.map((d) => d.data() as PropCheckout);
    const built = buildPropOut(propRaw, checkouts);
    if (body.quantity_out > built.available_quantity) {
      throw new Error(`可用庫存不足：目前僅剩 ${built.available_quantity} 件可借出`);
    }
    const id = genId();
    const checkout: PropCheckout = {
      id,
      prop_item_id: propId,
      unit_id: body.unit_id,
      borrower_name: body.borrower_name.trim(),
      quantity_out: body.quantity_out,
      checked_out_at: nowIso(),
      quantity_returned: 0,
      returned_at: null,
      status: 'checked_out',
      condition_note: body.condition_note.trim(),
      verified_by: '',
    };
    await setDoc(doc(subCol(db, projectId, 'checkouts'), String(id)), checkout);
    await logActivity(
      db,
      projectId,
      actor,
      'prop.checked_out',
      `借出「${propRaw.name}」× ${body.quantity_out} 給 ${checkout.borrower_name}`
    );
  },

  async returnProp(
    projectId: number,
    checkoutId: number,
    body: { quantity_returned: number; status?: PropCheckoutStatus; condition_note: string },
    actor?: ActorIdentity
  ): Promise<void> {
    const db = requireDb();
    const ref = doc(subCol(db, projectId, 'checkouts'), String(checkoutId));
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new Error('找不到借出紀錄');
    const co = snap.data() as PropCheckout;
    if (body.quantity_returned > co.quantity_out) {
      throw new Error(`歸還數量不可大於借出數量（借出 ${co.quantity_out} 件）`);
    }
    let nextStatus: PropCheckoutStatus;
    if (body.status === 'damaged_or_lost') {
      nextStatus = 'damaged_or_lost';
    } else if (body.quantity_returned === co.quantity_out) {
      nextStatus = 'returned';
    } else if (body.quantity_returned > 0) {
      nextStatus = 'partial_returned';
    } else {
      nextStatus = 'checked_out';
    }
    await updateDoc(ref, {
      quantity_returned: body.quantity_returned,
      status: nextStatus,
      condition_note: body.condition_note.trim(),
      verified_by: actor?.actor_name || '後勤道具組',
      returned_at:
        body.quantity_returned > 0 || nextStatus === 'damaged_or_lost' ? nowIso() : null,
    });
    await logActivity(
      db,
      projectId,
      actor,
      'prop.returned',
      `清點借出紀錄（借用人 ${co.borrower_name}）：歸還 ${body.quantity_returned}/${co.quantity_out}`
    );
  },

  subscribeProjectSnapshot(
    projectId: number,
    presenceMeta: {
      sessionId: string;
      actor_name: string;
      actor_role: string;
      unit_id: number | null;
      current_view: string;
    } | null,
    callbacks: {
      onSnapshot: (snap: ProjectSnapshot) => void;
      onError: (err: Error) => void;
      onConnected: () => void;
    }
  ): () => void {
    const db = requireDb();
    let project: ProjectDetail | null = null;
    let units: ParticipatingUnit[] = [];
    let staff: StaffMember[] = [];
    let scenesRaw: Array<Omit<SceneItem, 'readiness_records' | 'checklist_items'>> = [];
    let readiness: ReadinessRecord[] = [];
    let checklists: ChecklistItem[] = [];
    let propsRaw: Array<Omit<PropItem, 'checked_out_quantity' | 'returned_quantity' | 'outstanding_quantity' | 'available_quantity' | 'checkouts'>> = [];
    let checkouts: PropCheckout[] = [];
    let activities: ActivityLog[] = [];
    let presenceDocs: Array<OnlineParticipant & { last_seen_ms?: number }> = [];
    let hasReceivedProject = false;

    const emit = () => {
      if (!hasReceivedProject || !project) return;
      const cutoff = Date.now() - 65000;
      const activePresence: OnlineParticipant[] = presenceDocs
        .filter((p) => (p.last_seen_ms || 0) >= cutoff)
        .map((p) => {
          const foundUnit = units.find((u) => u.id === p.unit_id);
          return {
            connection_id: p.connection_id,
            actor_name: p.actor_name,
            actor_role: p.actor_role,
            unit_id: p.unit_id,
            unit_name: foundUnit ? foundUnit.name : p.unit_name || '',
            current_view: p.current_view,
            connected_at: p.connected_at,
          };
        });
      callbacks.onConnected();
      callbacks.onSnapshot(
        assembleSnapshot({
          project,
          units,
          staff,
          scenesRaw,
          readiness,
          checklists,
          propsRaw,
          checkouts,
          activities,
          onlineParticipants: activePresence,
        })
      );
    };

    const unsubs: Array<() => void> = [];
    unsubs.push(
      onSnapshot(
        projDoc(db, projectId),
        (d) => {
          hasReceivedProject = true;
          if (!d.exists()) {
            callbacks.onError(new Error('找不到此演習專案'));
            return;
          }
          project = d.data() as ProjectDetail;
          emit();
        },
        (e) => callbacks.onError(e)
      )
    );
    unsubs.push(
      onSnapshot(subCol(db, projectId, 'units'), (s) => {
        units = s.docs.map((d) => d.data() as ParticipatingUnit);
        emit();
      })
    );
    unsubs.push(
      onSnapshot(subCol(db, projectId, 'staff'), (s) => {
        staff = s.docs.map((d) => d.data() as StaffMember);
        emit();
      })
    );
    unsubs.push(
      onSnapshot(subCol(db, projectId, 'scenes'), (s) => {
        scenesRaw = s.docs.map((d) => d.data() as SceneItem);
        emit();
      })
    );
    unsubs.push(
      onSnapshot(subCol(db, projectId, 'readiness'), (s) => {
        readiness = s.docs.map((d) => d.data() as ReadinessRecord);
        emit();
      })
    );
    unsubs.push(
      onSnapshot(subCol(db, projectId, 'checklists'), (s) => {
        checklists = s.docs.map((d) => d.data() as ChecklistItem);
        emit();
      })
    );
    unsubs.push(
      onSnapshot(subCol(db, projectId, 'props'), (s) => {
        propsRaw = s.docs.map((d) => d.data() as PropItem);
        emit();
      })
    );
    unsubs.push(
      onSnapshot(subCol(db, projectId, 'checkouts'), (s) => {
        checkouts = s.docs.map((d) => d.data() as PropCheckout);
        emit();
      })
    );
    unsubs.push(
      onSnapshot(subCol(db, projectId, 'activities'), (s) => {
        activities = s.docs.map((d) => d.data() as ActivityLog);
        emit();
      })
    );
    unsubs.push(
      onSnapshot(subCol(db, projectId, 'presence'), (s) => {
        presenceDocs = s.docs.map((d) => d.data() as OnlineParticipant & { last_seen_ms?: number });
        emit();
      })
    );

    let heartbeatTimer: number | null = null;
    if (presenceMeta) {
      const presRef = doc(subCol(db, projectId, 'presence'), presenceMeta.sessionId);
      const writeHeartbeat = () => {
        setDoc(presRef, {
          connection_id: presenceMeta.sessionId,
          actor_name: presenceMeta.actor_name,
          actor_role: presenceMeta.actor_role,
          unit_id: presenceMeta.unit_id,
          unit_name: '',
          current_view: presenceMeta.current_view,
          connected_at: nowIso(),
          last_seen_ms: Date.now(),
        }).catch(() => {});
      };
      writeHeartbeat();
      heartbeatTimer = window.setInterval(writeHeartbeat, 25000);
    }

    return () => {
      unsubs.forEach((u) => u());
      if (heartbeatTimer) window.clearInterval(heartbeatTimer);
      if (presenceMeta) {
        deleteDoc(doc(subCol(db, projectId, 'presence'), presenceMeta.sessionId)).catch(() => {});
      }
    };
  },
};
