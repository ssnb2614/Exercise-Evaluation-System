import { useMemo } from 'react';
import { AlertTriangle, Download, Printer } from 'lucide-react';
import {
  PROP_CHECKOUT_LABELS,
  SCENE_STATUS_LABELS,
  formatClockTime,
  formatPlannedRange,
  formatShortDateTime,
  type ProjectSnapshot,
} from '../types';

interface ReportViewProps {
  snapshot: ProjectSnapshot;
}

export function ReportView({ snapshot }: ReportViewProps) {
  const unitMap = useMemo(() => {
    const m = new Map<number, string>();
    snapshot.units.forEach((u) => m.set(u.id, u.name));
    return m;
  }, [snapshot.units]);

  const allIssues = useMemo(() => {
    const rows: Array<{
      sceneTitle: string;
      kind: string;
      unitName: string;
      summary: string;
      note: string;
      actor: string;
      time: string | null;
    }> = [];
    for (const sc of snapshot.scenes) {
      for (const r of sc.readiness_records) {
        if (r.status === 'issue') {
          rows.push({
            sceneTitle: sc.title,
            kind: '各組準備異常',
            unitName: unitMap.get(r.unit_id) || '未知單位',
            summary: '準備階段回報異常',
            note: r.note,
            actor: r.updated_by,
            time: r.updated_at,
          });
        }
      }
      for (const ci of sc.checklist_items) {
        if (ci.status === 'issue') {
          rows.push({
            sceneTitle: sc.title,
            kind: '檢核項目異常',
            unitName: ci.unit_id ? unitMap.get(ci.unit_id) || '全體' : '全體',
            summary: ci.title,
            note: ci.note,
            actor: ci.checked_by,
            time: ci.checked_at,
          });
        }
      }
    }
    return rows;
  }, [snapshot.scenes, unitMap]);

  const calcDurationMin = (start: string | null, end: string | null): string => {
    if (!start || !end) return '—';
    const diff = Math.round((new Date(end).getTime() - new Date(start).getTime()) / 60000);
    return `${Math.max(0, diff)} 分鐘`;
  };

  const handleExportCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const row = (cols: unknown[]) => cols.map(esc).join(',');
    const lines: string[] = [];

    lines.push(row(['=== 演習專案基本資訊 ===']));
    lines.push(row(['專案名稱', snapshot.project.name]));
    lines.push(row(['演習時間', `${snapshot.project.start_time} ~ ${snapshot.project.end_time}`]));
    lines.push(row(['演習地點', snapshot.project.location]));
    lines.push(row(['負責人', snapshot.project.director]));
    lines.push(
      row([
        '檢核完成率',
        `${snapshot.metrics.completion_rate}% (${snapshot.metrics.checklist_completed}/${snapshot.metrics.checklist_total})`,
      ])
    );
    lines.push('');
    lines.push(row(['=== 場景與檢核項目清單 ===']));
    lines.push(
      row([
        '場景順序',
        '場景名稱',
        '預計開始',
        '預計結束',
        '實際開始',
        '實際結束',
        '場景狀態',
        '負責單位',
        '檢核項目',
        '關鍵項目',
        '檢核狀態',
        '勾選者',
        '勾選時間',
        '備註',
      ])
    );
    for (const sc of snapshot.scenes) {
      if (!sc.checklist_items.length) {
        lines.push(
          row([
            sc.sort_order,
            sc.title,
            sc.planned_start,
            sc.planned_end,
            sc.actual_start || '',
            sc.actual_end || '',
            SCENE_STATUS_LABELS[sc.status],
            '',
            '(無檢核項目)',
            '',
            '',
            '',
            '',
            '',
          ])
        );
      }
      for (const item of sc.checklist_items) {
        lines.push(
          row([
            sc.sort_order,
            sc.title,
            sc.planned_start,
            sc.planned_end,
            sc.actual_start || '',
            sc.actual_end || '',
            SCENE_STATUS_LABELS[sc.status],
            item.unit_id ? unitMap.get(item.unit_id) || '全體/未指定' : '全體/未指定',
            item.title,
            item.is_critical ? '是' : '否',
            item.status,
            item.checked_by,
            item.checked_at || '',
            item.note,
          ])
        );
      }
    }
    lines.push('');
    lines.push(row(['=== 演習道具借出與繳回清點紀錄 ===']));
    lines.push(
      row([
        '道具名稱',
        '分類',
        '總數',
        '剩餘庫存',
        '借用單位',
        '借用人',
        '借出數量',
        '已歸還數量',
        '清點狀態',
        '清點人員',
        '備註',
      ])
    );
    for (const prop of snapshot.props) {
      if (!prop.checkouts.length) {
        lines.push(
          row([prop.name, prop.category, prop.total_quantity, prop.available_quantity, '', '', 0, 0, '未借出', '', prop.notes])
        );
      }
      for (const co of prop.checkouts) {
        lines.push(
          row([
            prop.name,
            prop.category,
            prop.total_quantity,
            prop.available_quantity,
            co.unit_id ? unitMap.get(co.unit_id) || '' : '',
            co.borrower_name,
            co.quantity_out,
            co.quantity_returned,
            PROP_CHECKOUT_LABELS[co.status],
            co.verified_by,
            co.condition_note,
          ])
        );
      }
    }

    const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `exercise-report-${snapshot.project.id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Report Header & Export Controls */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title" style={{ fontSize: 18 }}>
              演後復盤與結案檢核報表
            </h2>
            <div style={{ fontSize: 13, color: 'var(--ink-secondary)', marginTop: 4 }}>
              專案：{snapshot.project.name} ｜ 負責人：{snapshot.project.director || '未填寫'} ｜ 地點：
              {snapshot.project.location || '未填寫'} ｜ 時間：
              {formatShortDateTime(snapshot.project.start_time)} ～{' '}
              {formatShortDateTime(snapshot.project.end_time)}
            </div>
          </div>
          <div className="no-print" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              id="btn-export-csv"
              className="btn btn-primary"
              onClick={handleExportCsv}
            >
              <Download size={15} /> 匯出 CSV（Excel 相容）
            </button>
            <button
              type="button"
              id="btn-print-report"
              className="btn btn-secondary"
              onClick={() => window.print()}
            >
              <Printer size={15} /> 列印／另存 PDF
            </button>
          </div>
        </div>
      </section>

      {/* Scene Execution Summary */}
      <section className="panel">
        <div className="panel-header">
          <h3 className="panel-title">一、各場景執行時間與檢核完成率</h3>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>序號</th>
                <th>場景名稱</th>
                <th>狀態</th>
                <th>預計起迄時間</th>
                <th>實際開始／結束</th>
                <th>實際耗時</th>
                <th>檢核完成率</th>
              </tr>
            </thead>
            <tbody>
              {snapshot.scenes.map((sc) => {
                const total = sc.checklist_items.length;
                const done = sc.checklist_items.filter((i) => i.status === 'completed').length;
                const pct = total ? Math.round((done / total) * 100) : 0;
                return (
                  <tr key={sc.id}>
                    <td className="mono">#{sc.sort_order}</td>
                    <td style={{ fontWeight: 700 }}>{sc.title}</td>
                    <td>
                      <span
                        className={`badge ${
                          sc.status === 'completed'
                            ? 'badge-ok'
                            : sc.status === 'in_progress'
                              ? 'badge-warn'
                              : 'badge-neutral'
                        }`}
                      >
                        {SCENE_STATUS_LABELS[sc.status]}
                      </span>
                    </td>
                    <td className="mono">{formatPlannedRange(sc.planned_start, sc.planned_end)}</td>
                    <td className="mono">
                      {formatClockTime(sc.actual_start)} – {formatClockTime(sc.actual_end)}
                    </td>
                    <td className="mono">{calcDurationMin(sc.actual_start, sc.actual_end)}</td>
                    <td className="mono">
                      <strong>{pct}%</strong> ({done}/{total})
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Issues Summary */}
      <section className="panel">
        <div className="panel-header">
          <h3 className="panel-title">
            <AlertTriangle size={16} color="var(--danger)" /> 二、演習異常事件彙整（{allIssues.length} 筆）
          </h3>
        </div>
        {allIssues.length === 0 ? (
          <div className="empty-state" style={{ padding: 24, color: 'var(--ok)' }}>
            本次演習目前無異常事件紀錄。
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>場景</th>
                  <th>類型</th>
                  <th>相關單位</th>
                  <th>異常項目</th>
                  <th>狀況說明</th>
                  <th>回報者／時間</th>
                </tr>
              </thead>
              <tbody>
                {allIssues.map((row, idx) => (
                  <tr key={idx}>
                    <td>{row.sceneTitle}</td>
                    <td>
                      <span className="badge badge-danger">{row.kind}</span>
                    </td>
                    <td>{row.unitName}</td>
                    <td style={{ fontWeight: 600 }}>{row.summary}</td>
                    <td>{row.note || '—'}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {row.actor || '—'} <span className="mono">{formatClockTime(row.time)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Props Audit Summary */}
      <section className="panel">
        <div className="panel-header">
          <h3 className="panel-title">三、演習道具借出與繳回清點總表</h3>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>道具名稱</th>
                <th>分類</th>
                <th>總數</th>
                <th>尚在外借</th>
                <th>借還明細與清點狀態</th>
              </tr>
            </thead>
            <tbody>
              {snapshot.props.length === 0 ? (
                <tr>
                  <td colSpan={5} className="empty-state">
                    無道具清單紀錄
                  </td>
                </tr>
              ) : (
                snapshot.props.map((p) => (
                  <tr key={p.id}>
                    <td style={{ fontWeight: 700 }}>{p.name}</td>
                    <td>{p.category}</td>
                    <td className="mono">{p.total_quantity}</td>
                    <td
                      className="mono"
                      style={{
                        fontWeight: 700,
                        color: p.outstanding_quantity > 0 ? 'var(--warn)' : 'var(--ok)',
                      }}
                    >
                      {p.outstanding_quantity}
                    </td>
                    <td>
                      {p.checkouts.length === 0 ? (
                        <span style={{ color: 'var(--ink-muted)' }}>未曾借出</span>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          {p.checkouts.map((c) => (
                            <div key={c.id} style={{ fontSize: 12.5 }}>
                              <strong>{c.borrower_name}</strong>（借 {c.quantity_out} / 還{' '}
                              {c.quantity_returned}）—{' '}
                              <span
                                className={`badge ${
                                  c.status === 'returned'
                                    ? 'badge-ok'
                                    : c.status === 'damaged_or_lost'
                                      ? 'badge-danger'
                                      : 'badge-warn'
                                }`}
                              >
                                {PROP_CHECKOUT_LABELS[c.status]}
                              </span>
                              {c.condition_note && (
                                <span style={{ color: 'var(--ink-secondary)', marginLeft: 6 }}>
                                  {c.condition_note}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
