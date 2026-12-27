import React, { useEffect, useRef, useState } from 'react';
import { Cloud, ExternalLink, KeyRound, Loader2, LogIn, RefreshCw, Settings, X } from 'lucide-react';

interface ConnectGoogleModalProps {
  onClose: () => void;
  onConnected: () => Promise<void>;
}

export const ConnectGoogleModal: React.FC<ConnectGoogleModalProps> = ({
  onClose,
  onConnected,
}) => {
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [hasConfig, setHasConfig] = useState(false);
  const [showConfigEdit, setShowConfigEdit] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const clientIdInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    window.diskLens.getGoogleConfig().then((cfg) => {
      if (cfg?.clientId) {
        setClientId(cfg.clientId);
        setClientSecret(cfg.clientSecret || '');
        setHasConfig(true);
      }
    });
  }, []);

  const handleSaveConfig = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!clientId.trim()) {
      setError('Please paste a valid Google OAuth Client ID.');
      clientIdInputRef.current?.focus();
      return false;
    }
    setError(null);
    await window.diskLens.setGoogleConfig({
      clientId: clientId.trim(),
      clientSecret: clientSecret.trim() || undefined,
    });
    setHasConfig(true);
    setShowConfigEdit(false);
    return true;
  };

  const handleSignIn = async () => {
    setError(null);
    if (!hasConfig) {
      if (clientId.trim()) {
        const saved = await handleSaveConfig();
        if (!saved) return;
      } else {
        setShowConfigEdit(true);
        setError('To sign in directly via Google OAuth, a developer OAuth Client ID is required.');
        clientIdInputRef.current?.focus();
        return;
      }
    }

    setConnecting(true);
    try {
      await window.diskLens.connectGoogleAccount();
      await onConnected();
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed';
      if (msg === 'OAUTH_NOT_CONFIGURED') {
        setShowConfigEdit(true);
        setError('Please enter a Google OAuth Desktop Client ID first.');
      } else {
        setError(msg);
      }
    } finally {
      setConnecting(false);
    }
  };

  return (
    <div className="modal-backdrop">
      <div className="modal-box">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <Cloud size={18} color="#60a5fa" />
            <h2 style={{ margin: 0, fontSize: 16 }}>Connect Google Drive</h2>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="btn-secondary"
              style={{ padding: '5px 8px' }}
              onClick={() => setShowConfigEdit((v) => !v)}
              title="Developer OAuth Client Settings"
            >
              <Settings size={14} />
            </button>
            <button type="button" className="btn-secondary" style={{ padding: '5px 7px' }} onClick={onClose}>
              <X size={15} />
            </button>
          </div>
        </div>

        {hasConfig ? (
          <p style={{ fontSize: 12.5, color: '#94a3b8', lineHeight: 1.5, marginTop: 10 }}>
            Click <strong>Sign in with Google</strong> below to log in with any Gmail account in your
            browser. Repeat anytime to attach multiple Google Drives.
          </p>
        ) : (
          <div
            style={{
              marginTop: 12,
              padding: 12,
              borderRadius: 8,
              background: '#0b0f17',
              border: '1px solid #253047',
            }}
          >
            <div style={{ fontSize: 13, fontWeight: 600, color: '#f1f5f9', marginBottom: 4 }}>
              Easiest Way (No Setup Needed): Google Drive for Desktop
            </div>
            <div style={{ fontSize: 12, color: '#94a3b8', lineHeight: 1.5 }}>
              Google requires apps to have a registered Google Cloud OAuth Client ID for direct API
              sign-in. For personal use without any developer setup, install{' '}
              <strong>Google Drive for Desktop</strong>, sign in with your Gmail, and DiskLens will
              auto-detect your Drive in <strong>Cloud Drives</strong>.
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => window.diskLens.openExternal('https://www.google.com/drive/download/')}
              >
                <ExternalLink size={13} />
                Get Google Drive for Desktop
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={async () => {
                  await onConnected();
                  onClose();
                }}
              >
                <RefreshCw size={13} />
                Auto-Detect Now
              </button>
            </div>
          </div>
        )}

        {showConfigEdit && (
          <form
            onSubmit={handleSaveConfig}
            style={{
              marginTop: 12,
              padding: 12,
              borderRadius: 8,
              background: '#0b0f17',
              border: '1px solid #253047',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <div style={{ fontSize: 12, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                <KeyRound size={13} color="#fbbf24" />
                Developer: Google OAuth Client ID
              </div>
              <button
                type="button"
                className="btn-secondary"
                style={{ padding: '3px 8px', fontSize: 11 }}
                onClick={() => window.diskLens.openExternal('https://console.cloud.google.com/apis/credentials')}
              >
                <ExternalLink size={11} />
                Open Google Console
              </button>
            </div>
            <div style={{ fontSize: 11.5, color: '#94a3b8', lineHeight: 1.45 }}>
              Set once by the app publisher (or set <code>GOOGLE_CLIENT_ID</code> in the environment) so end users only click <strong>Sign in with Google</strong>.
            </div>
            <input
              ref={clientIdInputRef}
              type="text"
              className="modal-input mono"
              style={{ marginTop: 2 }}
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              placeholder="Google OAuth Client ID (xxx.apps.googleusercontent.com)"
            />
            <input
              type="password"
              className="modal-input mono"
              style={{ marginTop: 2 }}
              value={clientSecret}
              onChange={(e) => setClientSecret(e.target.value)}
              placeholder="Client Secret (if provided by Google Console)"
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
              <button type="submit" className="btn-secondary" disabled={!clientId.trim()}>
                Save OAuth Config
              </button>
            </div>
          </form>
        )}

        {error && (
          <div
            style={{
              marginTop: 12,
              padding: '8px 10px',
              borderRadius: 7,
              background: 'rgba(239, 68, 68, 0.15)',
              border: '1px solid rgba(239, 68, 68, 0.45)',
              color: '#fca5a5',
              fontSize: 12,
            }}
          >
            {error}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginTop: 18 }}>
          {!hasConfig ? (
            <button
              type="button"
              className="btn-secondary"
              style={{ fontSize: 11.5 }}
              onClick={() => setShowConfigEdit((v) => !v)}
            >
              <KeyRound size={12} />
              {showConfigEdit ? 'Hide Developer Setup' : 'Developer OAuth Setup'}
            </button>
          ) : (
            <span />
          )}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn-secondary" onClick={onClose} disabled={connecting}>
              Cancel
            </button>
            {hasConfig && (
              <button
                type="button"
                className="btn-primary"
                disabled={connecting}
                onClick={handleSignIn}
              >
                {connecting ? <Loader2 size={15} className="spin" /> : <LogIn size={15} />}
                {connecting ? 'Waiting for browser sign-in...' : 'Sign in with Google'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
