import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Radar,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { DeleteMode, ScanProgress } from '../types';
import { formatBytes } from '../utils/format';

interface ActiveTasksPanelProps {
  activeScanTarget: string | null;
  scanProgress: ScanProgress | null;
  scanStartedAt: number | null;
  scanIsGoogle: boolean;
  onPauseScan: () => void;
  onStopScan: () => void;

  deleteRunning: boolean;
  deleteMode: DeleteMode;
  deleteStartedAt: number | null;
  deleteProgress: {
    current: number;
    total: number;
    filesDeleted?: number;
    currentPath: string;
    freedBytes: number;
  } | null;
  deleteResult: {
    deletedCount: number;
    freedBytes: number;
    remainingBytes?: number;
    filesDeleted?: number;
    failedCount: number;
    cancelled?: boolean;
  } | null;
  onCancelDelete: () => void;
  onDismissDeleteResult: () => void;
}

function parseMftPercent(currentPath?: string): number | null {
  if (!currentPath) return null;
  const m = currentPath.match(/\(([\d,]+)\s*\/\s*([\d,]+)\s*records\)/i);
  if (!m) return null;
  const cur = Number(m[1].replace(/,/g, ''));
  const tot = Number(m[2].replace(/,/g, ''));
  if (!Number.isFinite(cur) || !Number.isFinite(tot) || tot <= 0) return null;
  return Math.min(100, Math.max(1, Math.round((cur / tot) * 100)));
}

