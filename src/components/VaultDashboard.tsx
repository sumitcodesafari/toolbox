import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  FolderOpen,
  History,
  KeyRound,
  Laptop,
  Plus,
  Puzzle,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { VaultCategory, VaultEntryWithHealth, VaultSnapshot } from '../types';

interface VaultDashboardProps {}

type VaultTab = 'accounts' | 'attempts' | 'extension';

const CATEGORY_LABELS: Record<VaultCategory, string> = {
  google: 'Google',
  social: 'Social',
  developer: 'Developer',
  finance: 'Finance',
  work: 'Work',
  other: 'Other',
};

function generateStrongPassword(length = 18): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*-_';
  const arr = new Uint32Array(length);
  crypto.getRandomValues(arr);
  return Array.from(arr, (n) => chars[n % chars.length]).join('');
}

export const VaultDashboard: React.FC<VaultDashboardProps> = () => {
  const [snapshot, setSnapshot] = useState<VaultSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<VaultTab>('accounts');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | VaultCategory>('all');
  const [healthFilter, setHealthFilter] = useState<
    'all' | 'Change Recommended' | 'Consider Changing' | 'Healthy'
  >('all');

  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [expandedHistoryIds, setExpandedHistoryIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [extensionDir, setExtensionDir] = useState<string>('');

  // Inline Add / Edit form state
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [serviceName, setServiceName] = useState('');
  const [domain, setDomain] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [category, setCategory] = useState<VaultCategory>('google');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [snap, extDir] = await Promise.all([
        window.diskLens.getVaultSnapshot(),
        window.diskLens.getVaultExtensionDir(),
      ]);
      setSnapshot(snap);
      setExtensionDir(extDir);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const unsub = window.diskLens.onVaultChanged(() => {
      void load();
    });
    return unsub;
  }, [load]);

  const stats = useMemo(() => {
    const entries = snapshot?.entries ?? [];
    const attempts = snapshot?.attempts ?? [];
    let healthy = 0;
    let consider = 0;
    let changeRecommended = 0;
    for (const e of entries) {
      if (e.health.recommendation === 'Healthy') healthy++;
      else if (e.health.recommendation === 'Consider Changing') consider++;
      else changeRecommended++;
    }
    const declined = attempts.filter((a) => a.decision === 'no').length;
    return {
      total: entries.length,
      healthy,
      consider,
      changeRecommended,
      attemptsTotal: attempts.length,
      declined,
    };
  }, [snapshot]);

  const filteredEntries = useMemo(() => {
    const entries = snapshot?.entries ?? [];
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((e) => {
      if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
      if (healthFilter !== 'all' && e.health.recommendation !== healthFilter) return false;
      if (!q) return true;
      return (
        e.serviceName.toLowerCase().includes(q) ||
        e.domain.toLowerCase().includes(q) ||
        e.username.toLowerCase().includes(q)
      );
    });
  }, [snapshot, searchQuery, categoryFilter, healthFilter]);

  const openAddForm = (preset?: { serviceName: string; domain: string; category: VaultCategory }) => {
    setEditingId(null);
    setServiceName(preset?.serviceName || '');
    setDomain(preset?.domain || '');
    setUsername('');
    setPassword('');
    setCategory(preset?.category || 'google');
    setNotes('');
    setShowForm(true);
    setActiveTab('accounts');
  };

  const openEditForm = (entry: VaultEntryWithHealth) => {
    setEditingId(entry.id);
    setServiceName(entry.serviceName);
    setDomain(entry.domain);
    setUsername(entry.username);
    setPassword(entry.password);
    setCategory(entry.category);
    setNotes(entry.notes || '');
    setShowForm(true);
    setActiveTab('accounts');
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!serviceName.trim() || !username.trim() || !password) return;
    setSaving(true);
    try {
      await window.diskLens.upsertVaultEntry({
        id: editingId ?? undefined,
        serviceName: serviceName.trim(),
        domain: domain.trim() || serviceName.trim().toLowerCase(),
        username: username.trim(),
        password,
        category,
        notes: notes.trim() || undefined,
      });
      setShowForm(false);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async (id: string, value: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedId(id);
    setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
  };

  const healthColor = (rec: VaultEntryWithHealth['health']['recommendation']) => {
    if (rec === 'Healthy') return '#34d399';
    if (rec === 'Consider Changing') return '#fbbf24';
    return '#f87171';
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      <header className="topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <KeyRound size={16} color="#60a5fa" />
          <strong style={{ fontSize: 14 }}>Password Vault &amp; Health Dashboard</strong>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button type="button" className="btn-secondary" onClick={load} disabled={loading}>
            <RefreshCw size={13} className={loading ? 'spin' : undefined} />
            Refresh
          </button>
          <button type="button" className="btn-primary" onClick={() => openAddForm()}>
            <Plus size={14} />
            Add Account
          </button>
        </div>
      </header>

      <div className="main-scroll">
        {/* KPI Stats Grid */}
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-title">Saved Accounts</div>
            <div className="stat-value">{stats.total}</div>
            <div className="stat-sub">Encrypted locally with AES-256-GCM</div>
          </div>

          <div className="stat-card">
            <div className="stat-title">Healthy Passwords</div>
            <div className="stat-value" style={{ color: '#34d399' }}>
              {stats.healthy}
            </div>
            <div className="stat-sub">{stats.consider} aging (90+ days or fair)</div>
          </div>

          <div className="stat-card">
            <div className="stat-title">Change Recommended</div>
            <div
              className="stat-value"
              style={{ color: stats.changeRecommended > 0 ? '#f87171' : '#34d399' }}
            >
              {stats.changeRecommended}
            </div>
            <div className="stat-sub">Old (&gt;180d), weak, or reused</div>
          </div>

          <div className="stat-card">
            <div className="stat-title">Change Attempts Logged</div>
            <div className="stat-value" style={{ color: '#93c5fd' }}>
              {stats.attemptsTotal}
            </div>
            <div className="stat-sub">{stats.declined} declined (kept old password)</div>
          </div>
        </div>

        {/* Section Tabs */}
        <div
          style={{
            display: 'flex',
            gap: 8,
            marginTop: 18,
            borderBottom: '1px solid var(--border)',
            paddingBottom: 10,
          }}
        >
          {(
            [
              { id: 'accounts', label: `Accounts & Health (${stats.total})`, icon: ShieldCheck },
              { id: 'attempts', label: `Change Attempts (${stats.attemptsTotal})`, icon: History },
              { id: 'extension', label: 'Browser Extension', icon: Puzzle },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '7px 14px',
                  borderRadius: 8,
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                  border: active
                    ? '1px solid rgba(59, 130, 246, 0.5)'
                    : '1px solid transparent',
                  background: active ? 'rgba(59, 130, 246, 0.14)' : 'transparent',
                  color: active ? '#93c5fd' : '#94a3b8',
                }}
              >
                <Icon size={14} />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Inline Add/Edit Form */}
        {showForm && activeTab === 'accounts' && (
          <form
            onSubmit={handleSaveEntry}
            className="panel"
            style={{ marginTop: 14, padding: 16, border: '1px solid rgba(59,130,246,0.4)' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <strong style={{ fontSize: 13.5 }}>
                {editingId ? 'Update Account Password (saves previous to last-10 history)' : 'Add New Account'}
              </strong>
              <div style={{ display: 'flex', gap: 6 }}>
                {!editingId && (
                  <>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ fontSize: 11, padding: '3px 8px' }}
                      onClick={() => openAddForm({ serviceName: 'Google', domain: 'accounts.google.com', category: 'google' })}
                    >
                      Google
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ fontSize: 11, padding: '3px 8px' }}
                      onClick={() => openAddForm({ serviceName: 'Instagram', domain: 'instagram.com', category: 'social' })}
                    >
                      Instagram
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ fontSize: 11, padding: '3px 8px' }}
                      onClick={() => openAddForm({ serviceName: 'GitHub', domain: 'github.com', category: 'developer' })}
                    >
                      GitHub
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ fontSize: 11, padding: '3px 8px' }}
                      onClick={() => openAddForm({ serviceName: 'GitLab', domain: 'gitlab.com', category: 'developer' })}
                    >
                      GitLab
                    </button>
                  </>
                )}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10 }}>
              <input
                type="text"
                placeholder="Service (e.g. Google, GitHub)"
                value={serviceName}
                onChange={(e) => setServiceName(e.target.value)}
                required
                style={{ padding: '8px 10px', borderRadius: 7, background: '#0b0f17', border: '1px solid #253047', color: '#e2e8f0' }}
              />
              <input
                type="text"
                placeholder="Domain (e.g. github.com)"
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                style={{ padding: '8px 10px', borderRadius: 7, background: '#0b0f17', border: '1px solid #253047', color: '#e2e8f0' }}
              />
              <input
                type="text"
                placeholder="Username or Email"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                style={{ padding: '8px 10px', borderRadius: 7, background: '#0b0f17', border: '1px solid #253047', color: '#e2e8f0' }}
              />
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as VaultCategory)}
                style={{ padding: '8px 10px', borderRadius: 7, background: '#0b0f17', border: '1px solid #253047', color: '#e2e8f0' }}
              >
                {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
              <input
                type="text"
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                style={{ flex: 1, padding: '8px 10px', borderRadius: 7, background: '#0b0f17', border: '1px solid #253047', color: '#e2e8f0', fontFamily: 'monospace' }}
              />
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setPassword(generateStrongPassword())}
              >
                <Sparkles size={13} />
                Generate Strong
              </button>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
              <button type="button" className="btn-secondary" onClick={() => setShowForm(false)}>
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={saving}>
                {saving ? 'Saving...' : editingId ? 'Update Password' : 'Save to Vault'}
              </button>
            </div>
          </form>
        )}

        {activeTab === 'accounts' && (
          <div style={{ marginTop: 14 }}>
            {/* Search & Filters */}
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
              <div style={{ position: 'relative', flex: '1 1 240px' }}>
                <Search size={14} color="#64748b" style={{ position: 'absolute', left: 10, top: 10 }} />
                <input
                  type="text"
                  placeholder="Search Google, Instagram, GitHub, username..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 10px 8px 32px',
                    borderRadius: 8,
                    background: '#0b0f17',
                    border: '1px solid #253047',
                    color: '#e2e8f0',
                  }}
                />
              </div>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as 'all' | VaultCategory)}
                style={{ padding: '8px 10px', borderRadius: 8, background: '#0b0f17', border: '1px solid #253047', color: '#e2e8f0' }}
              >
                <option value="all">All Categories</option>
                {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <select
                value={healthFilter}
                onChange={(e) => setHealthFilter(e.target.value as typeof healthFilter)}
                style={{ padding: '8px 10px', borderRadius: 8, background: '#0b0f17', border: '1px solid #253047', color: '#e2e8f0' }}
              >
                <option value="all">All Health States</option>
                <option value="Change Recommended">Change Recommended</option>
                <option value="Consider Changing">Consider Changing</option>
                <option value="Healthy">Healthy</option>
              </select>
            </div>

            {filteredEntries.length === 0 ? (
              <div className="panel" style={{ padding: 28, textAlign: 'center', color: '#94a3b8' }}>
                <KeyRound size={26} color="#60a5fa" style={{ marginBottom: 8 }} />
                <div style={{ fontWeight: 600, color: '#e2e8f0', marginBottom: 4 }}>
                  No accounts in your Vault yet
                </div>
                <div style={{ fontSize: 12.5, marginBottom: 14 }}>
                  Add your Google, Instagram, GitHub, or GitLab accounts to track password age, health, and last-10 password history.
                </div>
                <button type="button" className="btn-primary" onClick={() => openAddForm()}>
                  <Plus size={14} />
                  Add First Account
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {filteredEntries.map((entry) => {
                  const revealed = Boolean(revealedIds[entry.id]);
                  const histOpen = Boolean(expandedHistoryIds[entry.id]);
                  const recColor = healthColor(entry.health.recommendation);

                  return (
                    <div
                      key={entry.id}
                      className="panel"
                      style={{ padding: '13px 15px', border: '1px solid #1e293b' }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: 14, color: '#f1f5f9' }}>{entry.serviceName}</strong>
                            <span style={{ fontSize: 11, color: '#94a3b8' }}>{entry.domain}</span>
                            <span
                              style={{
                                fontSize: 10.5,
                                padding: '1px 7px',
                                borderRadius: 999,
                                background: 'rgba(59,130,246,0.14)',
                                color: '#93c5fd',
                                border: '1px solid rgba(59,130,246,0.3)',
                              }}
                            >
                              {CATEGORY_LABELS[entry.category]}
                            </span>
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                fontSize: 11,
                                fontWeight: 600,
                                color: recColor,
                                background: 'rgba(15, 23, 42, 0.9)',
                                padding: '2px 8px',
                                borderRadius: 999,
                                border: `1px solid ${recColor}55`,
                              }}
                            >
                              {entry.health.recommendation === 'Healthy' ? (
                                <ShieldCheck size={12} />
                              ) : entry.health.recommendation === 'Consider Changing' ? (
                                <AlertTriangle size={12} />
                              ) : (
                                <ShieldAlert size={12} />
                              )}
                              {entry.health.recommendation}
                            </span>
                          </div>

                          <div style={{ fontSize: 12.5, color: '#cbd5e1', marginTop: 4 }}>
                            Account: <strong>{entry.username}</strong>
                          </div>
                          <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 3, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <Clock size={12} />
                              {entry.health.ageLabel}
                            </span>
                            <span>· Strength: {entry.health.strengthLabel} ({entry.health.strengthScore}/100)</span>
                            <span>· {entry.health.reason}</span>
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <code
                            style={{
                              padding: '5px 9px',
                              borderRadius: 6,
                              background: '#0b0f17',
                              border: '1px solid #253047',
                              fontSize: 12,
                              color: '#e2e8f0',
                            }}
                          >
                            {revealed ? entry.password : '••••••••••••'}
                          </code>
                          <button
                            type="button"
                            className="btn-secondary"
                            title={revealed ? 'Hide password' : 'Show password'}
                            onClick={() =>
                              setRevealedIds((p) => ({ ...p, [entry.id]: !p[entry.id] }))
                            }
                          >
                            {revealed ? <EyeOff size={13} /> : <Eye size={13} />}
                          </button>
                          <button
                            type="button"
                            className="btn-secondary"
                            title="Copy password"
                            onClick={() => handleCopy(entry.id, entry.password)}
                          >
                            <Copy size={13} />
                            {copiedId === entry.id ? 'Copied' : ''}
                          </button>
                          <button
                            type="button"
                            className="btn-secondary"
                            title="Update password"
                            onClick={() => openEditForm(entry)}
                          >
                            <Edit3 size={13} />
                          </button>
                          <button
                            type="button"
                            className="btn-secondary"
                            title="Delete entry"
                            onClick={async () => {
                              await window.diskLens.deleteVaultEntry(entry.id);
                              await load();
                            }}
                          >
                            <Trash2 size={13} color="#f87171" />
                          </button>
                        </div>
                      </div>

                      {/* Last 10 Password History */}
                      <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid #1e293b' }}>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedHistoryIds((p) => ({ ...p, [entry.id]: !p[entry.id] }))
                          }
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: '#94a3b8',
                            fontSize: 11.5,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 5,
                            padding: 0,
                          }}
                        >
                          {histOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                          Previous Passwords ({entry.previousPasswords.length} / 10 stored)
                        </button>

                        {histOpen && (
                          <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 5 }}>
                            {entry.previousPasswords.length === 0 ? (
                              <div style={{ fontSize: 11.5, color: '#64748b' }}>
                                No previous passwords recorded yet. Updating this password will archive the current one here.
                              </div>
                            ) : (
                              entry.previousPasswords.map((old, idx) => (
                                <div
                                  key={`${entry.id}-old-${idx}`}
                                  style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    fontSize: 11.5,
                                    padding: '5px 9px',
                                    borderRadius: 6,
                                    background: '#0b0f17',
                                    border: '1px solid #1e293b',
                                  }}
                                >
                                  <code style={{ color: '#cbd5e1' }}>
                                    {revealed ? old.password : '••••••••••••'}
                                  </code>
                                  <span style={{ color: '#94a3b8' }}>
                                    Replaced {new Date(old.changedAt).toLocaleString()} · Machine: {old.machineName}
                                  </span>
                                </div>
                              ))
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'attempts' && (
          <div className="panel" style={{ marginTop: 14, padding: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div>
                <strong style={{ fontSize: 13.5 }}>Password Change Attempts Log</strong>
                <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 2 }}>
                  Tracks every password change detected by the browser extension or app — including declined (&quot;No&quot;) updates with date, time, and machine name.
                </div>
              </div>
              {(snapshot?.attempts.length ?? 0) > 0 && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={async () => {
                    await window.diskLens.clearVaultAttempts();
                    await load();
                  }}
                >
                  <Trash2 size={13} />
                  Clear Log
                </button>
              )}
            </div>

            {(snapshot?.attempts.length ?? 0) === 0 ? (
              <div style={{ padding: 20, textAlign: 'center', color: '#64748b', fontSize: 12.5 }}>
                No password change attempts recorded yet.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                {snapshot?.attempts.map((att) => (
                  <div
                    key={att.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 12,
                      padding: '9px 12px',
                      borderRadius: 8,
                      background: '#0b0f17',
                      border: '1px solid #1e293b',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <strong style={{ fontSize: 12.5, color: '#e2e8f0' }}>{att.serviceName}</strong>
                        <span style={{ fontSize: 11.5, color: '#94a3b8' }}>({att.domain || 'local'})</span>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 600,
                            padding: '1px 7px',
                            borderRadius: 999,
                            color: att.decision === 'yes' ? '#34d399' : '#fbbf24',
                            background:
                              att.decision === 'yes'
                                ? 'rgba(52,211,153,0.12)'
                                : 'rgba(251,191,36,0.12)',
                          }}
                        >
                          {att.decision === 'yes' ? 'Updated in Vault (Yes)' : 'Kept Old Password (No)'}
                        </span>
                      </div>
                      <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 2 }}>
                        Account: {att.username} · Source: {att.source === 'extension' ? 'Browser Extension' : 'DiskLens App'}
                      </div>
                    </div>

                    <div style={{ textAlign: 'right', fontSize: 11.5, color: '#cbd5e1' }}>
                      <div>{new Date(att.timestamp).toLocaleString()}</div>
                      <div style={{ color: '#94a3b8', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <Laptop size={12} />
                        {att.machineName}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'extension' && (
          <div className="panel" style={{ marginTop: 14, padding: 18 }}>
            <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>
              DiskLens Browser Extension (Chrome, Edge, Brave, Arc)
            </div>
            <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 14 }}>
              Whenever you change a password on Google, Instagram, GitHub, GitLab, or any website, the extension prompts you to update your Vault (Yes) or keep your old password while logging the attempt (No).
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ padding: '10px 12px', borderRadius: 8, background: '#0b0f17', border: '1px solid #1e293b' }}>
                <div style={{ fontSize: 11.5, color: '#94a3b8' }}>1. Local Bridge Address &amp; Pairing Token</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                  <code style={{ fontSize: 12, color: '#93c5fd' }}>
                    http://127.0.0.1:{snapshot?.bridgePort ?? 47832}
                  </code>
                  <code style={{ fontSize: 12, color: '#cbd5e1', background: '#111827', padding: '3px 8px', borderRadius: 5 }}>
                    {snapshot?.bridgeToken || 'Loading...'}
                  </code>
                  {snapshot?.bridgeToken && (
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => handleCopy('token', snapshot.bridgeToken)}
                    >
                      <Copy size={12} />
                      {copiedId === 'token' ? 'Token Copied' : 'Copy Token'}
                    </button>
                  )}
                </div>
              </div>

              <div style={{ padding: '10px 12px', borderRadius: 8, background: '#0b0f17', border: '1px solid #1e293b' }}>
                <div style={{ fontSize: 11.5, color: '#94a3b8' }}>2. Extension Folder (Load Unpacked)</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                  <code style={{ fontSize: 11.5, color: '#cbd5e1' }}>{extensionDir}</code>
                  {extensionDir && (
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => window.diskLens.showInFolder(extensionDir)}
                    >
                      <FolderOpen size={12} />
                      Open Folder
                    </button>
                  )}
                </div>
              </div>

              <div style={{ padding: '10px 12px', borderRadius: 8, background: '#0b0f17', border: '1px solid #1e293b', fontSize: 12, color: '#cbd5e1', lineHeight: 1.6 }}>
                <strong>3. Install in 30 seconds:</strong>
                <br />
                Open <code>chrome://extensions</code> (or <code>edge://extensions</code>), enable <strong>Developer mode</strong>, click <strong>Load unpacked</strong>, select the <code>browser-extension</code> folder above, then paste the Pairing Token into the extension popup.
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
