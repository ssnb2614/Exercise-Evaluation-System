import { useState } from 'react';
import { Lock, UserCheck, X } from 'lucide-react';
import { api } from '../api';
import {
  ROLE_LABELS,
  type ActorIdentity,
  type ParticipatingUnit,
  type StaffMember,
  type StaffRole,
} from '../types';

interface IdentityModalProps {
  projectId: number;
  projectName: string;
  requiresAccessCode: boolean;
  units: ParticipatingUnit[];
  staff: StaffMember[];
  initialIdentity: ActorIdentity | null;
  canDismiss: boolean;
  onConfirm: (identity: ActorIdentity) => void;
  onClose?: () => void;
}

export function IdentityModal({
  projectId,
  projectName,
  requiresAccessCode,
  units,
  staff,
  initialIdentity,
  canDismiss,
  onConfirm,
  onClose,
}: IdentityModalProps) {
  const [name, setName] = useState(initialIdentity?.actor_name || '');
  const [role, setRole] = useState<StaffRole>(initialIdentity?.actor_role || 'instructor');
  const [unitId, setUnitId] = useState<string>(
    initialIdentity?.unit_id ? String(initialIdentity.unit_id) : ''
  );
  const [pin, setPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState('');

  const needPinCheck = requiresAccessCode && !initialIdentity?.verified;

  const handleQuickPickStaff = (member: StaffMember) => {
    setName(member.name);
    setRole(member.role);
    setUnitId(member.unit_id ? String(member.unit_id) : '');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setErr('請輸入您的姓名或稱呼（例如：王教官）');
      return;
    }
    setErr('');
    let isVisitor = Boolean(initialIdentity?.read_only);
    if (needPinCheck) {
      setSubmitting(true);
      try {
        const res = await api.verifyAccessCode(projectId, pin.trim());
        isVisitor = res.access_mode === 'visitor';
      } catch (error) {
        setErr(error instanceof Error ? error.message : '通關密碼驗證失敗');
        setSubmitting(false);
        return;
      }
      setSubmitting(false);
    }
    onConfirm({
      actor_name: trimmed,
      actor_role: isVisitor ? 'observer' : role,
      unit_id: unitId ? Number(unitId) : null,
      verified: true,
      read_only: isVisitor,
    });
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="identity-modal-title">
      <div className="modal-card">
        <div className="modal-header">
          <h3 id="identity-modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <UserCheck size={19} />
            加入演習／設定場控身分
          </h3>
          {canDismiss && onClose && (
            <button
              type="button"
              id="btn-close-identity-modal"
              className="btn btn-ghost btn-icon"
              onClick={onClose}
              aria-label="關閉"
            >
              <X size={18} />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ fontSize: 13.5, color: 'var(--ink-secondary)' }}>
              目前演習：<strong>{projectName}</strong>
              <br />
              填寫身分後，您的每次勾選與狀態回報都會即時同步給總場控，並自動記錄操作人。
            </div>

            {staff.length > 0 && (
              <div className="field-group">
                <span className="field-label">快速點選名冊人員（選填）</span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {staff.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={`btn btn-sm ${name === m.name ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() => handleQuickPickStaff(m)}
                    >
                      {m.name}（{ROLE_LABELS[m.role] || m.role}）
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="form-grid">
              <div className="field-group full">
                <label className="field-label" htmlFor="input-actor-name">
                  您的姓名／代號 *
                </label>
                <input
                  id="input-actor-name"
                  className="input"
                  placeholder="例如：陳總教官、林組長"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoFocus
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="select-actor-role">
                  擔任角色
                </label>
                <select
                  id="select-actor-role"
                  className="select"
                  value={role}
                  onChange={(e) => setRole(e.target.value as StaffRole)}
                >
                  <option value="chief_controller">總場控</option>
                  <option value="instructor">場控教官</option>
                  <option value="logistics">後勤道具組</option>
                  <option value="participant">參演人員</option>
                  <option value="observer">觀摩／長官</option>
                </select>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="select-actor-unit">
                  負責單位／組別
                </label>
                <select
                  id="select-actor-unit"
                  className="select"
                  value={unitId}
                  onChange={(e) => setUnitId(e.target.value)}
                >
                  <option value="">全體／不限組別</option>
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} {u.code ? `(${u.code})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {needPinCheck && (
                <div className="field-group full">
                  <label
                    className="field-label"
                    htmlFor="input-project-pin"
                    style={{ display: 'flex', alignItems: 'center', gap: 5 }}
                  >
                    <Lock size={14} /> 本次演習通關密碼 *
                  </label>
                  <input
                    id="input-project-pin"
                    className="input mono"
                    type="password"
                    placeholder="請輸入總場控提供的通關密碼"
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                  />
                </div>
              )}
            </div>

            {err && (
              <div
                style={{
                  padding: '9px 12px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--danger-bg)',
                  color: 'var(--danger)',
                  fontSize: 13.5,
                  fontWeight: 600,
                }}
              >
                {err}
              </div>
            )}
          </div>

          <div className="modal-footer">
            {canDismiss && onClose && (
              <button type="button" className="btn btn-secondary" onClick={onClose}>
                取消
              </button>
            )}
            <button
              type="submit"
              id="btn-confirm-identity"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting ? '驗證中...' : '確認進入演習'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
