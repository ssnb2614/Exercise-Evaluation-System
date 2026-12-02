import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Copy,
  Lock,
  MapPin,
  Monitor,
  Package,
  Plus,
  ShieldCheck,
  Smartphone,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { api } from '../api';
import {
  PROJECT_STATUS_LABELS,
  formatShortDateTime,
  type ProjectListItem,
  type WorkspaceTab,
} from '../types';

interface ProjectListPageProps {
  onOpenProject: (projectId: number, view: WorkspaceTab) => void;
}

export function ProjectListPage({ onOpenProject }: ProjectListPageProps) {
  const [projects, setProjects] = useState<ProjectListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showCreate, setShowCreate] = useState(false);
  const [cloneSource, setCloneSource] = useState<ProjectListItem | null>(null);

  // Create form
  const [name, setName] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [location, setLocation] = useState('');
  const [director, setDirector] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [visitorAccessCode, setVisitorAccessCode] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  // Clone form
  const [cloneName, setCloneName] = useState('');
  const [cloneDirector, setCloneDirector] = useState('');

  const fetchProjects = useCallback(async () => {
    try {
      const list = await api.listProjects();
      setProjects(list);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : '無法讀取演習專案列表');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProjects();
  }, [fetchProjects]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const created = await api.createProject({
        name: name.trim(),
        start_time: startTime,
        end_time: endTime,
        location: location.trim(),
        director: director.trim(),
        access_code: accessCode.trim(),
        visitor_access_code: visitorAccessCode.trim(),
        description: description.trim(),
      });
      setShowCreate(false);
      setName('');
      setStartTime('');
      setEndTime('');
      setLocation('');
      setDirector('');
      setAccessCode('');
      setVisitorAccessCode('');
      setDescription('');
      onOpenProject(created.id, 'setup');
    } catch (err) {
      setError(err instanceof Error ? err.message : '建立失敗');
    } finally {
      setSaving(false);
    }
  };

  const handleClone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cloneSource || !cloneName.trim()) return;
    setSaving(true);
    try {
      const created = await api.cloneProject(cloneSource.id, {
        name: cloneName.trim(),
        director: cloneDirector.trim() || cloneSource.director,
      });
      setCloneSource(null);
      setCloneName('');
      onOpenProject(created.id, 'setup');
    } catch (err) {
      setError(err instanceof Error ? err.message : '複製失敗');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (p: ProjectListItem) => {
    if (!window.confirm(`確定要刪除演習專案「${p.name}」？所有場景、檢核與道具紀錄都將一併移除。`)) {
      return;
    }
    try {
      await api.deleteProject(p.id);
      await fetchProjects();
    } catch (err) {
      setError(err instanceof Error ? err.message : '刪除失敗');
    }
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="container topbar-inner">
          <div className="brand-mark">
            <span className="brand-icon">
              <ShieldCheck size={20} />
            </span>
            <div>
              演習檢核系統
              <span className="brand-sub">多場控即時協作與道具清點平台</span>
            </div>
          </div>

          <button
            type="button"
            id="btn-new-project"
            className="btn btn-primary"
            onClick={() => setShowCreate(true)}
          >
            <Plus size={16} /> 建立新演習專案
          </button>
        </div>
      </header>

      <main className="page-main">
        <div className="container">
          <section className="home-hero">
            <div>
              <h1>演習專案管理中心</h1>
              <p>
                以專案管理每一次演習的場景時間軸、參演單位、工作人員與道具清單，支援多位場控教官透過手機即時勾選，並由總場控同步掌握全場進度。
              </p>
            </div>
          </section>

          {error && (
            <div className="alert-banner" style={{ marginBottom: 18 }}>
              <div className="alert-banner-head">
                <AlertTriangle size={17} /> {error}
              </div>
            </div>
          )}

          {loading ? (
            <div className="panel">
              <div className="empty-state">載入演習專案中...</div>
            </div>
          ) : projects.length === 0 ? (
            <div className="panel">
              <div className="empty-state">
                <p style={{ marginBottom: 14 }}>目前尚未建立任何演習專案。</p>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setShowCreate(true)}
                >
                  <Plus size={16} /> 建立第一個演習專案
                </button>
              </div>
            </div>
          ) : (
            <section className="project-grid" aria-label="演習專案清單">
              {projects.map((p) => {
                const pct = p.checklist_total
                  ? Math.round((p.checklist_completed / p.checklist_total) * 100)
                  : 0;
                return (
                  <article key={p.id} className="project-card">
                    <div className="project-card-top">
                      <h2>{p.name}</h2>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {p.requires_access_code && (
                          <span className="badge badge-neutral" title="已設定通關密碼">
                            <Lock size={12} /> PIN
                          </span>
                        )}
                        <span
                          className={`badge ${
                            p.status === 'active'
                              ? 'badge-warn'
                              : p.status === 'completed'
                                ? 'badge-ok'
                                : 'badge-neutral'
                          }`}
                        >
                          {PROJECT_STATUS_LABELS[p.status]}
                        </span>
                      </div>
                    </div>

                    <div className="project-meta-list">
                      <div className="project-meta-row">
                        <Calendar size={14} color="var(--ink-muted)" />
                        <span className="mono">
                          {formatShortDateTime(p.start_time)} ～ {formatShortDateTime(p.end_time)}
                        </span>
                      </div>
                      <div className="project-meta-row">
                        <MapPin size={14} color="var(--ink-muted)" />
                        <span>{p.location || '尚未填寫地點'}</span>
                      </div>
                      <div className="project-meta-row">
                        <User size={14} color="var(--ink-muted)" />
                        <span>負責人：{p.director || '未指定'}</span>
                      </div>
                    </div>

                    <div>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: 12.5,
                          marginBottom: 5,
                        }}
                      >
                        <span style={{ color: 'var(--ink-secondary)', fontWeight: 600 }}>
                          檢核進度
                        </span>
                        <span className="mono" style={{ fontWeight: 700 }}>
                          {pct}% ({p.checklist_completed}/{p.checklist_total})
                        </span>
                      </div>
                      <div className="progress-track">
                        <div className="progress-fill ok" style={{ width: `${pct}%` }} />
                      </div>
                    </div>

                    <div className="project-stats-row">
                      <span>場景 {p.scene_count} 個</span>
                      <span>參演單位 {p.unit_count} 組</span>
                      {p.issue_count > 0 && (
                        <span className="badge badge-danger">
                          <AlertTriangle size={12} /> {p.issue_count} 項異常
                        </span>
                      )}
                      {p.props_outstanding > 0 && (
                        <span className="badge badge-warn">
                          <Package size={12} /> 道具外借 {p.props_outstanding} 件
                        </span>
                      )}
                    </div>

                    <div className="project-card-actions">
                      <button
                        type="button"
                        id={`btn-open-command-${p.id}`}
                        className="btn btn-primary btn-sm"
                        style={{ flex: 1 }}
                        onClick={() => onOpenProject(p.id, 'command')}
                      >
                        <Monitor size={14} /> 總場控看板
                      </button>
                      <button
                        type="button"
                        id={`btn-open-field-${p.id}`}
                        className="btn btn-secondary btn-sm"
                        style={{ flex: 1 }}
                        onClick={() => onOpenProject(p.id, 'field')}
                      >
                        <Smartphone size={14} /> 外場檢核
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        title="複製為新演習範本"
                        onClick={() => {
                          setCloneSource(p);
                          setCloneName(`${p.name}（複製）`);
                          setCloneDirector(p.director);
                        }}
                      >
                        <Copy size={15} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        title="刪除專案"
                        onClick={() => handleDelete(p)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </article>
                );
              })}
            </section>
          )}
        </div>
      </main>

      {/* Modal: Create Project */}
      {showCreate && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <div className="modal-header">
              <h3>建立新演習專案</h3>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setShowCreate(false)}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreate}>
              <div className="modal-body form-grid">
                <div className="field-group full">
                  <label className="field-label" htmlFor="new-proj-name">
                    演習專案名稱 *
                  </label>
                  <input
                    id="new-proj-name"
                    className="input"
                    placeholder="例如：115年上半年地震避難與救護實兵演練"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    autoFocus
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="new-proj-start">
                    演習開始時間
                  </label>
                  <input
                    id="new-proj-start"
                    className="input"
                    type="datetime-local"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="new-proj-end">
                    演習結束時間
                  </label>
                  <input
                    id="new-proj-end"
                    className="input"
                    type="datetime-local"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="new-proj-director">
                    總場控／負責人
                  </label>
                  <input
                    id="new-proj-director"
                    className="input"
                    placeholder="例如：陳總教官"
                    value={director}
                    onChange={(e) => setDirector(e.target.value)}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="new-proj-loc">
                    演習地點
                  </label>
                  <input
                    id="new-proj-loc"
                    className="input"
                    placeholder="例如：演練中心 A 館"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="new-proj-pin">
                    場控編輯通關密碼（選填）
                  </label>
                  <input
                    id="new-proj-pin"
                    className="input mono"
                    placeholder="例如：2026"
                    value={accessCode}
                    onChange={(e) => setAccessCode(e.target.value)}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="new-proj-visitor-pin">
                    訪客唯讀 PIN 碼（選填，僅可觀看）
                  </label>
                  <input
                    id="new-proj-visitor-pin"
                    className="input mono"
                    placeholder="例如：0000"
                    value={visitorAccessCode}
                    onChange={(e) => setVisitorAccessCode(e.target.value)}
                  />
                </div>
                <div className="field-group full">
                  <label className="field-label" htmlFor="new-proj-desc">
                    演習說明
                  </label>
                  <textarea
                    id="new-proj-desc"
                    className="textarea"
                    placeholder="填寫本次演習目標或注意事項..."
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowCreate(false)}
                >
                  取消
                </button>
                <button type="submit" id="btn-submit-new-project" className="btn btn-primary" disabled={saving}>
                  {saving ? '建立中...' : '建立並前往設定場景'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Clone Project */}
      {cloneSource && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card" style={{ maxWidth: 480 }}>
            <div className="modal-header">
              <h3>複製既有演習作為新專案</h3>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setCloneSource(null)}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleClone}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ fontSize: 13.5, color: 'var(--ink-secondary)' }}>
                  將自動複製<strong>「{cloneSource.name}」</strong>底下的所有參演單位、工作人員、場景、檢核項目與道具清單，並將所有檢核狀態重設為未開始。
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="clone-proj-name">
                    新演習專案名稱 *
                  </label>
                  <input
                    id="clone-proj-name"
                    className="input"
                    value={cloneName}
                    onChange={(e) => setCloneName(e.target.value)}
                    required
                    autoFocus
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="clone-proj-director">
                    新專案負責人
                  </label>
                  <input
                    id="clone-proj-director"
                    className="input"
                    value={cloneDirector}
                    onChange={(e) => setCloneDirector(e.target.value)}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setCloneSource(null)}
                >
                  取消
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? '複製中...' : '建立複製專案'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
