import React from 'react';
import { AlertTriangle, Pause, Square, X } from 'lucide-react';

interface ScanConflictModalProps {
  runningTarget: string;
  newTarget: string;
  canPause: boolean;
  onPauseAndStart: () => void;
  onStopAndStart: () => void;
  onCancel: () => void;
}

export const ScanConflictModal: React.FC<ScanConflictModalProps> = ({
  runningTarget,
  newTarget,
  canPause,
  onPauseAndStart,
  onStopAndStart,
  onCancel,
}) => {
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
                background: 'rgba(245, 158, 11, 0.16)',
                color: '#fbbf24',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <AlertTriangle size={20} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: 16 }}>A Scan Is Already Running</h2>
              <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 2 }}>
                Choose what to do with the active scan before starting the new one.
              </div>
            </div>
          </div>
          <button type="button" className="btn-secondary" style={{ padding: '5px 7px' }} onClick={onCancel}>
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
            fontSize: 12,
          }}
        >
          <div style={{ color: '#94a3b8', marginBottom: 4 }}>Currently scanning:</div>
          <div className="mono" style={{ color: '#fbbf24', wordBreak: 'break-all', marginBottom: 10 }}>
            {runningTarget}
          </div>
          <div style={{ color: '#94a3b8', marginBottom: 4 }}>New scan requested:</div>
          <div className="mono" style={{ color: '#60a5fa', wordBreak: 'break-all' }}>
            {newTarget}
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18, flexWrap: 'wrap' }}>
          <button type="button" className="btn-secondary" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-danger"
            style={{ background: '#dc2626' }}
            onClick={onStopAndStart}
          >
            <Square size={13} />
            Stop Current & Start New
          </button>
          {canPause && (
            <button type="button" className="btn-primary" onClick={onPauseAndStart}>
              <Pause size={13} />
              Pause Current & Start New
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
