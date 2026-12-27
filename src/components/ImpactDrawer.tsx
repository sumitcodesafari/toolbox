import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileCode2,
  FolderOpen,
  Loader2,
  Lock,
  RefreshCw,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { DeleteImpactReport, DeleteMode, ImpactProgress } from '../types';
import { CATEGORY_COLORS, formatBytes, RISK_STYLES } from '../utils/format';

interface ImpactDrawerProps {
  report: DeleteImpactReport | null;
  deleteMode: DeleteMode;
  loading: boolean;
  progress: ImpactProgress | null;
  onClose: () => void;
  onRefreshLocks: (targetPath: string) => void;
  onRequestDelete: (report: DeleteImpactReport) => void;
  onShowInFolder: (targetPath: string) => void;
}

export const ImpactDrawer: React.FC<ImpactDrawerProps> = ({
  report,
  deleteMode,
  loading,
  progress,
  onClose,
  onRefreshLocks,
  onRequestDelete,
  onShowInFolder,
}) => {
  if (!report && !loading) return null;

  const riskStyle = report ? RISK_STYLES[report.riskLevel] : RISK_STYLES.SAFE;

  return (
    <aside className="impact-drawer">
      <div className="drawer-header">
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 11, color: '#94a3b8', fontWeight: 600, marginBottom: 4 }}>
            DELETE IMPACT INSPECTOR
          </div>
          <div
            style={{
              fontSize: 15,
              fontWeight: 700,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
            title={report?.targetPath || progress?.targetPath}
          >
            {loading
              ? 'Analyzing delete impact...'
              : report?.targetName}
          </div>
          {(report?.targetPath || progress?.targetPath) && (
            <div
              className="mono"
              style={{
                fontSize: 11,
                color: '#64748b',
                marginTop: 2,
                wordBreak: 'break-all',
              }}
            >
              {loading ? progress?.targetPath : report?.targetPath}
            </div>
          )}
        </div>
        <button
          type="button"
          className="btn-secondary"
          style={{ padding: '5px 7px' }}
          onClick={onClose}
          title="Close inspector"
        >
          <X size={15} />
        </button>
      </div>

      {loading ? (
        <div style={{ padding: 16, flex: 1, overflowY: 'auto' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#93c5fd', fontWeight: 600 }}>
            <Loader2 size={18} className="spin" />
            <span>Running Delete Impact Checks...</span>
          </div>
          <div className="progress-step-list">
            {(progress?.steps ?? [
              { id: 'stats', label: 'Calculating size & file-type breakdown', status: 'in_progress' },
              { id: 'safety', label: 'Checking system safety, attributes & OneDrive sync', status: 'pending' },
              { id: 'locks', label: 'Scanning active process locks (Restart Manager)', status: 'pending' },
              { id: 'dependencies', label: 'Scanning shortcuts, recent items & project imports', status: 'pending' },
            ]).map((step) => (
              <div key={step.id} className="progress-step-item">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {step.status === 'done' ? (
                    <CheckCircle2 size={15} color="#34d399" />
                  ) : step.status === 'in_progress' ? (
                    <Loader2 size={15} color="#60a5fa" className="spin" />
                  ) : (
                    <Clock size={15} color="#64748b" />
                  )}
                  <span style={{ color: step.status === 'pending' ? '#64748b' : '#e2e8f0' }}>
                    {step.label}
                  </span>
                </div>
                {typeof step.ms === 'number' && (
                  <span className="mono" style={{ fontSize: 11, color: '#34d399' }}>
                    {step.ms} ms
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : report ? (
        <>
          <div className="drawer-body">
            {/* Risk & Space Freed */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span
                className="risk-badge"
                style={{
                  background: riskStyle.bg,
                  borderColor: riskStyle.border,
                  color: riskStyle.text,
                }}
              >
                {report.riskLevel === 'SAFE' ? <CheckCircle2 size={13} /> : <ShieldAlert size={13} />}
                {riskStyle.label}
              </span>
              <button
                type="button"
                className="btn-secondary"
                style={{ padding: '4px 8px', fontSize: 11 }}
                onClick={() => onShowInFolder(report.cloudMeta?.webViewLink || report.targetPath)}
              >
                <FolderOpen size={13} />
                {report.cloudMeta ? 'Open in Drive' : 'Open Location'}
              </button>
            </div>

            <div className="impact-section">
              <div className="impact-section-title">Storage & Item Impact</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <div style={{ fontSize: 11, color: '#94a3b8' }}>Space Freed</div>
                  <div style={{ fontSize: 20, fontWeight: 700, color: '#34d399' }}>
                    {formatBytes(report.totalBytes)}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: '#94a3b8' }}>Share</div>
                  <div style={{ fontSize: 13, fontWeight: 600, marginTop: 4 }}>
                    {report.percentOfParent}% of folder
                    {report.percentOfDrive > 0 ? ` · ${report.percentOfDrive}% of drive` : ''}
                  </div>
                </div>
              </div>
              <div style={{ marginTop: 8, fontSize: 12, color: '#94a3b8' }}>
                {report.isDirectory
                  ? `${report.fileCount.toLocaleString()} file(s) across ${report.folderCount.toLocaleString()} subfolder(s)`
                  : 'Single file'}
              </div>
            </div>

            {/* Safety Warnings */}
            <div className="impact-section">
              <div className="impact-section-title">
                <span>Safety Checks</span>
                <span>{report.warnings.length}</span>
              </div>
              {report.warnings.length === 0 ? (
                <div style={{ fontSize: 12, color: '#34d399', display: 'flex', gap: 6, alignItems: 'center' }}>
                  <CheckCircle2 size={14} />
                  No system, OneDrive, or project-root hazards detected.
                </div>
              ) : (
                report.warnings.map((w, idx) => {
                  const st = RISK_STYLES[w.severity];
                  return (
                    <div key={`${w.code}-${idx}`} className="warning-item" style={{ borderColor: st.border }}>
                      <div className="warning-title" style={{ color: st.text, display: 'flex', gap: 6, alignItems: 'center' }}>
                        <AlertTriangle size={13} />
                        {w.title}
                      </div>
                      <div className="warning-detail">{w.detail}</div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Active Process Locks */}
            <div className="impact-section">
              <div className="impact-section-title">
                <span>Active Process Locks</span>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: '2px 7px', fontSize: 11 }}
                  onClick={() => onRefreshLocks(report.targetPath)}
                >
                  <RefreshCw size={11} />
                  Re-check
                </button>
              </div>
              {report.locks.length === 0 ? (
                <div style={{ fontSize: 12, color: '#94a3b8' }}>
                  No running processes appear to lock this target.
                </div>
              ) : (
                report.locks.map((l) => (
                  <div key={l.pid} className="warning-item" style={{ borderColor: 'rgba(249,115,22,0.5)' }}>
                    <div className="warning-title" style={{ color: '#fb923c', display: 'flex', gap: 6, alignItems: 'center' }}>
                      <Lock size={13} />
                      {l.name} (PID {l.pid})
                    </div>
                    <div className="warning-detail">{l.detail}</div>
                  </div>
                ))
              )}
              {report.lockCheckNote && (
                <div style={{ fontSize: 11, color: '#64748b', marginTop: 6 }}>{report.lockCheckNote}</div>
              )}
            </div>

            {/* Dependencies / References */}
            <div className="impact-section">
              <div className="impact-section-title">
                <span>Dependencies & References</span>
                <span>{report.dependencies.length}</span>
              </div>
              {report.dependencies.length === 0 ? (
                <div style={{ fontSize: 12, color: '#94a3b8' }}>
                  No shortcuts, recent items, or nearby project imports found.
                </div>
              ) : (
                report.dependencies.map((d, i) => (
                  <div key={`${d.sourcePath}-${i}`} className="warning-item">
                    <div className="warning-title" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      {d.kind === 'shortcut' || d.kind === 'recent' ? (
                        <ExternalLink size={12} color="#60a5fa" />
                      ) : (
                        <FileCode2 size={12} color="#10b981" />
                      )}
                      <span>{d.sourceName}</span>
                      <span style={{ fontSize: 10, color: '#64748b', marginLeft: 'auto' }}>{d.kind}</span>
                    </div>
                    <div className="warning-detail mono" style={{ fontSize: 10.5, wordBreak: 'break-all' }}>
                      {d.snippet}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* File-Type Breakdown */}
            {report.extensionBreakdown.length > 0 && (
              <div className="impact-section">
                <div className="impact-section-title">File-Type Breakdown</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {report.extensionBreakdown.map((ext) => {
                    const color = CATEGORY_COLORS[ext.category]?.color ?? '#64748b';
                    const pct =
                      report.totalBytes > 0
                        ? Math.round((ext.size / report.totalBytes) * 100)
                        : 0;
                    return (
                      <div key={ext.extension} style={{ fontSize: 12 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
                          <span>
                            <span
                              style={{
                                display: 'inline-block',
                                width: 8,
                                height: 8,
                                borderRadius: '50%',
                                background: color,
                                marginRight: 6,
                              }}
                            />
                            <span className="mono">{ext.extension}</span>{' '}
                            <span style={{ color: '#64748b' }}>({ext.count})</span>
                          </span>
                          <span style={{ fontWeight: 600 }}>
                            {formatBytes(ext.size)} ({pct}%)
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="drawer-footer">
            <button
              type="button"
              className="btn-danger"
              style={{ width: '100%' }}
              onClick={() => onRequestDelete(report)}
            >
              <Trash2 size={15} />
              {report.cloudMeta
                ? `Delete / Move to Trash (${formatBytes(report.totalBytes)})`
                : deleteMode === 'recycle'
                  ? `Move to Recycle Bin (${formatBytes(report.totalBytes)})`
                  : `Permanently Delete (${formatBytes(report.totalBytes)})`}
            </button>
          </div>
        </>
      ) : null}
    </aside>
  );
};
