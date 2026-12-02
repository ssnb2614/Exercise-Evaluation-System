import { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  ClipboardList,
  Copy,
  GripVertical,
  Layers,
  ListPlus,
  Pencil,
  Plus,
  Save,
  Settings2,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api } from '../api';
import {
  ROLE_LABELS,
  UNIT_COLOR_PRESETS,
  UNIT_GROUP_LABELS,
  UNIT_GROUP_SHORT,
  formatPlannedRange,
  isControlGroupUnit,
  type ActorIdentity,
  type ChecklistItem,
  type ParticipatingUnit,
  type ProjectSnapshot,
  type ProjectStatus,
  type SceneItem,
  type StaffMember,
  type StaffRole,
  type UnitGroupType,
} from '../types';

interface SetupViewProps {
  snapshot: ProjectSnapshot;
  identity: ActorIdentity;
  readOnly?: boolean;
  onNotify: (msg: string, tone?: 'ok' | 'error' | 'info') => void;
  onRefresh: () => Promise<void>;
}

type SetupSubTab = 'project' | 'units' | 'staff' | 'scenes';

export function SetupView({
  snapshot,
  identity,
  readOnly = false,
  onNotify,
  onRefresh,
}: SetupViewProps) {
  const [subTab, setSubTab] = useState<SetupSubTab>('scenes');

  // Project form
  const [pName, setPName] = useState(snapshot.project.name);
  const [pStart, setPStart] = useState(snapshot.project.start_time);
  const [pEnd, setPEnd] = useState(snapshot.project.end_time);
  const [pLocation, setPLocation] = useState(snapshot.project.location);
  const [pDirector, setPDirector] = useState(snapshot.project.director);
  const [pStatus, setPStatus] = useState<ProjectStatus>(snapshot.project.status);
  const [pAccessCode, setPAccessCode] = useState(snapshot.project.access_code);
  const [pVisitorCode, setPVisitorCode] = useState(snapshot.project.visitor_access_code || '');
  const [pDesc, setPDesc] = useState(snapshot.project.description);

  useEffect(() => {
    setPName(snapshot.project.name);
    setPStart(snapshot.project.start_time);
    setPEnd(snapshot.project.end_time);
    setPLocation(snapshot.project.location);
    setPDirector(snapshot.project.director);
    setPStatus(snapshot.project.status);
    setPAccessCode(snapshot.project.access_code);
    setPVisitorCode(snapshot.project.visitor_access_code || '');
    setPDesc(snapshot.project.description);
  }, [snapshot.project]);

  // Unit form
  const [uName, setUName] = useState('');
  const [uCode, setUCode] = useState('');
  const [uGroupType, setUGroupType] = useState<UnitGroupType>('blue');
  const [uIsControlGroup, setUIsControlGroup] = useState(false);
  const [uContact, setUContact] = useState('');
  const [uControllerIds, setUControllerIds] = useState<number[]>([]);
  const [uColor, setUColor] = useState(UNIT_COLOR_PRESETS[0]);
  const [uNotes, setUNotes] = useState('');
  const [editingUnit, setEditingUnit] = useState<{
    id: number;
    name: string;
    code: string;
    group_type: UnitGroupType;
    is_control_group: boolean;
    contact_name: string;
    controller_ids: number[];
    color_tag: string;
    notes: string;
  } | null>(null);
  const [batchUnits, setBatchUnits] = useState<Array<{
    id: number;
    name: string;
    code: string;
    group_type: UnitGroupType;
    is_control_group: boolean;
    contact_name: string;
    controller_ids: number[];
    color_tag: string;
    notes: string;
  }> | null>(null);

  // Staff form
  const [sName, setSName] = useState('');
  const [sRole, setSRole] = useState<StaffRole>('instructor');
  const [sUnitId, setSUnitId] = useState('');
  const [sPhone, setSPhone] = useState('');
  const [sRadio, setSRadio] = useState('');
  const [sNotes, setSNotes] = useState('');
  const [editingStaff, setEditingStaff] = useState<{
    id: number;
    name: string;
    role: StaffRole;
    unit_id: string;
    phone: string;
    radio_channel: string;
    notes: string;
  } | null>(null);
  const [batchStaff, setBatchStaff] = useState<Array<{
    id: number;
    name: string;
    role: StaffRole;
    unit_id: string;
    phone: string;
    radio_channel: string;
    notes: string;
  }> | null>(null);

  // Scene form
  const [scTitle, setScTitle] = useState('');
  const [scStart, setScStart] = useState('');
  const [scEnd, setScEnd] = useState('');
  const [scDesc, setScDesc] = useState('');
  const [scUnitIds, setScUnitIds] = useState<number[]>([]);
  const [editingScene, setEditingScene] = useState<{
    id: number;
    sort_order: number;
    title: string;
    planned_start: string;
    planned_end: string;
    participating_unit_ids: number[];
    description: string;
  } | null>(null);
  const [batchScenes, setBatchScenes] = useState<Array<{
    id: number;
    sort_order: number;
    title: string;
    planned_start: string;
    planned_end: string;
    participating_unit_ids: number[];
    description: string;
  }> | null>(null);

  // Per-scene checklist draft
  const [expandedSceneId, setExpandedSceneId] = useState<number | null>(
    snapshot.scenes[0]?.id || null
  );
  const [ciTitle, setCiTitle] = useState('');
  const [ciBatchText, setCiBatchText] = useState('');
  const [ciUnitId, setCiUnitId] = useState('');
  const [ciCritical, setCiCritical] = useState(false);
  const [batchMode, setBatchMode] = useState(false);
  const [editingChecklistItem, setEditingChecklistItem] = useState<{
    id: number;
    title: string;
    unit_id: string;
    is_critical: boolean;
  } | null>(null);
  const [batchChecklists, setBatchChecklists] = useState<{
    sceneId: number;
    items: Array<{ id: number; title: string; unit_id: string; is_critical: boolean }>;
  } | null>(null);

  // Bulk selection & apply states
  const [batchUnitSelected, setBatchUnitSelected] = useState<number[]>([]);
  const [bulkUnitGroupType, setBulkUnitGroupType] = useState<UnitGroupType>('blue');
  const [bulkUnitIsCtrl, setBulkUnitIsCtrl] = useState(false);
  const [bulkUnitColor, setBulkUnitColor] = useState(UNIT_COLOR_PRESETS[0]);
  const [bulkUnitControllerIds, setBulkUnitControllerIds] = useState<number[]>([]);

  const [batchStaffSelected, setBatchStaffSelected] = useState<number[]>([]);
  const [bulkStaffRole, setBulkStaffRole] = useState<StaffRole>('instructor');
  const [bulkStaffUnitId, setBulkStaffUnitId] = useState('');
  const [bulkStaffRadio, setBulkStaffRadio] = useState('');

  const [batchSceneSelected, setBatchSceneSelected] = useState<number[]>([]);
  const [bulkSceneUnitIds, setBulkSceneUnitIds] = useState<number[]>([]);

  const [selectedChecklists, setSelectedChecklists] = useState<{
    sceneId: number;
    ids: number[];
  } | null>(null);
  const [copyTargetSceneId, setCopyTargetSceneId] = useState('');
  const [bulkChecklistUnitId, setBulkChecklistUnitId] = useState('');
  const [batchChecklistSelected, setBatchChecklistSelected] = useState<number[]>([]);

  const unitMap = useMemo(() => {
    const m = new Map<number, (typeof snapshot.units)[number]>();
    snapshot.units.forEach((u) => m.set(u.id, u));
    return m;
  }, [snapshot.units]);

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    try {
      await api.updateProject(
        snapshot.project.id,
        {
          name: pName,
          start_time: pStart,
          end_time: pEnd,
          location: pLocation,
          director: pDirector,
          status: pStatus,
          access_code: pAccessCode,
          visitor_access_code: pVisitorCode,
          description: pDesc,
        },
        identity
      );
      onNotify('專案基本資訊已儲存並同步', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '儲存失敗', 'error');
    }
  };

  const staffMap = useMemo(() => {
    const m = new Map<number, StaffMember>();
    snapshot.staff.forEach((s) => m.set(s.id, s));
    return m;
  }, [snapshot.staff]);

  const toggleControllerId = (list: number[], id: number): number[] =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  const [dragItem, setDragItem] = useState<{
    kind: 'unit' | 'scene' | 'checklist';
    id: number;
    sceneId?: number;
  } | null>(null);
  const [dragOverId, setDragOverId] = useState<number | null>(null);

  const reorderIds = (ids: number[], fromId: number, toId: number): number[] => {
    const fromIdx = ids.indexOf(fromId);
    const toIdx = ids.indexOf(toId);
    if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return ids;
    const next = [...ids];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    return next;
  };

  const handleDropUnit = async (targetId: number) => {
    if (!dragItem || dragItem.kind !== 'unit' || dragItem.id === targetId || readOnly) {
      setDragItem(null);
      setDragOverId(null);
      return;
    }
    const ordered = reorderIds(
      snapshot.units.map((u) => u.id),
      dragItem.id,
      targetId
    );
    setDragItem(null);
    setDragOverId(null);
    try {
      await api.reorderUnits(snapshot.project.id, ordered, identity);
      await onRefresh();
      onNotify('已更新演習編組順序', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '排序更新失敗', 'error');
    }
  };

  const handleDropScene = async (targetId: number) => {
    if (!dragItem || dragItem.kind !== 'scene' || dragItem.id === targetId || readOnly) {
      setDragItem(null);
      setDragOverId(null);
      return;
    }
    const ordered = reorderIds(
      snapshot.scenes.map((s) => s.id),
      dragItem.id,
      targetId
    );
    setDragItem(null);
    setDragOverId(null);
    try {
      await api.reorderScenes(snapshot.project.id, ordered, identity);
      await onRefresh();
      onNotify('已更新場景順序', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '排序更新失敗', 'error');
    }
  };

  const handleDropChecklist = async (sceneId: number, items: ChecklistItem[], targetId: number) => {
    if (
      !dragItem ||
      dragItem.kind !== 'checklist' ||
      dragItem.sceneId !== sceneId ||
      dragItem.id === targetId ||
      readOnly
    ) {
      setDragItem(null);
      setDragOverId(null);
      return;
    }
    const ordered = reorderIds(
      items.map((i) => i.id),
      dragItem.id,
      targetId
    );
    setDragItem(null);
    setDragOverId(null);
    try {
      await api.reorderChecklistItems(snapshot.project.id, ordered, identity);
      await onRefresh();
      onNotify('已更新檢核項目順序', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '排序更新失敗', 'error');
    }
  };

  const handleToggleSceneUnit = async (sc: SceneItem, unitId: number) => {
    if (readOnly) return;
    const current = sc.participating_unit_ids || [];
    const nextIds = current.includes(unitId)
      ? current.filter((id) => id !== unitId)
      : [...current, unitId];
    try {
      await api.updateScene(
        sc.id,
        { participating_unit_ids: nextIds },
        identity
      );
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '更新參演編組失敗', 'error');
    }
  };

  const handleAddUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly || !uName.trim()) return;
    const isCtrl = uGroupType === 'white' && uIsControlGroup;
    try {
      await api.createUnit(
        snapshot.project.id,
        {
          name: uName.trim(),
          code: uCode.trim(),
          group_type: uGroupType,
          is_control_group: isCtrl,
          contact_name: uContact.trim(),
          controller_ids: isCtrl ? [] : uControllerIds,
          color_tag: uColor,
          notes: uNotes.trim(),
        },
        identity
      );
      setUName('');
      setUCode('');
      setUGroupType('blue');
      setUIsControlGroup(false);
      setUContact('');
      setUControllerIds([]);
      setUNotes('');
      await onRefresh();
      onNotify('已新增演習編組', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '新增編組失敗', 'error');
    }
  };

  const openEditUnit = (u: ParticipatingUnit) => {
    if (readOnly) return;
    setEditingUnit({
      id: u.id,
      name: u.name,
      code: u.code,
      group_type: (u.group_type as UnitGroupType) || 'blue',
      is_control_group: isControlGroupUnit(u),
      contact_name: u.contact_name,
      controller_ids: u.controller_ids || [],
      color_tag: u.color_tag,
      notes: u.notes,
    });
  };

  const handleUpdateUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly || !editingUnit || !editingUnit.name.trim()) return;
    const isCtrl = editingUnit.group_type === 'white' && editingUnit.is_control_group;
    try {
      await api.updateUnit(
        editingUnit.id,
        {
          name: editingUnit.name.trim(),
          code: editingUnit.code.trim(),
          group_type: editingUnit.group_type,
          is_control_group: isCtrl,
          contact_name: editingUnit.contact_name.trim(),
          controller_ids: isCtrl ? [] : editingUnit.controller_ids,
          color_tag: editingUnit.color_tag,
          notes: editingUnit.notes.trim(),
        },
        identity
      );
      setEditingUnit(null);
      await onRefresh();
      onNotify('已更新演習編組資料', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '更新編組失敗', 'error');
    }
  };

  const startBatchEditUnits = () => {
    if (readOnly) return;
    setBatchUnits(
      snapshot.units.map((u) => ({
        id: u.id,
        name: u.name,
        code: u.code,
        group_type: (u.group_type as UnitGroupType) || 'blue',
        is_control_group: isControlGroupUnit(u),
        contact_name: u.contact_name,
        controller_ids: u.controller_ids || [],
        color_tag: u.color_tag,
        notes: u.notes,
      }))
    );
  };

  const handleSaveBatchUnits = async () => {
    if (!batchUnits) return;
    if (batchUnits.some((u) => !u.name.trim())) {
      onNotify('編組名稱不可空白', 'error');
      return;
    }
    try {
      await api.batchUpdateUnits(snapshot.project.id, batchUnits, identity);
      setBatchUnits(null);
      await onRefresh();
      onNotify(`已批次更新 ${batchUnits.length} 個演習編組`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '批次更新失敗', 'error');
    }
  };

  const handleDeleteUnit = async (id: number, name: string) => {
    if (!window.confirm(`確定要刪除參演單位「${name}」嗎？`)) return;
    try {
      await api.deleteUnit(id);
      await onRefresh();
      onNotify(`已刪除單位「${name}」`, 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '刪除單位失敗', 'error');
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sName.trim()) return;
    try {
      await api.createStaff(
        snapshot.project.id,
        {
          name: sName.trim(),
          role: sRole,
          unit_id: sUnitId ? Number(sUnitId) : null,
          phone: sPhone.trim(),
          radio_channel: sRadio.trim(),
          notes: sNotes.trim(),
        },
        identity
      );
      setSName('');
      setSPhone('');
      setSRadio('');
      setSNotes('');
      await onRefresh();
      onNotify('已新增工作人員', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '新增工作人員失敗', 'error');
    }
  };

  const openEditStaff = (m: StaffMember) => {
    setEditingStaff({
      id: m.id,
      name: m.name,
      role: m.role,
      unit_id: m.unit_id ? String(m.unit_id) : '',
      phone: m.phone,
      radio_channel: m.radio_channel,
      notes: m.notes,
    });
  };

  const handleUpdateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStaff || !editingStaff.name.trim()) return;
    try {
      await api.updateStaff(
        editingStaff.id,
        {
          name: editingStaff.name.trim(),
          role: editingStaff.role,
          unit_id: editingStaff.unit_id ? Number(editingStaff.unit_id) : null,
          phone: editingStaff.phone.trim(),
          radio_channel: editingStaff.radio_channel.trim(),
          notes: editingStaff.notes.trim(),
        },
        identity
      );
      setEditingStaff(null);
      await onRefresh();
      onNotify('已更新工作人員資料', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '更新工作人員失敗', 'error');
    }
  };

  const startBatchEditStaff = () => {
    if (readOnly) return;
    setBatchStaff(
      snapshot.staff.map((m) => ({
        id: m.id,
        name: m.name,
        role: m.role,
        unit_id: m.unit_id ? String(m.unit_id) : '',
        phone: m.phone,
        radio_channel: m.radio_channel,
        notes: m.notes,
      }))
    );
  };

  const handleSaveBatchStaff = async () => {
    if (readOnly || !batchStaff) return;
    if (batchStaff.some((m) => !m.name.trim())) {
      onNotify('工作人員姓名不可空白', 'error');
      return;
    }
    try {
      await api.batchUpdateStaff(
        snapshot.project.id,
        batchStaff.map((m) => ({
          id: m.id,
          name: m.name.trim(),
          role: m.role,
          unit_id: m.unit_id ? Number(m.unit_id) : null,
          phone: m.phone.trim(),
          radio_channel: m.radio_channel.trim(),
          notes: m.notes.trim(),
        })),
        identity
      );
      setBatchStaff(null);
      await onRefresh();
      onNotify(`已批次更新 ${batchStaff.length} 位工作人員`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '批次更新工作人員失敗', 'error');
    }
  };

  const handleDeleteStaff = async (id: number, name: string) => {
    if (!window.confirm(`確定要移除工作人員「${name}」嗎？`)) return;
    try {
      await api.deleteStaff(id);
      await onRefresh();
      onNotify(`已移除「${name}」`, 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '移除失敗', 'error');
    }
  };

  const handleAddScene = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scTitle.trim()) return;
    try {
      const created = await api.createScene(
        snapshot.project.id,
        {
          title: scTitle.trim(),
          planned_start: scStart,
          planned_end: scEnd,
          participating_unit_ids: scUnitIds,
          description: scDesc.trim(),
        },
        identity
      );
      setScTitle('');
      setScStart('');
      setScEnd('');
      setScDesc('');
      setScUnitIds([]);
      setExpandedSceneId(created.id);
      onNotify(`已新增場景「${created.title}」`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '新增場景失敗', 'error');
    }
  };

  const openEditScene = (sc: SceneItem) => {
    if (readOnly) return;
    setEditingScene({
      id: sc.id,
      sort_order: sc.sort_order,
      title: sc.title,
      planned_start: sc.planned_start,
      planned_end: sc.planned_end,
      participating_unit_ids: sc.participating_unit_ids || [],
      description: sc.description,
    });
  };

  const handleUpdateScene = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly || !editingScene || !editingScene.title.trim()) return;
    try {
      await api.updateScene(
        editingScene.id,
        {
          sort_order: Number(editingScene.sort_order) || 1,
          title: editingScene.title.trim(),
          planned_start: editingScene.planned_start.trim(),
          planned_end: editingScene.planned_end.trim(),
          participating_unit_ids: editingScene.participating_unit_ids,
          description: editingScene.description.trim(),
        },
        identity
      );
      setEditingScene(null);
      await onRefresh();
      onNotify('已更新場景設定', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '更新場景失敗', 'error');
    }
  };

  const startBatchEditScenes = () => {
    if (readOnly) return;
    setBatchScenes(
      snapshot.scenes.map((sc) => ({
        id: sc.id,
        sort_order: sc.sort_order,
        title: sc.title,
        planned_start: sc.planned_start,
        planned_end: sc.planned_end,
        participating_unit_ids: sc.participating_unit_ids || [],
        description: sc.description,
      }))
    );
  };

  const handleSaveBatchScenes = async () => {
    if (readOnly || !batchScenes) return;
    if (batchScenes.some((sc) => !sc.title.trim())) {
      onNotify('場景名稱不可空白', 'error');
      return;
    }
    try {
      await api.batchUpdateScenes(snapshot.project.id, batchScenes, identity);
      setBatchScenes(null);
      await onRefresh();
      onNotify(`已批次更新 ${batchScenes.length} 個演習場景`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '批次更新場景失敗', 'error');
    }
  };

  const handleDeleteScene = async (id: number, title: string) => {
    if (!window.confirm(`確定要刪除場景「${title}」及其底下所有檢核項目嗎？`)) return;
    try {
      await api.deleteScene(id);
      onNotify(`已刪除場景「${title}」`, 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '刪除場景失敗', 'error');
    }
  };

  const handleAddChecklist = async (e: React.FormEvent, sceneId: number) => {
    e.preventDefault();
    try {
      if (batchMode) {
        const lines = ciBatchText
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean);
        if (!lines.length) return;
        await api.batchCreateChecklistItems(
          sceneId,
          {
            unit_id: ciUnitId ? Number(ciUnitId) : null,
            titles: lines,
            is_critical: ciCritical,
          },
          identity
        );
        setCiBatchText('');
        onNotify(`已批次新增 ${lines.length} 條檢核項目`, 'ok');
      } else {
        if (!ciTitle.trim()) return;
        await api.createChecklistItem(
          sceneId,
          {
            unit_id: ciUnitId ? Number(ciUnitId) : null,
            title: ciTitle.trim(),
            is_critical: ciCritical,
          },
          identity
        );
        setCiTitle('');
        onNotify('已新增檢核項目', 'ok');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '新增檢核項目失敗', 'error');
    }
  };

  const handleDeleteChecklist = async (itemId: number) => {
    if (readOnly) return;
    try {
      await api.deleteChecklistItem(itemId);
      onNotify('已刪除檢核項目', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '刪除失敗', 'error');
    }
  };

  const openEditChecklistItem = (item: ChecklistItem) => {
    if (readOnly) return;
    setEditingChecklistItem({
      id: item.id,
      title: item.title,
      unit_id: item.unit_id ? String(item.unit_id) : '',
      is_critical: item.is_critical,
    });
  };

  const handleUpdateChecklistItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly || !editingChecklistItem || !editingChecklistItem.title.trim()) return;
    try {
      await api.updateChecklistItem(
        editingChecklistItem.id,
        {
          title: editingChecklistItem.title.trim(),
          unit_id: editingChecklistItem.unit_id ? Number(editingChecklistItem.unit_id) : null,
          is_critical: editingChecklistItem.is_critical,
        },
        identity
      );
      setEditingChecklistItem(null);
      await onRefresh();
      onNotify('已更新檢核項目', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '更新檢核項目失敗', 'error');
    }
  };

  const startBatchEditChecklists = (sceneId: number, items: ChecklistItem[]) => {
    if (readOnly) return;
    setBatchChecklistSelected([]);
    setBatchChecklists({
      sceneId,
      items: items.map((i) => ({
        id: i.id,
        title: i.title,
        unit_id: i.unit_id ? String(i.unit_id) : '',
        is_critical: i.is_critical,
      })),
    });
  };

  const handleSaveBatchChecklists = async () => {
    if (readOnly || !batchChecklists) return;
    if (batchChecklists.items.some((i) => !i.title.trim())) {
      onNotify('檢核項目內容不可空白', 'error');
      return;
    }
    try {
      await api.batchUpdateChecklistItems(
        snapshot.project.id,
        batchChecklists.items.map((i) => ({
          id: i.id,
          title: i.title.trim(),
          unit_id: i.unit_id ? Number(i.unit_id) : null,
          is_critical: i.is_critical,
        })),
        identity
      );
      setBatchChecklists(null);
      setBatchChecklistSelected([]);
      await onRefresh();
      onNotify(`已批次更新 ${batchChecklists.items.length} 條檢核項目`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '批次更新檢核項目失敗', 'error');
    }
  };

  const toggleSelectedChecklist = (sceneId: number, itemId: number) => {
    setSelectedChecklists((prev) => {
      if (!prev || prev.sceneId !== sceneId) {
        return { sceneId, ids: [itemId] };
      }
      const next = prev.ids.includes(itemId)
        ? prev.ids.filter((id) => id !== itemId)
        : [...prev.ids, itemId];
      return next.length > 0 ? { sceneId, ids: next } : null;
    });
  };

  const handleCopySelectedChecklists = async (sourceSceneId: number, items: ChecklistItem[]) => {
    if (readOnly || !selectedChecklists || selectedChecklists.sceneId !== sourceSceneId) return;
    const targetId = Number(copyTargetSceneId);
    if (!targetId) {
      onNotify('請先選擇要複製到的目標場景', 'error');
      return;
    }
    const chosen = items.filter((i) => selectedChecklists.ids.includes(i.id));
    if (chosen.length === 0) return;
    try {
      await Promise.all(
        chosen.map((item) =>
          api.createChecklistItem(
            targetId,
            {
              title: item.title,
              unit_id: item.unit_id,
              is_critical: item.is_critical,
            },
            identity
          )
        )
      );
      const targetTitle = snapshot.scenes.find((s) => s.id === targetId)?.title || '目標場景';
      setSelectedChecklists(null);
      await onRefresh();
      onNotify(`已複製 ${chosen.length} 條檢核項目至「${targetTitle}」`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '複製檢核項目失敗', 'error');
    }
  };

  const handleBulkUpdateSelectedChecklists = async (
    sourceSceneId: number,
    items: ChecklistItem[],
    patch: { unit_id?: number | null; is_critical?: boolean }
  ) => {
    if (readOnly || !selectedChecklists || selectedChecklists.sceneId !== sourceSceneId) return;
    const chosen = items.filter((i) => selectedChecklists.ids.includes(i.id));
    if (chosen.length === 0) return;
    try {
      await api.batchUpdateChecklistItems(
        snapshot.project.id,
        chosen.map((i) => ({
          id: i.id,
          title: i.title,
          unit_id: patch.unit_id !== undefined ? patch.unit_id : i.unit_id,
          is_critical: patch.is_critical !== undefined ? patch.is_critical : i.is_critical,
        })),
        identity
      );
      await onRefresh();
      onNotify(`已一次修改 ${chosen.length} 條檢核項目`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '批次修改檢核項目失敗', 'error');
    }
  };

  return (
    <div>
      <div className="sub-tabs">
        <button
          type="button"
          className={`sub-tab-btn ${subTab === 'scenes' ? 'active' : ''}`}
          onClick={() => setSubTab('scenes')}
        >
          <Layers size={15} style={{ verticalAlign: '-2px', marginRight: 5 }} />
          場景與檢核項目（{snapshot.scenes.length}）
        </button>
        <button
          type="button"
          className={`sub-tab-btn ${subTab === 'units' ? 'active' : ''}`}
          onClick={() => setSubTab('units')}
        >
          <Building2 size={15} style={{ verticalAlign: '-2px', marginRight: 5 }} />
          演習編組（{snapshot.units.length}）
        </button>
        <button
          type="button"
          className={`sub-tab-btn ${subTab === 'staff' ? 'active' : ''}`}
          onClick={() => setSubTab('staff')}
        >
          <Users size={15} style={{ verticalAlign: '-2px', marginRight: 5 }} />
          工作人員名冊（{snapshot.staff.length}）
        </button>
        <button
          type="button"
          className={`sub-tab-btn ${subTab === 'project' ? 'active' : ''}`}
          onClick={() => setSubTab('project')}
        >
          <Settings2 size={15} style={{ verticalAlign: '-2px', marginRight: 5 }} />
          專案基本資訊與通關碼
        </button>
      </div>

      {/* Sub-tab: Project Settings */}
      {subTab === 'project' && (
        <section className="panel">
          <div className="panel-header">
            <h2 className="panel-title">演習專案基本資訊</h2>
          </div>
          <form className="panel-body" onSubmit={handleSaveProject}>
            <div className="form-grid">
              <div className="field-group full">
                <label className="field-label" htmlFor="setup-proj-name">
                  演習專案名稱 *
                </label>
                <input
                  id="setup-proj-name"
                  className="input"
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  required
                />
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="setup-proj-start">
                  演習開始時間
                </label>
                <input
                  id="setup-proj-start"
                  className="input"
                  type="datetime-local"
                  value={pStart}
                  onChange={(e) => setPStart(e.target.value)}
                />
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="setup-proj-end">
                  演習結束時間
                </label>
                <input
                  id="setup-proj-end"
                  className="input"
                  type="datetime-local"
                  value={pEnd}
                  onChange={(e) => setPEnd(e.target.value)}
                />
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="setup-proj-director">
                  演習負責人／總場控
                </label>
                <input
                  id="setup-proj-director"
                  className="input"
                  value={pDirector}
                  onChange={(e) => setPDirector(e.target.value)}
                />
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="setup-proj-loc">
                  演習地點
                </label>
                <input
                  id="setup-proj-loc"
                  className="input"
                  value={pLocation}
                  onChange={(e) => setPLocation(e.target.value)}
                />
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="setup-proj-status">
                  目前專案狀態
                </label>
                <select
                  id="setup-proj-status"
                  className="select"
                  value={pStatus}
                  onChange={(e) => setPStatus(e.target.value as ProjectStatus)}
                >
                  <option value="draft">籌備中</option>
                  <option value="active">演習進行中</option>
                  <option value="completed">已結束</option>
                </select>
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="setup-proj-pin">
                  場控編輯通關密碼（留空代表可直接編輯）
                </label>
                <input
                  id="setup-proj-pin"
                  className="input mono"
                  placeholder="例如：2026（選填）"
                  value={pAccessCode}
                  onChange={(e) => setPAccessCode(e.target.value)}
                  disabled={readOnly}
                />
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="setup-proj-visitor-pin">
                  訪客唯讀 PIN 碼（輸入後僅能觀看不能編輯）
                </label>
                <input
                  id="setup-proj-visitor-pin"
                  className="input mono"
                  placeholder="例如：0000（選填）"
                  value={pVisitorCode}
                  onChange={(e) => setPVisitorCode(e.target.value)}
                  disabled={readOnly}
                />
              </div>
              <div className="field-group full">
                <label className="field-label" htmlFor="setup-proj-desc">
                  演習概要說明
                </label>
                <textarea
                  id="setup-proj-desc"
                  className="textarea"
                  value={pDesc}
                  onChange={(e) => setPDesc(e.target.value)}
                  disabled={readOnly}
                />
              </div>
            </div>
            {!readOnly && (
              <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end' }}>
                <button type="submit" id="btn-save-project-settings" className="btn btn-primary">
                  <Save size={15} /> 儲存專案設定
                </button>
              </div>
            )}
          </form>
        </section>
      )}

      {/* Sub-tab: Participating Units */}
      {subTab === 'units' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(280px, 380px) minmax(0, 1fr)', gap: 18, alignItems: 'start' }}>
          <section className="panel">
            <div className="panel-header">
              <h2 className="panel-title">新增演習編組</h2>
            </div>
            <form className="panel-body" onSubmit={handleAddUnit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="field-group">
                <label className="field-label" htmlFor="unit-group-select">
                  編組類別 *
                </label>
                <select
                  id="unit-group-select"
                  className="select"
                  value={uGroupType}
                  onChange={(e) => {
                    const nextType = e.target.value as UnitGroupType;
                    setUGroupType(nextType);
                    const nextIsCtrl = nextType === 'white' && uName.includes('場控');
                    setUIsControlGroup(nextIsCtrl);
                    if (nextIsCtrl) setUControllerIds([]);
                  }}
                >
                  {(Object.keys(UNIT_GROUP_LABELS) as UnitGroupType[]).map((gt) => (
                    <option key={gt} value={gt}>
                      {UNIT_GROUP_LABELS[gt]}
                    </option>
                  ))}
                </select>
                {uGroupType === 'white' && (
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      fontSize: 12.5,
                      color: 'var(--ink-secondary)',
                      marginTop: 6,
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={uIsControlGroup}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setUIsControlGroup(checked);
                        if (checked) setUControllerIds([]);
                      }}
                    />
                    此為「場控組」（演員組等請勿勾選）
                  </label>
                )}
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="unit-name-input">
                  編組／單位名稱 *
                </label>
                <input
                  id="unit-name-input"
                  className="input"
                  placeholder="例如：緊急救護組"
                  value={uName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setUName(val);
                    if (uGroupType === 'white') {
                      if (val.includes('場控')) {
                        setUIsControlGroup(true);
                        setUControllerIds([]);
                      } else if (val.includes('演員')) {
                        setUIsControlGroup(false);
                      }
                    }
                  }}
                  required
                />
              </div>
              <div className="form-grid">
                <div className="field-group">
                  <label className="field-label" htmlFor="unit-code-input">
                    單位代碼
                  </label>
                  <input
                    id="unit-code-input"
                    className="input mono"
                    placeholder="例如：EMS"
                    value={uCode}
                    onChange={(e) => setUCode(e.target.value)}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="unit-contact-input">
                    帶隊官
                  </label>
                  <input
                    id="unit-contact-input"
                    className="input"
                    placeholder="例如：張組長"
                    value={uContact}
                    onChange={(e) => setUContact(e.target.value)}
                  />
                </div>
              </div>
              {uGroupType === 'white' && uIsControlGroup ? (
                <div
                  style={{
                    fontSize: 12.5,
                    color: 'var(--ink-secondary)',
                    background: 'var(--surface-2)',
                    padding: '8px 10px',
                    borderRadius: 'var(--radius-md)',
                  }}
                >
                  White「場控組」為常駐單位，無需設定「場控負責」。
                </div>
              ) : (
                <div className="field-group">
                  <span className="field-label">場控負責（從工作人員名冊複選）</span>
                  {snapshot.staff.length === 0 ? (
                    <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                      尚未建立工作人員名冊，請先至「工作人員名冊」新增後即可選取。
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {snapshot.staff.map((m) => {
                        const selected = uControllerIds.includes(m.id);
                        return (
                          <button
                            key={m.id}
                            type="button"
                            className={`btn btn-sm ${selected ? 'btn-primary' : 'btn-secondary'}`}
                            onClick={() =>
                              setUControllerIds(toggleControllerId(uControllerIds, m.id))
                            }
                          >
                            {selected ? '✓ ' : ''}
                            {m.name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
              <div className="field-group">
                <span className="field-label">代表色標</span>
                <div className="color-swatches">
                  {UNIT_COLOR_PRESETS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className={`color-swatch ${uColor === c ? 'active' : ''}`}
                      style={{ background: c }}
                      onClick={() => setUColor(c)}
                      aria-label={`選擇顏色 ${c}`}
                    />
                  ))}
                </div>
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="unit-notes-input">
                  職責說明
                </label>
                <input
                  id="unit-notes-input"
                  className="input"
                  placeholder="簡述本組負責任務"
                  value={uNotes}
                  onChange={(e) => setUNotes(e.target.value)}
                />
              </div>
              <button type="submit" id="btn-add-unit" className="btn btn-primary" disabled={readOnly}>
                <Plus size={15} /> 加入演習編組
              </button>
            </form>
          </section>

          <section className="panel">
            <div className="panel-header">
              <div>
                <h2 className="panel-title">已設定演習編組清單</h2>
                {!readOnly && !batchUnits && (
                  <span style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                    點擊任一列即可單筆修改，或點右側「批次編輯」一次修改全部
                  </span>
                )}
              </div>
              {!readOnly && snapshot.units.length > 0 && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {batchUnits ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setBatchUnits(null);
                          setBatchUnitSelected([]);
                        }}
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        id="btn-save-batch-units"
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                          setBatchUnitSelected([]);
                          void handleSaveBatchUnits();
                        }}
                      >
                        <Save size={14} /> 全部儲存變更
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      id="btn-batch-edit-units"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        setBatchUnitSelected([]);
                        startBatchEditUnits();
                      }}
                    >
                      <Pencil size={14} /> 批次編輯
                    </button>
                  )}
                </div>
              )}
            </div>
            {batchUnits && (
              <div
                style={{
                  background: 'var(--brand-soft)',
                  borderBottom: '1px solid var(--border-subtle)',
                  padding: '10px 14px',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <strong style={{ fontSize: 12.5, color: 'var(--brand-strong)' }}>
                  {batchUnitSelected.length > 0
                    ? `已勾選 ${batchUnitSelected.length} 組（一次套用至勾選項目）：`
                    : '勾選左側核取方塊可一次修改多個編組：'}
                </strong>
                <select
                  className="select"
                  style={{ width: 'auto', minWidth: 130 }}
                  value={bulkUnitGroupType}
                  onChange={(e) => {
                    const nextType = e.target.value as UnitGroupType;
                    setBulkUnitGroupType(nextType);
                    if (nextType !== 'white') setBulkUnitIsCtrl(false);
                  }}
                >
                  {(Object.keys(UNIT_GROUP_SHORT) as UnitGroupType[]).map((gt) => (
                    <option key={gt} value={gt}>
                      {UNIT_GROUP_SHORT[gt]}
                    </option>
                  ))}
                </select>
                {bulkUnitGroupType === 'white' && (
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
                    <input
                      type="checkbox"
                      checked={bulkUnitIsCtrl}
                      onChange={(e) => setBulkUnitIsCtrl(e.target.checked)}
                    />
                    場控組
                  </label>
                )}
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={batchUnitSelected.length === 0}
                  onClick={() => {
                    const sel = new Set(batchUnitSelected);
                    const isCtrl = bulkUnitGroupType === 'white' && bulkUnitIsCtrl;
                    setBatchUnits(
                      batchUnits.map((u) =>
                        sel.has(u.id)
                          ? {
                              ...u,
                              group_type: bulkUnitGroupType,
                              is_control_group: isCtrl,
                              controller_ids: isCtrl ? [] : u.controller_ids,
                            }
                          : u
                      )
                    );
                  }}
                >
                  套用類別
                </button>
                <span style={{ width: 1, height: 20, background: 'var(--border-subtle)' }} />
                <div className="color-swatches" style={{ gap: 4 }}>
                  {UNIT_COLOR_PRESETS.slice(0, 5).map((c) => (
                    <button
                      key={c}
                      type="button"
                      className={`color-swatch ${bulkUnitColor === c ? 'active' : ''}`}
                      style={{ background: c, width: 18, height: 18 }}
                      onClick={() => setBulkUnitColor(c)}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={batchUnitSelected.length === 0}
                  onClick={() => {
                    const sel = new Set(batchUnitSelected);
                    setBatchUnits(
                      batchUnits.map((u) => (sel.has(u.id) ? { ...u, color_tag: bulkUnitColor } : u))
                    );
                  }}
                >
                  套用色標
                </button>
                {snapshot.staff.length > 0 && (
                  <>
                    <span style={{ width: 1, height: 20, background: 'var(--border-subtle)' }} />
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
                      {snapshot.staff.map((m) => {
                        const chosen = bulkUnitControllerIds.includes(m.id);
                        return (
                          <button
                            key={m.id}
                            type="button"
                            className={`btn btn-sm ${chosen ? 'btn-primary' : 'btn-secondary'}`}
                            style={{ padding: '2px 7px', fontSize: 11.5 }}
                            onClick={() =>
                              setBulkUnitControllerIds(toggleControllerId(bulkUnitControllerIds, m.id))
                            }
                          >
                            {chosen ? '✓ ' : ''}
                            {m.name}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={batchUnitSelected.length === 0}
                        onClick={() => {
                          const sel = new Set(batchUnitSelected);
                          setBatchUnits(
                            batchUnits.map((u) =>
                              sel.has(u.id) && !(u.group_type === 'white' && u.is_control_group)
                                ? { ...u, controller_ids: [...bulkUnitControllerIds] }
                                : u
                            )
                          );
                        }}
                      >
                        套用場控負責
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    {batchUnits && (
                      <th style={{ width: 34 }}>
                        <input
                          type="checkbox"
                          aria-label="全選演習編組"
                          checked={
                            batchUnits.length > 0 &&
                            batchUnitSelected.length === batchUnits.length
                          }
                          onChange={(e) =>
                            setBatchUnitSelected(
                              e.target.checked ? batchUnits.map((u) => u.id) : []
                            )
                          }
                        />
                      </th>
                    )}
                    <th>類別</th>
                    <th>編組名稱</th>
                    <th>代碼</th>
                    <th>帶隊官</th>
                    <th>場控負責</th>
                    <th>職責說明</th>
                    {(!readOnly || batchUnits) && (
                      <th style={{ textAlign: 'right' }}>{batchUnits ? '色標' : '操作'}</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {snapshot.units.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="empty-state">
                        尚未新增演習編組
                      </td>
                    </tr>
                  ) : batchUnits ? (
                    batchUnits.map((u, idx) => (
                      <tr key={u.id}>
                        <td>
                          <input
                            type="checkbox"
                            checked={batchUnitSelected.includes(u.id)}
                            onChange={() =>
                              setBatchUnitSelected((prev) =>
                                prev.includes(u.id)
                                  ? prev.filter((id) => id !== u.id)
                                  : [...prev, u.id]
                              )
                            }
                            aria-label={`勾選 ${u.name}`}
                          />
                        </td>
                        <td>
                          <select
                            className="select"
                            style={{ minWidth: 115 }}
                            value={u.group_type}
                            onChange={(e) => {
                              const nextType = e.target.value as UnitGroupType;
                              const nextIsCtrl = nextType === 'white' && u.name.includes('場控');
                              const next = [...batchUnits];
                              next[idx] = {
                                ...next[idx],
                                group_type: nextType,
                                is_control_group: nextIsCtrl,
                                controller_ids: nextIsCtrl ? [] : next[idx].controller_ids,
                              };
                              setBatchUnits(next);
                            }}
                            aria-label="編組類別"
                          >
                            {(Object.keys(UNIT_GROUP_SHORT) as UnitGroupType[]).map((gt) => (
                              <option key={gt} value={gt}>
                                {UNIT_GROUP_SHORT[gt]}
                              </option>
                            ))}
                          </select>
                          {u.group_type === 'white' && (
                            <label
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 4,
                                fontSize: 11.5,
                                color: 'var(--ink-secondary)',
                                marginTop: 4,
                                cursor: 'pointer',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={u.is_control_group}
                                onChange={(e) => {
                                  const checked = e.target.checked;
                                  const next = [...batchUnits];
                                  next[idx] = {
                                    ...next[idx],
                                    is_control_group: checked,
                                    controller_ids: checked ? [] : next[idx].controller_ids,
                                  };
                                  setBatchUnits(next);
                                }}
                              />
                              場控組
                            </label>
                          )}
                        </td>
                        <td>
                          <input
                            className="input"
                            style={{ minWidth: 120 }}
                            value={u.name}
                            onChange={(e) => {
                              const next = [...batchUnits];
                              next[idx] = { ...next[idx], name: e.target.value };
                              setBatchUnits(next);
                            }}
                            aria-label="編組名稱"
                          />
                        </td>
                        <td>
                          <input
                            className="input mono"
                            style={{ width: 78 }}
                            value={u.code}
                            onChange={(e) => {
                              const next = [...batchUnits];
                              next[idx] = { ...next[idx], code: e.target.value };
                              setBatchUnits(next);
                            }}
                            aria-label="單位代碼"
                          />
                        </td>
                        <td>
                          <input
                            className="input"
                            style={{ width: 100 }}
                            value={u.contact_name}
                            onChange={(e) => {
                              const next = [...batchUnits];
                              next[idx] = { ...next[idx], contact_name: e.target.value };
                              setBatchUnits(next);
                            }}
                            aria-label="帶隊官"
                          />
                        </td>
                        <td style={{ minWidth: 180 }}>
                          {u.group_type === 'white' && u.is_control_group ? (
                            <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                              常駐（無此項目）
                            </span>
                          ) : snapshot.staff.length === 0 ? (
                            <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>無人員</span>
                          ) : (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                              {snapshot.staff.map((m) => {
                                const selected = u.controller_ids.includes(m.id);
                                return (
                                  <button
                                    key={m.id}
                                    type="button"
                                    className={`btn btn-sm ${selected ? 'btn-primary' : 'btn-secondary'}`}
                                    style={{ padding: '2px 7px', fontSize: 11.5 }}
                                    onClick={() => {
                                      const next = [...batchUnits];
                                      next[idx] = {
                                        ...next[idx],
                                        controller_ids: toggleControllerId(u.controller_ids, m.id),
                                      };
                                      setBatchUnits(next);
                                    }}
                                  >
                                    {selected ? '✓ ' : ''}
                                    {m.name}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </td>
                        <td>
                          <input
                            className="input"
                            style={{ minWidth: 130 }}
                            value={u.notes}
                            onChange={(e) => {
                              const next = [...batchUnits];
                              next[idx] = { ...next[idx], notes: e.target.value };
                              setBatchUnits(next);
                            }}
                            aria-label="職責說明"
                          />
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div className="color-swatches" style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                            {UNIT_COLOR_PRESETS.slice(0, 5).map((c) => (
                              <button
                                key={c}
                                type="button"
                                className={`color-swatch ${u.color_tag === c ? 'active' : ''}`}
                                style={{ background: c, width: 20, height: 20 }}
                                onClick={() => {
                                  const next = [...batchUnits];
                                  next[idx] = { ...next[idx], color_tag: c };
                                  setBatchUnits(next);
                                }}
                                aria-label={`選擇顏色 ${c}`}
                              />
                            ))}
                          </div>
                        </td>
                      </tr>
                    ))
                  ) : (
                    snapshot.units.map((u) => {
                      const gt: UnitGroupType = u.group_type || 'blue';
                      const isCtrl = isControlGroupUnit(u);
                      const controllers = isCtrl
                        ? []
                        : (u.controller_ids || [])
                            .map((id) => staffMap.get(id)?.name)
                            .filter(Boolean);
                      const groupBadgeClass =
                        gt === 'white'
                          ? 'badge badge-neutral'
                          : gt === 'red'
                          ? 'badge badge-danger'
                          : 'badge badge-brand';
                      const isOver = dragItem?.kind === 'unit' && dragOverId === u.id && dragItem.id !== u.id;
                      return (
                        <tr
                          key={u.id}
                          draggable={!readOnly}
                          onDragStart={() => setDragItem({ kind: 'unit', id: u.id })}
                          onDragOver={(e) => {
                            if (dragItem?.kind === 'unit') {
                              e.preventDefault();
                              setDragOverId(u.id);
                            }
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            void handleDropUnit(u.id);
                          }}
                          onDragEnd={() => {
                            setDragItem(null);
                            setDragOverId(null);
                          }}
                          style={{
                            cursor: readOnly ? 'default' : 'pointer',
                            boxShadow: isOver ? 'inset 0 2px 0 var(--brand)' : undefined,
                            background: isOver ? 'var(--brand-soft)' : undefined,
                          }}
                          onClick={() => !readOnly && openEditUnit(u)}
                        >
                          <td style={{ whiteSpace: 'nowrap' }}>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                              {!readOnly && (
                                <GripVertical
                                  size={14}
                                  style={{ color: 'var(--ink-muted)', cursor: 'grab' }}
                                  aria-label="拖曳調整順序"
                                />
                              )}
                              <span className={groupBadgeClass}>
                                {gt === 'white'
                                  ? isCtrl
                                    ? 'White（場控組）'
                                    : 'White（場景組）'
                                  : UNIT_GROUP_SHORT[gt]}
                              </span>
                            </span>
                          </td>
                          <td>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                              <span className="unit-dot" style={{ background: u.color_tag }} />
                              {u.name}
                            </span>
                          </td>
                          <td className="mono">{u.code || '—'}</td>
                          <td>{u.contact_name || '—'}</td>
                          <td>
                            {isCtrl ? (
                              <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                                常駐（無此項目）
                              </span>
                            ) : controllers.length > 0 ? (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                                {controllers.map((name, i) => (
                                  <span key={i} className="badge badge-brand">
                                    {name}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td style={{ color: 'var(--ink-secondary)' }}>{u.notes || '—'}</td>
                          {!readOnly && (
                            <td
                              style={{ textAlign: 'right', whiteSpace: 'nowrap' }}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                className="btn btn-ghost btn-icon"
                                onClick={() => openEditUnit(u)}
                                aria-label={`編輯 ${u.name}`}
                                title="編輯"
                              >
                                <Pencil size={15} />
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost btn-icon"
                                onClick={() => handleDeleteUnit(u.id, u.name)}
                                aria-label={`刪除 ${u.name}`}
                                title="刪除"
                              >
                                <Trash2 size={15} />
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {editingUnit && (
            <div className="modal-backdrop" role="dialog" aria-modal="true">
              <div className="modal-card" style={{ maxWidth: 500 }}>
                <div className="modal-header">
                  <h3>編輯演習編組 — {editingUnit.name}</h3>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    onClick={() => setEditingUnit(null)}
                    aria-label="關閉"
                  >
                    <X size={18} />
                  </button>
                </div>
                <form onSubmit={handleUpdateUnit}>
                  <div className="modal-body form-grid">
                    <div className="field-group full">
                      <label className="field-label" htmlFor="edit-unit-group">
                        編組類別 *
                      </label>
                      <select
                        id="edit-unit-group"
                        className="select"
                        value={editingUnit.group_type}
                        onChange={(e) => {
                          const nextType = e.target.value as UnitGroupType;
                          const nextIsCtrl = nextType === 'white' && editingUnit.name.includes('場控');
                          setEditingUnit({
                            ...editingUnit,
                            group_type: nextType,
                            is_control_group: nextIsCtrl,
                            controller_ids: nextIsCtrl ? [] : editingUnit.controller_ids,
                          });
                        }}
                      >
                        {(Object.keys(UNIT_GROUP_LABELS) as UnitGroupType[]).map((gt) => (
                          <option key={gt} value={gt}>
                            {UNIT_GROUP_LABELS[gt]}
                          </option>
                        ))}
                      </select>
                      {editingUnit.group_type === 'white' && (
                        <label
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            fontSize: 12.5,
                            color: 'var(--ink-secondary)',
                            marginTop: 6,
                            cursor: 'pointer',
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={editingUnit.is_control_group}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setEditingUnit({
                                ...editingUnit,
                                is_control_group: checked,
                                controller_ids: checked ? [] : editingUnit.controller_ids,
                              });
                            }}
                          />
                          此為「場控組」（演員組等請勿勾選）
                        </label>
                      )}
                    </div>
                    <div className="field-group full">
                      <label className="field-label" htmlFor="edit-unit-name">
                        編組／單位名稱 *
                      </label>
                      <input
                        id="edit-unit-name"
                        className="input"
                        value={editingUnit.name}
                        onChange={(e) =>
                          setEditingUnit({ ...editingUnit, name: e.target.value })
                        }
                        required
                        autoFocus
                      />
                    </div>
                    <div className="field-group">
                      <label className="field-label" htmlFor="edit-unit-code">
                        單位代碼
                      </label>
                      <input
                        id="edit-unit-code"
                        className="input mono"
                        value={editingUnit.code}
                        onChange={(e) =>
                          setEditingUnit({ ...editingUnit, code: e.target.value })
                        }
                      />
                    </div>
                    <div className="field-group">
                      <label className="field-label" htmlFor="edit-unit-contact">
                        帶隊官
                      </label>
                      <input
                        id="edit-unit-contact"
                        className="input"
                        value={editingUnit.contact_name}
                        onChange={(e) =>
                          setEditingUnit({
                            ...editingUnit,
                            contact_name: e.target.value,
                          })
                        }
                      />
                    </div>
                    {editingUnit.group_type === 'white' && editingUnit.is_control_group ? (
                      <div
                        className="field-group full"
                        style={{
                          fontSize: 12.5,
                          color: 'var(--ink-secondary)',
                          background: 'var(--surface-2)',
                          padding: '8px 10px',
                          borderRadius: 'var(--radius-md)',
                        }}
                      >
                        White「場控組」為常駐單位，無需設定「場控負責」。
                      </div>
                    ) : (
                      <div className="field-group full">
                        <span className="field-label">場控負責（從工作人員名冊複選）</span>
                        {snapshot.staff.length === 0 ? (
                          <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                            尚未建立工作人員名冊
                          </div>
                        ) : (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                            {snapshot.staff.map((m) => {
                              const selected = editingUnit.controller_ids.includes(m.id);
                              return (
                                <button
                                  key={m.id}
                                  type="button"
                                  className={`btn btn-sm ${selected ? 'btn-primary' : 'btn-secondary'}`}
                                  onClick={() =>
                                    setEditingUnit({
                                      ...editingUnit,
                                      controller_ids: toggleControllerId(
                                        editingUnit.controller_ids,
                                        m.id
                                      ),
                                    })
                                  }
                                >
                                  {selected ? '✓ ' : ''}
                                  {m.name}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                    <div className="field-group full">
                      <span className="field-label">代表色標</span>
                      <div className="color-swatches">
                        {UNIT_COLOR_PRESETS.map((c) => (
                          <button
                            key={c}
                            type="button"
                            className={`color-swatch ${editingUnit.color_tag === c ? 'active' : ''}`}
                            style={{ background: c }}
                            onClick={() =>
                              setEditingUnit({ ...editingUnit, color_tag: c })
                            }
                            aria-label={`選擇顏色 ${c}`}
                          />
                        ))}
                      </div>
                    </div>
                    <div className="field-group full">
                      <label className="field-label" htmlFor="edit-unit-notes">
                        職責說明
                      </label>
                      <input
                        id="edit-unit-notes"
                        className="input"
                        value={editingUnit.notes}
                        onChange={(e) =>
                          setEditingUnit({ ...editingUnit, notes: e.target.value })
                        }
                      />
                    </div>
                  </div>
                  <div className="modal-footer">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setEditingUnit(null)}
                    >
                      取消
                    </button>
                    <button type="submit" id="btn-save-edit-unit" className="btn btn-primary">
                      儲存修改
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Sub-tab: Staff Roster */}
      {subTab === 'staff' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(280px, 380px) minmax(0, 1fr)', gap: 18, alignItems: 'start' }}>
          <section className="panel">
            <div className="panel-header">
              <h2 className="panel-title">新增工作人員／教官</h2>
            </div>
            <form className="panel-body" onSubmit={handleAddStaff} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="field-group">
                <label className="field-label" htmlFor="staff-name-input">
                  姓名 *
                </label>
                <input
                  id="staff-name-input"
                  className="input"
                  placeholder="例如：林教官"
                  value={sName}
                  onChange={(e) => setSName(e.target.value)}
                  required
                />
              </div>
              <div className="form-grid">
                <div className="field-group">
                  <label className="field-label" htmlFor="staff-role-select">
                    角色任務
                  </label>
                  <select
                    id="staff-role-select"
                    className="select"
                    value={sRole}
                    onChange={(e) => setSRole(e.target.value as StaffRole)}
                  >
                    <option value="chief_controller">總場控</option>
                    <option value="instructor">場控教官</option>
                    <option value="logistics">後勤道具組</option>
                    <option value="participant">參演人員</option>
                    <option value="observer">觀摩／長官</option>
                  </select>
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="staff-unit-select">
                    所屬單位
                  </label>
                  <select
                    id="staff-unit-select"
                    className="select"
                    value={sUnitId}
                    onChange={(e) => setSUnitId(e.target.value)}
                  >
                    <option value="">不限單位</option>
                    {snapshot.units.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="staff-phone-input">
                    聯絡電話
                  </label>
                  <input
                    id="staff-phone-input"
                    className="input mono"
                    placeholder="0912-xxx-xxx"
                    value={sPhone}
                    onChange={(e) => setSPhone(e.target.value)}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="staff-radio-input">
                    無線電頻道
                  </label>
                  <input
                    id="staff-radio-input"
                    className="input mono"
                    placeholder="例如：CH-2"
                    value={sRadio}
                    onChange={(e) => setSRadio(e.target.value)}
                  />
                </div>
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="staff-notes-input">
                  備註（駐點位置等）
                </label>
                <input
                  id="staff-notes-input"
                  className="input"
                  value={sNotes}
                  onChange={(e) => setSNotes(e.target.value)}
                />
              </div>
              <button type="submit" id="btn-add-staff" className="btn btn-primary">
                <Plus size={15} /> 加入工作人員名冊
              </button>
            </form>
          </section>

          <section className="panel">
            <div className="panel-header">
              <div>
                <h2 className="panel-title">工作人員與通聯名冊</h2>
                {!readOnly && !batchStaff && (
                  <span style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                    點擊任一列即可單筆修改，或點右側「批次編輯」一次修改全部
                  </span>
                )}
              </div>
              {!readOnly && snapshot.staff.length > 0 && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {batchStaff ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setBatchStaff(null);
                          setBatchStaffSelected([]);
                        }}
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        id="btn-save-batch-staff"
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                          setBatchStaffSelected([]);
                          void handleSaveBatchStaff();
                        }}
                      >
                        <Save size={14} /> 全部儲存變更
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      id="btn-batch-edit-staff"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        setBatchStaffSelected([]);
                        startBatchEditStaff();
                      }}
                    >
                      <Pencil size={14} /> 批次編輯
                    </button>
                  )}
                </div>
              )}
            </div>
            {batchStaff && (
              <div
                style={{
                  background: 'var(--brand-soft)',
                  borderBottom: '1px solid var(--border-subtle)',
                  padding: '10px 14px',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <strong style={{ fontSize: 12.5, color: 'var(--brand-strong)' }}>
                  {batchStaffSelected.length > 0
                    ? `已勾選 ${batchStaffSelected.length} 人（一次套用至勾選人員）：`
                    : '勾選左側核取方塊可一次修改多位人員：'}
                </strong>
                <select
                  className="select"
                  style={{ width: 'auto', minWidth: 115 }}
                  value={bulkStaffRole}
                  onChange={(e) => setBulkStaffRole(e.target.value as StaffRole)}
                >
                  <option value="chief_controller">總場控</option>
                  <option value="instructor">場控教官</option>
                  <option value="logistics">後勤道具組</option>
                  <option value="participant">參演人員</option>
                  <option value="observer">觀摩／長官</option>
                </select>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={batchStaffSelected.length === 0}
                  onClick={() => {
                    const sel = new Set(batchStaffSelected);
                    setBatchStaff(
                      batchStaff.map((m) => (sel.has(m.id) ? { ...m, role: bulkStaffRole } : m))
                    );
                  }}
                >
                  套用角色
                </button>
                <span style={{ width: 1, height: 20, background: 'var(--border-subtle)' }} />
                <select
                  className="select"
                  style={{ width: 'auto', minWidth: 125 }}
                  value={bulkStaffUnitId}
                  onChange={(e) => setBulkStaffUnitId(e.target.value)}
                >
                  <option value="">不限編組</option>
                  {snapshot.units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={batchStaffSelected.length === 0}
                  onClick={() => {
                    const sel = new Set(batchStaffSelected);
                    setBatchStaff(
                      batchStaff.map((m) => (sel.has(m.id) ? { ...m, unit_id: bulkStaffUnitId } : m))
                    );
                  }}
                >
                  套用編組
                </button>
                <span style={{ width: 1, height: 20, background: 'var(--border-subtle)' }} />
                <input
                  className="input mono"
                  style={{ width: 95 }}
                  placeholder="頻道 CH-1"
                  value={bulkStaffRadio}
                  onChange={(e) => setBulkStaffRadio(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={batchStaffSelected.length === 0}
                  onClick={() => {
                    const sel = new Set(batchStaffSelected);
                    setBatchStaff(
                      batchStaff.map((m) =>
                        sel.has(m.id) ? { ...m, radio_channel: bulkStaffRadio } : m
                      )
                    );
                  }}
                >
                  套用頻道
                </button>
              </div>
            )}
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    {batchStaff && (
                      <th style={{ width: 34 }}>
                        <input
                          type="checkbox"
                          aria-label="全選工作人員"
                          checked={
                            batchStaff.length > 0 &&
                            batchStaffSelected.length === batchStaff.length
                          }
                          onChange={(e) =>
                            setBatchStaffSelected(
                              e.target.checked ? batchStaff.map((m) => m.id) : []
                            )
                          }
                        />
                      </th>
                    )}
                    <th>姓名</th>
                    <th>角色</th>
                    <th>所屬編組</th>
                    <th>無線電</th>
                    <th>電話</th>
                    <th>備註</th>
                    {!readOnly && !batchStaff && <th style={{ textAlign: 'right' }}>操作</th>}
                  </tr>
                </thead>
                <tbody>
                  {snapshot.staff.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="empty-state">
                        尚未建立工作人員名冊
                      </td>
                    </tr>
                  ) : batchStaff ? (
                    batchStaff.map((m, idx) => (
                      <tr key={m.id}>
                        <td>
                          <input
                            type="checkbox"
                            checked={batchStaffSelected.includes(m.id)}
                            onChange={() =>
                              setBatchStaffSelected((prev) =>
                                prev.includes(m.id)
                                  ? prev.filter((id) => id !== m.id)
                                  : [...prev, m.id]
                              )
                            }
                            aria-label={`勾選 ${m.name}`}
                          />
                        </td>
                        <td>
                          <input
                            className="input"
                            style={{ minWidth: 100 }}
                            value={m.name}
                            onChange={(e) => {
                              const next = [...batchStaff];
                              next[idx] = { ...next[idx], name: e.target.value };
                              setBatchStaff(next);
                            }}
                          />
                        </td>
                        <td>
                          <select
                            className="select"
                            style={{ minWidth: 115 }}
                            value={m.role}
                            onChange={(e) => {
                              const next = [...batchStaff];
                              next[idx] = { ...next[idx], role: e.target.value as StaffRole };
                              setBatchStaff(next);
                            }}
                          >
                            <option value="chief_controller">總場控</option>
                            <option value="instructor">場控教官</option>
                            <option value="logistics">後勤道具組</option>
                            <option value="participant">參演人員</option>
                            <option value="observer">觀摩／長官</option>
                          </select>
                        </td>
                        <td>
                          <select
                            className="select"
                            style={{ minWidth: 120 }}
                            value={m.unit_id}
                            onChange={(e) => {
                              const next = [...batchStaff];
                              next[idx] = { ...next[idx], unit_id: e.target.value };
                              setBatchStaff(next);
                            }}
                          >
                            <option value="">不限單位</option>
                            {snapshot.units.map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <input
                            className="input mono"
                            style={{ width: 85 }}
                            value={m.radio_channel}
                            onChange={(e) => {
                              const next = [...batchStaff];
                              next[idx] = { ...next[idx], radio_channel: e.target.value };
                              setBatchStaff(next);
                            }}
                          />
                        </td>
                        <td>
                          <input
                            className="input mono"
                            style={{ width: 120 }}
                            value={m.phone}
                            onChange={(e) => {
                              const next = [...batchStaff];
                              next[idx] = { ...next[idx], phone: e.target.value };
                              setBatchStaff(next);
                            }}
                          />
                        </td>
                        <td>
                          <input
                            className="input"
                            style={{ minWidth: 130 }}
                            value={m.notes}
                            onChange={(e) => {
                              const next = [...batchStaff];
                              next[idx] = { ...next[idx], notes: e.target.value };
                              setBatchStaff(next);
                            }}
                          />
                        </td>
                      </tr>
                    ))
                  ) : (
                    snapshot.staff.map((m) => (
                      <tr
                        key={m.id}
                        style={{ cursor: readOnly ? 'default' : 'pointer' }}
                        onClick={() => !readOnly && openEditStaff(m)}
                      >
                        <td style={{ fontWeight: 700 }}>{m.name}</td>
                        <td>
                          <span className="badge badge-brand">
                            {ROLE_LABELS[m.role] || m.role}
                          </span>
                        </td>
                        <td>{m.unit_id ? unitMap.get(m.unit_id)?.name || '—' : '全體'}</td>
                        <td className="mono">{m.radio_channel || '—'}</td>
                        <td className="mono">{m.phone || '—'}</td>
                        <td style={{ color: 'var(--ink-secondary)' }}>{m.notes || '—'}</td>
                        {!readOnly && (
                          <td
                            style={{ textAlign: 'right', whiteSpace: 'nowrap' }}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon"
                              onClick={() => openEditStaff(m)}
                              aria-label={`編輯 ${m.name}`}
                              title="編輯"
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon"
                              onClick={() => handleDeleteStaff(m.id, m.name)}
                              aria-label={`刪除 ${m.name}`}
                              title="刪除"
                            >
                              <Trash2 size={15} />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {editingStaff && (
            <div className="modal-backdrop" role="dialog" aria-modal="true">
              <div className="modal-card" style={{ maxWidth: 500 }}>
                <div className="modal-header">
                  <h3>編輯工作人員 — {editingStaff.name}</h3>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    onClick={() => setEditingStaff(null)}
                    aria-label="關閉"
                  >
                    <X size={18} />
                  </button>
                </div>
                <form onSubmit={handleUpdateStaff}>
                  <div className="modal-body form-grid">
                    <div className="field-group full">
                      <label className="field-label" htmlFor="edit-staff-name">
                        姓名 *
                      </label>
                      <input
                        id="edit-staff-name"
                        className="input"
                        value={editingStaff.name}
                        onChange={(e) =>
                          setEditingStaff({ ...editingStaff, name: e.target.value })
                        }
                        required
                        autoFocus
                      />
                    </div>
                    <div className="field-group">
                      <label className="field-label" htmlFor="edit-staff-role">
                        角色任務
                      </label>
                      <select
                        id="edit-staff-role"
                        className="select"
                        value={editingStaff.role}
                        onChange={(e) =>
                          setEditingStaff({
                            ...editingStaff,
                            role: e.target.value as StaffRole,
                          })
                        }
                      >
                        <option value="chief_controller">總場控</option>
                        <option value="instructor">場控教官</option>
                        <option value="logistics">後勤道具組</option>
                        <option value="participant">參演人員</option>
                        <option value="observer">觀摩／長官</option>
                      </select>
                    </div>
                    <div className="field-group">
                      <label className="field-label" htmlFor="edit-staff-unit">
                        所屬單位
                      </label>
                      <select
                        id="edit-staff-unit"
                        className="select"
                        value={editingStaff.unit_id}
                        onChange={(e) =>
                          setEditingStaff({ ...editingStaff, unit_id: e.target.value })
                        }
                      >
                        <option value="">不限單位</option>
                        {snapshot.units.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field-group">
                      <label className="field-label" htmlFor="edit-staff-phone">
                        聯絡電話
                      </label>
                      <input
                        id="edit-staff-phone"
                        className="input mono"
                        value={editingStaff.phone}
                        onChange={(e) =>
                          setEditingStaff({ ...editingStaff, phone: e.target.value })
                        }
                      />
                    </div>
                    <div className="field-group">
                      <label className="field-label" htmlFor="edit-staff-radio">
                        無線電頻道
                      </label>
                      <input
                        id="edit-staff-radio"
                        className="input mono"
                        value={editingStaff.radio_channel}
                        onChange={(e) =>
                          setEditingStaff({
                            ...editingStaff,
                            radio_channel: e.target.value,
                          })
                        }
                      />
                    </div>
                    <div className="field-group full">
                      <label className="field-label" htmlFor="edit-staff-notes">
                        備註（駐點位置等）
                      </label>
                      <input
                        id="edit-staff-notes"
                        className="input"
                        value={editingStaff.notes}
                        onChange={(e) =>
                          setEditingStaff({ ...editingStaff, notes: e.target.value })
                        }
                      />
                    </div>
                  </div>
                  <div className="modal-footer">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setEditingStaff(null)}
                    >
                      取消
                    </button>
                    <button type="submit" id="btn-save-edit-staff" className="btn btn-primary">
                      儲存修改
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Sub-tab: Scenes & Checklists */}
      {subTab === 'scenes' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Add New Scene Panel */}
          {!readOnly && (
            <section className="panel">
              <div className="panel-header">
                <h2 className="panel-title">新增演習場景</h2>
              </div>
              <form className="panel-body" onSubmit={handleAddScene}>
                <div className="form-grid">
                  <div className="field-group full">
                    <label className="field-label" htmlFor="scene-title-input">
                      場景名稱 *
                    </label>
                    <input
                      id="scene-title-input"
                      className="input"
                      placeholder="例如：情境五：二次災害應變與媒體聯防"
                      value={scTitle}
                      onChange={(e) => setScTitle(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label" htmlFor="scene-start-input">
                      預計開始時間
                    </label>
                    <input
                      id="scene-start-input"
                      className="input"
                      type="datetime-local"
                      value={scStart}
                      onChange={(e) => setScStart(e.target.value)}
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label" htmlFor="scene-end-input">
                      預計結束時間
                    </label>
                    <input
                      id="scene-end-input"
                      className="input"
                      type="datetime-local"
                      value={scEnd}
                      onChange={(e) => setScEnd(e.target.value)}
                    />
                  </div>
                  <div className="field-group full">
                    <span className="field-label">
                      本場參演編組（已排除場控組；僅勾選的編組才會列入「準備」稽核項目）
                    </span>
                    {snapshot.units.filter((u) => !isControlGroupUnit(u)).length === 0 ? (
                      <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                        尚未建立可參演之演習編組
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {snapshot.units
                          .filter((u) => !isControlGroupUnit(u))
                          .map((u) => {
                            const selected = scUnitIds.includes(u.id);
                            return (
                              <button
                                key={u.id}
                                type="button"
                                className={`btn btn-sm ${selected ? 'btn-primary' : 'btn-secondary'}`}
                                onClick={() => setScUnitIds(toggleControllerId(scUnitIds, u.id))}
                              >
                                {selected ? '✓ ' : ''}
                                {u.name}
                              </button>
                            );
                          })}
                      </div>
                    )}
                  </div>
                  <div className="field-group full">
                    <label className="field-label" htmlFor="scene-desc-input">
                      場景說明／演練重點
                    </label>
                    <input
                      id="scene-desc-input"
                      className="input"
                      placeholder="簡述此場景演練目標與應變內容"
                      value={scDesc}
                      onChange={(e) => setScDesc(e.target.value)}
                    />
                  </div>
                </div>
                <div style={{ marginTop: 14, display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="submit" id="btn-add-scene" className="btn btn-primary">
                    <Plus size={15} /> 建立新場景
                  </button>
                </div>
              </form>
            </section>
          )}

          {!readOnly && snapshot.scenes.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
              <span style={{ fontSize: 13, color: 'var(--ink-muted)' }}>
                {batchScenes
                  ? '直接修改所有場景順序、名稱、起迄時間與說明後，點擊右側「全部儲存變更」'
                  : '可點擊場景右側鉛筆圖示單筆編輯，或點「批次編輯場景」一次修改全部場景'}
              </span>
              <div style={{ display: 'flex', gap: 8 }}>
                {batchScenes ? (
                  <>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setBatchScenes(null)}
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      id="btn-save-batch-scenes"
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        setBatchSceneSelected([]);
                        void handleSaveBatchScenes();
                      }}
                    >
                      <Save size={14} /> 全部儲存變更
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    id="btn-batch-edit-scenes"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setBatchSceneSelected([]);
                      startBatchEditScenes();
                    }}
                  >
                    <Pencil size={14} /> 批次編輯場景
                  </button>
                )}
              </div>
            </div>
          )}

          {batchScenes ? (
            <section className="panel">
              <div className="panel-header">
                <h2 className="panel-title">批次編輯演習場景</h2>
              </div>
              <div
                style={{
                  background: 'var(--brand-soft)',
                  borderBottom: '1px solid var(--border-subtle)',
                  padding: '10px 14px',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <strong style={{ fontSize: 12.5, color: 'var(--brand-strong)' }}>
                  {batchSceneSelected.length > 0
                    ? `已勾選 ${batchSceneSelected.length} 個場景（一次套用參演編組）：`
                    : '勾選左側核取方塊可一次修改多個場景的參演編組：'}
                </strong>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                  {snapshot.units
                    .filter((u) => !isControlGroupUnit(u))
                    .map((u) => {
                      const chosen = bulkSceneUnitIds.includes(u.id);
                      return (
                        <button
                          key={u.id}
                          type="button"
                          className={`btn btn-sm ${chosen ? 'btn-primary' : 'btn-secondary'}`}
                          style={{ padding: '2px 7px', fontSize: 11.5 }}
                          onClick={() =>
                            setBulkSceneUnitIds(toggleControllerId(bulkSceneUnitIds, u.id))
                          }
                        >
                          {chosen ? '✓ ' : ''}
                          {u.name}
                        </button>
                      );
                    })}
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={batchSceneSelected.length === 0}
                  onClick={() => {
                    const sel = new Set(batchSceneSelected);
                    setBatchScenes(
                      batchScenes.map((sc) =>
                        sel.has(sc.id)
                          ? {
                              ...sc,
                              participating_unit_ids: Array.from(
                                new Set([...sc.participating_unit_ids, ...bulkSceneUnitIds])
                              ),
                            }
                          : sc
                      )
                    );
                  }}
                >
                  加入至勾選場景
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={batchSceneSelected.length === 0}
                  onClick={() => {
                    const sel = new Set(batchSceneSelected);
                    setBatchScenes(
                      batchScenes.map((sc) =>
                        sel.has(sc.id)
                          ? { ...sc, participating_unit_ids: [...bulkSceneUnitIds] }
                          : sc
                      )
                    );
                  }}
                >
                  覆蓋勾選場景
                </button>
              </div>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th style={{ width: 34 }}>
                        <input
                          type="checkbox"
                          aria-label="全選演習場景"
                          checked={
                            batchScenes.length > 0 &&
                            batchSceneSelected.length === batchScenes.length
                          }
                          onChange={(e) =>
                            setBatchSceneSelected(
                              e.target.checked ? batchScenes.map((s) => s.id) : []
                            )
                          }
                        />
                      </th>
                      <th>順序</th>
                      <th>場景名稱 *</th>
                      <th>本場參演編組</th>
                      <th>預計開始</th>
                      <th>預計結束</th>
                      <th>場景說明</th>
                    </tr>
                  </thead>
                  <tbody>
                    {batchScenes.map((sc, idx) => (
                      <tr key={sc.id}>
                        <td>
                          <input
                            type="checkbox"
                            checked={batchSceneSelected.includes(sc.id)}
                            onChange={() =>
                              setBatchSceneSelected((prev) =>
                                prev.includes(sc.id)
                                  ? prev.filter((id) => id !== sc.id)
                                  : [...prev, sc.id]
                              )
                            }
                            aria-label={`勾選 ${sc.title}`}
                          />
                        </td>
                        <td>
                          <input
                            className="input mono"
                            type="number"
                            min={1}
                            style={{ width: 68 }}
                            value={sc.sort_order}
                            onChange={(e) => {
                              const next = [...batchScenes];
                              next[idx] = { ...next[idx], sort_order: Number(e.target.value) };
                              setBatchScenes(next);
                            }}
                          />
                        </td>
                        <td>
                          <input
                            className="input"
                            style={{ minWidth: 160 }}
                            value={sc.title}
                            onChange={(e) => {
                              const next = [...batchScenes];
                              next[idx] = { ...next[idx], title: e.target.value };
                              setBatchScenes(next);
                            }}
                          />
                        </td>
                        <td style={{ minWidth: 180 }}>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                            {snapshot.units
                              .filter((u) => !isControlGroupUnit(u))
                              .map((u) => {
                                const selected = sc.participating_unit_ids.includes(u.id);
                                return (
                                  <button
                                    key={u.id}
                                    type="button"
                                    className={`btn btn-sm ${selected ? 'btn-primary' : 'btn-secondary'}`}
                                    style={{ padding: '2px 7px', fontSize: 11.5 }}
                                    onClick={() => {
                                      const next = [...batchScenes];
                                      next[idx] = {
                                        ...next[idx],
                                        participating_unit_ids: toggleControllerId(
                                          sc.participating_unit_ids,
                                          u.id
                                        ),
                                      };
                                      setBatchScenes(next);
                                    }}
                                  >
                                    {selected ? '✓ ' : ''}
                                    {u.name}
                                  </button>
                                );
                              })}
                          </div>
                        </td>
                        <td>
                          <input
                            className="input"
                            type="datetime-local"
                            value={sc.planned_start}
                            onChange={(e) => {
                              const next = [...batchScenes];
                              next[idx] = { ...next[idx], planned_start: e.target.value };
                              setBatchScenes(next);
                            }}
                          />
                        </td>
                        <td>
                          <input
                            className="input"
                            type="datetime-local"
                            value={sc.planned_end}
                            onChange={(e) => {
                              const next = [...batchScenes];
                              next[idx] = { ...next[idx], planned_end: e.target.value };
                              setBatchScenes(next);
                            }}
                          />
                        </td>
                        <td>
                          <input
                            className="input"
                            style={{ minWidth: 150 }}
                            value={sc.description}
                            onChange={(e) => {
                              const next = [...batchScenes];
                              next[idx] = { ...next[idx], description: e.target.value };
                              setBatchScenes(next);
                            }}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : (
            /* Existing Scenes & Checklist Editor */
            snapshot.scenes.map((sc) => {
              const isOpen = expandedSceneId === sc.id;
              const participatableUnits = snapshot.units.filter((u) => !isControlGroupUnit(u));
              const selectedSet = new Set(sc.participating_unit_ids || []);
              const sceneUnits = participatableUnits.filter((u) => selectedSet.has(u.id));
              const unselectedSceneUnits = participatableUnits.filter((u) => !selectedSet.has(u.id));
              const isSceneOver =
                dragItem?.kind === 'scene' && dragOverId === sc.id && dragItem.id !== sc.id;
              return (
                <section
                  key={sc.id}
                  className="panel"
                  onDragOver={(e) => {
                    if (dragItem?.kind === 'scene') {
                      e.preventDefault();
                      setDragOverId(sc.id);
                    }
                  }}
                  onDrop={(e) => {
                    if (dragItem?.kind === 'scene') {
                      e.preventDefault();
                      void handleDropScene(sc.id);
                    }
                  }}
                  style={{
                    borderTop: isSceneOver ? '3px solid var(--brand)' : undefined,
                  }}
                >
                  <div
                    className="panel-header"
                    draggable={!readOnly}
                    onDragStart={() => setDragItem({ kind: 'scene', id: sc.id })}
                    onDragEnd={() => {
                      setDragItem(null);
                      setDragOverId(null);
                    }}
                    style={{ cursor: 'pointer' }}
                    onClick={() => setExpandedSceneId(isOpen ? null : sc.id)}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        {!readOnly && (
                          <GripVertical
                            size={16}
                            style={{ color: 'var(--ink-muted)', cursor: 'grab' }}
                            aria-label="拖曳調整場景順序"
                          />
                        )}
                        <span className="badge badge-brand mono">#{sc.sort_order}</span>
                        <h3 className="panel-title">{sc.title}</h3>
                        <span className="badge badge-neutral">
                          {sc.checklist_items.length} 條檢核項目
                        </span>
                        <span className="badge badge-ok">
                          參演 {sceneUnits.length} 組
                        </span>
                      </div>
                      <div className="mono" style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 3 }}>
                        預計時間：{formatPlannedRange(sc.planned_start, sc.planned_end)}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          setExpandedSceneId(isOpen ? null : sc.id);
                        }}
                      >
                        <ClipboardList size={14} /> {isOpen ? '收合檢核編輯' : '管理檢核項目'}
                      </button>
                      {!readOnly && (
                        <>
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditScene(sc);
                            }}
                            aria-label={`編輯場景 ${sc.title}`}
                            title="編輯場景"
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteScene(sc.id, sc.title);
                            }}
                            aria-label={`刪除場景 ${sc.title}`}
                            title="刪除場景"
                          >
                            <Trash2 size={15} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                {isOpen && (
                  <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    {/* Auto-generated Preparation Readiness Items for Participating Units */}
                    <div
                      style={{
                        background: 'var(--ok-bg)',
                        border: '1px solid hsl(152, 42%, 82%)',
                        borderRadius: 'var(--radius-md)',
                        padding: '10px 14px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--ok)' }}>
                        自動帶入之「準備」稽核項目（僅點選的編組會列入，點擊下方可即時增減）：
                      </div>
                      <div>
                        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-secondary)', marginBottom: 4 }}>
                          目前已列入（{sceneUnits.length} 組{!readOnly ? '・點擊可取消' : ''}）：
                        </div>
                        {sceneUnits.length === 0 ? (
                          <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                            尚未列入任何編組，請從下方未帶入編組點選加入
                          </div>
                        ) : (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                            {sceneUnits.map((u) => (
                              <button
                                key={u.id}
                                type="button"
                                disabled={readOnly}
                                className="btn btn-sm btn-primary"
                                style={{ gap: 6 }}
                                onClick={() => void handleToggleSceneUnit(sc, u.id)}
                                title={readOnly ? u.name : '點擊取消列入此編組'}
                              >
                                <span className="unit-dot" style={{ background: u.color_tag, border: '1px solid rgba(255,255,255,0.6)' }} />
                                ✓ 【準備】{u.name} 準備就緒確認
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                      {unselectedSceneUnits.length > 0 && (
                        <div style={{ marginTop: 4 }}>
                          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)', marginBottom: 4 }}>
                            未帶入編組（{unselectedSceneUnits.length} 組{!readOnly ? '・點擊可加入' : ''}）：
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                            {unselectedSceneUnits.map((u) => (
                              <button
                                key={u.id}
                                type="button"
                                disabled={readOnly}
                                className="btn btn-sm btn-secondary"
                                style={{ gap: 6 }}
                                onClick={() => void handleToggleSceneUnit(sc, u.id)}
                                title={readOnly ? u.name : '點擊加入此編組'}
                              >
                                <span className="unit-dot" style={{ background: u.color_tag }} />
                                + {u.name}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Add checklist item form */}
                    <form
                      onSubmit={(e) => handleAddChecklist(e, sc.id)}
                      style={{
                        background: 'var(--bg-canvas)',
                        padding: 14,
                        borderRadius: 'var(--radius-md)',
                        border: '1px solid var(--border-subtle)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                        <strong style={{ fontSize: 13.5 }}>新增檢核項目至此場景</strong>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => setBatchMode(!batchMode)}
                        >
                          <ListPlus size={14} />{' '}
                          {batchMode ? '切換回單筆新增' : '多行批次貼上模式'}
                        </button>
                      </div>

                      {batchMode ? (
                        <textarea
                          className="textarea"
                          placeholder="每行輸入一條檢核項目，一次按新增即可全部建立..."
                          value={ciBatchText}
                          onChange={(e) => setCiBatchText(e.target.value)}
                        />
                      ) : (
                        <input
                          className="input"
                          placeholder="輸入檢核項目內容（例如：確認指揮官已進駐前進指揮所）"
                          value={ciTitle}
                          onChange={(e) => setCiTitle(e.target.value)}
                        />
                      )}

                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                        <select
                          className="select"
                          style={{ width: 'auto', minWidth: 180 }}
                          value={ciUnitId}
                          onChange={(e) => setCiUnitId(e.target.value)}
                        >
                          <option value="">負責單位：全體／不限</option>
                          {snapshot.units.map((u) => (
                            <option key={u.id} value={u.id}>
                              負責單位：{u.name}
                            </option>
                          ))}
                        </select>

                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13.5, fontWeight: 600 }}>
                          <input
                            type="checkbox"
                            checked={ciCritical}
                            onChange={(e) => setCiCritical(e.target.checked)}
                          />
                          標記為關鍵項目
                        </label>

                        <button type="submit" className="btn btn-primary btn-sm" style={{ marginLeft: 'auto' }}>
                          <Plus size={14} /> {batchMode ? '批次新增' : '加入項目'}
                        </button>
                      </div>
                    </form>

                    {/* Existing items */}
                    {sc.checklist_items.length === 0 ? (
                      <div className="empty-state" style={{ padding: 20 }}>
                        此場景尚無檢核項目，請由上方表單新增。
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {!readOnly && (
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                            <span style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                              {batchChecklists?.sceneId === sc.id
                                ? '勾選多筆後可上方一次套用，或直接修改下方內容後按「全部儲存變更」'
                                : '勾選可複製到其他場景或一次修改；點擊任一列可單筆編輯'}
                            </span>
                            <div style={{ display: 'flex', gap: 8 }}>
                              {batchChecklists?.sceneId === sc.id ? (
                                <>
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => {
                                      setBatchChecklists(null);
                                      setBatchChecklistSelected([]);
                                    }}
                                  >
                                    取消
                                  </button>
                                  <button
                                    type="button"
                                    id={`btn-save-batch-checklists-${sc.id}`}
                                    className="btn btn-primary btn-sm"
                                    onClick={handleSaveBatchChecklists}
                                  >
                                    <Save size={14} /> 全部儲存變更
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  id={`btn-batch-edit-checklists-${sc.id}`}
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => startBatchEditChecklists(sc.id, sc.checklist_items)}
                                >
                                  <Pencil size={14} /> 批次編輯檢核
                                </button>
                              )}
                            </div>
                          </div>
                        )}

                        {!readOnly &&
                          batchChecklists?.sceneId !== sc.id &&
                          selectedChecklists?.sceneId === sc.id &&
                          selectedChecklists.ids.length > 0 && (
                            <div
                              style={{
                                background: 'var(--brand-soft)',
                                border: '1px solid var(--brand)',
                                borderRadius: 'var(--radius-md)',
                                padding: '10px 12px',
                                display: 'flex',
                                flexWrap: 'wrap',
                                alignItems: 'center',
                                gap: 8,
                              }}
                            >
                              <strong style={{ fontSize: 13, color: 'var(--brand-strong)' }}>
                                已選 {selectedChecklists.ids.length} 條項目
                              </strong>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => setSelectedChecklists(null)}
                              >
                                取消選取
                              </button>
                              <span style={{ width: 1, height: 20, background: 'var(--border-subtle)' }} />
                              <select
                                className="select"
                                style={{ width: 'auto', minWidth: 160 }}
                                value={copyTargetSceneId}
                                onChange={(e) => setCopyTargetSceneId(e.target.value)}
                                aria-label="複製到目標場景"
                              >
                                <option value="">選擇目標場景…</option>
                                {snapshot.scenes
                                  .filter((s) => s.id !== sc.id)
                                  .map((s) => (
                                    <option key={s.id} value={s.id}>
                                      #{s.sort_order} {s.title}
                                    </option>
                                  ))}
                              </select>
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => void handleCopySelectedChecklists(sc.id, sc.checklist_items)}
                              >
                                <Copy size={13} /> 複製到目標場景
                              </button>
                              <span style={{ width: 1, height: 20, background: 'var(--border-subtle)' }} />
                              <select
                                className="select"
                                style={{ width: 'auto', minWidth: 140 }}
                                value={bulkChecklistUnitId}
                                onChange={(e) => setBulkChecklistUnitId(e.target.value)}
                                aria-label="批次指定負責單位"
                              >
                                <option value="">全體／共同</option>
                                {snapshot.units.map((u) => (
                                  <option key={u.id} value={u.id}>
                                    {u.name}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() =>
                                  void handleBulkUpdateSelectedChecklists(sc.id, sc.checklist_items, {
                                    unit_id: bulkChecklistUnitId ? Number(bulkChecklistUnitId) : null,
                                  })
                                }
                              >
                                套用單位
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() =>
                                  void handleBulkUpdateSelectedChecklists(sc.id, sc.checklist_items, {
                                    is_critical: true,
                                  })
                                }
                              >
                                設為關鍵
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() =>
                                  void handleBulkUpdateSelectedChecklists(sc.id, sc.checklist_items, {
                                    is_critical: false,
                                  })
                                }
                              >
                                設為一般
                              </button>
                            </div>
                          )}

                        {!readOnly &&
                          batchChecklists?.sceneId === sc.id &&
                          batchChecklistSelected.length > 0 && (
                            <div
                              style={{
                                background: 'var(--brand-soft)',
                                border: '1px solid var(--brand)',
                                borderRadius: 'var(--radius-md)',
                                padding: '10px 12px',
                                display: 'flex',
                                flexWrap: 'wrap',
                                alignItems: 'center',
                                gap: 8,
                              }}
                            >
                              <strong style={{ fontSize: 13, color: 'var(--brand-strong)' }}>
                                已勾選 {batchChecklistSelected.length} 條（套用後按全部儲存）
                              </strong>
                              <select
                                className="select"
                                style={{ width: 'auto', minWidth: 140 }}
                                value={bulkChecklistUnitId}
                                onChange={(e) => setBulkChecklistUnitId(e.target.value)}
                              >
                                <option value="">全體／共同</option>
                                {snapshot.units.map((u) => (
                                  <option key={u.id} value={u.id}>
                                    {u.name}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => {
                                  const sel = new Set(batchChecklistSelected);
                                  setBatchChecklists({
                                    ...batchChecklists,
                                    items: batchChecklists.items.map((it) =>
                                      sel.has(it.id) ? { ...it, unit_id: bulkChecklistUnitId } : it
                                    ),
                                  });
                                }}
                              >
                                套用負責單位
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => {
                                  const sel = new Set(batchChecklistSelected);
                                  setBatchChecklists({
                                    ...batchChecklists,
                                    items: batchChecklists.items.map((it) =>
                                      sel.has(it.id) ? { ...it, is_critical: true } : it
                                    ),
                                  });
                                }}
                              >
                                設為關鍵
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => {
                                  const sel = new Set(batchChecklistSelected);
                                  setBatchChecklists({
                                    ...batchChecklists,
                                    items: batchChecklists.items.map((it) =>
                                      sel.has(it.id) ? { ...it, is_critical: false } : it
                                    ),
                                  });
                                }}
                              >
                                取消關鍵
                              </button>
                            </div>
                          )}

                        <div className="table-wrap">
                          <table className="data-table">
                            <thead>
                              <tr>
                                {!readOnly && (
                                  <th style={{ width: 34 }}>
                                    <input
                                      type="checkbox"
                                      aria-label="全選檢核項目"
                                      checked={
                                        batchChecklists?.sceneId === sc.id
                                          ? batchChecklists.items.length > 0 &&
                                            batchChecklistSelected.length === batchChecklists.items.length
                                          : sc.checklist_items.length > 0 &&
                                            selectedChecklists?.sceneId === sc.id &&
                                            selectedChecklists.ids.length === sc.checklist_items.length
                                      }
                                      onChange={(e) => {
                                        if (batchChecklists?.sceneId === sc.id) {
                                          setBatchChecklistSelected(
                                            e.target.checked
                                              ? batchChecklists.items.map((i) => i.id)
                                              : []
                                          );
                                        } else {
                                          setSelectedChecklists(
                                            e.target.checked
                                              ? {
                                                  sceneId: sc.id,
                                                  ids: sc.checklist_items.map((i) => i.id),
                                                }
                                              : null
                                          );
                                        }
                                      }}
                                    />
                                  </th>
                                )}
                                <th>順序</th>
                                <th>檢核項目內容</th>
                                <th>負責單位</th>
                                <th>關鍵</th>
                                {!readOnly && batchChecklists?.sceneId !== sc.id && (
                                  <th style={{ textAlign: 'right' }}>操作</th>
                                )}
                              </tr>
                            </thead>
                            <tbody>
                              {batchChecklists?.sceneId === sc.id
                                ? batchChecklists.items.map((item, idx) => (
                                    <tr key={item.id}>
                                      <td>
                                        <input
                                          type="checkbox"
                                          checked={batchChecklistSelected.includes(item.id)}
                                          onChange={() =>
                                            setBatchChecklistSelected((prev) =>
                                              prev.includes(item.id)
                                                ? prev.filter((id) => id !== item.id)
                                                : [...prev, item.id]
                                            )
                                          }
                                          aria-label={`勾選 ${item.title}`}
                                        />
                                      </td>
                                      <td className="mono">{idx + 1}</td>
                                      <td>
                                        <input
                                          className="input"
                                          style={{ minWidth: 220 }}
                                          value={item.title}
                                          onChange={(e) => {
                                            const next = [...batchChecklists.items];
                                            next[idx] = { ...next[idx], title: e.target.value };
                                            setBatchChecklists({
                                              ...batchChecklists,
                                              items: next,
                                            });
                                          }}
                                        />
                                      </td>
                                      <td>
                                        <select
                                          className="select"
                                          style={{ minWidth: 140 }}
                                          value={item.unit_id}
                                          onChange={(e) => {
                                            const next = [...batchChecklists.items];
                                            next[idx] = { ...next[idx], unit_id: e.target.value };
                                            setBatchChecklists({
                                              ...batchChecklists,
                                              items: next,
                                            });
                                          }}
                                        >
                                          <option value="">全體／共同</option>
                                          {snapshot.units.map((u) => (
                                            <option key={u.id} value={u.id}>
                                              {u.name}
                                            </option>
                                          ))}
                                        </select>
                                      </td>
                                      <td>
                                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 13 }}>
                                          <input
                                            type="checkbox"
                                            checked={item.is_critical}
                                            onChange={(e) => {
                                              const next = [...batchChecklists.items];
                                              next[idx] = {
                                                ...next[idx],
                                                is_critical: e.target.checked,
                                              };
                                              setBatchChecklists({
                                                ...batchChecklists,
                                                items: next,
                                              });
                                            }}
                                          />
                                          關鍵
                                        </label>
                                      </td>
                                    </tr>
                                  ))
                                : sc.checklist_items.map((item, idx) => {
                                    const isItemOver =
                                      dragItem?.kind === 'checklist' &&
                                      dragItem.sceneId === sc.id &&
                                      dragOverId === item.id &&
                                      dragItem.id !== item.id;
                                    return (
                                      <tr
                                        key={item.id}
                                        draggable={!readOnly}
                                        onDragStart={() =>
                                          setDragItem({ kind: 'checklist', sceneId: sc.id, id: item.id })
                                        }
                                        onDragOver={(e) => {
                                          if (dragItem?.kind === 'checklist' && dragItem.sceneId === sc.id) {
                                            e.preventDefault();
                                            setDragOverId(item.id);
                                          }
                                        }}
                                        onDrop={(e) => {
                                          e.preventDefault();
                                          void handleDropChecklist(sc.id, sc.checklist_items, item.id);
                                        }}
                                        onDragEnd={() => {
                                          setDragItem(null);
                                          setDragOverId(null);
                                        }}
                                        style={{
                                          cursor: readOnly ? 'default' : 'pointer',
                                          boxShadow: isItemOver ? 'inset 0 2px 0 var(--brand)' : undefined,
                                          background: isItemOver ? 'var(--brand-soft)' : undefined,
                                        }}
                                        onClick={() => openEditChecklistItem(item)}
                                      >
                                        {!readOnly && (
                                          <td onClick={(e) => e.stopPropagation()}>
                                            <input
                                              type="checkbox"
                                              checked={
                                                selectedChecklists?.sceneId === sc.id &&
                                                selectedChecklists.ids.includes(item.id)
                                              }
                                              onChange={() => toggleSelectedChecklist(sc.id, item.id)}
                                              aria-label={`選取 ${item.title}`}
                                            />
                                          </td>
                                        )}
                                        <td className="mono" style={{ whiteSpace: 'nowrap' }}>
                                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                                            {!readOnly && (
                                              <GripVertical
                                                size={14}
                                                style={{ color: 'var(--ink-muted)', cursor: 'grab' }}
                                                aria-label="拖曳調整順序"
                                              />
                                            )}
                                            {idx + 1}
                                          </span>
                                        </td>
                                      <td style={{ fontWeight: 600 }}>{item.title}</td>
                                      <td>
                                        {item.unit_id
                                          ? unitMap.get(item.unit_id)?.name || '—'
                                          : '全體／共同'}
                                      </td>
                                      <td>
                                        {item.is_critical ? (
                                          <span className="badge badge-danger">關鍵</span>
                                        ) : (
                                          '—'
                                        )}
                                      </td>
                                      {!readOnly && (
                                        <td
                                          style={{ textAlign: 'right', whiteSpace: 'nowrap' }}
                                          onClick={(e) => e.stopPropagation()}
                                        >
                                          <button
                                            type="button"
                                            className="btn btn-ghost btn-icon"
                                            onClick={() => openEditChecklistItem(item)}
                                            aria-label={`編輯檢核項目 ${item.title}`}
                                            title="編輯"
                                          >
                                            <Pencil size={15} />
                                          </button>
                                          <button
                                            type="button"
                                            className="btn btn-ghost btn-icon"
                                            onClick={() => handleDeleteChecklist(item.id)}
                                            aria-label={`刪除檢核項目 ${item.title}`}
                                            title="刪除"
                                          >
                                            <Trash2 size={15} />
                                          </button>
                                        </td>
                                      )}
                                    </tr>
                                    );
                                  })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </section>
            );
          })
          )}

          {editingChecklistItem && (
            <div className="modal-backdrop" role="dialog" aria-modal="true">
              <div className="modal-card" style={{ maxWidth: 480 }}>
                <div className="modal-header">
                  <h3>編輯檢核項目</h3>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    onClick={() => setEditingChecklistItem(null)}
                    aria-label="關閉"
                  >
                    <X size={18} />
                  </button>
                </div>
                <form onSubmit={handleUpdateChecklistItem}>
                  <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div className="field-group">
                      <label className="field-label" htmlFor="edit-ci-title">
                        檢核項目內容 *
                      </label>
                      <input
                        id="edit-ci-title"
                        className="input"
                        value={editingChecklistItem.title}
                        onChange={(e) =>
                          setEditingChecklistItem({
                            ...editingChecklistItem,
                            title: e.target.value,
                          })
                        }
                        required
                        autoFocus
                      />
                    </div>
                    <div className="field-group">
                      <label className="field-label" htmlFor="edit-ci-unit">
                        負責單位
                      </label>
                      <select
                        id="edit-ci-unit"
                        className="select"
                        value={editingChecklistItem.unit_id}
                        onChange={(e) =>
                          setEditingChecklistItem({
                            ...editingChecklistItem,
                            unit_id: e.target.value,
                          })
                        }
                      >
                        <option value="">全體／共同</option>
                        {snapshot.units.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 14, fontWeight: 600 }}>
                      <input
                        type="checkbox"
                        checked={editingChecklistItem.is_critical}
                        onChange={(e) =>
                          setEditingChecklistItem({
                            ...editingChecklistItem,
                            is_critical: e.target.checked,
                          })
                        }
                      />
                      標記為關鍵項目
                    </label>
                  </div>
                  <div className="modal-footer">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setEditingChecklistItem(null)}
                    >
                      取消
                    </button>
                    <button type="submit" id="btn-save-edit-ci" className="btn btn-primary">
                      儲存修改
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
          {editingScene && (
            <div className="modal-backdrop" role="dialog" aria-modal="true">
              <div className="modal-card" style={{ maxWidth: 520 }}>
                <div className="modal-header">
                  <h3>編輯演習場景</h3>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    onClick={() => setEditingScene(null)}
                    aria-label="關閉"
                  >
                    <X size={18} />
                  </button>
                </div>
                <form onSubmit={handleUpdateScene}>
                  <div className="modal-body form-grid">
                    <div className="field-group">
                      <label className="field-label" htmlFor="edit-scene-order">
                        場景順序
                      </label>
                      <input
                        id="edit-scene-order"
                        className="input mono"
                        type="number"
                        min={1}
                        value={editingScene.sort_order}
                        onChange={(e) =>
                          setEditingScene({
                            ...editingScene,
                            sort_order: Number(e.target.value),
                          })
                        }
                      />
                    </div>
                    <div className="field-group full">
                      <label className="field-label" htmlFor="edit-scene-title">
                        場景名稱 *
                      </label>
                      <input
                        id="edit-scene-title"
                        className="input"
                        value={editingScene.title}
                        onChange={(e) =>
                          setEditingScene({ ...editingScene, title: e.target.value })
                        }
                        required
                        autoFocus
                      />
                    </div>
                    <div className="field-group">
                      <label className="field-label" htmlFor="edit-scene-start">
                        預計開始時間
                      </label>
                      <input
                        id="edit-scene-start"
                        className="input"
                        type="datetime-local"
                        value={editingScene.planned_start}
                        onChange={(e) =>
                          setEditingScene({
                            ...editingScene,
                            planned_start: e.target.value,
                          })
                        }
                      />
                    </div>
                    <div className="field-group">
                      <label className="field-label" htmlFor="edit-scene-end">
                        預計結束時間
                      </label>
                      <input
                        id="edit-scene-end"
                        className="input"
                        type="datetime-local"
                        value={editingScene.planned_end}
                        onChange={(e) =>
                          setEditingScene({
                            ...editingScene,
                            planned_end: e.target.value,
                          })
                        }
                      />
                    </div>
                    <div className="field-group full">
                      <span className="field-label">
                        本場參演編組（已排除場控組；僅勾選的編組才會列入「準備」稽核項目）
                      </span>
                      {snapshot.units.filter((u) => !isControlGroupUnit(u)).length === 0 ? (
                        <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                          尚未建立可參演之演習編組
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          {snapshot.units
                            .filter((u) => !isControlGroupUnit(u))
                            .map((u) => {
                              const selected = editingScene.participating_unit_ids.includes(u.id);
                              return (
                                <button
                                  key={u.id}
                                  type="button"
                                  className={`btn btn-sm ${selected ? 'btn-primary' : 'btn-secondary'}`}
                                  onClick={() =>
                                    setEditingScene({
                                      ...editingScene,
                                      participating_unit_ids: toggleControllerId(
                                        editingScene.participating_unit_ids,
                                        u.id
                                      ),
                                    })
                                  }
                                >
                                  {selected ? '✓ ' : ''}
                                  {u.name}
                                </button>
                              );
                            })}
                        </div>
                      )}
                    </div>
                    <div className="field-group full">
                      <label className="field-label" htmlFor="edit-scene-desc">
                        場景說明／演練重點
                      </label>
                      <textarea
                        id="edit-scene-desc"
                        className="textarea"
                        value={editingScene.description}
                        onChange={(e) =>
                          setEditingScene({
                            ...editingScene,
                            description: e.target.value,
                          })
                        }
                      />
                    </div>
                  </div>
                  <div className="modal-footer">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setEditingScene(null)}
                    >
                      取消
                    </button>
                    <button type="submit" id="btn-save-edit-scene" className="btn btn-primary">
                      儲存修改
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
