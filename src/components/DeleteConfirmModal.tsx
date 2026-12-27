import React, { useState } from 'react';
import { AlertOctagon, Trash2, X } from 'lucide-react';
import { DeleteImpactReport, DeleteMode } from '../types';
import { formatBytes, RISK_STYLES } from '../utils/format';

interface DeleteConfirmModalProps {
  report: DeleteImpactReport;
  deleteMode: DeleteMode;
  deleting: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: (permanent: boolean) => void;
}

export const DeleteConfirmModal: React.FC<DeleteConfirmModalProps> = ({
  report,
  deleteMode,
  deleting,
  error,
  onCancel,
  onConfirm,
}) => {
  const isCloud = Boolean(report.cloudMeta);
  const [permanentCloud, setPermanentCloud] = useState(false);
  const isRecycleLocal = !isCloud && deleteMode === 'recycle';

  const requiresTypedName =
    ((!isCloud && !isRecycleLocal) || (isCloud && permanentCloud)) &&
    (report.isDirectory || report.riskLevel === 'HIGH' || report.riskLevel === 'CRITICAL');
  const [confirmText, setConfirmText] = useState('');

  const canDelete = !deleting && (!requiresTypedName || confirmText.trim() === report.targetName);
  const riskStyle = RISK_STYLES[report.riskLevel];

  return (
    <div className="modal-backdrop">
      <div className="modal-box">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 10,
                background: 'rgba(239, 68, 68, 0.16)',
                color: '#f87171',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <AlertOctagon size={20} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: 16 }}>
                {isCloud && !permanentCloud
                  ? 'Move Cloud Item to Trash'
                  : isRecycleLocal
                    ? 'Move to Recycle Bin'
                    : 'Confirm Permanent Deletion'}
              </h2>
              <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 2 }}>
                {isCloud && !permanentCloud
                  ? 'Moves this item to Google Drive Trash (recoverable for 30 days).'
                  : isRecycleLocal
                    ? 'Sends this item to Windows Recycle Bin (can be changed in Settings).'
                    : 'This bypasses Recycle Bin / Trash and cannot be undone.'}
              </div>
            </div>
          </div>
          <button
            type="button"
            className="btn-secondary"
            style={{ padding: '5px 7px' }}
            onClick={onCancel}
            disabled={deleting}
          >
            <X size={15} />
          </button>
        </div>

        <div
          style={{
            marginTop: 14,
            padding: 12,
            borderRadius: 8,
            background: '#0b0f17',
            border: '1px solid #253047',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <span
              className="risk-badge"
              style={{
                background: riskStyle.bg,
                borderColor: riskStyle.border,
                color: riskStyle.text,
              }}
            >
              {riskStyle.label}
            </span>
            <strong style={{ fontSize: 15, color: '#f87171' }}>
              {formatBytes(report.totalBytes)}
            </strong>
          </div>
          <div className="mono" style={{ fontSize: 12, wordBreak: 'break-all', color: '#e2e8f0' }}>
            {report.targetPath}
          </div>
          <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 6 }}>
            {report.isDirectory
              ? `Includes ${report.fileCount.toLocaleString()} file(s) and ${report.folderCount.toLocaleString()} subfolder(s).`
              : 'Single file'}
          </div>
        </div>

        {isCloud && (
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              marginTop: 12,
              fontSize: 12,
              color: '#fca5a5',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={permanentCloud}
              onChange={(e) => setPermanentCloud(e.target.checked)}
            />
            <span>Permanently delete from Google Drive instead of moving to Cloud Trash</span>
          </label>
        )}

        {(report.warnings.length > 0 || report.locks.length > 0 || report.dependencies.length > 0) && (
          <div style={{ marginTop: 12, fontSize: 12, color: '#fbbf24' }}>
            <strong>Impact summary:</strong> {report.warnings.length} warning(s),{' '}
            {report.locks.length} active lock(s), {report.dependencies.length} reference(s).
          </div>
        )}

        {requiresTypedName && (
          <div style={{ marginTop: 14 }}>
            <label style={{ fontSize: 12, color: '#cbd5e1', display: 'block' }}>
              Type <strong className="mono">{report.targetName}</strong> to confirm permanent deletion:
            </label>
            <input
              type="text"
              className="modal-input mono"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder={report.targetName}
              autoFocus
            />
          </div>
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

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
          <button type="button" className="btn-secondary" onClick={onCancel} disabled={deleting}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-danger"
            disabled={!canDelete}
            onClick={() => onConfirm(isCloud ? permanentCloud : !isRecycleLocal)}
          >
            <Trash2 size={14} />
            {deleting
              ? 'Deleting...'
              : isCloud && !permanentCloud
                ? 'Move to Cloud Trash'
                : isRecycleLocal
                  ? 'Move to Recycle Bin'
                  : 'Permanently Delete'}
          </button>
        </div>
      </div>
    </div>
  );
};
