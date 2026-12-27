import React, { useMemo, useState } from 'react';
import { AlertOctagon, CheckCircle2, Loader2, Trash2, X } from 'lucide-react';
import { DeleteMode, SafeCleanupItem } from '../types';
import { formatBytes } from '../utils/format';

interface BatchDeleteModalProps {
  items: SafeCleanupItem[];
  deleteMode: DeleteMode;
  running: boolean;
  progress: {
    current: number;
    total: number;
    filesDeleted?: number;
    currentPath: string;
    freedBytes: number;
  } | null;
  result: {
    deletedCount: number;
    freedBytes: number;
    failedCount: number;
    cancelled?: boolean;
  } | null;
  onCancel: () => void;
  onCancelRunning: () => void;
  onConfirm: (selectedItems: SafeCleanupItem[], modeOverride: DeleteMode) => void;
}

export const BatchDeleteModal: React.FC<BatchDeleteModalProps> = ({
  items,
  deleteMode,
  running,
  progress,
  result,
  onCancel,
  onCancelRunning,
  onConfirm,
}) => {
  const hasRebuildable = items.some((i) => i.confidence === 'REBUILDABLE');
  const [includeRebuildable, setIncludeRebuildable] = useState(false);
  const [forceFastPermanent, setForceFastPermanent] = useState(deleteMode === 'permanent');

  const activeMode: DeleteMode = forceFastPermanent ? 'permanent' : 'recycle';

  const isRecycleBinItem = (i: SafeCleanupItem) =>
    i.categoryLabel === 'Recycle Bin' || i.node.path.toLowerCase().includes('$recycle.bin');

  const skippedRecycleItems = useMemo(
    () =>
      activeMode === 'recycle'
        ? items.filter((i) => (includeRebuildable || i.confidence === 'SAFE') && isRecycleBinItem(i))
        : [],
    [items, includeRebuildable, activeMode]
  );

  const skippedRecycleBytes = useMemo(
    () => skippedRecycleItems.reduce((sum, i) => sum + i.node.size, 0),
    [skippedRecycleItems]
  );

  const targetItems = useMemo(
    () =>
      items.filter(
        (i) =>
          (includeRebuildable || i.confidence === 'SAFE') &&
          !(activeMode === 'recycle' && isRecycleBinItem(i))
      ),
    [items, includeRebuildable, activeMode]
  );

  const totalBytes = useMemo(
    () => targetItems.reduce((sum, i) => sum + i.node.size, 0),
    [targetItems]
  );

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
                background: result ? 'rgba(16, 185, 129, 0.16)' : 'rgba(239, 68, 68, 0.16)',
                color: result ? '#34d399' : '#f87171',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {result ? <CheckCircle2 size={20} /> : <AlertOctagon size={20} />}
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: 16 }}>
                {result
                  ? result.cancelled
                    ? 'Cleanup Cancelled'
                    : 'Safe Cleanup Complete'
                  : running
                    ? 'Cleaning Safe Items...'
                    : 'Delete All Safe Items'}
              </h2>
              <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 2 }}>
                {result
                  ? result.cancelled
                    ? 'Deletion was stopped immediately.'
                    : 'Finished removing safe caches, temp files, and selected items.'
                  : activeMode === 'recycle'
                    ? 'Moves safe items to Windows Recycle Bin.'
                    : 'Multi-threaded Win32 permanent deletion (fastest).'}
              </div>
            </div>
          </div>
          {!running && (
            <button type="button" className="btn-secondary" style={{ padding: '5px 7px' }} onClick={onCancel}>
              <X size={15} />
            </button>
          )}
        </div>

        {result ? (
          <div
            style={{
              marginTop: 14,
              padding: 14,
              borderRadius: 8,
              background: '#0b0f17',
              border: '1px solid rgba(16, 185, 129, 0.4)',
            }}
          >
            <div style={{ fontSize: 18, fontWeight: 700, color: '#34d399' }}>
              Freed {formatBytes(result.freedBytes)}
            </div>
            <div style={{ fontSize: 12.5, color: '#cbd5e1', marginTop: 4 }}>
              Cleaned {result.deletedCount} item(s).
              {result.failedCount > 0 && !result.cancelled
                ? ` ${result.failedCount} item(s) were skipped because they are currently in use by Windows/apps.`
                : ''}
            </div>
          </div>
        ) : running && progress ? (
          <div
            style={{
              marginTop: 14,
              padding: 14,
              borderRadius: 8,
              background: '#0b0f17',
              border: '1px solid #253047',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
              <Loader2 size={15} className="spin" color="#60a5fa" />
              <span>
                Item {progress.current} of {progress.total}
                {typeof progress.filesDeleted === 'number' && progress.filesDeleted > 0
                  ? ` · ${progress.filesDeleted.toLocaleString()} files deleted`
                  : ''}
                {progress.freedBytes > 0 ? ` (${formatBytes(progress.freedBytes)} freed)` : ''}
              </span>
            </div>
            <div
              className="mono"
              style={{
                fontSize: 11,
                color: '#94a3b8',
                marginTop: 8,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {progress.currentPath}
            </div>
          </div>
        ) : (
          <>
            <div
              style={{
                marginTop: 14,
                padding: 12,
                borderRadius: 8,
                background: '#0b0f17',
                border: '1px solid #253047',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: '#94a3b8' }}>Items to clean:</span>
                <strong>{targetItems.length} item(s)</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
                <span style={{ color: '#94a3b8' }}>Estimated space freed:</span>
                <strong style={{ fontSize: 16, color: '#34d399' }}>{formatBytes(totalBytes)}</strong>
              </div>
              <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 8 }}>
                Any files currently locked by running apps are automatically skipped so your system stays stable.
              </div>
              {skippedRecycleItems.length > 0 && (
                <div
                  style={{
                    marginTop: 8,
                    padding: '7px 9px',
                    borderRadius: 6,
                    background: 'rgba(59, 130, 246, 0.12)',
                    border: '1px solid rgba(59, 130, 246, 0.35)',
                    color: '#93c5fd',
                    fontSize: 11.5,
                  }}
                >
                  Skipped <strong>{skippedRecycleItems.length}</strong> Recycle Bin item(s) (
                  {formatBytes(skippedRecycleBytes)}) — already in Recycle Bin. Working on the other{' '}
                  <strong>{targetItems.length}</strong> item(s).
                </div>
              )}
            </div>

            {deleteMode === 'recycle' && (
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  marginTop: 12,
                  fontSize: 12,
                  color: '#fbbf24',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={forceFastPermanent}
                  onChange={(e) => setForceFastPermanent(e.target.checked)}
                />
                <span>
                  Use <strong>Fast Permanent Delete (&lt;10s)</strong> instead of slow Windows Recycle Bin
                </span>
              </label>
            )}

            {hasRebuildable && (
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  marginTop: 10,
                  fontSize: 12,
                  color: '#93c5fd',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={includeRebuildable}
                  onChange={(e) => setIncludeRebuildable(e.target.checked)}
                />
                <span>
                  Also include <strong>Rebuildable Dev Artifacts</strong> (e.g. node_modules, .next)
                </span>
              </label>
            )}
          </>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
          {result ? (
            <button type="button" className="btn-primary" onClick={onCancel}>
              Done
            </button>
          ) : (
            <>
              <button
                type="button"
                className="btn-secondary"
                onClick={running ? onCancelRunning : onCancel}
              >
                {running ? 'Cancel Delete' : 'Cancel'}
              </button>
              <button
                type="button"
                className="btn-danger"
                disabled={running || targetItems.length === 0}
                onClick={() => onConfirm(targetItems, activeMode)}
              >
                <Trash2 size={14} />
                {running ? 'Deleting...' : `Delete All (${formatBytes(totalBytes)})`}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