export const ActiveTasksPanel: React.FC<ActiveTasksPanelProps> = ({
  activeScanTarget,
  scanProgress,
  scanStartedAt,
  scanIsGoogle,
  onPauseScan,
  onStopScan,
  deleteRunning,
  deleteMode,
  deleteStartedAt,
  deleteProgress,
  deleteResult,
  onCancelDelete,
  onDismissDeleteResult,
}) => {
  const [scanExpanded, setScanExpanded] = useState(true);
  const [deleteExpanded, setDeleteExpanded] = useState(true);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!activeScanTarget && !deleteRunning) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [activeScanTarget, deleteRunning]);

  // Auto-expand when a new scan or delete starts
  useEffect(() => {
    if (activeScanTarget) setScanExpanded(true);
  }, [activeScanTarget]);

  useEffect(() => {
    if (deleteRunning) setDeleteExpanded(true);
  }, [deleteRunning]);

  if (!activeScanTarget && !deleteRunning && !deleteResult) return null;

  const scanElapsedSec = scanStartedAt ? Math.max(0.5, (now - scanStartedAt) / 1000) : 0;
  const scanFilesPerSec =
    scanProgress && scanElapsedSec > 0
      ? Math.round(scanProgress.scannedFiles / scanElapsedSec)
      : 0;
  const mftPct = parseMftPercent(scanProgress?.currentPath);

  const deleteElapsedSec = deleteStartedAt ? Math.max(0.5, (now - deleteStartedAt) / 1000) : 0;
  const deletePct =
    deleteProgress && deleteProgress.total > 0
      ? Math.min(100, Math.round((deleteProgress.current / deleteProgress.total) * 100))
      : 0;

  return (
    <div className="active-tasks-stack">
      {/* ACTIVE SCAN PANEL */}
      {activeScanTarget && scanProgress && (
        <div className={`task-panel scan ${scanExpanded ? 'expanded' : 'minimized'}`}>
          <div className="task-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <div className="task-icon-badge scan">
                {scanExpanded ? <Radar size={16} className="spin" /> : <Loader2 size={15} className="spin" />}
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 13, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span>
                    Active Scan: <span className="mono">{activeScanTarget}</span>
                  </span>
                  {!scanExpanded && (
                    <span style={{ fontWeight: 500, color: '#93c5fd', fontSize: 12 }}>
                      — {formatBytes(scanProgress.scannedBytes)} ({scanProgress.scannedFiles.toLocaleString()} files)
                      {mftPct !== null ? ` · ${mftPct}%` : ''}
                    </span>
                  )}
                </div>
                {!scanExpanded && (
                  <div
                    className="mono"
                    style={{
                      fontSize: 11,
                      color: '#94a3b8',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {scanProgress.currentPath}
                  </div>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
              {!scanIsGoogle && (
                <button type="button" className="btn-secondary" onClick={onPauseScan}>
                  <Pause size={13} />
                  Pause
                </button>
              )}
              <button
                type="button"
                className="btn-secondary"
                style={{ color: '#fca5a5', borderColor: 'rgba(239,68,68,0.4)' }}
                onClick={onStopScan}
              >
                <Square size={13} />
                Stop
              </button>
              <button
                type="button"
                className="btn-secondary"
                style={{ padding: '6px 9px' }}
                onClick={() => setScanExpanded((v) => !v)}
                title={scanExpanded ? 'Minimize scan panel' : 'Maximize scan panel'}
              >
                {scanExpanded ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                {scanExpanded ? 'Minimize' : 'Expand'}
              </button>
            </div>
          </div>

          {scanExpanded && (
            <div className="task-body">
              <div className="task-metrics-grid">
                <div className="task-metric">
                  <div className="task-metric-label">Data Scanned</div>
                  <div className="task-metric-val" style={{ color: '#60a5fa' }}>
                    {formatBytes(scanProgress.scannedBytes)}
                  </div>
                </div>
                <div className="task-metric">
                  <div className="task-metric-label">Files &amp; Folders</div>
                  <div className="task-metric-val">
                    {scanProgress.scannedFiles.toLocaleString()}{' '}
                    <span style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 500 }}>
                      files · {scanProgress.scannedFolders.toLocaleString()} dirs
                    </span>
                  </div>
                </div>
                <div className="task-metric">
                  <div className="task-metric-label">Throughput</div>
                  <div className="task-metric-val">
                    {scanFilesPerSec.toLocaleString()}{' '}
                    <span style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 500 }}>files/s</span>
                  </div>
                </div>
                <div className="task-metric">
                  <div className="task-metric-label">Elapsed</div>
                  <div className="task-metric-val">
                    {scanElapsedSec.toFixed(1)}s
                    {mftPct !== null ? (
                      <span style={{ fontSize: 11.5, color: '#34d399', marginLeft: 8 }}>{mftPct}%</span>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="progress-track">
                {mftPct !== null ? (
                  <div className="progress-fill" style={{ width: `${mftPct}%` }} />
                ) : (
                  <div className="progress-fill indeterminate" />
                )}
              </div>

              <div
                className="mono"
                style={{
                  fontSize: 11.5,
                  color: '#94a3b8',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {scanProgress.currentPath}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ACTIVE DELETE / COMPLETION PANEL */}
      {(deleteRunning || deleteResult) && (
        <div
          className={`task-panel ${deleteResult ? 'done' : 'delete'} ${
            deleteExpanded ? 'expanded' : 'minimized'
          }`}
        >
          <div className="task-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <div className={`task-icon-badge ${deleteResult ? 'done' : 'delete'}`}>
                {deleteResult ? (
                  <CheckCircle2 size={16} />
                ) : (
                  <Loader2 size={15} className="spin" />
                )}
              </div>
              <div style={{ minWidth: 0 }}>
                {deleteResult ? (
                  <div style={{ fontWeight: 700, fontSize: 13, color: deleteResult.cancelled ? '#fbbf24' : '#34d399' }}>
                    {deleteResult.cancelled ? 'Cleanup Cancelled' : 'Safe Cleanup Complete'} — Freed{' '}
                    {formatBytes(deleteResult.freedBytes)}
                    {typeof deleteResult.filesDeleted === 'number' && deleteResult.filesDeleted > 0
                      ? ` (${deleteResult.filesDeleted.toLocaleString()} files)`
                      : ''}
                    {deleteResult.cancelled && typeof deleteResult.remainingBytes === 'number' && deleteResult.remainingBytes > 0
                      ? ` · ~${formatBytes(deleteResult.remainingBytes)} remaining`
                      : ''}
                    {deleteResult.failedCount > 0 && !deleteResult.cancelled
                      ? ` · ${deleteResult.failedCount} locked skipped`
                      : ''}
                  </div>
                ) : (
                  <>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>
                      Active Delete ({deleteMode === 'recycle' ? 'Recycle Bin' : 'Fast Permanent'})
                      {!deleteExpanded && deleteProgress && (
                        <span style={{ fontWeight: 500, color: '#fca5a5', fontSize: 12, marginLeft: 8 }}>
                          — Item {deleteProgress.current} / {deleteProgress.total}
                          {deleteProgress.filesDeleted
                            ? ` · ${deleteProgress.filesDeleted.toLocaleString()} files`
                            : ''}{' '}
                          ({formatBytes(deleteProgress.freedBytes)} freed)
                        </span>
                      )}
                    </div>
                    {!deleteExpanded && deleteProgress && (
                      <div
                        className="mono"
                        style={{
                          fontSize: 11,
                          color: '#94a3b8',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {deleteProgress.currentPath}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
              {deleteRunning ? (
                <>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ color: '#fca5a5', borderColor: 'rgba(239,68,68,0.45)' }}
                    onClick={onCancelDelete}
                  >
                    <Square size={13} />
                    Cancel Delete
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ padding: '6px 9px' }}
                    onClick={() => setDeleteExpanded((v) => !v)}
                    title={deleteExpanded ? 'Minimize delete panel' : 'Maximize delete panel'}
                  >
                    {deleteExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    {deleteExpanded ? 'Minimize' : 'Expand'}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: '5px 8px' }}
                  onClick={onDismissDeleteResult}
                  title="Dismiss"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>

          {deleteRunning && deleteExpanded && deleteProgress && (
            <div className="task-body">
              <div className="task-metrics-grid">
                <div className="task-metric">
                  <div className="task-metric-label">Progress</div>
                  <div className="task-metric-val">
                    Item {deleteProgress.current} / {deleteProgress.total}{' '}
                    <span style={{ fontSize: 11.5, color: '#94a3b8' }}>({deletePct}%)</span>
                  </div>
                </div>
                <div className="task-metric">
                  <div className="task-metric-label">Files Processed</div>
                  <div className="task-metric-val">
                    {(deleteProgress.filesDeleted || 0).toLocaleString()}
                  </div>
                </div>
                <div className="task-metric">
                  <div className="task-metric-label">Space Freed</div>
                  <div className="task-metric-val" style={{ color: '#34d399' }}>
                    {formatBytes(deleteProgress.freedBytes)}
                  </div>
                </div>
                <div className="task-metric">
                  <div className="task-metric-label">Elapsed</div>
                  <div className="task-metric-val">{deleteElapsedSec.toFixed(1)}s</div>
                </div>
              </div>

              <div className="progress-track">
                {deletePct > 0 ? (
                  <div className="progress-fill danger" style={{ width: `${deletePct}%` }} />
                ) : (
                  <div className="progress-fill danger indeterminate" />
                )}
              </div>

              <div
                className="mono"
                style={{
                  fontSize: 11.5,
                  color: '#94a3b8',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                <Trash2 size={12} color="#f87171" style={{ flexShrink: 0 }} />
                <span>{deleteProgress.currentPath}</span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
