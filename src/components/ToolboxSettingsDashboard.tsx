import React from 'react';
import {
  CheckCircle2,
  Download,
  RefreshCw,
  Settings,
  XCircle,
} from 'lucide-react';
import { AppSettings, UpdateInfo } from '../types';
import { formatBytes } from '../utils/format';

interface ToolboxSettingsDashboardProps {
  settings: AppSettings;
  updateInfo: UpdateInfo | null;
  onSave: (next: AppSettings) => Promise<void>;
}

export const ToolboxSettingsDashboard: React.FC<ToolboxSettingsDashboardProps> = ({
  settings,
  updateInfo,
  onSave,
}) => {
  const handleToggleAutoUpdate = async (checked: boolean) => {
    await onSave({ ...settings, autoUpdate: checked });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      <header className="topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Settings size={16} color="#60a5fa" />
          <strong style={{ fontSize: 14 }}>Toolbox Settings</strong>
        </div>
      </header>

      <div className="main-scroll">
        <div className="panel" style={{ padding: 18 }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              gap: 12,
              flexWrap: 'wrap',
            }}
          >
            <div>
              <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>
                App Auto-Update
              </div>
              <div style={{ fontSize: 12, color: '#94a3b8' }}>
                Automatically check GitHub Releases for new Toolbox builds and notify you in Settings.
              </div>
            </div>
            <button
              type="button"
              className="btn-secondary"
              disabled={Boolean(updateInfo?.checking || updateInfo?.downloading || updateInfo?.installing)}
              onClick={() => window.diskLens.checkForUpdates()}
            >
              <RefreshCw size={13} className={updateInfo?.checking ? 'spin' : undefined} />
              {updateInfo?.checking ? 'Checking...' : 'Check for Updates'}
            </button>
          </div>

          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              marginTop: 14,
              padding: '11px 14px',
              borderRadius: 10,
              background: '#0b0f17',
              border: '1px solid #253047',
              cursor: 'pointer',
              maxWidth: 680,
            }}
          >
            <input
              type="checkbox"
              checked={settings.autoUpdate}
              onChange={(e) => void handleToggleAutoUpdate(e.target.checked)}
            />
            <div>
              <div style={{ fontWeight: 600, fontSize: 13 }}>
                Enable automatic update checks (Recommended)
              </div>
              <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 2 }}>
                Shows a badge on Settings when a new version is available so you can review and install it.
              </div>
            </div>
          </label>

          {updateInfo?.error && (
            <div style={{ marginTop: 12, fontSize: 12, color: '#f87171', display: 'flex', alignItems: 'center', gap: 6 }}>
              <XCircle size={14} />
              {updateInfo.error}
            </div>
          )}

          {updateInfo?.available && !updateInfo.ignored ? (
            <div
              style={{
                marginTop: 14,
                padding: 14,
                borderRadius: 10,
                background: 'rgba(59, 130, 246, 0.1)',
                border: '1px solid rgba(59, 130, 246, 0.45)',
                maxWidth: 680,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <div style={{ fontWeight: 700, fontSize: 13.5, color: '#93c5fd', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Download size={15} />
                  New Update Available: {updateInfo.releaseName || 'Toolbox Latest'}
                </div>
                <span style={{ fontSize: 11.5, color: '#94a3b8' }}>
                  {updateInfo.assetName}
                  {updateInfo.assetSize ? ` · ${formatBytes(updateInfo.assetSize)}` : ''}
                  {updateInfo.publishedAt ? ` · ${new Date(updateInfo.publishedAt).toLocaleString()}` : ''}
                </span>
              </div>

              {updateInfo.releaseNotes && (
                <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 8, whiteSpace: 'pre-wrap' }}>
                  {updateInfo.releaseNotes}
                </div>
              )}

              {(updateInfo.downloading || updateInfo.installing) && (
                <div style={{ marginTop: 10 }}>
                  <div style={{ fontSize: 11.5, color: '#93c5fd', marginBottom: 4 }}>
                    {updateInfo.installing
                      ? 'Installing update and restarting Toolbox...'
                      : `Downloading update... ${updateInfo.downloadProgress}%`}
                  </div>
                  <div style={{ height: 6, borderRadius: 999, background: '#0f172a', overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${updateInfo.installing ? 100 : updateInfo.downloadProgress}%`,
                        height: '100%',
                        background: '#3b82f6',
                        transition: 'width 0.15s ease',
                      }}
                    />
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 12 }}>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={updateInfo.downloading || updateInfo.installing}
                  onClick={() => void window.diskLens.downloadAndInstallUpdate()}
                >
                  <Download size={14} />
                  {updateInfo.installing
                    ? 'Installing...'
                    : updateInfo.downloading
                      ? `Downloading ${updateInfo.downloadProgress}%`
                      : 'Download & Install'}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={updateInfo.downloading || updateInfo.installing}
                  onClick={() => void window.diskLens.ignoreUpdate()}
                >
                  Ignore
                </button>
              </div>
            </div>
          ) : (
            updateInfo?.lastCheckedAt &&
            !updateInfo.checking &&
            !updateInfo.error && (
              <div style={{ marginTop: 10, fontSize: 12, color: '#34d399', display: 'flex', alignItems: 'center', gap: 6 }}>
                <CheckCircle2 size={14} />
                {updateInfo.ignored
                  ? 'Update ignored for now. Click Check for Updates anytime.'
                  : `You are up to date (checked ${new Date(updateInfo.lastCheckedAt).toLocaleTimeString()}).`}
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
};
