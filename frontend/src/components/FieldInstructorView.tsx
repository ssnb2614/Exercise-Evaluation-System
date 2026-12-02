import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, Clock, Radio, X } from 'lucide-react';
import { api } from '../api';
import {
  CHECKLIST_LABELS,
  READINESS_LABELS,
  SCENE_STATUS_LABELS,
  formatClockTime,
  formatPlannedRange,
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
  const [selectedUnitId, setSelectedUnitId] = useState<string>(
    identity.unit_id ? String(identity.unit_id) : 'all'
  );
  const [readinessNote, setReadinessNote] = useState('');
  const [issueDraft, setIssueDraft] = useState<{ item: ChecklistItem; note: string } | null>(null);

  useEffect(() => {
    if (identity.unit_id) {
      setSelectedUnitId(String(identity.unit_id));
    }
  }, [identity.unit_id]);

  const unitMap = useMemo(() => {
    const m = new Map<number, (typeof snapshot.units)[number]>();
    snapshot.units.forEach((u) => m.set(u.id, u));
    return m;
  }, [snapshot.units]);

  const activeScene = useMemo(
    () =>
      snapshot.scenes.find((s) => s.id === selectedSceneId) ||
      snapshot.scenes.find((s) => s.status === 'in_progress') ||
      snapshot.scenes[0] ||
      null,
    [snapshot.scenes, selectedSceneId]
  );

  // Sync readiness note text when switching scene or unit
  const currentUnitReadiness = useMemo(() => {
    if (!activeScene || selectedUnitId === 'all') return null;
    const uid = Number(selectedUnitId);
    return activeScene.readiness_records.find((r) => r.unit_id === uid) || null;
  }, [activeScene, selectedUnitId]);

  useEffect(() => {
    setReadinessNote(currentUnitReadiness?.note || '');
  }, [currentUnitReadiness?.id, currentUnitReadiness?.note, selectedSceneId, selectedUnitId]);

  const visibleItems = useMemo(() => {
    if (!activeScene) return [];
    if (selectedUnitId === 'all') return activeScene.checklist_items;
    return activeScene.checklist_items.filter(
      (i) => i.unit_id === null || String(i.unit_id) === selectedUnitId
    );
  }, [activeScene, selectedUnitId]);

  const handleSetReadiness = async (status: ReadinessStatus) => {
    if (readOnly) {
      onNotify('訪客唯讀模式無法回報狀態', 'info');
      return;
    }
    if (!activeScene || selectedUnitId === 'all') return;
    try {
      await api.updateReadiness(
        activeScene.id,
        Number(selectedUnitId),
        { status, note: readinessNote },
        identity
      );
      onNotify(`已即時回報本組狀態：【${READINESS_LABELS[status]}】`, 'ok');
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
    if (!issueDraft) return;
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

  return (
    <div className="field-shell">
      {/* Selector Bar */}
      <section className="panel">
        <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: 15 }}>
              <Radio size={17} color="var(--brand)" /> 外場場控即時操作
            </div>
            {snapshot.metrics.active_scene_id &&
              snapshot.metrics.active_scene_id !== activeScene.id && (
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => setSelectedSceneId(snapshot.metrics.active_scene_id!)}
                >
                  跳至總場控目前進行中場景
                </button>
              )}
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
                檢視／回報單位
              </label>
              <select
                id="field-unit-select"
                className="select"
                value={selectedUnitId}
                onChange={(e) => setSelectedUnitId(e.target.value)}
              >
                <option value="all">顯示全部單位檢核項</option>
                {snapshot.units.map((u) => (
                  <option key={u.id} value={String(u.id)}>
                    {u.name} {u.code ? `(${u.code})` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div
            className="mono"
            style={{
              fontSize: 12.5,
              color: 'var(--ink-secondary)',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            <span
              className={`badge ${
                activeScene.status === 'in_progress'
                  ? 'badge-warn'
                  : activeScene.status === 'completed'
                    ? 'badge-ok'
                    : 'badge-neutral'
              }`}
            >
              {SCENE_STATUS_LABELS[activeScene.status]}
            </span>
            <span>
              預計時間：{formatPlannedRange(activeScene.planned_start, activeScene.planned_end)}
            </span>
            <span>
              本清單進度：{doneCount} / {visibleItems.length}
            </span>
          </div>
        </div>
      </section>

      {/* Unit Readiness Big Touch Buttons */}
      <section className="panel">
        <div className="panel-header">
          <h2 className="panel-title">
            本組準備狀態回報
            {selectedUnitId !== 'all' && unitMap.get(Number(selectedUnitId)) && (
              <span className="badge badge-brand">
                {unitMap.get(Number(selectedUnitId))?.name}
              </span>
            )}
          </h2>
          {currentUnitReadiness?.updated_by && (
            <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
              {currentUnitReadiness.updated_by}{' '}
              <span className="mono">{formatClockTime(currentUnitReadiness.updated_at)}</span>
            </span>
          )}
        </div>
        <div className="panel-body">
          {selectedUnitId === 'all' ? (
            <div style={{ fontSize: 13.5, color: 'var(--ink-secondary)' }}>
              請先在上方「檢視／回報單位」選擇您負責的單位，即可使用大按鈕一鍵回報該組的準備燈號。
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div
                className={`readiness-big-grid ${
                  flashKeys.has(`readiness-${activeScene.id}-${selectedUnitId}`) ? 'live-flash' : ''
                }`}
              >
                {(['not_ready', 'preparing', 'ready', 'issue'] as ReadinessStatus[]).map((st) => {
                  const isActive = (currentUnitReadiness?.status || 'not_ready') === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      id={`field-readiness-btn-${st}`}
                      className={`readiness-big-btn ${isActive ? `active-${st}` : ''}`}
                      onClick={() => handleSetReadiness(st)}
                    >
                      {READINESS_LABELS[st]}
                    </button>
                  );
                })}
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input"
                  placeholder="輸入本組準備備註或異常說明（選填）"
                  value={readinessNote}
                  onChange={(e) => setReadinessNote(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() =>
                    handleSetReadiness(currentUnitReadiness?.status || 'preparing')
                  }
                >
                  更新備註
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Large Touch Checklist Cards */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
            場景檢核項目（{visibleItems.length}）
          </h2>
          <span style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
            點選即刻同步至總場控看板
          </span>
        </div>

        {visibleItems.length === 0 ? (
          <div className="panel">
            <div className="empty-state">此單位在目前場景無指派檢核項目</div>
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

                <div className="field-check-actions">
                  <button
                    type="button"
                    id={`field-check-done-${item.id}`}
                    className={`field-tap-btn ${item.status === 'completed' ? 'done-active' : ''}`}
                    onClick={() => handleTapStatus(item, 'completed')}
                  >
                    <Check size={18} strokeWidth={2.8} />
                    {item.status === 'completed' ? '已完成（再按取消）' : '標記完成'}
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
              </article>
            );
          })
        )}
      </section>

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
