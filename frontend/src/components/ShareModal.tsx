import { useState } from 'react';
import { Check, Copy, Lock, QrCode, Smartphone, Monitor, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';

interface ShareModalProps {
  projectId: number;
  projectName: string;
  accessCode: string;
  visitorAccessCode?: string;
  onClose: () => void;
}

export function ShareModal({
  projectId,
  projectName,
  accessCode,
  visitorAccessCode,
  onClose,
}: ShareModalProps) {
  const [copiedKey, setCopiedKey] = useState<string>('');
  const baseUrl = `${window.location.origin}${window.location.pathname}`;
  const fieldUrl = `${baseUrl}#/projects/${projectId}?view=field`;
  const commandUrl = `${baseUrl}#/projects/${projectId}?view=command`;

  const copyLink = async (key: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(''), 2000);
    } catch {
      window.prompt('請複製以下連結：', url);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="share-modal-title">
      <div className="modal-card" style={{ maxWidth: 660 }}>
        <div className="modal-header">
          <h3 id="share-modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <QrCode size={19} />
            邀請場控教官即時加入
          </h3>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label="關閉">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ fontSize: 13.5, color: 'var(--ink-secondary)' }}>
            將以下 QR Code 投影於簡報畫面，或複製網址貼至工作群組，外場教官用手機掃碼即可立即加入
            <strong>「{projectName}」</strong>即時同步勾選。
          </div>

          {(accessCode || visitorAccessCode) && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                flexWrap: 'wrap',
                padding: '10px 14px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--warn-bg)',
                color: 'var(--warn)',
                fontSize: 13.5,
                fontWeight: 600,
              }}
            >
              {accessCode && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Lock size={15} />
                  場控通關密碼：<span className="mono" style={{ fontSize: 15 }}>{accessCode}</span>
                </span>
              )}
              {visitorAccessCode && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Lock size={15} />
                  訪客唯讀 PIN 碼：<span className="mono" style={{ fontSize: 15 }}>{visitorAccessCode}</span>
                </span>
              )}
            </div>
          )}

          <div className="qr-grid">
            <div className="qr-box">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                <Smartphone size={17} /> 外場場控教官（手機操作版）
              </div>
              <div className="qr-frame">
                <QRCodeSVG value={fieldUrl} size={156} level="M" />
              </div>
              <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                掃碼後直接開啟大按鈕檢核畫面
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ width: '100%' }}
                onClick={() => copyLink('field', fieldUrl)}
              >
                {copiedKey === 'field' ? <Check size={15} /> : <Copy size={15} />}
                {copiedKey === 'field' ? '已複製外場連結' : '複製外場加入連結'}
              </button>
            </div>

            <div className="qr-box">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                <Monitor size={17} /> 總場控／觀摩（戰情看板版）
              </div>
              <div className="qr-frame">
                <QRCodeSVG value={commandUrl} size={156} level="M" />
              </div>
              <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                適合總場控筆電或大螢幕同步監看
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ width: '100%' }}
                onClick={() => copyLink('command', commandUrl)}
              >
                {copiedKey === 'command' ? <Check size={15} /> : <Copy size={15} />}
                {copiedKey === 'command' ? '已複製看板連結' : '複製看板連結'}
              </button>
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            關閉
          </button>
        </div>
      </div>
    </div>
  );
}
