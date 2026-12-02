import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  FileBarChart2,
  Monitor,
  Package,
  QrCode,
  Settings2,
  Smartphone,
  UserCircle2,
  Users,
} from 'lucide-react';
import { CommandCenterView } from '../components/CommandCenterView';
import { FieldInstructorView } from '../components/FieldInstructorView';
import { IdentityModal } from '../components/IdentityModal';
import { PropsView } from '../components/PropsView';
import { ReportView } from '../components/ReportView';
import { SetupView } from '../components/SetupView';
import { ShareModal } from '../components/ShareModal';
import { useProjectRealtime } from '../hooks/useProjectRealtime';
import {
  ROLE_LABELS,
  type ActorIdentity,
  type StaffRole,
  type WorkspaceTab,
} from '../types';

interface ProjectWorkspacePageProps {
  projectId: number;
  initialTab: WorkspaceTab;
  onTabChange: (tab: WorkspaceTab) => void;
  onBackHome: () => void;
}

const VIEW_LABELS: Record<string, string> = {
  command: '總場控看板',
  field: '外場檢核',
  setup: '籌備設定',
  props: '道具清點',
  report: '復盤報表',
};

function loadSavedIdentity(projectId: number): ActorIdentity | null {
  try {
    const raw = window.localStorage.getItem(`ees_identity_p_${projectId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActorIdentity;
    if (parsed && parsed.actor_name) return parsed;
  } catch {
    // ignore storage errors
  }
  return null;
}

export function ProjectWorkspacePage({
  projectId,
  initialTab,
  onTabChange,
  onBackHome,
}: ProjectWorkspacePageProps) {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(initialTab);
  const [identity, setIdentity] = useState<ActorIdentity | null>(() =>
    loadSavedIdentity(projectId)
  );
  const [showIdentityModal, setShowIdentityModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showPresenceList, setShowPresenceList] = useState(false);
  const [toasts, setToasts] = useState<Array<{ id: number; msg: string; tone: string }>>([]);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setIdentity(loadSavedIdentity(projectId));
  }, [projectId]);

  const { snapshot, loading, error, connectionState, flashKeys, refreshSnapshot } =
    useProjectRealtime(projectId, identity, activeTab);

  const notify = useCallback((msg: string, tone: 'ok' | 'error' | 'info' = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-3), { id, msg, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  const handleSelectTab = (tab: WorkspaceTab) => {
    setActiveTab(tab);
    onTabChange(tab);
  };

  const handleConfirmIdentity = (next: ActorIdentity) => {
    setIdentity(next);
    try {
      window.localStorage.setItem(`ees_identity_p_${projectId}`, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
    setShowIdentityModal(false);
    notify(`已以「${next.actor_name}（${ROLE_LABELS[next.actor_role]}）」身分加入即時同步`, 'ok');
  };

  const mustIdentify =
    !!snapshot &&
    (!identity || (snapshot.project.requires_access_code && !identity.verified));

  const effectiveIdentity: ActorIdentity = identity || {
    actor_name: '訪客教官',
    actor_role: 'instructor',
    unit_id: null,
  };

  if (loading && !snapshot) {
    return (
      <div className="app-shell">
        <div className="container" style={{ paddingTop: 64 }}>
          <div className="panel">
            <div className="empty-state">正在載入演習專案與即時同步頻道...</div>
          </div>
        </div>
      </div>
    );
  }

  if (error || !snapshot) {
    return (
      <div className="app-shell">
        <div className="container" style={{ paddingTop: 64 }}>
          <div className="panel">
            <div className="empty-state">
              <p style={{ color: 'var(--danger)', fontWeight: 700 }}>{error || '找不到此演習專案'}</p>
              <button type="button" className="btn btn-primary" onClick={onBackHome}>
                返回演習專案總覽
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const isReadOnly = Boolean(identity?.read_only);

  return (
    <div className="app-shell">
      {/* Top Bar */}
      <header className="topbar">
        <div className="container topbar-inner">
          <div className="workspace-header-left">
            <button
              type="button"
              id="btn-back-home"
              className="btn btn-ghost btn-sm"
              onClick={onBackHome}
            >
              <ArrowLeft size={16} /> 專案列表
            </button>
            <div className="workspace-title-block">
              <h1 className="workspace-title" title={snapshot.project.name}>
                {snapshot.project.name}
              </h1>
              <div className="workspace-meta">
                <span>負責人：{snapshot.project.director || '未指定'}</span>
                {snapshot.project.location && <span>地點：{snapshot.project.location}</span>}
              </div>
            </div>
          </div>

          <div className="workspace-header-right">
            {/* Live Sync Indicator */}
            <span
              className={`sync-indicator ${
                connectionState === 'connected'
                  ? ''
                  : connectionState === 'reconnecting' || connectionState === 'connecting'
                    ? 'reconnecting'
                    : 'offline'
              }`}
              title="多端即時同步連線狀態"
            >
              <span className="sync-dot" />
              {connectionState === 'connected'
                ? '即時同步中'
                : connectionState === 'connecting'
                  ? '連線中...'
                  : '自動重連中...'}
            </span>

            {/* Online Participants Dropdown */}
            <div className="presence-wrap">
              <button
                type="button"
                id="btn-online-presence"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowPresenceList(!showPresenceList)}
              >
                <Users size={14} /> 線上 {snapshot.online_participants.length} 人
              </button>
              {showPresenceList && (
                <div className="presence-popover">
                  <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                    目前在線場控人員（{snapshot.online_participants.length}）
                  </div>
                  <div className="presence-list">
                    {snapshot.online_participants.length === 0 ? (
                      <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                        目前尚未有其他場控連線
                      </div>
                    ) : (
                      snapshot.online_participants.map((p) => (
                        <div key={p.connection_id} className="presence-item">
                          <div>
                            <div style={{ fontWeight: 700 }}>{p.actor_name}</div>
                            <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                              {ROLE_LABELS[p.actor_role as StaffRole] || p.actor_role}
                              {p.unit_name ? ` · ${p.unit_name}` : ''}
                            </div>
                          </div>
                          <span className="badge badge-brand">
                            {VIEW_LABELS[p.current_view] || p.current_view}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Identity Switcher */}
            <button
              type="button"
              id="btn-switch-identity"
              className="btn btn-secondary btn-sm"
              onClick={() => setShowIdentityModal(true)}
            >
              <UserCircle2 size={15} />
              {effectiveIdentity.actor_name}（
              {isReadOnly ? '訪客唯讀' : ROLE_LABELS[effectiveIdentity.actor_role]}）
            </button>

            {/* Share QR Button */}
            <button
              type="button"
              id="btn-share-qr"
              className="btn btn-primary btn-sm"
              onClick={() => setShowShareModal(true)}
            >
              <QrCode size={14} /> 邀請／QR Code
            </button>
          </div>
        </div>
      </header>

      {/* Workspace Navigation Tabs */}
      <nav className="workspace-nav" aria-label="演習功能分頁">
        <div className="container workspace-nav-inner">
          <button
            type="button"
            id="tab-command"
            className={`nav-tab ${activeTab === 'command' ? 'active' : ''}`}
            onClick={() => handleSelectTab('command')}
          >
            <Monitor size={16} /> 總場控看板
            {snapshot.metrics.total_issues > 0 && (
              <span className="nav-badge danger">{snapshot.metrics.total_issues} 異常</span>
            )}
          </button>

          <button
            type="button"
            id="tab-field"
            className={`nav-tab ${activeTab === 'field' ? 'active' : ''}`}
            onClick={() => handleSelectTab('field')}
          >
            <Smartphone size={16} /> 外場場控操作
          </button>

          <button
            type="button"
            id="tab-setup"
            className={`nav-tab ${activeTab === 'setup' ? 'active' : ''}`}
            onClick={() => handleSelectTab('setup')}
          >
            <Settings2 size={16} /> 籌備與場景設定
          </button>

          <button
            type="button"
            id="tab-props"
            className={`nav-tab ${activeTab === 'props' ? 'active' : ''}`}
            onClick={() => handleSelectTab('props')}
          >
            <Package size={16} /> 道具借還清點
            {snapshot.metrics.props_outstanding_units > 0 && (
              <span className="nav-badge warn">
                外借 {snapshot.metrics.props_outstanding_units}
              </span>
            )}
          </button>

          <button
            type="button"
            id="tab-report"
            className={`nav-tab ${activeTab === 'report' ? 'active' : ''}`}
            onClick={() => handleSelectTab('report')}
          >
            <FileBarChart2 size={16} /> 演後復盤報表
          </button>
        </div>
      </nav>

      {/* Active Tab Content */}
      <main className="page-main">
        <div className="container">
          {isReadOnly && (
            <div
              className="no-print"
              style={{
                marginBottom: 16,
                padding: '10px 14px',
                borderRadius: 'var(--radius-md)',
                background: 'var(--brand-soft)',
                color: 'var(--brand-ink)',
                fontWeight: 600,
                fontSize: 13.5,
              }}
            >
              目前為「訪客唯讀模式」：您可即時檢視所有演習進度、道具清點與復盤報表，但無法進行勾選或修改資料。
            </div>
          )}

          {activeTab === 'command' && (
            <CommandCenterView
              snapshot={snapshot}
              identity={effectiveIdentity}
              flashKeys={flashKeys}
              readOnly={isReadOnly}
              onNotify={notify}
              onGoToProps={() => handleSelectTab('props')}
            />
          )}
          {activeTab === 'field' && (
            <FieldInstructorView
              snapshot={snapshot}
              identity={effectiveIdentity}
              flashKeys={flashKeys}
              readOnly={isReadOnly}
              onNotify={notify}
            />
          )}
          {activeTab === 'setup' && (
            <SetupView
              snapshot={snapshot}
              identity={effectiveIdentity}
              readOnly={isReadOnly}
              onNotify={notify}
              onRefresh={refreshSnapshot}
            />
          )}
          {activeTab === 'props' && (
            <PropsView
              snapshot={snapshot}
              identity={effectiveIdentity}
              flashKeys={flashKeys}
              readOnly={isReadOnly}
              onNotify={notify}
            />
          )}
          {activeTab === 'report' && <ReportView snapshot={snapshot} />}
        </div>
      </main>

      {/* Identity Join / Switch Modal */}
      {(mustIdentify || showIdentityModal) && (
        <IdentityModal
          projectId={snapshot.project.id}
          projectName={snapshot.project.name}
          requiresAccessCode={snapshot.project.requires_access_code}
          units={snapshot.units}
          staff={snapshot.staff}
          initialIdentity={identity}
          canDismiss={!mustIdentify}
          onConfirm={handleConfirmIdentity}
          onClose={() => setShowIdentityModal(false)}
        />
      )}

      {/* Share QR Modal */}
      {showShareModal && (
        <ShareModal
          projectId={snapshot.project.id}
          projectName={snapshot.project.name}
          accessCode={snapshot.project.access_code}
          visitorAccessCode={snapshot.project.visitor_access_code || ''}
          onClose={() => setShowShareModal(false)}
        />
      )}

      {/* Toast Notifications */}
      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.tone}`}>
            {t.msg}
          </div>
        ))}
      </div>
    </div>
  );
}
