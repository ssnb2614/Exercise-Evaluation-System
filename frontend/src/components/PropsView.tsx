import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ClipboardCheck,
  Package,
  Pencil,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api';
import {
  PROP_CHECKOUT_LABELS,
  formatClockTime,
  type ActorIdentity,
  type ProjectSnapshot,
  type PropCheckout,
  type PropCheckoutStatus,
  type PropItem,
} from '../types';

interface PropsViewProps {
  snapshot: ProjectSnapshot;
  identity: ActorIdentity;
  flashKeys: Set<string>;
  readOnly?: boolean;
  onNotify: (msg: string, tone?: 'ok' | 'error' | 'info') => void;
}

export function PropsView({
  snapshot,
  identity,
  flashKeys,
  readOnly = false,
  onNotify,
}: PropsViewProps) {
  const [mode, setMode] = useState<'catalog' | 'return_audit'>('catalog');
  const [showAddProp, setShowAddProp] = useState(false);
  const [editingProp, setEditingProp] = useState<{
    id: number;
    name: string;
    category: string;
    total_quantity: number;
    storage_location: string;
    notes: string;
  } | null>(null);
  const [batchProps, setBatchProps] = useState<Array<{
    id: number;
    name: string;
    category: string;
    total_quantity: number;
    storage_location: string;
    notes: string;
  }> | null>(null);
  const [batchPropSelected, setBatchPropSelected] = useState<number[]>([]);
  const [bulkPropCategory, setBulkPropCategory] = useState('通訊設備');
  const [bulkPropLocation, setBulkPropLocation] = useState('');

  const [checkoutTarget, setCheckoutTarget] = useState<PropItem | null>(null);
  const [returnTarget, setReturnTarget] = useState<{ prop: PropItem; checkout: PropCheckout } | null>(
    null
  );

  // Add prop form
  const [propName, setPropName] = useState('');
  const [propCategory, setPropCategory] = useState('通訊設備');
  const [propQty, setPropQty] = useState(1);
  const [propLocation, setPropLocation] = useState('');
  const [propNotes, setPropNotes] = useState('');

  // Checkout form
  const [coUnitId, setCoUnitId] = useState('');
  const [coBorrower, setCoBorrower] = useState('');
  const [coQty, setCoQty] = useState(1);
  const [coNote, setCoNote] = useState('');

  // Return form
  const [retQty, setRetQty] = useState(1);
  const [retDamaged, setRetDamaged] = useState(false);
  const [retNote, setRetNote] = useState('');

  const unitMap = useMemo(() => {
    const m = new Map<number, string>();
    snapshot.units.forEach((u) => m.set(u.id, u.name));
    return m;
  }, [snapshot.units]);

  const { unreturnedRecords, returnedCount, totalCheckouts } = useMemo(() => {
    const rows: Array<{ prop: PropItem; checkout: PropCheckout }> = [];
    let returned = 0;
    let total = 0;
    for (const prop of snapshot.props) {
      for (const checkout of prop.checkouts) {
        total += 1;
        if (checkout.status === 'returned') {
          returned += 1;
        } else {
          rows.push({ prop, checkout });
        }
      }
    }
    return { unreturnedRecords: rows, returnedCount: returned, totalCheckouts: total };
  }, [snapshot.props]);

  const handleAddProp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly || !propName.trim()) return;
    try {
      await api.createProp(
        snapshot.project.id,
        {
          name: propName.trim(),
          category: propCategory.trim() || '一般道具',
          total_quantity: Math.max(1, Number(propQty) || 1),
          storage_location: propLocation.trim(),
          notes: propNotes.trim(),
        },
        identity
      );
      setPropName('');
      setPropQty(1);
      setPropLocation('');
      setPropNotes('');
      setShowAddProp(false);
      onNotify('已新增道具至清單', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '新增道具失敗', 'error');
    }
  };

  const openEditProp = (prop: PropItem) => {
    if (readOnly) return;
    setEditingProp({
      id: prop.id,
      name: prop.name,
      category: prop.category,
      total_quantity: prop.total_quantity,
      storage_location: prop.storage_location,
      notes: prop.notes,
    });
  };

  const handleUpdateProp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly || !editingProp || !editingProp.name.trim()) return;
    try {
      await api.updateProp(
        editingProp.id,
        {
          name: editingProp.name.trim(),
          category: editingProp.category.trim() || '一般道具',
          total_quantity: Math.max(1, Number(editingProp.total_quantity) || 1),
          storage_location: editingProp.storage_location.trim(),
          notes: editingProp.notes.trim(),
        },
        identity
      );
      setEditingProp(null);
      onNotify('已更新道具資訊', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '更新道具失敗', 'error');
    }
  };

  const startBatchEditProps = () => {
    if (readOnly) return;
    setBatchProps(
      snapshot.props.map((p) => ({
        id: p.id,
        name: p.name,
        category: p.category,
        total_quantity: p.total_quantity,
        storage_location: p.storage_location,
        notes: p.notes,
      }))
    );
  };

  const handleSaveBatchProps = async () => {
    if (readOnly || !batchProps) return;
    if (batchProps.some((p) => !p.name.trim())) {
      onNotify('道具名稱不可空白', 'error');
      return;
    }
    try {
      await api.batchUpdateProps(snapshot.project.id, batchProps, identity);
      setBatchProps(null);
      onNotify(`已批次更新 ${batchProps.length} 項演習道具`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '批次更新道具失敗', 'error');
    }
  };

  const handleDeleteProp = async (prop: PropItem) => {
    if (readOnly) return;
    if (!window.confirm(`確定要刪除道具「${prop.name}」及其所有借還紀錄嗎？`)) return;
    try {
      await api.deleteProp(prop.id);
      onNotify(`已刪除道具「${prop.name}」`, 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '刪除道具失敗', 'error');
    }
  };

  const openCheckoutModal = (prop: PropItem) => {
    if (readOnly) return;
    setCheckoutTarget(prop);
    setCoUnitId(snapshot.units[0] ? String(snapshot.units[0].id) : '');
    setCoBorrower('');
    setCoQty(1);
    setCoNote('');
  };

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly || !checkoutTarget || !coBorrower.trim()) return;
    try {
      await api.checkoutProp(
        checkoutTarget.id,
        {
          unit_id: coUnitId ? Number(coUnitId) : null,
          borrower_name: coBorrower.trim(),
          quantity_out: Number(coQty),
          condition_note: coNote.trim(),
        },
        identity
      );
      setCheckoutTarget(null);
      onNotify(`已登記借出「${checkoutTarget.name}」× ${coQty}`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '借出登記失敗', 'error');
    }
  };

  const openReturnModal = (prop: PropItem, checkout: PropCheckout) => {
    if (readOnly) return;
    setReturnTarget({ prop, checkout });
    setRetQty(checkout.quantity_out);
    setRetDamaged(checkout.status === 'damaged_or_lost');
    setRetNote(checkout.condition_note || '');
  };

  const handleQuickFullReturn = async (prop: PropItem, checkout: PropCheckout) => {
    if (readOnly) return;
    try {
      await api.returnProp(
        checkout.id,
        {
          quantity_returned: checkout.quantity_out,
          status: 'returned',
          condition_note: checkout.condition_note || '演後全數清點無損',
        },
        identity
      );
      onNotify(`「${prop.name}」已標記全數繳回清點`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '清點失敗', 'error');
    }
  };

  const handleReturnSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly || !returnTarget) return;
    const status: PropCheckoutStatus | undefined = retDamaged ? 'damaged_or_lost' : undefined;
    try {
      await api.returnProp(
        returnTarget.checkout.id,
        {
          quantity_returned: Number(retQty),
          status,
          condition_note: retNote.trim(),
        },
        identity
      );
      setReturnTarget(null);
      onNotify(`已更新「${returnTarget.prop.name}」繳回清點結果`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '清點更新失敗', 'error');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Summary KPIs: Show item types count instead of summing heterogeneous quantities */}
      <section className="kpi-strip">
        <div className="kpi-card">
          <div className="kpi-label">
            <span>道具品項數</span>
            <Package size={16} color="var(--brand)" />
          </div>
          <div className="kpi-value mono">{snapshot.props.length} 項</div>
          <div className="kpi-sub">已登記列管之道具種類數</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">
            <span>未歸還借出筆數</span>
            <ArrowUpRight size={16} color="var(--warn)" />
          </div>
          <div
            className="kpi-value mono"
            style={{ color: unreturnedRecords.length > 0 ? 'var(--warn)' : 'var(--ok)' }}
          >
            {unreturnedRecords.length} 筆
          </div>
          <div className="kpi-sub">尚待演後清點歸還之借出紀錄</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">
            <span>已清點繳回</span>
            <CheckCircle2 size={16} color="var(--ok)" />
          </div>
          <div className="kpi-value mono">{returnedCount} 筆</div>
          <div className="kpi-sub">借還總紀錄共 {totalCheckouts} 筆</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">
            <span>損壞／遺失註記</span>
            <AlertTriangle size={16} color="var(--danger)" />
          </div>
          <div
            className="kpi-value mono"
            style={{ color: snapshot.metrics.props_damaged_records > 0 ? 'var(--danger)' : 'var(--ok)' }}
          >
            {snapshot.metrics.props_damaged_records} 筆
          </div>
          <div className="kpi-sub">將列入演後復盤清點報告</div>
        </div>
      </section>

      {/* Mode Switch & Actions */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <div className="sub-tabs" style={{ marginBottom: 0 }}>
          <button
            type="button"
            className={`sub-tab-btn ${mode === 'catalog' ? 'active' : ''}`}
            onClick={() => setMode('catalog')}
          >
            道具清單與借出作業
          </button>
          <button
            type="button"
            id="btn-props-return-mode"
            className={`sub-tab-btn ${mode === 'return_audit' ? 'active' : ''}`}
            onClick={() => setMode('return_audit')}
          >
            演後繳回清點模式（待清點 {unreturnedRecords.length}）
          </button>
        </div>

        {!readOnly && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {mode === 'catalog' && snapshot.props.length > 0 && (
              batchProps ? (
                <>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setBatchProps(null)}
                  >
                    取消批次編輯
                  </button>
                  <button
                    type="button"
                    id="btn-save-batch-props"
                    className="btn btn-ok"
                    onClick={handleSaveBatchProps}
                  >
                    <Save size={15} /> 全部儲存變更
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  id="btn-batch-edit-props"
                  className="btn btn-secondary"
                  onClick={startBatchEditProps}
                >
                  <Pencil size={15} /> 批次編輯道具
                </button>
              )
            )}
            <button
              type="button"
              id="btn-add-prop"
              className="btn btn-primary"
              onClick={() => setShowAddProp(true)}
            >
              <Plus size={16} /> 新增演習道具
            </button>
          </div>
        )}
      </div>

      {/* Mode 1: Catalog & Checkout */}
      {mode === 'catalog' && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {snapshot.props.length === 0 ? (
            <div className="panel">
              <div className="empty-state">尚未建立演習道具清單。</div>
            </div>
          ) : batchProps ? (
            <div className="panel">
              <div className="panel-header">
                <h3 className="panel-title">批次編輯道具清單</h3>
                <span style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                  勾選多筆後可上方一次套用，修改完成後請點擊「全部儲存變更」
                </span>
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
                  {batchPropSelected.length > 0
                    ? `已勾選 ${batchPropSelected.length} 項（一次套用至勾選道具）：`
                    : '勾選左側核取方塊可一次修改多項道具：'}
                </strong>
                <input
                  className="input"
                  style={{ width: 120 }}
                  placeholder="分類"
                  value={bulkPropCategory}
                  onChange={(e) => setBulkPropCategory(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={batchPropSelected.length === 0}
                  onClick={() => {
                    const sel = new Set(batchPropSelected);
                    setBatchProps(
                      batchProps.map((p) =>
                        sel.has(p.id) ? { ...p, category: bulkPropCategory } : p
                      )
                    );
                  }}
                >
                  套用分類
                </button>
                <span style={{ width: 1, height: 20, background: 'var(--border-subtle)' }} />
                <input
                  className="input"
                  style={{ width: 140 }}
                  placeholder="存放位置"
                  value={bulkPropLocation}
                  onChange={(e) => setBulkPropLocation(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={batchPropSelected.length === 0}
                  onClick={() => {
                    const sel = new Set(batchPropSelected);
                    setBatchProps(
                      batchProps.map((p) =>
                        sel.has(p.id) ? { ...p, storage_location: bulkPropLocation } : p
                      )
                    );
                  }}
                >
                  套用存放位置
                </button>
              </div>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th style={{ width: 34 }}>
                        <input
                          type="checkbox"
                          aria-label="全選道具"
                          checked={
                            batchProps.length > 0 &&
                            batchPropSelected.length === batchProps.length
                          }
                          onChange={(e) =>
                            setBatchPropSelected(
                              e.target.checked ? batchProps.map((p) => p.id) : []
                            )
                          }
                        />
                      </th>
                      <th>道具名稱 *</th>
                      <th>分類</th>
                      <th>總數量</th>
                      <th>存放位置</th>
                      <th>備註</th>
                    </tr>
                  </thead>
                  <tbody>
                    {batchProps.map((p, idx) => (
                      <tr key={p.id}>
                        <td>
                          <input
                            type="checkbox"
                            checked={batchPropSelected.includes(p.id)}
                            onChange={() =>
                              setBatchPropSelected((prev) =>
                                prev.includes(p.id)
                                  ? prev.filter((id) => id !== p.id)
                                  : [...prev, p.id]
                              )
                            }
                            aria-label={`勾選 ${p.name}`}
                          />
                        </td>
                        <td>
                          <input
                            className="input"
                            style={{ minWidth: 160 }}
                            value={p.name}
                            onChange={(e) => {
                              const next = [...batchProps];
                              next[idx] = { ...next[idx], name: e.target.value };
                              setBatchProps(next);
                            }}
                          />
                        </td>
                        <td>
                          <input
                            className="input"
                            style={{ width: 110 }}
                            value={p.category}
                            onChange={(e) => {
                              const next = [...batchProps];
                              next[idx] = { ...next[idx], category: e.target.value };
                              setBatchProps(next);
                            }}
                          />
                        </td>
                        <td>
                          <input
                            className="input mono"
                            type="number"
                            min={1}
                            style={{ width: 85 }}
                            value={p.total_quantity}
                            onChange={(e) => {
                              const next = [...batchProps];
                              next[idx] = { ...next[idx], total_quantity: Number(e.target.value) };
                              setBatchProps(next);
                            }}
                          />
                        </td>
                        <td>
                          <input
                            className="input"
                            style={{ minWidth: 120 }}
                            value={p.storage_location}
                            onChange={(e) => {
                              const next = [...batchProps];
                              next[idx] = { ...next[idx], storage_location: e.target.value };
                              setBatchProps(next);
                            }}
                          />
                        </td>
                        <td>
                          <input
                            className="input"
                            style={{ minWidth: 160 }}
                            value={p.notes}
                            onChange={(e) => {
                              const next = [...batchProps];
                              next[idx] = { ...next[idx], notes: e.target.value };
                              setBatchProps(next);
                            }}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            snapshot.props.map((prop) => {
              const isFlash = flashKeys.has(`prop-${prop.id}`);
              return (
                <div key={prop.id} className={`panel ${isFlash ? 'live-flash' : ''}`}>
                  <div className="panel-header">
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <h3 className="panel-title">{prop.name}</h3>
                        <span className="badge badge-neutral">{prop.category}</span>
                        {prop.storage_location && (
                          <span style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                            存放：{prop.storage_location}
                          </span>
                        )}
                      </div>
                      {prop.notes && (
                        <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)', marginTop: 4 }}>
                          {prop.notes}
                        </div>
                      )}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <div className="mono" style={{ fontSize: 13 }}>
                        可用 <strong>{prop.available_quantity}</strong> / 總數 {prop.total_quantity}
                        {prop.outstanding_quantity > 0 && (
                          <span style={{ color: 'var(--warn)', marginLeft: 8 }}>
                            （外借 {prop.outstanding_quantity}）
                          </span>
                        )}
                      </div>
                      {!readOnly && (
                        <>
                          <button
                            type="button"
                            id={`btn-checkout-prop-${prop.id}`}
                            className="btn btn-primary btn-sm"
                            disabled={prop.available_quantity <= 0}
                            onClick={() => openCheckoutModal(prop)}
                          >
                            <ArrowUpRight size={14} /> 登記借出
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon"
                            title="編輯道具"
                            aria-label={`編輯 ${prop.name}`}
                            onClick={() => openEditProp(prop)}
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon"
                            title="刪除道具"
                            aria-label={`刪除 ${prop.name}`}
                            onClick={() => handleDeleteProp(prop)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {prop.checkouts.length > 0 && (
                    <div className="table-wrap">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>借用單位／人員</th>
                            <th>借出時間</th>
                            <th>已歸還／借出</th>
                            <th>清點狀態</th>
                            <th>備註／清點人</th>
                            {!readOnly && <th style={{ textAlign: 'right' }}>繳回清點操作</th>}
                          </tr>
                        </thead>
                        <tbody>
                          {prop.checkouts.map((co) => (
                            <tr key={co.id}>
                              <td>
                                <strong>{co.borrower_name}</strong>
                                {co.unit_id && unitMap.get(co.unit_id) && (
                                  <span className="unit-tag" style={{ marginLeft: 8 }}>
                                    {unitMap.get(co.unit_id)}
                                  </span>
                                )}
                              </td>
                              <td className="mono">{formatClockTime(co.checked_out_at)}</td>
                              <td className="mono">
                                {co.quantity_returned} / {co.quantity_out}
                              </td>
                              <td>
                                <span
                                  className={`badge ${
                                    co.status === 'returned'
                                      ? 'badge-ok'
                                      : co.status === 'damaged_or_lost'
                                        ? 'badge-danger'
                                        : 'badge-warn'
                                  }`}
                                >
                                  {PROP_CHECKOUT_LABELS[co.status]}
                                </span>
                              </td>
                              <td style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                                {co.condition_note || '—'}
                                {co.verified_by && (
                                  <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                                    清點人：{co.verified_by} ({formatClockTime(co.returned_at)})
                                  </div>
                                )}
                              </td>
                              {!readOnly && (
                                <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                                  {co.status !== 'returned' && (
                                    <button
                                      type="button"
                                      className="btn btn-ok btn-sm"
                                      style={{ marginRight: 6 }}
                                      onClick={() => handleQuickFullReturn(prop, co)}
                                    >
                                      <ClipboardCheck size={14} /> 全數繳回
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => openReturnModal(prop, co)}
                                  >
                                    詳細清點
                                  </button>
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </section>
      )}

      {/* Mode 2: Post-Exercise Return Audit */}
      {mode === 'return_audit' && (
        <section className="panel">
          <div className="panel-header">
            <h2 className="panel-title">
              <ClipboardCheck size={18} /> 演後道具繳回清點待辦清單
            </h2>
            <span className="badge badge-warn">尚有 {unreturnedRecords.length} 筆未完成清點</span>
          </div>
          {unreturnedRecords.length === 0 ? (
            <div className="empty-state" style={{ color: 'var(--ok)', fontWeight: 600 }}>
              太棒了！所有借出的演習道具均已全數繳回清點完畢。
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>道具名稱</th>
                    <th>借用人／單位</th>
                    <th>未歸還數量</th>
                    <th>目前狀態</th>
                    <th>備註</th>
                    {!readOnly && <th style={{ textAlign: 'right' }}>清點確認</th>}
                  </tr>
                </thead>
                <tbody>
                  {unreturnedRecords.map(({ prop, checkout }) => (
                    <tr key={checkout.id}>
                      <td>
                        <strong>{prop.name}</strong>
                        <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                          歸庫位置：{prop.storage_location || '未指定'}
                        </div>
                      </td>
                      <td>
                        <strong>{checkout.borrower_name}</strong>
                        {checkout.unit_id && unitMap.get(checkout.unit_id) && (
                          <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                            {unitMap.get(checkout.unit_id)}
                          </div>
                        )}
                      </td>
                      <td className="mono" style={{ fontWeight: 700, color: 'var(--warn)' }}>
                        尚欠 {checkout.quantity_out - checkout.quantity_returned} 件
                        <span style={{ color: 'var(--ink-muted)', fontWeight: 400 }}>
                          {' '}
                          (已還 {checkout.quantity_returned}/{checkout.quantity_out})
                        </span>
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            checkout.status === 'damaged_or_lost' ? 'badge-danger' : 'badge-warn'
                          }`}
                        >
                          {PROP_CHECKOUT_LABELS[checkout.status]}
                        </span>
                      </td>
                      <td style={{ fontSize: 12.5 }}>{checkout.condition_note || '—'}</td>
                      {!readOnly && (
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <button
                            type="button"
                            className="btn btn-ok btn-sm"
                            style={{ marginRight: 6 }}
                            onClick={() => handleQuickFullReturn(prop, checkout)}
                          >
                            一鍵全數繳回
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => openReturnModal(prop, checkout)}
                          >
                            部分／異常清點
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Modal: Add Prop */}
      {showAddProp && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <div className="modal-header">
              <h3>新增演習道具</h3>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setShowAddProp(false)}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleAddProp}>
              <div className="modal-body form-grid">
                <div className="field-group full">
                  <label className="field-label" htmlFor="prop-name-input">
                    道具名稱 *
                  </label>
                  <input
                    id="prop-name-input"
                    className="input"
                    placeholder="例如：無線電手扒機、救護擔架"
                    value={propName}
                    onChange={(e) => setPropName(e.target.value)}
                    required
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="prop-cat-input">
                    分類
                  </label>
                  <input
                    id="prop-cat-input"
                    className="input"
                    value={propCategory}
                    onChange={(e) => setPropCategory(e.target.value)}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="prop-qty-input">
                    總數量 *
                  </label>
                  <input
                    id="prop-qty-input"
                    className="input mono"
                    type="number"
                    min={1}
                    value={propQty}
                    onChange={(e) => setPropQty(Number(e.target.value))}
                    required
                  />
                </div>
                <div className="field-group full">
                  <label className="field-label" htmlFor="prop-loc-input">
                    存放位置／保管櫃
                  </label>
                  <input
                    id="prop-loc-input"
                    className="input"
                    placeholder="例如：器材室 A-02"
                    value={propLocation}
                    onChange={(e) => setPropLocation(e.target.value)}
                  />
                </div>
                <div className="field-group full">
                  <label className="field-label" htmlFor="prop-notes-input">
                    注意事項／配件備註
                  </label>
                  <textarea
                    id="prop-notes-input"
                    className="textarea"
                    value={propNotes}
                    onChange={(e) => setPropNotes(e.target.value)}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowAddProp(false)}
                >
                  取消
                </button>
                <button type="submit" className="btn btn-primary">
                  新增道具
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Edit Prop */}
      {editingProp && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <div className="modal-header">
              <h3>編輯演習道具 — {editingProp.name}</h3>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setEditingProp(null)}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleUpdateProp}>
              <div className="modal-body form-grid">
                <div className="field-group full">
                  <label className="field-label" htmlFor="edit-prop-name">
                    道具名稱 *
                  </label>
                  <input
                    id="edit-prop-name"
                    className="input"
                    value={editingProp.name}
                    onChange={(e) => setEditingProp({ ...editingProp, name: e.target.value })}
                    required
                    autoFocus
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="edit-prop-cat">
                    分類
                  </label>
                  <input
                    id="edit-prop-cat"
                    className="input"
                    value={editingProp.category}
                    onChange={(e) => setEditingProp({ ...editingProp, category: e.target.value })}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="edit-prop-qty">
                    總數量 *
                  </label>
                  <input
                    id="edit-prop-qty"
                    className="input mono"
                    type="number"
                    min={1}
                    value={editingProp.total_quantity}
                    onChange={(e) =>
                      setEditingProp({ ...editingProp, total_quantity: Number(e.target.value) })
                    }
                    required
                  />
                </div>
                <div className="field-group full">
                  <label className="field-label" htmlFor="edit-prop-loc">
                    存放位置／保管櫃
                  </label>
                  <input
                    id="edit-prop-loc"
                    className="input"
                    value={editingProp.storage_location}
                    onChange={(e) =>
                      setEditingProp({ ...editingProp, storage_location: e.target.value })
                    }
                  />
                </div>
                <div className="field-group full">
                  <label className="field-label" htmlFor="edit-prop-notes">
                    注意事項／配件備註
                  </label>
                  <textarea
                    id="edit-prop-notes"
                    className="textarea"
                    value={editingProp.notes}
                    onChange={(e) => setEditingProp({ ...editingProp, notes: e.target.value })}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setEditingProp(null)}
                >
                  取消
                </button>
                <button type="submit" id="btn-save-edit-prop" className="btn btn-primary">
                  儲存修改
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Checkout Prop */}
      {checkoutTarget && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card" style={{ maxWidth: 480 }}>
            <div className="modal-header">
              <h3>登記借出 — {checkoutTarget.name}</h3>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setCheckoutTarget(null)}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCheckoutSubmit}>
              <div className="modal-body form-grid">
                <div className="field-group full">
                  <span className="badge badge-brand">
                    目前可用庫存：{checkoutTarget.available_quantity} 件
                  </span>
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="co-unit-select">
                    借用單位
                  </label>
                  <select
                    id="co-unit-select"
                    className="select"
                    value={coUnitId}
                    onChange={(e) => setCoUnitId(e.target.value)}
                  >
                    <option value="">不指定單位</option>
                    {snapshot.units.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="co-borrower-input">
                    借用人姓名 *
                  </label>
                  <input
                    id="co-borrower-input"
                    className="input"
                    placeholder="輸入領取人姓名"
                    value={coBorrower}
                    onChange={(e) => setCoBorrower(e.target.value)}
                    required
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="co-qty-input">
                    借出數量 *
                  </label>
                  <input
                    id="co-qty-input"
                    className="input mono"
                    type="number"
                    min={1}
                    max={checkoutTarget.available_quantity}
                    value={coQty}
                    onChange={(e) => setCoQty(Number(e.target.value))}
                    required
                  />
                </div>
                <div className="field-group full">
                  <label className="field-label" htmlFor="co-note-input">
                    領用備註
                  </label>
                  <input
                    id="co-note-input"
                    className="input"
                    placeholder="例如：含充電座、編號 #1-#4"
                    value={coNote}
                    onChange={(e) => setCoNote(e.target.value)}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setCheckoutTarget(null)}
                >
                  取消
                </button>
                <button type="submit" className="btn btn-primary">
                  確認借出
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Return / Verify Prop */}
      {returnTarget && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card" style={{ maxWidth: 480 }}>
            <div className="modal-header">
              <h3>繳回清點 — {returnTarget.prop.name}</h3>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setReturnTarget(null)}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleReturnSubmit}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ fontSize: 13.5, color: 'var(--ink-secondary)' }}>
                  借用人：<strong>{returnTarget.checkout.borrower_name}</strong> · 原借出數量：
                  <strong className="mono">{returnTarget.checkout.quantity_out}</strong> 件
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="ret-qty-input">
                    實收歸還數量（上限 {returnTarget.checkout.quantity_out}）
                  </label>
                  <input
                    id="ret-qty-input"
                    className="input mono"
                    type="number"
                    min={0}
                    max={returnTarget.checkout.quantity_out}
                    value={retQty}
                    onChange={(e) => setRetQty(Number(e.target.value))}
                  />
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, fontWeight: 600, color: 'var(--danger)' }}>
                  <input
                    type="checkbox"
                    checked={retDamaged}
                    onChange={(e) => setRetDamaged(e.target.checked)}
                  />
                  標記為損壞或遺失（需列管追蹤）
                </label>
                <div className="field-group">
                  <label className="field-label" htmlFor="ret-note-input">
                    清點狀況備註
                  </label>
                  <textarea
                    id="ret-note-input"
                    className="textarea"
                    placeholder="例如：外觀完好入庫、缺少一顆電池..."
                    value={retNote}
                    onChange={(e) => setRetNote(e.target.value)}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setReturnTarget(null)}
                >
                  取消
                </button>
                <button type="submit" className="btn btn-ok">
                  儲存清點結果
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
