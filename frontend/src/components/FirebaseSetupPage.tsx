import { useState } from 'react';
import { CheckCircle2, Cloud, ExternalLink, ShieldCheck } from 'lucide-react';
import { parseFirebaseConfigInput, saveFirebaseConfig } from '../firebaseConfig';

interface FirebaseSetupPageProps {
  onConfigured: () => void;
}

export function FirebaseSetupPage({ onConfigured }: FirebaseSetupPageProps) {
  const [rawInput, setRawInput] = useState('');
  const [error, setError] = useState('');

  const handleConnect = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseFirebaseConfigInput(rawInput);
    if (!parsed) {
      setError('無法辨識這段設定，請確認有完整複製包含 apiKey 與 projectId 的內容。');
      return;
    }
    saveFirebaseConfig(parsed);
    setError('');
    onConfigured();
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
              <span className="brand-sub">GitHub Pages 永不休眠雲端版</span>
            </div>
          </div>
        </div>
      </header>

      <main className="page-main">
        <div className="container" style={{ maxWidth: 740 }}>
          <section className="panel">
            <div className="panel-header">
              <h1 className="panel-title" style={{ fontSize: 19 }}>
                <Cloud size={20} color="var(--brand)" /> 首次啟用：連接 Google 免費雲端資料庫（Firebase）
              </h1>
            </div>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <p style={{ margin: 0, color: 'var(--ink-secondary)' }}>
                只要完成以下一次設定，您的演習資料就會永久保存在 Google 雲端，<strong>永遠不會休眠、也不會因為致詞或休息時間清空資料</strong>。
              </p>

              <div
                style={{
                  background: 'var(--bg-canvas)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-md)',
                  padding: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  fontSize: 14,
                }}
              >
                <div>
                  <strong>步驟 1：</strong>打開{' '}
                  <a
                    href="https://console.firebase.google.com/"
                    target="_blank"
                    rel="noreferrer"
                    style={{ color: 'var(--brand)', textDecoration: 'underline' }}
                  >
                    Google Firebase 控制台 <ExternalLink size={13} style={{ verticalAlign: '-1px' }} />
                  </a>
                  ，用 Google 帳號登入並點「建立專案」（名稱隨意填，不用開 Google Analytics）。
                </div>
                <div>
                  <strong>步驟 2：</strong>左側選單點「建構」→「Firestore Database」→「建立資料庫」→ 選離您最近的區域（例如 <code>asia-east1</code> 台灣）→ 選擇「以<strong>測試模式</strong>啟動」。
                </div>
                <div>
                  <strong>步驟 3：</strong>回到「專案總覽」，點網頁圖示 <code>&lt;/&gt;</code> 新增網頁應用程式，把畫面給您的 <code>firebaseConfig</code> 那一段複製貼到下方即可！
                </div>
              </div>

              <form onSubmit={handleConnect} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="field-group">
                  <label className="field-label" htmlFor="firebase-config-textarea">
                    貼上 Firebase 連線設定（firebaseConfig）
                  </label>
                  <textarea
                    id="firebase-config-textarea"
                    className="textarea mono"
                    style={{ minHeight: 135, fontSize: 13 }}
                    placeholder={`const firebaseConfig = {\n  apiKey: "AIzaSy...",\n  authDomain: "xxx.firebaseapp.com",\n  projectId: "xxx",\n  appId: "1:..."\n};`}
                    value={rawInput}
                    onChange={(e) => setRawInput(e.target.value)}
                    required
                  />
                </div>

                {error && (
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--danger-bg)',
                      color: 'var(--danger)',
                      fontWeight: 600,
                      fontSize: 13.5,
                    }}
                  >
                    {error}
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="submit" className="btn btn-primary btn-lg">
                    <CheckCircle2 size={17} /> 儲存並立即啟動演習系統
                  </button>
                </div>
              </form>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
