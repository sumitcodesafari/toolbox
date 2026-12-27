import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  History,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { DeleteTransaction } from '../types';
import { formatBytes } from '../utils/format';
import { CircleChart } from './CircleChart';

interface HistoryDashboardProps {
  onBackToExplorer: () => void;
}

export const HistoryDashboard: React.FC<HistoryDashboardProps> = ({ onBackToExplorer }) => {
  const [transactions, setTransactions] = useState<DeleteTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'cancelled' | 'failed'>('all');
  const [modeFilter, setModeFilter] = useState<
    'all' | 'permanent' | 'recycle' | 'cloud_trash' | 'cloud_permanent'
  >('all');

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

  const stats = useMemo(() => {
    let totalFreed = 0;
    let totalFiles = 0;
    let completed = 0;
    let cancelled = 0;
    let failed = 0;
    const byMode: Record<DeleteTransaction['mode'], number> = {
      permanent: 0,
      recycle: 0,
      cloud_trash: 0,
      cloud_permanent: 0,
    };

    for (const tx of transactions) {
      totalFreed += tx.freedBytes;
      totalFiles += tx.filesDeleted;
      byMode[tx.mode] = (byMode[tx.mode] || 0) + tx.freedBytes;
      if (tx.status === 'completed') completed++;
      else if (tx.status === 'cancelled') cancelled++;
      else failed++;
    }

    return { totalFreed, totalFiles, completed, cancelled, failed, byMode };
  }, [transactions]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (statusFilter !== 'all' && tx.status !== statusFilter) return false;
      if (modeFilter !== 'all' && tx.mode !== modeFilter) return false;
      if (!q) return true;
      if (tx.targetSummary.toLowerCase().includes(q)) return true;
      return tx.items.some((it) => it.path.toLowerCase().includes(q));
    });
  }, [transactions, searchQuery, statusFilter, modeFilter]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      <header className="topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button type="button" className="btn-secondary" onClick={onBackToExplorer}>
            <ArrowLeft size={14} />
            Back to Storage
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <History size={16} color="#60a5fa" />
            <strong style={{ fontSize: 14 }}>Delete History &amp; Audit Dashboard (Last 50)</strong>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn-secondary" onClick={load}>
            <RefreshCw size={13} />
            Refresh
          </button>
          {transactions.length > 0 && (
            <button
              type="button"
              className="btn-secondary"
              style={{ color: '#fca5a5', borderColor: 'rgba(239,68,68,0.4)' }}
              onClick={handleClear}
            >
              <Trash2 size={13} />
              Clear Audit Log
            </button>
          )}
        </div>
      </header>

      <div className="main-scroll">
        {/* KPI Stats Grid */}
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-title">Total Space Freed</div>
            <div className="stat-value" style={{ color: '#34d399' }}>
              {formatBytes(stats.totalFreed)}
            </div>
            <div className="stat-sub">Across {transactions.length} recorded transaction(s)</div>
          </div>
          <div className="stat-card">
            <div className="stat-title">Total Files Removed</div>
            <div className="stat-value">{stats.totalFiles.toLocaleString()}</div>
            <div className="stat-sub">Local &amp; Google Drive items</div>
          </div>
          <div className="stat-card">
            <div className="stat-title">Transactions Breakdown</div>
            <div className="stat-value" style={{ fontSize: 16 }}>
              <span style={{ color: '#34d399' }}>{stats.completed} Done</span> ·{' '}
              <span style={{ color: '#fbbf24' }}>{stats.cancelled} Cancelled</span>
            </div>
            <div className="stat-sub">{stats.failed} failed</div>
          </div>
          <div className="stat-card">
            <div className="stat-title">Latest Activity</div>
            <div className="stat-value" style={{ fontSize: 15 }}>
              {transactions[0] ? formatBytes(transactions[0].freedBytes) : '—'}
            </div>
            <div className="stat-sub">
              {transactions[0] ? new Date(transactions[0].timestamp).toLocaleString() : 'No history yet'}
            </div>
          </div>
        </div>

        {/* Visual Breakdown + Filters */}
        <div className="visuals-grid">
          <div className="card-box">
            <div className="card-header">
              <div className="card-title">
                <History size={15} color="#60a5fa" />
                Space Freed by Delete Mode
              </div>
            </div>
            <CircleChart
              totalBytes={stats.totalFreed}
              centerLabel="Total Freed"
              emptyText="No deleted bytes recorded yet."
              segments={[
                { id: 'permanent', label: 'Permanent Delete', size: stats.byMode.permanent, color: '#ef4444' },
                { id: 'recycle', label: 'Recycle Bin', size: stats.byMode.recycle, color: '#3b82f6' },
                { id: 'cloud_trash', label: 'Google Trash', size: stats.byMode.cloud_trash, color: '#10b981' },
                { id: 'cloud_permanent', label: 'Google Permanent', size: stats.byMode.cloud_permanent, color: '#f59e0b' },
              ]}
            />
          </div>

          <div className="card-box" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 12 }}>
            <div>
              <div className="card-header">
                <div className="card-title">
                  <Search size={15} color="#a78bfa" />
                  Filter Audit Log
                </div>
                <span style={{ fontSize: 11.5, color: '#94a3b8' }}>
                  Showing {filtered.length} of {transactions.length}
                </span>
              </div>

              <input
                type="text"
                className="modal-input mono"
                style={{ marginTop: 0 }}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by folder, file path, or summary..."
              />
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <div style={{ flex: 1, minWidth: 160 }}>
                <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 4 }}>Status</div>
                <div className="tabs" style={{ flexWrap: 'wrap' }}>
                  {(['all', 'completed', 'cancelled', 'failed'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      className={`tab-btn ${statusFilter === st ? 'active' : ''}`}
                      onClick={() => setStatusFilter(st)}
                    >
                      {st === 'all' ? 'All' : st[0].toUpperCase() + st.slice(1)}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ flex: 1, minWidth: 180 }}>
                <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 4 }}>Mode</div>
                <div className="tabs" style={{ flexWrap: 'wrap' }}>
                  {(
                    [
                      ['all', 'All'],
                      ['permanent', 'Permanent'],
                      ['recycle', 'Recycle'],
                      ['cloud_trash', 'Google'],
                    ] as const
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      className={`tab-btn ${modeFilter === val ? 'active' : ''}`}
                      onClick={() => setModeFilter(val)}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Full Transaction Table */}
        <div className="card-box">
          <div className="card-header">
            <div className="card-title">Transaction Audit Trail</div>
          </div>

          {loading ? (
            <div style={{ padding: 30, textAlign: 'center', color: '#94a3b8' }}>
              Loading delete history...
            </div>
          ) : filtered.length === 0 ? (
            <div style={{ padding: 36, textAlign: 'center', color: '#64748b' }}>
              No matching delete transactions found.
            </div>
          ) : (
            <table className="explorer-table">
              <thead>
                <tr>
                  <th>Date &amp; Time</th>
                  <th>Target / Summary</th>
                  <th>Mode</th>
                  <th>Status</th>
                  <th>Files</th>
                  <th>Deleted</th>
                  <th>Remaining</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((tx) => {
                  const isOpen = expandedId === tx.id;
                  const statusColor =
                    tx.status === 'completed'
                      ? '#34d399'
                      : tx.status === 'cancelled'
                        ? '#fbbf24'
                        : '#f87171';
                  return (
                    <React.Fragment key={tx.id}>
                      <tr
                        className={`explorer-row ${isOpen ? 'selected' : ''}`}
                        onClick={() => setExpandedId(isOpen ? null : tx.id)}
                      >
                        <td style={{ color: '#94a3b8', whiteSpace: 'nowrap' }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                            {new Date(tx.timestamp).toLocaleString()}
                          </span>
                        </td>
                        <td>
                          <div className="mono" style={{ maxWidth: 340, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={tx.targetSummary}>
                            {tx.targetSummary}
                          </div>
                        </td>
                        <td style={{ color: '#cbd5e1' }}>{modeLabel(tx.mode)}</td>
                        <td>
                          <span style={{ color: statusColor, fontWeight: 700, fontSize: 11.5, textTransform: 'uppercase' }}>
                            {tx.status}
                          </span>
                        </td>
                        <td style={{ color: '#94a3b8' }}>{tx.filesDeleted.toLocaleString()}</td>
                        <td style={{ fontWeight: 700, color: '#34d399' }}>-{formatBytes(tx.freedBytes)}</td>
                        <td style={{ color: tx.remainingBytes > 0 ? '#fbbf24' : '#64748b' }}>
                          {tx.remainingBytes > 0 ? formatBytes(tx.remainingBytes) : '0 B'}
                        </td>
                      </tr>
                      {isOpen && tx.items.length > 0 && (
                        <tr>
                          <td colSpan={7} style={{ background: '#0b0f17', padding: '10px 14px' }}>
                            <div style={{ fontSize: 11, color: '#94a3b8', fontWeight: 600, marginBottom: 6 }}>
                              Items in this transaction ({tx.items.length}):
                            </div>
                            <div style={{ maxHeight: 200, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
                              {tx.items.map((it, idx) => (
                                <div
                                  key={`${it.path}-${idx}`}
                                  style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    gap: 12,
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
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
