import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  RefreshCw,
  RotateCcw,
  Settings,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { AppSettings, DeleteMode, EnvironmentStatus } from '../types';

interface SettingsModalProps {
  settings: AppSettings;
  onClose: () => void;
  onSave: (next: AppSettings) => Promise<void>;
}

type SettingsTab = 'general' | 'environment';

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onClose,
  onSave,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('general');
  const [deleteMode, setDeleteMode] = useState<DeleteMode>(settings.deleteMode);
  const [saving, setSaving] = useState(false);

  const [envStatus, setEnvStatus] = useState<EnvironmentStatus | null>(null);
  const [envLoading, setEnvLoading] = useState(false);
  const [envError, setEnvError] = useState<string | null>(null);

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
    if (activeTab === 'environment' && !envStatus && !envLoading) {
      void loadEnvironment();
    }
  }, [activeTab, envStatus, envLoading, loadEnvironment]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave({ deleteMode, autoUpdate: settings.autoUpdate });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const missingRequired = envStatus
    ? envStatus.dependencies.filter((d) => d.required && !d.installed).length
    : 0;

  return (
    <div className="modal-backdrop">
      <div className="modal-box" style={{ maxWidth: 620, width: '92vw' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <Settings size={18} color="#60a5fa" />
            <h2 style={{ margin: 0, fontSize: 16 }}>DiskLens Settings</h2>
          </div>
          <button type="button" className="btn-secondary" style={{ padding: '5px 7px' }} onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div
          style={{
            display: 'flex',
            gap: 8,
            marginTop: 14,
            borderBottom: '1px solid #1e293b',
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
              padding: '6px 12px',
              borderRadius: 7,
              fontSize: 12.5,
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
            General
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('environment')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '6px 12px',
              borderRadius: 7,
              fontSize: 12.5,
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
          <>
            <div style={{ marginTop: 16 }}>
              <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 8 }}>
                Default Deletion Preference
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 10,
                    padding: '11px 12px',
                    borderRadius: 9,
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
                    <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 2 }}>
                      Sends deleted files and folders to your OS Recycle Bin or Trash so you can restore them if needed.
                    </div>
                  </div>
                </label>

                <label
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 10,
                    padding: '11px 12px',
                    borderRadius: 9,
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
                    <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 2 }}>
                      Direct permanent deletion. Bypasses Recycle Bin / Trash and frees disk space immediately.
                    </div>
                  </div>
                </label>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
              <button type="button" className="btn-secondary" onClick={onClose}>
                Cancel
              </button>
              <button type="button" className="btn-primary" disabled={saving} onClick={handleSave}>
                {saving ? 'Saving...' : 'Save Settings'}
              </button>
            </div>
          </>
        ) : (
          <div style={{ marginTop: 14 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
                padding: '10px 12px',
                borderRadius: 9,
                background: '#0b0f17',
                border: '1px solid #253047',
              }}
            >
              <div>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: '#e2e8f0' }}>
                  {envStatus
                    ? `${envStatus.platformLabel} (${envStatus.arch}) · OS ${envStatus.osRelease}`
                    : 'Checking system environment...'}
                </div>
                <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 2 }}>
                  {envStatus
                    ? missingRequired === 0
                      ? 'All required dependencies are present on this machine.'
                      : `${missingRequired} required dependency missing on this machine.`
                    : 'Inspecting runtimes, npm packages, and OS tools'}
                </div>
              </div>
              <button
                type="button"
                className="btn-secondary"
                disabled={envLoading}
                onClick={loadEnvironment}
                style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12 }}
              >
                <RefreshCw size={13} className={envLoading ? 'spin' : undefined} />
                {envLoading ? 'Checking...' : 'Re-check'}
              </button>
            </div>

            {envError && (
              <div
                style={{
                  marginTop: 10,
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: 'rgba(239, 68, 68, 0.12)',
                  border: '1px solid rgba(239, 68, 68, 0.4)',
                  color: '#fca5a5',
                  fontSize: 12,
                }}
              >
                {envError}
              </div>
            )}

            <div
              style={{
                marginTop: 10,
                maxHeight: 320,
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                paddingRight: 2,
              }}
            >
              {envStatus?.dependencies.map((dep) => (
                <div
                  key={dep.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 12,
                    padding: '9px 11px',
                    borderRadius: 8,
                    background: '#0b0f17',
                    border: '1px solid #1e293b',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                      <span style={{ fontSize: 12.5, fontWeight: 600, color: '#e2e8f0' }}>
                        {dep.name}
                      </span>
                      <span
                        style={{
                          fontSize: 10,
                          padding: '1px 6px',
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
                    <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
                      {dep.purpose}
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'flex-end',
                      flexShrink: 0,
                      gap: 2,
                    }}
                  >
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        fontSize: 11.5,
                        fontWeight: 600,
                        color: dep.installed
                          ? '#34d399'
                          : dep.required
                            ? '#f87171'
                            : '#fbbf24',
                      }}
                    >
                      {dep.installed ? (
                        <CheckCircle2 size={13} />
                      ) : dep.required ? (
                        <XCircle size={13} />
                      ) : (
                        <AlertTriangle size={13} />
                      )}
                      {dep.installed ? 'Installed' : 'Missing'}
                    </span>
                    <span style={{ fontSize: 11, color: '#94a3b8', fontFamily: 'monospace' }}>
                      {dep.version || '—'}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}>
              <button type="button" className="btn-secondary" onClick={onClose}>
                Close
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
