import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  RefreshCw,
  RotateCcw,
  Save,
  Settings,
  Trash2,
  XCircle,
} from 'lucide-react';
import { AppSettings, DeleteMode, EnvironmentStatus, UpdateInfo } from '../types';
import { formatBytes } from '../utils/format';

interface SettingsDashboardProps {
  settings: AppSettings;
  updateInfo: UpdateInfo | null;
  onSave: (next: AppSettings) => Promise<void>;
}

type SettingsTab = 'general' | 'environment';

export const SettingsDashboard: React.FC<SettingsDashboardProps> = ({
  settings,
  updateInfo,
  onSave,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('general');
  const [deleteMode, setDeleteMode] = useState<DeleteMode>(settings.deleteMode);
  const [autoUpdate, setAutoUpdate] = useState<boolean>(settings.autoUpdate);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const [envStatus, setEnvStatus] = useState<EnvironmentStatus | null>(null);
  const [envLoading, setEnvLoading] = useState(false);
  const [envError, setEnvError] = useState<string | null>(null);

  useEffect(() => {
    setDeleteMode(settings.deleteMode);
    setAutoUpdate(settings.autoUpdate);
  }, [settings.deleteMode, settings.autoUpdate]);

  const loadEnvironment = useCallback(async () => {
    setEnvLoading(true);
    setEnvError(null);
    try {
      const status = await window.diskLens.getEnvironmentStatus();
      setEnvStatus(status);
    } catch (err) {
      setEnvError(err instanceof Error ? err.message : 'Failed to inspect environment');
    } finally {
      setEnvLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadEnvironment();
  }, [loadEnvironment]);

  const handleSave = async () => {
    setSaving(true);
    setSavedNotice(false);
    try {
      await onSave({ deleteMode, autoUpdate });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAutoUpdate = async (checked: boolean) => {
    setAutoUpdate(checked);
    await onSave({ deleteMode, autoUpdate: checked });
  };

  const totalDeps = envStatus?.dependencies.length ?? 0;
  const installedCount = envStatus
    ? envStatus.dependencies.filter((d) => d.installed).length
    : 0;
  const missingRequired = envStatus
    ? envStatus.dependencies.filter((d) => d.required && !d.installed).length
    : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      <header className="topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Settings size={16} color="#60a5fa" />
          <strong style={{ fontSize: 14 }}>Toolbox Settings &amp; Environment Dashboard</strong>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            className="btn-secondary"
            disabled={envLoading}
            onClick={loadEnvironment}
          >
            <RefreshCw size={13} className={envLoading ? 'spin' : undefined} />
            {envLoading ? 'Checking...' : 'Re-check Environment'}
          </button>
        </div>
      </header>

      <div className="main-scroll">
        {/* Summary KPI Cards */}
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-title">Operating System</div>
            <div className="stat-value" style={{ fontSize: 18 }}>
              {envStatus ? `${envStatus.platformLabel} (${envStatus.arch})` : 'Detecting...'}
            </div>
            <div className="stat-sub">
              {envStatus ? `OS ${envStatus.osRelease} · App v${envStatus.appVersion}` : 'Inspecting host'}
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-title">Dependencies Ready</div>
            <div
              className="stat-value"
              style={{
                color: envStatus ? (missingRequired === 0 ? '#34d399' : '#f87171') : '#e2e8f0',
              }}
            >
              {envStatus ? `${installedCount} / ${totalDeps}` : '—'}
            </div>
            <div className="stat-sub">
              {envStatus
                ? missingRequired === 0
                  ? 'All required dependencies installed'
                  : `${missingRequired} required dependency missing`
                : 'Scanning installed tools'}
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-title">Default Delete Mode</div>
            <div className="stat-value" style={{ fontSize: 18, color: deleteMode === 'recycle' ? '#60a5fa' : '#f87171' }}>
              {deleteMode === 'recycle' ? 'Recycle Bin / Trash' : 'Permanent Delete'}
            </div>
            <div className="stat-sub">
              {deleteMode === 'recycle'
                ? 'Reversible OS trash deletion'
                : 'Immediate space recovery'}
            </div>
          </div>
        </div>

        {/* Dashboard Section Tabs */}
        <div
          style={{
            display: 'flex',
            gap: 8,
            marginTop: 18,
            borderBottom: '1px solid var(--border)',
            paddingBottom: 10,
          }}
        >
          <button
            type="button"
            onClick={() => setActiveTab('general')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 14px',
              borderRadius: 8,
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
              border:
                activeTab === 'general'
                  ? '1px solid rgba(59, 130, 246, 0.5)'
                  : '1px solid transparent',
              background: activeTab === 'general' ? 'rgba(59, 130, 246, 0.14)' : 'transparent',
              color: activeTab === 'general' ? '#93c5fd' : '#94a3b8',
            }}
          >
            <Settings size={14} />
            General Preferences
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('environment')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 14px',
              borderRadius: 8,
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
              border:
                activeTab === 'environment'
                  ? '1px solid rgba(59, 130, 246, 0.5)'
                  : '1px solid transparent',
              background: activeTab === 'environment' ? 'rgba(59, 130, 246, 0.14)' : 'transparent',
              color: activeTab === 'environment' ? '#93c5fd' : '#94a3b8',
            }}
          >
            <Cpu size={14} />
            Environment &amp; Dependencies
          </button>
        </div>

        {activeTab === 'general' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 16 }}>
            {/* Auto-Update & Update Review Panel */}
            <div className="panel" style={{ padding: 18 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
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
                  checked={autoUpdate}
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
                      ? 'Update ignored for now. Click Check for Updates or Download anytime.'
                      : `You are up to date (checked ${new Date(updateInfo.lastCheckedAt).toLocaleTimeString()}).`}
                  </div>
                )
              )}
            </div>

          <div className="panel" style={{ padding: 18 }}>
            <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>
              Default Deletion Preference
            </div>
            <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 14 }}>
              Choose how DiskLens deletes files and folders by default across local drives.
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 680 }}>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 12,
                  padding: '13px 14px',
                  borderRadius: 10,
                  background: deleteMode === 'recycle' ? 'rgba(59, 130, 246, 0.14)' : '#0b0f17',
                  border:
                    deleteMode === 'recycle'
                      ? '1px solid rgba(59, 130, 246, 0.5)'
                      : '1px solid #253047',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="radio"
                  name="deleteMode"
                  checked={deleteMode === 'recycle'}
                  onChange={() => setDeleteMode('recycle')}
                  style={{ marginTop: 3 }}
                />
                <div>
                  <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <RotateCcw size={14} color="#60a5fa" />
                    Move to Recycle Bin / Trash (Reversible)
                  </div>
                  <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 3 }}>
                    Sends deleted files and folders to your OS Recycle Bin or Trash so you can restore them if needed.
                  </div>
                </div>
              </label>

              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 12,
                  padding: '13px 14px',
                  borderRadius: 10,
                  background: deleteMode === 'permanent' ? 'rgba(239, 68, 68, 0.12)' : '#0b0f17',
                  border:
                    deleteMode === 'permanent'
                      ? '1px solid rgba(239, 68, 68, 0.5)'
                      : '1px solid #253047',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="radio"
                  name="deleteMode"
                  checked={deleteMode === 'permanent'}
                  onChange={() => setDeleteMode('permanent')}
                  style={{ marginTop: 3 }}
                />
                <div>
                  <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Trash2 size={14} color="#f87171" />
                    Permanent Delete (Fastest)
                  </div>
                  <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 3 }}>
                    Direct permanent deletion. Bypasses Recycle Bin / Trash and frees disk space immediately.
                  </div>
                </div>
              </label>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 18 }}>
              <button type="button" className="btn-primary" disabled={saving} onClick={handleSave}>
                <Save size={14} />
                {saving ? 'Saving...' : 'Save Settings'}
              </button>
              {savedNotice && (
                <span style={{ fontSize: 12.5, color: '#34d399', display: 'flex', alignItems: 'center', gap: 5 }}>
                  <CheckCircle2 size={14} />
                  Settings saved
                </span>
              )}
            </div>
          </div>
          </div>
        ) : (
          <div className="panel" style={{ marginTop: 16, padding: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div>
                <div style={{ fontSize: 14, fontWeight: 600 }}>
                  Runtime, Packages &amp; OS Dependencies
                </div>
                <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 2 }}>
                  Live check of everything required to run DiskLens on this machine and its detected version.
                </div>
              </div>
              {envStatus && (
                <span style={{ fontSize: 11.5, color: '#64748b' }}>
                  Checked at {new Date(envStatus.checkedAt).toLocaleTimeString()}
                </span>
              )}
            </div>

            {envError && (
              <div
                style={{
                  marginBottom: 12,
                  padding: '9px 12px',
                  borderRadius: 8,
                  background: 'rgba(239, 68, 68, 0.12)',
                  border: '1px solid rgba(239, 68, 68, 0.4)',
                  color: '#fca5a5',
                  fontSize: 12.5,
                }}
              >
                {envError}
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {envStatus?.dependencies.map((dep) => (
                <div
                  key={dep.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 16,
                    padding: '11px 14px',
                    borderRadius: 9,
                    background: '#0b0f17',
                    border: '1px solid #1e293b',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 13, fontWeight: 600, color: '#e2e8f0' }}>
                        {dep.name}
                      </span>
                      <span
                        style={{
                          fontSize: 10.5,
                          padding: '1px 7px',
                          borderRadius: 999,
                          background: dep.required
                            ? 'rgba(59, 130, 246, 0.16)'
                            : 'rgba(148, 163, 184, 0.12)',
                          color: dep.required ? '#93c5fd' : '#94a3b8',
                          border: dep.required
                            ? '1px solid rgba(59, 130, 246, 0.35)'
                            : '1px solid rgba(148, 163, 184, 0.25)',
                        }}
                      >
                        {dep.required ? 'Required' : 'Optional'}
                      </span>
                    </div>
                    <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 3 }}>
                      {dep.purpose}
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 14,
                      flexShrink: 0,
                    }}
                  >
                    <span
                      style={{
                        fontSize: 12,
                        color: '#cbd5e1',
                        fontFamily: 'monospace',
                        background: '#111827',
                        padding: '3px 8px',
                        borderRadius: 6,
                        border: '1px solid #1f2937',
                      }}
                    >
                      {dep.version || 'Not found'}
                    </span>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        minWidth: 78,
                        justifyContent: 'flex-end',
                        fontSize: 12,
                        fontWeight: 600,
                        color: dep.installed
                          ? '#34d399'
                          : dep.required
                            ? '#f87171'
                            : '#fbbf24',
                      }}
                    >
                      {dep.installed ? (
                        <CheckCircle2 size={14} />
                      ) : dep.required ? (
                        <XCircle size={14} />
                      ) : (
                        <AlertTriangle size={14} />
                      )}
                      {dep.installed ? 'Installed' : 'Missing'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
