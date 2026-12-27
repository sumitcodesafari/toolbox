import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, History, Trash2, X } from 'lucide-react';
import { DeleteTransaction } from '../types';
import { formatBytes } from '../utils/format';

interface HistoryModalProps {
  onClose: () => void;
}

export const HistoryModal: React.FC<HistoryModalProps> = ({ onClose }) => {
  const [transactions, setTransactions] = useState<DeleteTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const list = await window.diskLens.getHistory();
      setTransactions(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleClear = async () => {
    await window.diskLens.clearHistory();
    setTransactions([]);
  };

  const modeLabel = (m: DeleteTransaction['mode']) => {
    if (m === 'recycle') return 'Recycle Bin';
    if (m === 'cloud_trash') return 'Google Trash';
    if (m === 'cloud_permanent') return 'Google Permanent';
    return 'Permanent';
  };

  return (
    <div className="modal-backdrop">
      <div className="modal-box" style={{ maxWidth: 740, maxHeight: '84vh', display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <History size={18} color="#60a5fa" />
            <div>
              <h2 style={{ margin: 0, fontSize: 16 }}>Delete Transaction History (Last 50)</h2>
              <div style={{ fontSize: 11.5, color: '#94a3b8' }}>
                Audit log of what was deleted, when, from where, and how much remained if cancelled.
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {transactions.length > 0 && (
              <button
                type="button"
                className="btn-secondary"
                style={{ fontSize: 11.5, color: '#fca5a5' }}
                onClick={handleClear}
              >
                <Trash2 size={12} />
                Clear Log
              </button>
            )}
            <button type="button" className="btn-secondary" style={{ padding: '5px 7px' }} onClick={onClose}>
              <X size={15} />
            </button>
          </div>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', marginTop: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {loading ? (
            <div style={{ padding: 30, textAlign: 'center', color: '#94a3b8' }}>Loading history...</div>
          ) : transactions.length === 0 ? (
            <div style={{ padding: 36, textAlign: 'center', color: '#64748b' }}>
              No delete transactions recorded yet.
            </div>
          ) : (
            transactions.map((tx) => {
              const isOpen = expandedId === tx.id;
              const statusColor =
                tx.status === 'completed'
                  ? '#34d399'
                  : tx.status === 'cancelled'
                    ? '#fbbf24'
                    : '#f87171';
              return (
                <div
                  key={tx.id}
                  style={{
                    background: '#0b0f17',
                    border: '1px solid #253047',
                    borderRadius: 9,
                    padding: '10px 12px',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setExpandedId(isOpen ? null : tx.id)}
                    style={{
                      width: '100%',
                      background: 'transparent',
                      border: 'none',
                      color: 'inherit',
                      cursor: 'pointer',
                      padding: 0,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      textAlign: 'left',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                      {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: 13, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span style={{ color: statusColor, fontSize: 11, fontWeight: 700, textTransform: 'uppercase' }}>
                            {tx.status}
                          </span>
                          <span className="mono" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 360 }}>
                            {tx.targetSummary}
                          </span>
                        </div>
                        <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
                          {new Date(tx.timestamp).toLocaleString()} · {modeLabel(tx.mode)} ·{' '}
                          {tx.filesDeleted.toLocaleString()} file(s)
                        </div>
                      </div>
                    </div>

                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <div style={{ fontWeight: 700, color: '#34d399', fontSize: 13 }}>
                        -{formatBytes(tx.freedBytes)} deleted
                      </div>
                      {tx.remainingBytes > 0 && (
                        <div style={{ fontSize: 11, color: '#fbbf24' }}>
                          {formatBytes(tx.remainingBytes)} remaining
                        </div>
                      )}
                    </div>
                  </button>

                  {isOpen && tx.items.length > 0 && (
                    <div
                      style={{
                        marginTop: 10,
                        paddingTop: 8,
                        borderTop: '1px solid #1e293b',
                        maxHeight: 190,
                        overflowY: 'auto',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                      }}
                    >
                      {tx.items.map((it, idx) => (
                        <div
                          key={`${it.path}-${idx}`}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            gap: 10,
                            fontSize: 11.5,
                            color: '#cbd5e1',
                          }}
                        >
                          <span className="mono" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {it.path}
                          </span>
                          <span style={{ flexShrink: 0, color: it.status === 'deleted' ? '#34d399' : '#fbbf24' }}>
                            {formatBytes(it.size)} · {it.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
