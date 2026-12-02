import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, Clock, Radio, X } from 'lucide-react';
import { api } from '../api';
import {
  CHECKLIST_LABELS,
  READINESS_LABELS,
  SCENE_STATUS_LABELS,
  formatClockTime,
  formatPlannedRange,
  isControlGroupUnit,
  type ActorIdentity,
  type ChecklistItem,
  type ChecklistStatus,
  type ProjectSnapshot,
  type ReadinessStatus,
} from '../types';

interface FieldInstructorViewProps {
  snapshot: ProjectSnapshot;
  identity: ActorIdentity;
  flashKeys: Set<string>;
  readOnly?: boolean;
  onNotify: (msg: string, tone?: 'ok' | 'error' | 'info') => void;
}

function formatElapsed(startIso: string | null | undefined, nowMs: number): string {
  if (!startIso) return '尚未啟動';
  const startMs = new Date(startIso).getTime();
  if (Number.isNaN(startMs)) return '尚未啟動';
  const totalSec = Math.max(0, Math.floor((nowMs - startMs) / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export function FieldInstructorView({
  snapshot,
  identity,
  flashKeys,
  readOnly = false,
  onNotify,
}: FieldInstructorViewProps) {
  const [selectedSceneId, setSelectedSceneId] = useState<number>(
    snapshot.metrics.active_scene_id || snapshot.scenes[0]?.id || 0
  );
  // Default to 'all' so instructors see all participating units & items by default
  const [selectedUnitId, setSelectedUnitId] = useState<string>('all');
  const [noteDrafts, setNoteDrafts] = useState<Record<number, string>>({});
  const [issueDraft, setIssueDraft] = useState<{ item: ChecklistItem; note: string } | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Auto-follow when chief controller starts a scene
  const liveActiveScene = useMemo(
    () => snapshot.scenes.find((s) => s.status === 'in_progress') || null,
    [snapshot.scenes]
  );

  const unitMap = useMemo(() => {
    const m = new Map<number, (typeof snapshot.units)[number]>();
    snapshot.units.forEach((u) => m.set(u.id, u));
    return m;
  }, [snapshot.units]);

  const activeScene = useMemo(
    () =>
      snapshot.scenes.find((s) => s.id === selectedSceneId) ||
      liveActiveScene ||
      snapshot.scenes[0] ||
      null,
    [snapshot.scenes, selectedSceneId, liveActiveScene]
  );

  const sceneParticipatingUnits = useMemo(() => {
    if (!activeScene) return [];
    const participatable = snapshot.units.filter((u) => !isControlGroupUnit(u));
    if (activeScene.participating_unit_ids && activeScene.participating_unit_ids.length > 0) {
      const set = new Set(activeScene.participating_unit_ids);
      return participatable.filter((u) => set.has(u.id));
    }
    return participatable;
  }, [activeScene, snapshot.units]);

  const displayedReadinessUnits = useMemo(() => {
    if (selectedUnitId === 'all') return sceneParticipatingUnits;
    const uid = Number(selectedUnitId);
    return sceneParticipatingUnits.filter((u) => u.id === uid);
  }, [sceneParticipatingUnits, selectedUnitId]);

  const allUnitsReady = useMemo(() => {
    if (!activeScene || sceneParticipatingUnits.length === 0) return false;
    return sceneParticipatingUnits.every((u) => {
      const rec = activeScene.readiness_records.find((r) => r.unit_id === u.id);
      return rec?.status === 'ready';
    });
  }, [activeScene, sceneParticipatingUnits]);

  const visibleItems = useMemo(() => {
    if (!activeScene) return [];
    const base =
      selectedUnitId === 'all'
        ? activeScene.checklist_items
        : activeScene.checklist_items.filter(
            (i) => i.unit_id === null || String(i.unit_id) === selectedUnitId
          );
    // When scene is in progress, prioritize critical items first
    if (activeScene.status === 'in_progress') {
      return [...base].sort((a, b) => Number(b.is_critical) - Number(a.is_critical));
    }
    return base;
  }, [activeScene, selectedUnitId]);

  const handleSetUnitReadiness = async (unitId: number, status: ReadinessStatus, customNote?: string) => {
    if (readOnly) {
      onNotify('訪客唯讀模式無法回報狀態', 'info');
      return;
    }
    if (!activeScene) return;
    const existing = activeScene.readiness_records.find((r) => r.unit_id === unitId);
    const note = customNote !== undefined ? customNote : noteDrafts[unitId] ?? existing?.note ?? '';
    try {
      await api.updateReadiness(
        activeScene.id,
        unitId,
        { status, note },
        identity
      );
      onNotify(`已即時回報【${unitMap.get(unitId)?.name || '單位'}】：${READINESS_LABELS[status]}`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '回報準備狀況失敗', 'error');
    }
  };

  const handleTapStatus = async (item: ChecklistItem, targetStatus: ChecklistStatus) => {
    if (readOnly) {
      onNotify('訪客唯讀模式無法勾選或通報異常', 'info');
      return;
    }
    if (targetStatus === 'issue') {
      setIssueDraft({ item, note: item.note || '' });
      return;
    }
    const nextStatus: ChecklistStatus =
      item.status === targetStatus && targetStatus === 'completed' ? 'pending' : targetStatus;
    try {
      await api.updateChecklistItem(item.id, { status: nextStatus }, identity);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '同步檢核項目失敗', 'error');
    }
  };

  const handleSubmitIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly || !issueDraft) return;
    try {
      await api.updateChecklistItem(
        issueDraft.item.id,
        { status: 'issue', note: issueDraft.note },
        identity
      );
      setIssueDraft(null);
      onNotify('異常狀況已立即通報至總場控看板', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '回報異常失敗', 'error');
    }
  };

  if (!activeScene) {
    return (
      <div className="field-shell">
        <div className="panel">
          <div className="empty-state">目前專案尚未建立場景，請先由總場控於「籌備與場景設定」建立。</div>
        </div>
      </div>
    );
  }

  const doneCount = visibleItems.filter((i) => i.status === 'completed').length;
  const stickyScene = liveActiveScene || activeScene;
  const isInProgress = activeScene.status === 'in_progress';

  const readinessSection = (
    <section key="readiness-section" className="panel" style={{ order: isInProgress ? 2 : 1 }}>
      <div className="panel-header">
        <div>
          <h2 className="panel-title">演前「準備」狀態回報（本場參演單位）</h2>
          <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
            確認單位準備完成後點選「已就緒」，全組就緒時總場控會收到變色提醒
          </span>
        </div>
        {allUnitsReady && (
          <span className="badge badge-ok">
            <CheckCircle2 size={13} /> 全組已就緒
          </span>
        )}
      </div>
      <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {displayedReadinessUnits.length === 0 ? (
          <div style={{ fontSize: 13.5, color: 'var(--ink-muted)' }}>
            本場景尚未勾選參演單位，請於「籌備與場景設定」中設定本場參演單位。
          </div>
        ) : (
          displayedReadinessUnits.map((unit) => {
            const rec = activeScene.readiness_records.find((r) => r.unit_id === unit.id);
            const currentStatus: ReadinessStatus = rec?.status || 'not_ready';
            const isFlash = flashKeys.has(`readiness-${activeScene.id}-${unit.id}`);
            const noteVal = noteDrafts[unit.id] ?? rec?.note ?? '';
            return (
              <div
                key={unit.id}
                className={`field-check-card ${isFlash ? 'live-flash' : ''}`}
                style={{ padding: 12 }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <span className="readiness-unit">
                    <span className="unit-dot" style={{ background: unit.color_tag }} />
                    {unit.name}
                  </span>
                  <span
                    className={`badge ${
                      currentStatus === 'ready'
                        ? 'badge-ok'
                        : currentStatus === 'preparing'
                          ? 'badge-warn'
                          : currentStatus === 'issue'
                            ? 'badge-danger'
                            : 'badge-neutral'
                    }`}
                  >
                    {READINESS_LABELS[currentStatus]}
                  </span>
                </div>

                <div className="readiness-big-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                  <button
                    type="button"
                    id={unit.id === sceneParticipatingUnits[0]?.id ? 'field-readiness-btn-ready' : undefined}
                    className={`readiness-big-btn ${currentStatus === 'ready' ? 'active-ready' : ''}`}
                    style={{ minHeight: 46, fontSize: 13.5 }}
                    onClick={() => handleSetUnitReadiness(unit.id, 'ready')}
                  >
                    已就緒
                  </button>
                  <button
                    type="button"
                    className={`readiness-big-btn ${currentStatus === 'preparing' ? 'active-preparing' : ''}`}
                    style={{ minHeight: 46, fontSize: 13.5 }}
                    onClick={() => handleSetUnitReadiness(unit.id, 'preparing')}
                  >
                    準備中
                  </button>
                  <button
                    type="button"
                    className={`readiness-big-btn ${currentStatus === 'issue' ? 'active-issue' : ''}`}
                    style={{ minHeight: 46, fontSize: 13.5 }}
                    onClick={() => handleSetUnitReadiness(unit.id, 'issue')}
                  >
                    異常
                  </button>
                </div>

                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    className="input"
                    style={{ padding: '7px 10px', fontSize: 13 }}
                    placeholder="準備備註或異常說明（選填）"
                    value={noteVal}
                    onChange={(e) => setNoteDrafts({ ...noteDrafts, [unit.id]: e.target.value })}
                    disabled={readOnly}
                  />
                  {!readOnly && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleSetUnitReadiness(unit.id, currentStatus, noteVal)}
                    >
                      儲存備註
                    </button>
                  )}
                </div>

                {rec?.updated_by && (
                  <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                    最後更新：{rec.updated_by}{' '}
                    <span className="mono">{formatClockTime(rec.updated_at)}</span>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );

  const checklistSection = (
    <section
      key="checklist-section"
      style={{ display: 'flex', flexDirection: 'column', gap: 10, order: isInProgress ? 1 : 2 }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
          {isInProgress ? '稽核檢核項目（進行中・關鍵項目優先）' : `場景檢核項目（${visibleItems.length}）`}
        </h2>
        <span style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
          已完成 {doneCount} / {visibleItems.length}
        </span>
      </div>

      {visibleItems.length === 0 ? (
        <div className="panel">
          <div className="empty-state">此篩選條件下無檢核項目</div>
        </div>
      ) : (
        visibleItems.map((item) => {
          const unit = item.unit_id ? unitMap.get(item.unit_id) : undefined;
          const isFlash = flashKeys.has(`checklist-${item.id}`);
          return (
            <article
              key={item.id}
              className={`field-check-card status-${item.status} ${isFlash ? 'live-flash' : ''}`}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 15.5, lineHeight: 1.4 }}>
                    {item.title}
                  </div>
                  <div className="checklist-meta" style={{ marginTop: 6 }}>
                    {unit ? (
                      <span className="unit-tag">
                        <span className="unit-dot" style={{ background: unit.color_tag }} />
                        {unit.name}
                      </span>
                    ) : (
                      <span className="unit-tag">全體共同</span>
                    )}
                    {item.is_critical && <span className="badge badge-danger">關鍵項目</span>}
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
                </div>
              </div>

              {item.checked_by && (
                <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                  更新者：<strong>{item.checked_by}</strong>{' '}
                  <span className="mono">{formatClockTime(item.checked_at)}</span>
                </div>
              )}

              {item.note && <div className="checklist-note-box">備註：{item.note}</div>}

              {!readOnly && (
                <div className="field-check-actions">
                  <button
                    type="button"
                    id={`field-check-done-${item.id}`}
                    className={`field-tap-btn ${item.status === 'completed' ? 'done-active' : ''}`}
                    onClick={() => handleTapStatus(item, 'completed')}
                  >
                    <Check size={18} strokeWidth={2.8} />
                    {item.status === 'completed' ? '已完成' : '標記完成'}
                  </button>
                  <button
                    type="button"
                    className={`field-tap-btn ${item.status === 'in_progress' ? 'prog-active' : ''}`}
                    onClick={() => handleTapStatus(item, 'in_progress')}
                  >
                    <Clock size={16} /> 進行中
                  </button>
                  <button
                    type="button"
                    className={`field-tap-btn ${item.status === 'issue' ? 'issue-active' : ''}`}
                    onClick={() => handleTapStatus(item, 'issue')}
                  >
                    <AlertTriangle size={16} /> 異常
                  </button>
                </div>
              )}
            </article>
          );
        })
      )}
    </section>
  );

  return (
    <div className="field-shell">
      {/* Always-visible Sticky Mobile Key Info Header */}
      <div className="field-sticky-bar" aria-label="目前演習關鍵資訊">
        <div className="field-sticky-top">
          <span style={{ fontSize: 12, fontWeight: 700, opacity: 0.9 }}>
            {liveActiveScene ? '● 演習進行中' : '○ 焦點待命場景'}
          </span>
          <span className="mono" style={{ fontSize: 14, fontWeight: 700 }}>
            已進行：{formatElapsed(stickyScene.actual_start, nowMs)}
          </span>
        </div>
        <div className="field-sticky-title">{stickyScene.title}</div>
        <div className="field-sticky-meta">
          <span>
            檢核進度：<strong className="mono">{doneCount} / {visibleItems.length}</strong>
          </span>
          {liveActiveScene && liveActiveScene.id !== activeScene.id && (
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: '#ffffff', color: 'var(--brand)', padding: '3px 9px' }}
              onClick={() => setSelectedSceneId(liveActiveScene.id)}
            >
              切回進行中場景
            </button>
          )}
        </div>
      </div>

      {/* Selector Bar */}
      <section className="panel">
        <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: 14.5 }}>
            <Radio size={16} color="var(--brand)" /> 切換場景／篩選單位
          </div>

          <div className="field-controls-grid">
            <div className="field-group">
              <label className="field-label" htmlFor="field-scene-select">
                選擇演習場景
              </label>
              <select
                id="field-scene-select"
                className="select"
                value={activeScene.id}
                onChange={(e) => setSelectedSceneId(Number(e.target.value))}
              >
                {snapshot.scenes.map((sc) => (
                  <option key={sc.id} value={sc.id}>
                    #{sc.sort_order} {sc.title}（{SCENE_STATUS_LABELS[sc.status]}）
                  </option>
                ))}
              </select>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="field-unit-select">
                顯示單位（預設全部）
              </label>
              <select
                id="field-unit-select"
                className="select"
                value={selectedUnitId}
                onChange={(e) => setSelectedUnitId(e.target.value)}
              >
                <option value="all">顯示全部項目（預設）</option>
                {sceneParticipatingUnits.map((u) => (
                  <option key={u.id} value={String(u.id)}>
                    {u.name} {u.code ? `(${u.code})` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mono" style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
            預計時間：{formatPlannedRange(activeScene.planned_start, activeScene.planned_end)}
          </div>
        </div>
      </section>

      {/* Phase-ordered sections: Pending shows Readiness first; In-Progress jumps Checklists to top */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {readinessSection}
        {checklistSection}
      </div>

      {/* Quick Issue Note Modal */}
      {issueDraft && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card" style={{ maxWidth: 460 }}>
            <div className="modal-header">
              <h3 style={{ color: 'var(--danger)', display: 'flex', alignItems: 'center', gap: 7 }}>
                <AlertTriangle size={18} /> 回報檢核項目異常
              </h3>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setIssueDraft(null)}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSubmitIssue}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ fontWeight: 700 }}>{issueDraft.item.title}</div>
                <div className="field-group">
                  <label className="field-label" htmlFor="field-issue-note">
                    請簡述現場異常狀況（將即時顯示於總場控置頂警示）
                  </label>
                  <textarea
                    id="field-issue-note"
                    className="textarea"
                    placeholder="例如：設備故障、通道受阻、人數未到齊..."
                    value={issueDraft.note}
                    onChange={(e) => setIssueDraft({ ...issueDraft, note: e.target.value })}
                    autoFocus
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setIssueDraft(null)}
                >
                  取消
                </button>
                <button type="submit" className="btn btn-danger">
                  送出異常通報
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
