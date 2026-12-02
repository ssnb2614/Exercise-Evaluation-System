import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  MessageSquare,
  Package,
  Play,
  RotateCcw,
  ShieldAlert,
  Square,
  X,
} from 'lucide-react';
import { api } from '../api';
import {
  CHECKLIST_LABELS,
  READINESS_LABELS,
  ROLE_LABELS,
  SCENE_STATUS_LABELS,
  formatClockTime,
  formatPlannedRange,
  isControlGroupUnit,
  type ActorIdentity,
  type ChecklistItem,
  type ChecklistStatus,
  type ProjectSnapshot,
  type ReadinessRecord,
  type ReadinessStatus,
  type SceneStatus,
  type StaffRole,
} from '../types';

interface CommandCenterViewProps {
  snapshot: ProjectSnapshot;
  identity: ActorIdentity;
  flashKeys: Set<string>;
  readOnly?: boolean;
  onNotify: (msg: string, tone?: 'ok' | 'error' | 'info') => void;
  onGoToProps: () => void;
}

export function CommandCenterView({
  snapshot,
  identity,
  flashKeys,
  readOnly = false,
  onNotify,
  onGoToProps,
}: CommandCenterViewProps) {
  const defaultSceneId =
    snapshot.metrics.active_scene_id || snapshot.scenes[0]?.id || null;
  const [selectedSceneId, setSelectedSceneId] = useState<number | null>(defaultSceneId);
  const [unitFilter, setUnitFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Edit modals for readiness or checklist note/status
  const [editingReadiness, setEditingReadiness] = useState<{
    sceneId: number;
    unitId: number;
    unitName: string;
    status: ReadinessStatus;
    note: string;
  } | null>(null);

  const [editingChecklist, setEditingChecklist] = useState<{
    item: ChecklistItem;
    status: ChecklistStatus;
    note: string;
  } | null>(null);

  const unitMap = useMemo(() => {
    const map = new Map<number, (typeof snapshot.units)[number]>();
    snapshot.units.forEach((u) => map.set(u.id, u));
    return map;
  }, [snapshot.units]);

  const currentScene = useMemo(() => {
    if (!snapshot.scenes.length) return null;
    return (
      snapshot.scenes.find((s) => s.id === selectedSceneId) ||
      snapshot.scenes.find((s) => s.status === 'in_progress') ||
      snapshot.scenes[0]
    );
  }, [snapshot.scenes, selectedSceneId]);

  const unresolvedIssues = useMemo(() => {
    const list: Array<{
      key: string;
      sceneId: number;
      sceneTitle: string;
      kind: 'readiness' | 'checklist';
      unitName: string;
      title: string;
      note: string;
      actor: string;
      time: string | null;
    }> = [];
    for (const sc of snapshot.scenes) {
      for (const r of sc.readiness_records) {
        if (r.status === 'issue') {
          list.push({
            key: `r-${r.id}`,
            sceneId: sc.id,
            sceneTitle: sc.title,
            kind: 'readiness',
            unitName: unitMap.get(r.unit_id)?.name || '未知單位',
            title: `${unitMap.get(r.unit_id)?.name || '單位'} 準備狀況異常`,
            note: r.note,
            actor: r.updated_by,
            time: r.updated_at,
          });
        }
      }
      for (const ci of sc.checklist_items) {
        if (ci.status === 'issue') {
          list.push({
            key: `c-${ci.id}`,
            sceneId: sc.id,
            sceneTitle: sc.title,
            kind: 'checklist',
            unitName: ci.unit_id ? unitMap.get(ci.unit_id)?.name || '全體' : '全體',
            title: ci.title,
            note: ci.note,
            actor: ci.checked_by,
            time: ci.checked_at,
          });
        }
      }
    }
    return list;
  }, [snapshot.scenes, unitMap]);

  const filteredChecklists = useMemo(() => {
    if (!currentScene) return [];
    return currentScene.checklist_items.filter((item) => {
      if (unitFilter !== 'all') {
        if (unitFilter === 'unassigned' && item.unit_id !== null) return false;
        if (unitFilter !== 'unassigned' && String(item.unit_id) !== unitFilter) return false;
      }
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      return true;
    });
  }, [currentScene, unitFilter, statusFilter]);

  const handleSceneStatus = async (sceneId: number, status: SceneStatus) => {
    try {
      await api.changeSceneStatus(sceneId, status, identity);
      onNotify(`場景狀態已切換為【${SCENE_STATUS_LABELS[status]}】`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '更新場景狀態失敗', 'error');
    }
  };

  const handleQuickToggleChecklist = async (item: ChecklistItem) => {
    if (readOnly) {
      onNotify('訪客唯讀模式無法勾選或修改', 'info');
      return;
    }
    const nextStatus: ChecklistStatus = item.status === 'completed' ? 'pending' : 'completed';
    try {
      await api.updateChecklistItem(item.id, { status: nextStatus }, identity);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '更新檢核項目失敗', 'error');
    }
  };

  const handleSaveReadiness = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingReadiness) return;
    try {
      await api.updateReadiness(
        editingReadiness.sceneId,
        editingReadiness.unitId,
        { status: editingReadiness.status, note: editingReadiness.note },
        identity
      );
      setEditingReadiness(null);
      onNotify(`已更新【${editingReadiness.unitName}】準備狀況`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '更新準備狀況失敗', 'error');
    }
  };

  const handleSaveChecklistModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingChecklist) return;
    try {
      await api.updateChecklistItem(
        editingChecklist.item.id,
        { status: editingChecklist.status, note: editingChecklist.note },
        identity
      );
      setEditingChecklist(null);
      onNotify('檢核項目狀態與備註已即時同步', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '更新檢核項目失敗', 'error');
    }
  };

  const getReadinessForUnit = (sceneId: number, unitId: number): ReadinessRecord | undefined => {
    const sc = snapshot.scenes.find((s) => s.id === sceneId);
    return sc?.readiness_records.find((r) => r.unit_id === unitId);
  };

  const getSceneUnits = (_sceneId: number, unitIds?: number[]) => {
    const activeUnits = snapshot.units.filter((u) => !isControlGroupUnit(u));
    if (unitIds && unitIds.length > 0) {
      const set = new Set(unitIds);
      return activeUnits.filter((u) => set.has(u.id));
    }
    return activeUnits;
  };

  const isSceneAllReady = (sceneId: number, unitIds?: number[]) => {
    const units = getSceneUnits(sceneId, unitIds);
    if (units.length === 0) return false;
    return units.every((u) => getReadinessForUnit(sceneId, u.id)?.status === 'ready');
  };

  return (
    <div>
      {/* Top KPI Strip */}
      <section className="kpi-strip" aria-label="演習總覽指標">
        <div className="kpi-card">
          <div className="kpi-label">
            <span>整體檢核完成率</span>
            <CheckCircle2 size={16} color="var(--ok)" />
          </div>
          <div className="kpi-value mono">{snapshot.metrics.completion_rate}%</div>
          <div className="kpi-sub">
            已完成 {snapshot.metrics.checklist_completed} / {snapshot.metrics.checklist_total} 項檢核
          </div>
          <div className="progress-track" style={{ marginTop: 8 }}>
            <div
              className="progress-fill ok"
              style={{ width: `${snapshot.metrics.completion_rate}%` }}
            />
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>目前焦點場景</span>
            <Clock size={16} color="var(--brand)" />
          </div>
          <div className="kpi-value mono">
            {snapshot.metrics.scene_completed} / {snapshot.metrics.scene_total}
          </div>
          <div className="kpi-sub" title={snapshot.metrics.active_scene_title}>
            {snapshot.metrics.active_scene_title || '尚未建立場景'}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>異常狀況回報</span>
            <AlertTriangle
              size={16}
              color={snapshot.metrics.total_issues > 0 ? 'var(--danger)' : 'var(--ink-muted)'}
            />
          </div>
          <div
            className="kpi-value mono"
            style={{ color: snapshot.metrics.total_issues > 0 ? 'var(--danger)' : 'var(--ok)' }}
          >
            {snapshot.metrics.total_issues} 件
          </div>
          <div className="kpi-sub">
            準備異常 {snapshot.metrics.readiness_issues} · 檢核異常 {snapshot.metrics.checklist_issues}
          </div>
        </div>

        <div className="kpi-card" style={{ cursor: 'pointer' }} onClick={onGoToProps}>
          <div className="kpi-label">
            <span>演習道具在外未歸還</span>
            <Package size={16} color="var(--warn)" />
          </div>
          <div className="kpi-value mono">{snapshot.metrics.props_outstanding_units} 件</div>
          <div className="kpi-sub">
            總庫存 {snapshot.metrics.props_total_units} 件
            {snapshot.metrics.props_damaged_records > 0
              ? ` · 損耗紀錄 ${snapshot.metrics.props_damaged_records} 筆`
              : ' · 點擊前往清點'}
          </div>
        </div>
      </section>

      {/* Pinned Unresolved Issues Alert Banner */}
      {unresolvedIssues.length > 0 && (
        <section className="alert-banner" aria-label="異常狀況置頂警示">
          <div className="alert-banner-head">
            <ShieldAlert size={18} />
            目前有 {unresolvedIssues.length} 筆異常狀況待總場控關注
          </div>
          {unresolvedIssues.map((iss) => (
            <div key={iss.key} className="alert-item-row">
              <div>
                <span className="badge badge-danger" style={{ marginRight: 8 }}>
                  {iss.unitName}
                </span>
                <strong>{iss.title}</strong>
                {iss.note && (
                  <span style={{ color: 'var(--ink-secondary)', marginLeft: 8 }}>
                    — {iss.note}
                  </span>
                )}
                <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
                  場景：{iss.sceneTitle} · 回報者：{iss.actor || '未記錄'} ({formatClockTime(iss.time)})
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                onClick={() => setSelectedSceneId(iss.sceneId)}
              >
                切換至此場景
              </button>
            </div>
          ))}
        </section>
      )}

      {/* Main 3-Column Command Grid */}
      <div className="command-grid">
        {/* Column 1: Scene Timeline */}
        <aside className="panel" aria-label="場景時間軸">
          <div className="panel-header">
            <h2 className="panel-title">場景進度時間軸</h2>
            <span className="badge badge-neutral">{snapshot.scenes.length} 個場景</span>
          </div>
          <div className="scene-list">
            {snapshot.scenes.length === 0 ? (
              <div className="empty-state" style={{ padding: '24px 12px' }}>
                尚未設定演習場景，請至「籌備與場景設定」新增。
              </div>
            ) : (
              snapshot.scenes.map((sc) => {
                const total = sc.checklist_items.length;
                const done = sc.checklist_items.filter((i) => i.status === 'completed').length;
                const issues =
                  sc.checklist_items.filter((i) => i.status === 'issue').length +
                  sc.readiness_records.filter((r) => r.status === 'issue').length;
                const pct = total ? Math.round((done / total) * 100) : 0;
                const isSelected = currentScene?.id === sc.id;
                const isFlashing = flashKeys.has(`scene-${sc.id}`);
                const allReady = sc.status === 'pending' && isSceneAllReady(sc.id, sc.participating_unit_ids);

                return (
                  <button
                    key={sc.id}
                    type="button"
                    id={`btn-select-scene-${sc.id}`}
                    className={`scene-nav-item ${isSelected ? 'selected' : ''} ${allReady ? 'ready-to-start' : ''} ${isFlashing ? 'live-flash' : ''}`}
                    onClick={() => setSelectedSceneId(sc.id)}
                  >
                    <div className="scene-nav-top">
                      <span className="mono" style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                        #{sc.sort_order}
                      </span>
                      {allReady ? (
                        <span className="badge badge-ok">全組就緒・可啟動</span>
                      ) : (
                        <span
                          className={`badge ${
                            sc.status === 'in_progress'
                              ? 'badge-warn'
                              : sc.status === 'completed'
                                ? 'badge-ok'
                                : 'badge-neutral'
                          }`}
                        >
                          {SCENE_STATUS_LABELS[sc.status]}
                        </span>
                      )}
                    </div>
                    <div className="scene-nav-title">{sc.title}</div>
                    <div className="scene-nav-time mono">
                      預計 {formatPlannedRange(sc.planned_start, sc.planned_end)}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 2 }}>
                      <div className="progress-track" style={{ flex: 1, height: 6 }}>
                        <div className="progress-fill ok" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="mono" style={{ fontSize: 11.5, color: 'var(--ink-secondary)' }}>
                        {done}/{total}
                      </span>
                      {issues > 0 && <span className="badge badge-danger">{issues} 異常</span>}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Column 2: Selected Scene Readiness Matrix & Live Checklist */}
        <section style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {currentScene ? (
            <>
              {/* Scene Control Header */}
              <div className="panel">
                <div className="panel-header">
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span
                        className={`badge ${
                          currentScene.status === 'in_progress'
                            ? 'badge-warn'
                            : currentScene.status === 'completed'
                              ? 'badge-ok'
                              : 'badge-neutral'
                        }`}
                      >
                        {SCENE_STATUS_LABELS[currentScene.status]}
                      </span>
                      <h2 className="panel-title" style={{ fontSize: 17 }}>
                        {currentScene.title}
                      </h2>
                    </div>
                    <div
                      className="mono"
                      style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 4 }}
                    >
                      預計：{formatPlannedRange(currentScene.planned_start, currentScene.planned_end)}
                      {currentScene.actual_start &&
                        ` ｜ 實際開始：${formatClockTime(currentScene.actual_start)}`}
                      {currentScene.actual_end &&
                        ` ｜ 實際結束：${formatClockTime(currentScene.actual_end)}`}
                    </div>
                  </div>
                  {!readOnly && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {currentScene.status !== 'in_progress' && (
                        <button
                          type="button"
                          id="btn-scene-start"
                          className="btn btn-primary btn-sm"
                          onClick={() => handleSceneStatus(currentScene.id, 'in_progress')}
                        >
                          <Play size={14} /> 啟動此場景
                        </button>
                      )}
                      {currentScene.status === 'in_progress' && (
                        <button
                          type="button"
                          id="btn-scene-complete"
                          className="btn btn-ok btn-sm"
                          onClick={() => handleSceneStatus(currentScene.id, 'completed')}
                        >
                          <Square size={14} /> 結束場景
                        </button>
                      )}
                      {currentScene.status !== 'pending' && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleSceneStatus(currentScene.id, 'pending')}
                        >
                          <RotateCcw size={14} /> 重設待命
                        </button>
                      )}
                    </div>
                  )}
                </div>
                {currentScene.status === 'pending' &&
                  isSceneAllReady(currentScene.id, currentScene.participating_unit_ids) && (
                    <div
                      style={{
                        padding: '10px 16px',
                        background: 'var(--ok-bg)',
                        color: 'var(--ok)',
                        fontWeight: 700,
                        fontSize: 13.5,
                        borderTop: '1px solid hsl(152, 42%, 82%)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        flexWrap: 'wrap',
                      }}
                    >
                      <span>本場所有參演單位已回報準備就緒，現在可以按下「啟動此場景」正式開始！</span>
                      {!readOnly && (
                        <button
                          type="button"
                          className="btn btn-ok btn-sm"
                          onClick={() => handleSceneStatus(currentScene.id, 'in_progress')}
                        >
                          <Play size={14} /> 立即啟動演習
                        </button>
                      )}
                    </div>
                  )}
                {currentScene.description && (
                  <div
                    className="panel-body"
                    style={{ paddingTop: 12, paddingBottom: 12, color: 'var(--ink-secondary)', fontSize: 13.5 }}
                  >
                    {currentScene.description}
                  </div>
                )}
              </div>

              {/* Group Readiness Matrix (shown above checklist during pending, below during in_progress) */}
              <div
                className="panel"
                style={{ order: currentScene.status === 'in_progress' ? 2 : 1 }}
              >
                <div className="panel-header">
                  <h3 className="panel-title">本場參演單位「準備」狀態</h3>
                  <span style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                    點擊任一組別可即時更新準備狀態或備註
                  </span>
                </div>
                <div className="panel-body">
                  {getSceneUnits(currentScene.id, currentScene.participating_unit_ids).length === 0 ? (
                    <div className="empty-state" style={{ padding: 20 }}>
                      尚未設定本場參演單位
                    </div>
                  ) : (
                    <div className="readiness-grid">
                      {getSceneUnits(currentScene.id, currentScene.participating_unit_ids).map((unit) => {
                        const rec = getReadinessForUnit(currentScene.id, unit.id);
                        const status: ReadinessStatus = rec?.status || 'not_ready';
                        const isFlash = flashKeys.has(`readiness-${currentScene.id}-${unit.id}`);
                        return (
                          <button
                            key={unit.id}
                            type="button"
                            id={`readiness-card-${currentScene.id}-${unit.id}`}
                            className={`readiness-card status-${status} ${isFlash ? 'live-flash' : ''}`}
                            onClick={() => {
                              if (readOnly) {
                                onNotify('訪客唯讀模式僅可檢視各組準備狀態', 'info');
                                return;
                              }
                              setEditingReadiness({
                                sceneId: currentScene.id,
                                unitId: unit.id,
                                unitName: unit.name,
                                status,
                                note: rec?.note || '',
                              });
                            }}
                          >
                            <div className="readiness-head">
                              <span className="readiness-unit">
                                <span
                                  className="unit-dot"
                                  style={{ background: unit.color_tag }}
                                />
                                {unit.name}
                              </span>
                              <span
                                className={`badge ${
                                  status === 'ready'
                                    ? 'badge-ok'
                                    : status === 'preparing'
                                      ? 'badge-warn'
                                      : status === 'issue'
                                        ? 'badge-danger'
                                        : 'badge-neutral'
                                }`}
                              >
                                {READINESS_LABELS[status]}
                              </span>
                            </div>
                            {rec?.note && <div className="readiness-note">{rec.note}</div>}
                            <div className="readiness-foot">
                              <span>{rec?.updated_by || '尚未回報'}</span>
                              <span className="mono">{formatClockTime(rec?.updated_at)}</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Checklist Panel */}
              <div
                className="panel"
                style={{ order: currentScene.status === 'in_progress' ? 1 : 2 }}
              >
                <div className="panel-header">
                  <h3 className="panel-title">
                    檢核項目即時狀況（{filteredChecklists.length}）
                  </h3>
                  <div className="filter-bar">
                    <select
                      aria-label="依單位篩選"
                      className="select"
                      style={{ width: 'auto', padding: '5px 10px', fontSize: 13 }}
                      value={unitFilter}
                      onChange={(e) => setUnitFilter(e.target.value)}
                    >
                      <option value="all">全部單位</option>
                      {snapshot.units.map((u) => (
                        <option key={u.id} value={String(u.id)}>
                          {u.name}
                        </option>
                      ))}
                      <option value="unassigned">全體／未指定</option>
                    </select>
                    <select
                      aria-label="依狀態篩選"
                      className="select"
                      style={{ width: 'auto', padding: '5px 10px', fontSize: 13 }}
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                    >
                      <option value="all">全部狀態</option>
                      <option value="pending">未完成</option>
                      <option value="in_progress">進行中</option>
                      <option value="completed">已完成</option>
                      <option value="issue">異常</option>
                    </select>
                  </div>
                </div>
                <div className="panel-body">
                  {filteredChecklists.length === 0 ? (
                    <div className="empty-state" style={{ padding: 24 }}>
                      此篩選條件下無檢核項目
                    </div>
                  ) : (
                    <div className="checklist-stack">
                      {filteredChecklists.map((item) => {
                        const unit = item.unit_id ? unitMap.get(item.unit_id) : undefined;
                        const isFlash = flashKeys.has(`checklist-${item.id}`);
                        return (
                          <div
                            key={item.id}
                            id={`checklist-row-${item.id}`}
                            className={`checklist-row status-${item.status} ${isFlash ? 'live-flash' : ''}`}
                          >
                            <button
                              type="button"
                              aria-label={`勾選 ${item.title}`}
                              className={`checklist-check-btn ${
                                item.status === 'completed'
                                  ? 'checked'
                                  : item.status === 'issue'
                                    ? 'issue'
                                    : ''
                              }`}
                              onClick={() => handleQuickToggleChecklist(item)}
                            >
                              {item.status === 'issue' ? (
                                <AlertTriangle size={16} />
                              ) : (
                                <Check size={16} strokeWidth={3} />
                              )}
                            </button>

                            <div className="checklist-main">
                              <div className="checklist-title-line">
                                <span
                                  className={
                                    item.status === 'completed' ? 'checklist-title-done' : ''
                                  }
                                >
                                  {item.title}
                                </span>
                                {item.is_critical && (
                                  <span className="badge badge-danger">關鍵</span>
                                )}
                                <span
                                  className={`badge ${
                                    item.status === 'completed'
                                      ? 'badge-ok'
                                      : item.status === 'in_progress'
                                        ? 'badge-warn'
                                        : item.status === 'issue'
                                          ? 'badge-danger'
                                          : 'badge-neutral'
                                  }`}
                                >
                                  {CHECKLIST_LABELS[item.status]}
                                </span>
                              </div>

                              <div className="checklist-meta">
                                {unit ? (
                                  <span className="unit-tag">
                                    <span
                                      className="unit-dot"
                                      style={{ background: unit.color_tag }}
                                    />
                                    {unit.name}
                                  </span>
                                ) : (
                                  <span className="unit-tag">全體／共同</span>
                                )}
                                {item.checked_by ? (
                                  <span>
                                    最後更新：<strong>{item.checked_by}</strong>{' '}
                                    <span className="mono">
                                      {formatClockTime(item.checked_at)}
                                    </span>
                                  </span>
                                ) : (
                                  <span>尚未有人勾選</span>
                                )}
                              </div>

                              {item.note && (
                                <div className="checklist-note-box">備註：{item.note}</div>
                              )}
                            </div>

                            {!readOnly && (
                              <div className="checklist-actions">
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() =>
                                    setEditingChecklist({
                                      item,
                                      status: item.status,
                                      note: item.note,
                                    })
                                  }
                                >
                                  <MessageSquare size={14} /> 狀態／備註
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="panel">
              <div className="empty-state">尚未建立場景，請前往「籌備與場景設定」新增場景與檢核項目。</div>
            </div>
          )}
        </section>

        {/* Column 3: Live Activity Feed */}
        <aside className="panel command-activity-col" aria-label="即時動態流">
          <div className="panel-header">
            <h2 className="panel-title">
              <Activity size={16} /> 即時場控動態
            </h2>
            <span className="mono" style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
              最新 {snapshot.activities.length} 筆
            </span>
          </div>
          <div className="activity-list">
            {snapshot.activities.length === 0 ? (
              <div className="empty-state" style={{ padding: 20 }}>
                尚無即時操作紀錄
              </div>
            ) : (
              snapshot.activities.map((act) => {
                const isIssue = act.action_type.includes('issue');
                const isOk =
                  act.action_type.includes('updated') || act.action_type.includes('returned');
                return (
                  <div
                    key={act.id}
                    className={`activity-item ${isIssue ? 'issue' : isOk ? 'ok' : ''}`}
                  >
                    <div className="activity-head">
                      <span>
                        <strong style={{ color: 'var(--ink-primary)' }}>{act.actor_name}</strong>{' '}
                        ({ROLE_LABELS[act.actor_role as StaffRole] || act.actor_role})
                      </span>
                      <span className="mono">{formatClockTime(act.created_at)}</span>
                    </div>
                    <div>{act.target_summary}</div>
                  </div>
                );
              })
            )}
          </div>
        </aside>
      </div>

      {/* Modal: Update Group Readiness */}
      {editingReadiness && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card" style={{ maxWidth: 460 }}>
            <div className="modal-header">
              <h3>更新準備狀況 — {editingReadiness.unitName}</h3>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setEditingReadiness(null)}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveReadiness}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="field-group">
                  <span className="field-label">準備燈號</span>
                  <div className="readiness-big-grid" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
                    {(['not_ready', 'preparing', 'ready', 'issue'] as ReadinessStatus[]).map(
                      (st) => (
                        <button
                          key={st}
                          type="button"
                          className={`readiness-big-btn ${
                            editingReadiness.status === st ? `active-${st}` : ''
                          }`}
                          onClick={() =>
                            setEditingReadiness({ ...editingReadiness, status: st })
                          }
                        >
                          {READINESS_LABELS[st]}
                        </button>
                      )
                    )}
                  </div>
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="readiness-note-input">
                    現場狀況備註（異常時建議填寫原因）
                  </label>
                  <textarea
                    id="readiness-note-input"
                    className="textarea"
                    placeholder="例如：裝備已全數到位，或某處動線受阻處理中..."
                    value={editingReadiness.note}
                    onChange={(e) =>
                      setEditingReadiness({ ...editingReadiness, note: e.target.value })
                    }
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setEditingReadiness(null)}
                >
                  取消
                </button>
                <button type="submit" className="btn btn-primary">
                  確認並即時同步
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Update Checklist Item Status & Note */}
      {editingChecklist && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card" style={{ maxWidth: 480 }}>
            <div className="modal-header">
              <h3>更新檢核狀態與備註</h3>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setEditingChecklist(null)}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveChecklistModal}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ fontWeight: 700, fontSize: 15 }}>{editingChecklist.item.title}</div>
                <div className="field-group">
                  <span className="field-label">檢核狀態</span>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
                    {(['pending', 'in_progress', 'completed', 'issue'] as ChecklistStatus[]).map(
                      (st) => (
                        <button
                          key={st}
                          type="button"
                          className={`btn ${
                            editingChecklist.status === st
                              ? st === 'completed'
                                ? 'btn-ok'
                                : st === 'issue'
                                  ? 'btn-danger'
                                  : 'btn-primary'
                              : 'btn-secondary'
                          }`}
                          onClick={() =>
                            setEditingChecklist({ ...editingChecklist, status: st })
                          }
                        >
                          {CHECKLIST_LABELS[st]}
                        </button>
                      )
                    )}
                  </div>
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="checklist-note-input">
                    備註／異常說明
                  </label>
                  <textarea
                    id="checklist-note-input"
                    className="textarea"
                    placeholder="輸入現場觀察紀錄或異常處理情形..."
                    value={editingChecklist.note}
                    onChange={(e) =>
                      setEditingChecklist({ ...editingChecklist, note: e.target.value })
                    }
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setEditingChecklist(null)}
                >
                  取消
                </button>
                <button type="submit" className="btn btn-primary">
                  儲存並同步
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
