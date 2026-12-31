import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Edit3,
  ExternalLink,
  FolderGit2,
  FolderOpen,
  GitBranch,
  KeyRound,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  GitAccountsSnapshot,
  GitAccountView,
  GitConnectionTestResult,
  GitProvider,
  GitRepoInspection,
} from '../types';

const PROVIDER_META: Record<GitProvider, { label: string; defaultHost: string; color: string }> = {
  github: { label: 'GitHub', defaultHost: 'github.com', color: '#60a5fa' },
  gitlab: { label: 'GitLab', defaultHost: 'gitlab.com', color: '#fb923c' },
  'self-hosted': { label: 'Self-Hosted', defaultHost: '', color: '#a78bfa' },
};

export const GitAccountsDashboard: React.FC = () => {
  const [snapshot, setSnapshot] = useState<GitAccountsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ kind: 'error' | 'ok' | 'warn'; text: string } | null>(null);

  // Add / Edit panel state
  const [showForm, setShowForm] = useState(false);
  const [manualMode, setManualMode] = useState(false);
  const [browserLoginBusy, setBrowserLoginBusy] = useState<GitProvider | null>(null);
  const [selfHostedUrl, setSelfHostedUrl] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [label, setLabel] = useState('');
  const [provider, setProvider] = useState<GitProvider>('github');
  const [host, setHost] = useState('github.com');
  const [username, setUsername] = useState('');
  const [commitName, setCommitName] = useState('');
  const [commitEmail, setCommitEmail] = useState('');
  const [sshKeyPath, setSshKeyPath] = useState('');
  const [existingKeys, setExistingKeys] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [generatingKey, setGeneratingKey] = useState(false);

  // Per-account UI states
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, GitConnectionTestResult>>({});
  const [copiedKeyId, setCopiedKeyId] = useState<string | null>(null);

  // Repo HTTPS -> SSH checker (shown on demand)
  const [repoInspection, setRepoInspection] = useState<GitRepoInspection | null>(null);
  const [repoLoading, setRepoLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [snap, keys] = await Promise.all([
        window.diskLens.getGitSnapshot(),
        window.diskLens.listExistingGitKeys(),
      ]);
      setSnapshot(snap);
      setExistingKeys(keys);
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to load Git accounts',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const activeAccounts = useMemo(
    () => (snapshot?.accounts ?? []).filter((a) => a.enabled),
    [snapshot]
  );

  const openAddForm = () => {
    setEditingId(null);
    setManualMode(false);
    setSelfHostedUrl('');
    setLabel('');
    setProvider('github');
    setHost('github.com');
    setUsername('');
    setCommitName('');
    setCommitEmail('');
    setSshKeyPath(existingKeys[0] || '');
    setShowForm(true);
    setFeedback(null);
  };

  const openEditForm = (acc: GitAccountView) => {
    setEditingId(acc.id);
    setManualMode(true);
    setLabel(acc.label);
    setProvider(acc.provider);
    setHost(acc.host);
    setUsername(acc.username);
    setCommitName(acc.commitName);
    setCommitEmail(acc.commitEmail);
    setSshKeyPath(acc.sshKeyPath);
    setShowForm(true);
    setFeedback(null);
  };

  const handleProviderChange = (next: GitProvider) => {
    setProvider(next);
    if (!editingId || host === 'github.com' || host === 'gitlab.com' || !host) {
      setHost(PROVIDER_META[next].defaultHost);
    }
  };

  const handleBrowserLogin = async (targetProvider: GitProvider) => {
    const customHost = targetProvider === 'self-hosted' ? selfHostedUrl.trim() : undefined;
    if (targetProvider === 'self-hosted' && !customHost) {
      setFeedback({ kind: 'error', text: 'Enter your self-hosted Git domain (e.g. git.company.com).' });
      return;
    }
    setBrowserLoginBusy(targetProvider);
    setFeedback(null);
    try {
      const res = await window.diskLens.loginGitWithBrowser({
        provider: targetProvider,
        host: customHost,
      });
      if (res.cancelled) return;

      if (res.publicKey && !res.keyUploaded) {
        await navigator.clipboard.writeText(res.publicKey).catch(() => {});
      }

      if (res.account) {
        setShowForm(false);
        await load();
        if (res.keyUploaded) {
          setFeedback({
            kind: 'ok',
            text: `Signed in as @${res.account.username}, enabled account, and registered SSH key automatically.`,
          });
          // Automatically verify SSH connection
          setTestingId(res.account.id);
          try {
            const testRes = await window.diskLens.testGitConnection(res.account.id);
            setTestResults((prev) => ({ ...prev, [res.account!.id]: testRes }));
          } finally {
            setTestingId(null);
          }
        } else {
          setCopiedKeyId(res.account.id);
          setFeedback({
            kind: 'warn',
            text: `Signed in as @${res.account.username} and copied your new public key. Paste it in ${PROVIDER_META[targetProvider].label} SSH Keys (2FA/sudo prevented auto-upload).`,
          });
        }
      }
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Browser sign-in failed',
      });
    } finally {
      setBrowserLoginBusy(null);
    }
  };

  const handleGenerateKey = async () => {
    if (!label.trim() || !commitEmail.trim()) {
      setFeedback({
        kind: 'error',
        text: 'Enter an Account Label and Commit Email before generating an ed25519 SSH key.',
      });
      return;
    }
    setGeneratingKey(true);
    setFeedback(null);
    try {
      const res = await window.diskLens.generateGitSshKey({
        label: label.trim(),
        email: commitEmail.trim(),
      });
      setSshKeyPath(res.sshKeyPath);
      await navigator.clipboard.writeText(res.publicKey).catch(() => {});
      setFeedback({
        kind: 'ok',
        text: 'Generated new ed25519 SSH key and copied public key to clipboard.',
      });
      setExistingKeys(await window.diskLens.listExistingGitKeys());
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to generate SSH key',
      });
    } finally {
      setGeneratingKey(false);
    }
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await window.diskLens.upsertGitAccount({
        id: editingId ?? undefined,
        label,
        provider,
        host,
        username,
        commitName,
        commitEmail,
        sshKeyPath,
      });
      setShowForm(false);
      await load();
      setFeedback({ kind: 'ok', text: editingId ? 'Account updated.' : 'Account saved.' });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to save Git account',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (acc: GitAccountView) => {
    setTogglingId(acc.id);
    setFeedback(null);
    try {
      const nextEnabled = !acc.enabled;
      const snap = await window.diskLens.setGitAccountEnabled(acc.id, nextEnabled);
      setSnapshot(snap);
      setFeedback({
        kind: 'ok',
        text: nextEnabled
          ? `Active: ${acc.label} (${acc.host}) · Global git set to ${acc.commitName} <${acc.commitEmail}>`
          : `Disabled ${acc.label}. SSH key files were kept on disk.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to switch Git account',
      });
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async (acc: GitAccountView) => {
    setFeedback(null);
    try {
      const snap = await window.diskLens.deleteGitAccount(acc.id);
      setSnapshot(snap);
      setFeedback({
        kind: 'ok',
        text: `Removed "${acc.label}". SSH key files on disk were kept.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to remove account',
      });
    }
  };

  const handleCopyAndOpenSshSettings = async (acc: GitAccountView, openPage: boolean) => {
    try {
      const pub = await window.diskLens.readGitPublicKey(acc.sshKeyPath);
      await navigator.clipboard.writeText(pub);
      setCopiedKeyId(acc.id);
      setTimeout(() => setCopiedKeyId((cur) => (cur === acc.id ? null : cur)), 2500);
      if (openPage && (acc.provider === 'github' || acc.provider === 'gitlab')) {
        const url =
          acc.provider === 'github'
            ? `https://${acc.host}/settings/ssh/new`
            : `https://${acc.host}/-/user_settings/ssh_keys`;
        await window.diskLens.openExternal(url);
        setFeedback({
          kind: 'ok',
          text: `Public key copied! Paste it into ${PROVIDER_META[acc.provider].label} and click Test.`,
        });
      } else {
        setFeedback({ kind: 'ok', text: 'Public key copied to clipboard.' });
      }
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not read public key',
      });
    }
  };

  const handleTestConnection = async (acc: GitAccountView) => {
    setTestingId(acc.id);
    setFeedback(null);
    try {
      const res = await window.diskLens.testGitConnection(acc.id);
      setTestResults((prev) => ({ ...prev, [acc.id]: res }));
    } catch (err) {
      setTestResults((prev) => ({
        ...prev,
        [acc.id]: {
          ok: false,
          authenticatedAs: null,
          rawOutput: '',
          error: err instanceof Error ? err.message : 'SSH test failed',
        },
      }));
    } finally {
      setTestingId(null);
    }
  };

  const handlePickRepo = async () => {
    const folder = await window.diskLens.pickFolder();
    if (!folder) return;
    setRepoLoading(true);
    try {
      setRepoInspection(await window.diskLens.inspectGitRepo(folder));
    } finally {
      setRepoLoading(false);
    }
  };

  const handleConvertRemote = async (remoteName: string, sshUrl: string) => {
    if (!repoInspection) return;
    setRepoLoading(true);
    try {
      const updated = await window.diskLens.convertGitRemoteToSsh(
        repoInspection.repoPath,
        remoteName,
        sshUrl
      );
      setRepoInspection(updated);
      setFeedback({ kind: 'ok', text: `Switched "${remoteName}" remote to SSH (${sshUrl}).` });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to convert remote to SSH',
      });
    } finally {
      setRepoLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      <header className="topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <GitBranch size={16} color="#60a5fa" />
          <strong style={{ fontSize: 14 }}>Git Accounts</strong>
          <span
            style={{
              fontSize: 11,
              padding: '2px 8px',
              borderRadius: 999,
              background: activeAccounts.length > 0 ? 'rgba(52,211,153,0.12)' : 'rgba(148,163,184,0.1)',
              color: activeAccounts.length > 0 ? '#34d399' : '#94a3b8',
              border: activeAccounts.length > 0 ? '1px solid rgba(52,211,153,0.3)' : '1px solid #1e293b',
            }}
          >
            {activeAccounts.length > 0
              ? `Active: ${activeAccounts.map((a) => `@${a.username}`).join(', ')}`
              : 'No active account'}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button type="button" className="btn-secondary" onClick={handlePickRepo} disabled={repoLoading}>
            <FolderGit2 size={13} />
            {repoLoading ? 'Checking...' : 'Check Repo'}
          </button>
          <button type="button" className="btn-secondary" onClick={load} disabled={loading}>
            <RefreshCw size={13} className={loading ? 'spin' : undefined} />
          </button>
          <button type="button" className="btn-primary" onClick={openAddForm}>
            <Plus size={14} />
            Add Account
          </button>
        </div>
      </header>

      <div className="main-scroll" style={{ padding: '14px 18px' }}>
        {/* Compact Global Identity & Safety Strip */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
            padding: '8px 12px',
            borderRadius: 8,
            background: '#0b0f17',
            border: '1px solid #1e293b',
            fontSize: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ color: '#64748b' }}>Global Git:</span>
            <strong style={{ color: '#e2e8f0' }}>
              {snapshot?.globalIdentity.name || 'Not set'}
            </strong>
            {snapshot?.globalIdentity.email && (
              <span style={{ color: '#94a3b8' }}>&lt;{snapshot.globalIdentity.email}&gt;</span>
            )}
            <span style={{ color: '#64748b', fontSize: 11 }}>
              (applies to repos without local config)
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#60a5fa', fontSize: 11.5 }}>
            <ShieldCheck size={13} />
            <span>{snapshot?.backupCreated ? 'Backups saved' : 'Auto-backup ready'} · Managed SSH &amp; HTTPS→SSH</span>
          </div>
        </div>

        {/* Single Compact Feedback Toast */}
        {feedback && (
          <div
            style={{
              marginTop: 10,
              padding: '8px 12px',
              borderRadius: 8,
              fontSize: 12,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
              background:
                feedback.kind === 'error'
                  ? 'rgba(239,68,68,0.12)'
                  : feedback.kind === 'warn'
                    ? 'rgba(245,158,11,0.12)'
                    : 'rgba(52,211,153,0.12)',
              border:
                feedback.kind === 'error'
                  ? '1px solid rgba(239,68,68,0.35)'
                  : feedback.kind === 'warn'
                    ? '1px solid rgba(245,158,11,0.35)'
                    : '1px solid rgba(52,211,153,0.35)',
              color:
                feedback.kind === 'error'
                  ? '#fca5a5'
                  : feedback.kind === 'warn'
                    ? '#fcd34d'
                    : '#6ee7b7',
            }}
          >
            <span>{feedback.text}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: 2 }}
            >
              <X size={13} />
            </button>
          </div>
        )}

        {/* 1-Click Browser Sign-In Panel */}
        {showForm && !manualMode && (
          <div
            className="panel"
            style={{ marginTop: 12, padding: 14, border: '1px solid rgba(59, 130, 246, 0.4)' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <strong style={{ fontSize: 13.5 }}>Sign in with Browser</strong>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ fontSize: 11.5, padding: '4px 9px' }}
                  onClick={() => setManualMode(true)}
                >
                  Manual Setup
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ fontSize: 11.5, padding: '4px 9px' }}
                  onClick={() => setShowForm(false)}
                >
                  Cancel
                </button>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 8 }}>
              <button
                type="button"
                disabled={browserLoginBusy !== null}
                onClick={() => handleBrowserLogin('github')}
                style={{
                  padding: '10px 12px',
                  borderRadius: 8,
                  border: '1px solid rgba(96, 165, 250, 0.4)',
                  background: 'rgba(37, 99, 235, 0.14)',
                  color: '#f8fafc',
                  cursor: browserLoginBusy ? 'wait' : 'pointer',
                  textAlign: 'left',
                }}
              >
                <div style={{ fontSize: 13, fontWeight: 700, color: '#93c5fd' }}>
                  {browserLoginBusy === 'github' ? 'Signing in to GitHub...' : 'Continue with GitHub'}
                </div>
                <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
                  Auto-saves profile &amp; SSH key
                </div>
              </button>

              <button
                type="button"
                disabled={browserLoginBusy !== null}
                onClick={() => handleBrowserLogin('gitlab')}
                style={{
                  padding: '10px 12px',
                  borderRadius: 8,
                  border: '1px solid rgba(251, 146, 60, 0.4)',
                  background: 'rgba(234, 88, 12, 0.12)',
                  color: '#f8fafc',
                  cursor: browserLoginBusy ? 'wait' : 'pointer',
                  textAlign: 'left',
                }}
              >
                <div style={{ fontSize: 13, fontWeight: 700, color: '#fdba74' }}>
                  {browserLoginBusy === 'gitlab' ? 'Signing in to GitLab...' : 'Continue with GitLab'}
                </div>
                <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
                  Auto-saves profile &amp; SSH key
                </div>
              </button>

              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 8,
                  border: '1px solid #253047',
                  background: '#0b0f17',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <input
                  type="text"
                  placeholder="git.company.com"
                  value={selfHostedUrl}
                  onChange={(e) => setSelfHostedUrl(e.target.value)}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    padding: '6px 8px',
                    borderRadius: 6,
                    background: '#111827',
                    border: '1px solid #253047',
                    color: '#e2e8f0',
                    fontSize: 12,
                  }}
                />
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ fontSize: 11.5, padding: '6px 9px' }}
                  disabled={browserLoginBusy !== null}
                  onClick={() => handleBrowserLogin('self-hosted')}
                >
                  Sign In
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Manual / Edit Form */}
        {showForm && manualMode && (
          <form
            onSubmit={handleSaveAccount}
            className="panel"
            style={{ marginTop: 12, padding: 14, border: '1px solid rgba(59, 130, 246, 0.4)' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <strong style={{ fontSize: 13.5 }}>
                {editingId ? 'Edit Git Account' : 'Manual Git Account Setup'}
              </strong>
              <div style={{ display: 'flex', gap: 6 }}>
                {(['github', 'gitlab', 'self-hosted'] as GitProvider[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => handleProviderChange(p)}
                    style={{
                      padding: '3px 9px',
                      borderRadius: 6,
                      fontSize: 11,
                      fontWeight: 600,
                      cursor: 'pointer',
                      border: provider === p ? `1px solid ${PROVIDER_META[p].color}` : '1px solid #253047',
                      background: provider === p ? `${PROVIDER_META[p].color}22` : '#0b0f17',
                      color: provider === p ? '#f8fafc' : '#94a3b8',
                    }}
                  >
                    {PROVIDER_META[p].label}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 8 }}>
              <input
                type="text"
                placeholder="Label (e.g. Work)"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                required
                style={{ padding: '7px 9px', borderRadius: 6, background: '#0b0f17', border: '1px solid #253047', color: '#e2e8f0', fontSize: 12 }}
              />
              <input
                type="text"
                placeholder="Host (github.com)"
                value={host}
                onChange={(e) => setHost(e.target.value)}
                required
                style={{ padding: '7px 9px', borderRadius: 6, background: '#0b0f17', border: '1px solid #253047', color: '#e2e8f0', fontSize: 12 }}
              />
              <input
                type="text"
                placeholder="Username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                style={{ padding: '7px 9px', borderRadius: 6, background: '#0b0f17', border: '1px solid #253047', color: '#e2e8f0', fontSize: 12 }}
              />
              <input
                type="text"
                placeholder="Commit Name"
                value={commitName}
                onChange={(e) => setCommitName(e.target.value)}
                required
                style={{ padding: '7px 9px', borderRadius: 6, background: '#0b0f17', border: '1px solid #253047', color: '#e2e8f0', fontSize: 12 }}
              />
              <input
                type="email"
                placeholder="Commit Email"
                value={commitEmail}
                onChange={(e) => setCommitEmail(e.target.value)}
                required
                style={{ padding: '7px 9px', borderRadius: 6, background: '#0b0f17', border: '1px solid #253047', color: '#e2e8f0', fontSize: 12 }}
              />
            </div>

            <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                type="text"
                placeholder="SSH private key path"
                value={sshKeyPath}
                onChange={(e) => setSshKeyPath(e.target.value)}
                required
                style={{ flex: '1 1 240px', padding: '7px 9px', borderRadius: 6, background: '#0b0f17', border: '1px solid #253047', color: '#e2e8f0', fontFamily: 'monospace', fontSize: 11.5 }}
              />
              <button
                type="button"
                className="btn-secondary"
                style={{ fontSize: 11.5 }}
                onClick={async () => {
                  const picked = await window.diskLens.pickGitSshKey();
                  if (picked) setSshKeyPath(picked);
                }}
              >
                <FolderOpen size={12} />
                Browse
              </button>
              <button
                type="button"
                className="btn-secondary"
                style={{ fontSize: 11.5 }}
                disabled={generatingKey}
                onClick={handleGenerateKey}
              >
                <Sparkles size={12} color="#34d399" />
                {generatingKey ? 'Creating...' : 'New ed25519 Key'}
              </button>
            </div>

            {existingKeys.length > 0 && (
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 6, alignItems: 'center' }}>
                <span style={{ fontSize: 11, color: '#64748b' }}>~/.ssh:</span>
                {existingKeys.map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setSshKeyPath(k)}
                    style={{
                      fontSize: 10.5,
                      padding: '2px 7px',
                      borderRadius: 5,
                      cursor: 'pointer',
                      background: sshKeyPath === k ? 'rgba(59,130,246,0.2)' : '#0b0f17',
                      border: sshKeyPath === k ? '1px solid #3b82f6' : '1px solid #1e293b',
                      color: '#cbd5e1',
                      fontFamily: 'monospace',
                    }}
                  >
                    {k.split(/[\\/]/).pop()}
                  </button>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 10 }}>
              <button type="button" className="btn-secondary" onClick={() => setShowForm(false)}>
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={saving}>
                {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Save Account'}
              </button>
            </div>
          </form>
        )}

        {/* Compact Accounts List */}
        <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {(snapshot?.accounts.length ?? 0) === 0 ? (
            <div className="panel" style={{ padding: 26, textAlign: 'center', color: '#94a3b8' }}>
              <GitBranch size={24} color="#60a5fa" style={{ marginBottom: 6 }} />
              <div style={{ fontWeight: 600, color: '#e2e8f0', marginBottom: 4 }}>
                No Git accounts yet
              </div>
              <div style={{ fontSize: 12, marginBottom: 12 }}>
                Sign in with GitHub or GitLab to save your account and switch SSH identities in one click.
              </div>
              <button type="button" className="btn-primary" onClick={openAddForm}>
                <Plus size={14} />
                Add Account
              </button>
            </div>
          ) : (
            snapshot?.accounts.map((acc) => {
              const meta = PROVIDER_META[acc.provider];
              const testRes = testResults[acc.id];
              const isTesting = testingId === acc.id;
              const isToggling = togglingId === acc.id;
              const needsKeyUpload = Boolean(
                testRes && !testRes.ok && /permission denied|publickey/i.test(testRes.rawOutput || testRes.error || '')
              );

              return (
                <div
                  key={acc.id}
                  className="panel"
                  style={{
                    padding: '10px 14px',
                    border: acc.enabled ? '1px solid rgba(52, 211, 153, 0.45)' : '1px solid #1e293b',
                    background: acc.enabled ? 'rgba(16, 185, 129, 0.04)' : undefined,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                      {/* On/Off Toggle */}
                      <button
                        type="button"
                        role="switch"
                        aria-checked={acc.enabled}
                        disabled={isToggling}
                        onClick={() => handleToggle(acc)}
                        title={acc.enabled ? 'Disable account' : `Enable on ${acc.host}`}
                        style={{
                          width: 38,
                          height: 20,
                          borderRadius: 999,
                          border: 'none',
                          padding: 2,
                          cursor: isToggling ? 'wait' : 'pointer',
                          background: acc.enabled ? '#10b981' : '#334155',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: acc.enabled ? 'flex-end' : 'flex-start',
                          transition: 'background 0.15s ease',
                          flexShrink: 0,
                        }}
                      >
                        <span
                          style={{
                            width: 16,
                            height: 16,
                            borderRadius: '50%',
                            background: '#ffffff',
                          }}
                        />
                      </button>

                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: 13.5, color: '#f8fafc' }}>{acc.label}</strong>
                          <span
                            style={{
                              fontSize: 10,
                              fontWeight: 600,
                              padding: '1px 6px',
                              borderRadius: 999,
                              background: `${meta.color}1a`,
                              color: meta.color,
                              border: `1px solid ${meta.color}40`,
                            }}
                          >
                            {meta.label}
                          </span>
                          <span style={{ fontSize: 11.5, color: '#94a3b8' }}>
                            @{acc.username} · {acc.host}
                          </span>
                        </div>
                        <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 2, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span>{acc.commitName} &lt;{acc.commitEmail}&gt;</span>
                          <span style={{ color: '#475569' }}>·</span>
                          <span style={{ fontFamily: 'monospace', fontSize: 11, color: '#64748b', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <KeyRound size={11} />
                            {acc.sshKeyPath.split(/[\\/]/).pop()}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      {testRes && (
                        <span
                          title={testRes.rawOutput || testRes.error}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            fontSize: 11,
                            fontWeight: 600,
                            padding: '3px 8px',
                            borderRadius: 999,
                            background: testRes.ok ? 'rgba(52,211,153,0.12)' : 'rgba(239,68,68,0.12)',
                            color: testRes.ok ? '#34d399' : '#fca5a5',
                            border: testRes.ok ? '1px solid rgba(52,211,153,0.3)' : '1px solid rgba(239,68,68,0.3)',
                          }}
                        >
                          {testRes.ok ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                          {testRes.ok
                            ? testRes.authenticatedAs
                              ? `Verified (${testRes.authenticatedAs})`
                              : 'Verified'
                            : needsKeyUpload
                              ? 'Key not on ' + meta.label
                              : 'Auth failed'}
                        </span>
                      )}

                      {needsKeyUpload && (acc.provider === 'github' || acc.provider === 'gitlab') && (
                        <button
                          type="button"
                          className="btn-primary"
                          style={{ fontSize: 11, padding: '4px 9px' }}
                          onClick={() => handleCopyAndOpenSshSettings(acc, true)}
                        >
                          <ExternalLink size={12} />
                          Copy &amp; Add to {meta.label}
                        </button>
                      )}

                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ fontSize: 11.5, padding: '5px 9px' }}
                        disabled={isTesting}
                        onClick={() => handleTestConnection(acc)}
                      >
                        <Terminal size={12} />
                        {isTesting ? 'Testing...' : 'Test'}
                      </button>

                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ fontSize: 11.5, padding: '5px 9px' }}
                        disabled={!acc.publicKeyExists}
                        onClick={() => handleCopyAndOpenSshSettings(acc, false)}
                        title="Copy public key"
                      >
                        <Copy size={12} />
                        {copiedKeyId === acc.id ? 'Copied' : 'Key'}
                      </button>

                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: '5px 7px' }}
                        title="Edit account"
                        onClick={() => openEditForm(acc)}
                      >
                        <Edit3 size={12} />
                      </button>

                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: '5px 7px' }}
                        title="Delete account (keeps SSH key files)"
                        onClick={() => handleDelete(acc)}
                      >
                        <Trash2 size={12} color="#f87171" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* On-Demand Repo Inspection Panel */}
        {repoInspection && (
          <div className="panel" style={{ marginTop: 12, padding: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: '#e2e8f0' }}>
                Repo Remotes: <span style={{ color: '#93c5fd' }}>{repoInspection.repoPath}</span>
              </div>
              <button
                type="button"
                onClick={() => setRepoInspection(null)}
                style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer' }}
              >
                <X size={14} />
              </button>
            </div>
            {repoInspection.error ? (
              <div style={{ fontSize: 12, color: '#fca5a5' }}>{repoInspection.error}</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {(repoInspection.localUserName || repoInspection.localUserEmail) && (
                  <div style={{ fontSize: 11.5, color: '#fbbf24', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <AlertTriangle size={13} />
                    <span>
                      Local repo override: {repoInspection.localUserName} &lt;{repoInspection.localUserEmail}&gt;
                    </span>
                  </div>
                )}
                {repoInspection.remotes.map((r) => (
                  <div
                    key={r.name}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                      padding: '6px 10px',
                      borderRadius: 6,
                      background: '#0b0f17',
                      border: r.isHttps ? '1px solid rgba(245, 158, 11, 0.4)' : '1px solid #1e293b',
                      fontSize: 11.5,
                    }}
                  >
                    <div>
                      <strong>{r.name}:</strong> <code>{r.fetchUrl}</code>
                      {r.isHttps && <span style={{ color: '#fbbf24', marginLeft: 8 }}>(HTTPS ignores SSH)</span>}
                    </div>
                    {r.isHttps && r.suggestedSshUrl && (
                      <button
                        type="button"
                        className="btn-primary"
                        style={{ fontSize: 11, padding: '4px 9px' }}
                        onClick={() => handleConvertRemote(r.name, r.suggestedSshUrl!)}
                      >
                        Switch to SSH
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
