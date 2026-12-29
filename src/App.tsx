import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  Clock,
  Cloud,
  File,
  Folder,
  FolderSearch,
  GitBranch,
  HardDrive,
  History,
  Home,
  KeyRound,
  LayoutGrid,
  Monitor,
  Pause,
  PieChart,
  Play,
  Plus,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  AppSettings,
  DeleteImpactReport,
  DeleteMode,
  DiskNode,
  DriveInfo,
  GoogleAccount,
  ImpactProgress,
  QuickTarget,
  SafeCleanupItem,
  ScanProgress,
  ScanResult,
  UpdateInfo,
} from './types';
import { CATEGORY_COLORS, formatBytes, formatDate } from './utils/format';
import { CircleChart } from './components/CircleChart';
import { ActiveTasksPanel } from './components/ActiveTasksPanel';
import { ImpactDrawer } from './components/ImpactDrawer';
import { DeleteConfirmModal } from './components/DeleteConfirmModal';
import { BatchDeleteModal } from './components/BatchDeleteModal';
import { GitAccountsDashboard } from './components/GitAccountsDashboard';
import { ConnectGoogleModal } from './components/ConnectGoogleModal';
import { HistoryDashboard } from './components/HistoryDashboard';
import { ScanConflictModal } from './components/ScanConflictModal';
import { SettingsDashboard } from './components/SettingsDashboard';
import { VaultDashboard } from './components/VaultDashboard';

type ViewTab = 'explorer' | 'safe_cleanup' | 'largest_files' | 'largest_folders';

function deriveSafeCleanupFallback(scan: ScanResult): SafeCleanupItem[] {
  const items: SafeCleanupItem[] = [];
  const seen = new Set<string>();
  for (const f of scan.largestFolders) {
    const low = f.path.toLowerCase();
    const name = f.name.toLowerCase();
    let categoryLabel: string | null = null;
    let reason = '';
    let confidence: 'SAFE' | 'REBUILDABLE' = 'SAFE';
    if (name === '$recycle.bin') {
      categoryLabel = 'Recycle Bin';
      reason = 'Files already moved to Recycle Bin that still occupy disk space.';
    } else if (low.endsWith('\\temp') || name === 'cache' || name === 'code cache' || name === 'gpucache') {
      categoryLabel = 'Temp / App Cache';
      reason = 'Temporary or cached data that regenerates automatically.';
    } else if (['node_modules', '__pycache__', '.next', 'dist', 'build', 'coverage'].includes(name)) {
      categoryLabel = 'Rebuildable Dev Artifacts';
      reason = 'Dependencies/build cache — can be recreated via npm install or rebuild.';
      confidence = 'REBUILDABLE';
    }
    if (categoryLabel && !seen.has(low)) {
      seen.add(low);
      items.push({ node: f, categoryLabel, reason, confidence });
    }
  }
  return items;
}

function formatRelativeTime(ms?: number): string {
  if (!ms) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(ms).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function removeNodeFromTree(node: DiskNode, targetPath: string): DiskNode {
  if (!node.children) return node;
  const targetNorm = targetPath.toLowerCase();
  const nextChildren: DiskNode[] = [];
  for (const child of node.children) {
    if (child.path.toLowerCase() === targetNorm) continue;
    nextChildren.push(child.isDirectory ? removeNodeFromTree(child, targetPath) : child);
  }
  let size = 0;
  let fileCount = 0;
  let folderCount = 0;
  for (const c of nextChildren) {
    size += c.size;
    fileCount += c.fileCount;
    folderCount += c.isDirectory ? 1 + c.folderCount : 0;
  }
  nextChildren.sort((a, b) => b.size - a.size);
  return { ...node, size, fileCount, folderCount, children: nextChildren };
}

function findNodeInTree(node: DiskNode, targetPath: string): DiskNode | null {
  const norm = targetPath.toLowerCase();
  if (node.path.toLowerCase() === norm) return node;
  if (node.children) {
    for (const c of node.children) {
      const found = findNodeInTree(c, targetPath);
      if (found) return found;
    }
  }
  return null;
}

export function App() {
  const [isAdmin, setIsAdmin] = useState<boolean>(true);
  const [drives, setDrives] = useState<DriveInfo[]>([]);
  const [quickTargets, setQuickTargets] = useState<QuickTarget[]>([]);
  const [googleAccounts, setGoogleAccounts] = useState<GoogleAccount[]>([]);
  const [confirmDisconnectGoogle, setConfirmDisconnectGoogle] = useState<GoogleAccount | null>(null);
  const [showConnectGoogleModal, setShowConnectGoogleModal] = useState(false);

  // Selected target being viewed vs active background scan
  const [selectedTargetPath, setSelectedTargetPath] = useState<string | null>(null);
  const selectedTargetRef = useRef<string | null>(null);
  selectedTargetRef.current = selectedTargetPath;

  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [currentFolderPath, setCurrentFolderPath] = useState<string | null>(null);
  const [folderHistory, setFolderHistory] = useState<string[]>([]);
  const [folderHistoryIdx, setFolderHistoryIdx] = useState<number>(-1);

  const [appSettings, setAppSettings] = useState<AppSettings>({ deleteMode: 'permanent', autoUpdate: true });
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [activeView, setActiveView] = useState<'storage' | 'history' | 'settings' | 'vault' | 'git'>('storage');

  const [activeScanTarget, setActiveScanTarget] = useState<string | null>(null);
  const [scanStartedAt, setScanStartedAt] = useState<number | null>(null);
  const [scanProgress, setScanProgress] = useState<ScanProgress | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ViewTab>('explorer');

  const [pendingScanConflict, setPendingScanConflict] = useState<{
    targetPath: string;
    resumeStatePath?: string;
  } | null>(null);

  const [selectedItemPath, setSelectedItemPath] = useState<string | null>(null);
  const [impactReport, setImpactReport] = useState<DeleteImpactReport | null>(null);
  const [impactLoading, setImpactLoading] = useState(false);
  const [impactProgress, setImpactProgress] = useState<ImpactProgress | null>(null);

  const [confirmDeleteReport, setConfirmDeleteReport] = useState<DeleteImpactReport | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [showBatchDeleteModal, setShowBatchDeleteModal] = useState(false);
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchStartedAt, setBatchStartedAt] = useState<number | null>(null);
  const [batchActiveMode, setBatchActiveMode] = useState<DeleteMode>('permanent');
  const [batchProgress, setBatchProgress] = useState<{
    current: number;
    total: number;
    filesDeleted?: number;
    currentPath: string;
    freedBytes: number;
  } | null>(null);
  const [batchResult, setBatchResult] = useState<{
    deletedCount: number;
    freedBytes: number;
    remainingBytes?: number;
    filesDeleted?: number;
    failedCount: number;
    cancelled?: boolean;
  } | null>(null);

  const loadOverview = async () => {
    try {
      const [data, adminFlag, loadedSettings] = await Promise.all([
        window.diskLens.getOverview(),
        window.diskLens.isAdmin(),
        window.diskLens.getSettings(),
      ]);
      setDrives(data.drives);
      setQuickTargets(data.quickTargets);
      setGoogleAccounts(data.googleAccounts || []);
      setIsAdmin(adminFlag);
      setAppSettings(loadedSettings);
      return data;
    } catch {
      return null;
    }
  };

  useEffect(() => {
    loadOverview().then(async (data) => {
      // On launch, show previous scan for first drive if one exists — never auto-scan!
      if (data && data.drives.length > 0) {
        const firstDrive = data.drives[0].letter;
        setSelectedTargetPath(firstDrive);
        const cached = await window.diskLens.getCachedScan(firstDrive);
        if (cached) {
          setScanResult(cached);
          setCurrentFolderPath(cached.root.path);
          setFolderHistory([cached.root.path]);
          setFolderHistoryIdx(0);
        }
      }
    });

    const unsubScan = window.diskLens.onScanProgress((prog) => {
      setScanProgress(prog);
    });
    window.diskLens.getUpdateStatus().then((st) => {
      if (st) setUpdateInfo(st);
    }).catch(() => {});
    const unsubUpdate = window.diskLens.onUpdateStatus((info) => {
      setUpdateInfo(info);
    });
    const unsubImpact = window.diskLens.onImpactProgress((prog) => {
      setImpactProgress(prog);
    });
    const unsubCleanup = window.diskLens.onCleanupProgress((prog) => {
      setBatchProgress(prog);
    });
    return () => {
      unsubScan();
      unsubUpdate();
      unsubImpact();
      unsubCleanup();
    };
  }, []);

  const resetHistoryTo = (rootPath: string) => {
    setCurrentFolderPath(rootPath);
    setFolderHistory([rootPath]);
    setFolderHistoryIdx(0);
  };

  const navigateToFolder = (nextPath: string) => {
    if (currentFolderPath && currentFolderPath.toLowerCase() === nextPath.toLowerCase()) {
      setActiveTab('explorer');
      return;
    }
    const base = folderHistory.slice(0, folderHistoryIdx + 1);
    base.push(nextPath);
    setFolderHistory(base);
    setFolderHistoryIdx(base.length - 1);
    setCurrentFolderPath(nextPath);
    setActiveTab('explorer');
  };

  const canGoBack = folderHistoryIdx > 0;
  const canGoForward = folderHistoryIdx >= 0 && folderHistoryIdx < folderHistory.length - 1;

  const goBackFolder = () => {
    if (!canGoBack) return;
    const nextIdx = folderHistoryIdx - 1;
    setFolderHistoryIdx(nextIdx);
    setCurrentFolderPath(folderHistory[nextIdx]);
    setActiveTab('explorer');
  };

  const goForwardFolder = () => {
    if (!canGoForward) return;
    const nextIdx = folderHistoryIdx + 1;
    setFolderHistoryIdx(nextIdx);
    setCurrentFolderPath(folderHistory[nextIdx]);
    setActiveTab('explorer');
  };

  const executeScan = async (targetPath: string, resumeStatePath?: string) => {
    setActiveScanTarget(targetPath);
    setScanStartedAt(Date.now());
    setScanError(null);
    setScanProgress({
      scannedFiles: 0,
      scannedFolders: 0,
      scannedBytes: 0,
      currentPath: targetPath,
    });

    const res = await window.diskLens.startScan(targetPath, resumeStatePath);
    setActiveScanTarget((cur) => (cur === targetPath ? null : cur));
    setScanStartedAt(null);

    if (res.ok && res.result) {
      // Only replace the displayed view if the user is still viewing this target
      const curView = selectedTargetRef.current;
      if (curView && curView.toLowerCase() === targetPath.toLowerCase()) {
        setScanResult(res.result);
        resetHistoryTo(res.result.root.path);
        await window.diskLens.setViewRoot(res.result.root);
        setActiveTab('explorer');
      }
    } else if (!res.aborted) {
      setScanError(res.error || 'Scan failed');
    }
  };

  const requestStartScan = async (targetPath: string, resumeStatePath?: string) => {
    if (activeScanTarget && activeScanTarget.toLowerCase() !== targetPath.toLowerCase()) {
      setPendingScanConflict({ targetPath, resumeStatePath });
      return;
    }
    if (activeScanTarget) {
      await window.diskLens.cancelScan();
    }
    await executeScan(targetPath, resumeStatePath);
  };

  // Selecting any drive/quick location/Google Drive ONLY shows its previous/paused scan (or "No scan yet")
  const selectTarget = async (targetPath: string) => {
    selectedTargetRef.current = targetPath;
    setActiveView('storage');
    setSelectedTargetPath(targetPath);
    setScanError(null);
    setSelectedItemPath(null);
    setImpactReport(null);
    setScanResult(null);
    setCurrentFolderPath(null);

    try {
      const cached = await window.diskLens.getCachedScan(targetPath);
      if (selectedTargetRef.current !== targetPath) return;
      if (cached) {
        setScanResult(cached);
        resetHistoryTo(cached.root.path);
        await window.diskLens.setViewRoot(cached.root);
        setActiveTab('explorer');
      } else {
        setFolderHistory([]);
        setFolderHistoryIdx(-1);
        await window.diskLens.setViewRoot(null);
      }
    } catch {
      // ignore
    }
  };

  const handlePickFolder = async () => {
    const picked = await window.diskLens.pickFolder();
    if (picked) {
      await selectTarget(picked);
    }
  };

  const handlePauseActiveScan = async () => {
    await window.diskLens.pauseScan();
  };

  const handleStopActiveScan = async () => {
    await window.diskLens.cancelScan();
    setActiveScanTarget(null);
  };

  const handleConflictPauseAndStart = async () => {
    if (!pendingScanConflict) return;
    const next = pendingScanConflict;
    setPendingScanConflict(null);
    await window.diskLens.pauseScan();
    // Wait briefly for FastScanner to flush pause state
    setTimeout(() => {
      executeScan(next.targetPath, next.resumeStatePath);
    }, 350);
  };

  const handleConflictStopAndStart = async () => {
    if (!pendingScanConflict) return;
    const next = pendingScanConflict;
    setPendingScanConflict(null);
    await window.diskLens.cancelScan();
    await executeScan(next.targetPath, next.resumeStatePath);
  };

  const handleDisconnectGoogle = async (accountId: string) => {
    await window.diskLens.disconnectGoogleAccount(accountId);
    setConfirmDisconnectGoogle(null);
    await loadOverview();
    if (selectedTargetPath === `gdrive://${accountId}`) {
      setSelectedTargetPath(null);
      setScanResult(null);
    }
  };

  const inspectItem = async (targetPath: string) => {
    setSelectedItemPath(targetPath);
    setImpactProgress({
      targetPath,
      steps: [
        { id: 'stats', label: 'Calculating size & file-type breakdown', status: 'in_progress' },
        { id: 'safety', label: 'Checking system safety, attributes & OneDrive sync', status: 'pending' },
        { id: 'locks', label: 'Scanning active process locks (Restart Manager)', status: 'pending' },
        { id: 'dependencies', label: 'Scanning shortcuts, recent items & project imports', status: 'pending' },
      ],
    });
    setImpactLoading(true);
    try {
      const report = await window.diskLens.analyzeImpact(targetPath);
      setImpactReport(report);
    } finally {
      setImpactLoading(false);
    }
  };

  const currentFolderNode = useMemo(() => {
    if (!scanResult) return null;
    if (!currentFolderPath) return scanResult.root;
    return findNodeInTree(scanResult.root, currentFolderPath) ?? scanResult.root;
  }, [scanResult, currentFolderPath]);

  const breadcrumbs = useMemo(() => {
    if (!scanResult || !currentFolderNode) return [];
    const rootPath = scanResult.root.path;
    const curPath = currentFolderNode.path;
    if (curPath.toLowerCase() === rootPath.toLowerCase()) {
      return [scanResult.root];
    }
    if (rootPath.startsWith('gdrive://')) {
      return [
        { name: scanResult.root.name, path: rootPath },
        { name: currentFolderNode.name, path: curPath },
      ];
    }
    const rel = curPath.slice(rootPath.length).replace(/^\\+/, '');
    const parts = rel ? rel.split('\\') : [];
    const crumbs: { name: string; path: string }[] = [
      { name: scanResult.root.name || rootPath, path: rootPath },
    ];
    let acc = rootPath;
    for (const part of parts) {
      acc = acc.endsWith('\\') ? `${acc}${part}` : `${acc}\\${part}`;
      crumbs.push({ name: part, path: acc });
    }
    return crumbs;
  }, [scanResult, currentFolderNode]);

  const handleConfirmDelete = async (permanent: boolean) => {
    if (!confirmDeleteReport) return;
    setDeleting(true);
    setDeleteError(null);

    const res = confirmDeleteReport.cloudMeta
      ? await window.diskLens.deleteCloud({
          accountId: confirmDeleteReport.cloudMeta.accountId,
          fileId: confirmDeleteReport.cloudMeta.fileId,
          permanent,
          estimatedBytes: confirmDeleteReport.totalBytes,
          targetPath: confirmDeleteReport.targetPath,
        })
      : await window.diskLens.deletePermanent(
          confirmDeleteReport.targetPath,
          permanent ? 'permanent' : 'recycle'
        );

    setDeleting(false);

    if (!res.success) {
      setDeleteError(res.error || 'Failed to delete item');
      return;
    }

    const deletedPath = confirmDeleteReport.targetPath;
    setConfirmDeleteReport(null);
    setImpactReport(null);
    setSelectedItemPath(null);

    if (scanResult) {
      const updatedRoot = removeNodeFromTree(scanResult.root, deletedPath);
      setScanResult({
        ...scanResult,
        root: updatedRoot,
        totalBytes: updatedRoot.size,
        totalFiles: updatedRoot.fileCount,
        totalFolders: updatedRoot.folderCount,
        largestFiles: scanResult.largestFiles.filter(
          (f) => !f.path.toLowerCase().startsWith(deletedPath.toLowerCase())
        ),
        largestFolders: scanResult.largestFolders.filter(
          (f) => !f.path.toLowerCase().startsWith(deletedPath.toLowerCase())
        ),
        safeCleanupItems: scanResult.safeCleanupItems?.filter(
          (s) => !s.node.path.toLowerCase().startsWith(deletedPath.toLowerCase())
        ),
      });
    }
    loadOverview();
  };

  const safeCleanupList = useMemo(() => {
    if (!scanResult) return [];
    if (scanResult.safeCleanupItems && scanResult.safeCleanupItems.length > 0) {
      return scanResult.safeCleanupItems;
    }
    return deriveSafeCleanupFallback(scanResult);
  }, [scanResult]);

  const safeCleanupTotalBytes = useMemo(
    () => safeCleanupList.reduce((sum, item) => sum + item.node.size, 0),
    [safeCleanupList]
  );

  const handleBatchDelete = async (selectedItems: SafeCleanupItem[], modeOverride: DeleteMode) => {
    // Close confirmation modal immediately so deletion runs non-blocking in ActiveTasksPanel
    setShowBatchDeleteModal(false);
    setBatchResult(null);
    setBatchRunning(true);
    setBatchStartedAt(Date.now());
    setBatchActiveMode(modeOverride);
    setBatchProgress({
      current: 0,
      total: selectedItems.length,
      filesDeleted: 0,
      currentPath: selectedItems[0]?.node.path || '',
      freedBytes: 0,
    });
    const res = await window.diskLens.deleteSafeBatch(
      selectedItems.map((i) => ({ path: i.node.path, size: i.node.size })),
      modeOverride
    );
    setBatchRunning(false);
    setBatchStartedAt(null);
    setBatchResult({
      deletedCount: res.deletedPaths.length,
      freedBytes: res.freedBytes,
      remainingBytes: res.remainingBytes,
      filesDeleted: res.filesDeleted,
      failedCount: res.failed.length,
      cancelled: res.cancelled,
    });

    if (scanResult && res.deletedPaths.length > 0) {
      let updatedRoot = scanResult.root;
      const deletedSet = new Set(res.deletedPaths.map((p) => p.toLowerCase()));
      for (const dp of res.deletedPaths) {
        updatedRoot = removeNodeFromTree(updatedRoot, dp);
      }
      setScanResult({
        ...scanResult,
        root: updatedRoot,
        totalBytes: updatedRoot.size,
        totalFiles: updatedRoot.fileCount,
        totalFolders: updatedRoot.folderCount,
        largestFiles: scanResult.largestFiles.filter((f) => !deletedSet.has(f.path.toLowerCase())),
        largestFolders: scanResult.largestFolders.filter((f) => !deletedSet.has(f.path.toLowerCase())),
        safeCleanupItems: scanResult.safeCleanupItems?.filter(
          (s) => !deletedSet.has(s.node.path.toLowerCase())
        ),
      });
    }
    loadOverview();
  };

  const isDiskLensTool =
    activeView === 'storage' || activeView === 'history' || activeView === 'settings';
  const showDrawer = activeView === 'storage' && Boolean(impactReport || impactLoading);
  const activeScanIsGoogle = Boolean(activeScanTarget?.startsWith('gdrive://'));
  const updateBadgeCount =
    appSettings.autoUpdate && updateInfo?.available && !updateInfo.ignored ? 1 : 0;

  return (
    <>
      <div className="titlebar-strip">
        <LayoutGrid size={14} color="#60a5fa" />
        <span>Toolbox — Personal Utility Suite</span>
        <span style={{ fontSize: 11, color: '#64748b', fontWeight: 500 }}>
          {activeView === 'storage'
            ? `· DiskLens${isAdmin ? ' (Administrator MFT)' : ''}`
            : activeView === 'history'
              ? '· DiskLens · Delete History'
              : activeView === 'vault'
                ? '· Password Vault'
                : activeView === 'git'
                  ? '· Git Accounts'
                  : '· DiskLens · Settings & Environment'}
        </span>
      </div>
      <div
        className={`app-shell ${
          !isDiskLensTool ? 'no-sidebar' : showDrawer ? '' : 'no-drawer'
        }`}
      >
      {/* Left Toolbox Tool Rail */}
      <nav className="tool-rail" aria-label="Toolbox Tools">
        <button
          type="button"
          className={`rail-btn ${isDiskLensTool ? 'active' : ''}`}
          onClick={() => setActiveView('storage')}
          title="DiskLens — Storage & Cleanup"
        >
          <HardDrive size={18} />
          <span>DiskLens</span>
        </button>
        <button
          type="button"
          className={`rail-btn ${activeView === 'vault' ? 'active' : ''}`}
          onClick={() => setActiveView('vault')}
          title="Password Vault & Health"
        >
          <KeyRound size={18} />
          <span>Vault</span>
        </button>
        <button
          type="button"
          className={`rail-btn ${activeView === 'git' ? 'active' : ''}`}
          onClick={() => setActiveView('git')}
          title="Git Accounts & SSH Switcher"
        >
          <GitBranch size={18} />
          <span>Git</span>
        </button>
        <button
          type="button"
          className={`rail-btn ${activeView === 'settings' ? 'active' : ''}`}
          style={{ marginTop: 'auto', position: 'relative' }}
          onClick={() => setActiveView('settings')}
          title="Toolbox Settings & Updates"
        >
          <Settings size={18} />
          <span>Settings</span>
          {updateBadgeCount > 0 && (
            <span
              style={{
                position: 'absolute',
                top: 4,
                right: 6,
                minWidth: 16,
                height: 16,
                padding: '0 4px',
                borderRadius: 999,
                background: '#ef4444',
                color: '#fff',
                fontSize: 10,
                fontWeight: 700,
                lineHeight: '16px',
                textAlign: 'center',
              }}
            >
              {updateBadgeCount}
            </span>
          )}
        </button>
      </nav>

      {/* DiskLens Drives Sidebar (only shown inside DiskLens tool) */}
      {isDiskLensTool && (
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">
            <PieChart size={18} />
          </div>
          <div style={{ flex: 1 }}>
            <h1>DiskLens</h1>
            <p>
              {navigator.platform.toLowerCase().includes('win')
                ? isAdmin
                  ? 'Admin Mode (MFT Ready)'
                  : 'Standard User Mode'
                : 'macOS Storage Mode'}
            </p>
          </div>
        </div>

        {!isAdmin && navigator.platform.toLowerCase().includes('win') && (
          <button
            type="button"
            className="btn-secondary"
            style={{
              borderColor: 'rgba(245, 158, 11, 0.5)',
              color: '#fbbf24',
              justifyContent: 'center',
            }}
            onClick={() => window.diskLens.relaunchAsAdmin()}
            title="Elevate to Administrator for 10x faster NTFS MFT scans and exact system capacity"
          >
            <ShieldAlert size={14} />
            Relaunch as Admin (MFT)
          </button>
        )}

        <button type="button" className="btn-primary" onClick={handlePickFolder}>
          <FolderSearch size={16} />
          Browse Any Folder...
        </button>

        <div>
          <div className="section-label">Drives</div>
          {drives.map((d) => {
            const barColor =
              d.usedPercent > 88 ? '#ef4444' : d.usedPercent > 70 ? '#f59e0b' : '#3b82f6';
            const isActive = selectedTargetPath?.toLowerCase() === d.letter.toLowerCase();
            return (
              <button
                key={d.letter}
                type="button"
                className={`drive-card ${isActive ? 'active' : ''}`}
                onClick={() => selectTarget(d.letter)}
              >
                <div className="drive-top">
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <HardDrive size={14} color="#60a5fa" />
                    {d.letter} ({d.label})
                  </span>
                  <span style={{ fontSize: 11, color: '#94a3b8' }}>{d.usedPercent}%</span>
                </div>
                <div className="drive-bar-track">
                  <div
                    className="drive-bar-fill"
                    style={{ width: `${d.usedPercent}%`, background: barColor }}
                  />
                </div>
                <div className="drive-meta">
                  <span>{formatBytes(d.usedBytes)} used</span>
                  <span>{formatBytes(d.freeBytes)} free</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Google Drive */}
        <div>
          <div
            className="section-label"
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
          >
            <span>Google Drive</span>
            <button
              type="button"
              className="btn-secondary"
              style={{ padding: '2px 7px', fontSize: 10.5 }}
              onClick={() => setShowConnectGoogleModal(true)}
              title="Connect a Google / Gmail account via OAuth"
            >
              <Plus size={11} />
              Add Google
            </button>
          </div>

          {googleAccounts.map((acc) => {
            const target = `gdrive://${acc.id}`;
            const isActive = selectedTargetPath === target;
            return (
              <div key={acc.id} className="cloud-row">
                <button
                  type="button"
                  className={`quick-btn ${isActive ? 'active' : ''}`}
                  onClick={() => selectTarget(target)}
                  title={`Google Drive: ${acc.email}`}
                  style={{ flex: 1, minWidth: 0 }}
                >
                  <Cloud size={14} color="#34d399" style={{ flexShrink: 0 }} />
                  <div style={{ minWidth: 0, textAlign: 'left' }}>
                    <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {acc.email}
                    </div>
                    {acc.quotaUsageBytes !== undefined && acc.quotaLimitBytes !== undefined && (
                      <div style={{ fontSize: 10, color: '#64748b' }}>
                        {formatBytes(acc.quotaUsageBytes)} / {formatBytes(acc.quotaLimitBytes)}
                      </div>
                    )}
                  </div>
                </button>
                <button
                  type="button"
                  className="cloud-remove-btn"
                  onClick={() => setConfirmDisconnectGoogle(acc)}
                  title="Disconnect Google account"
                >
                  <X size={12} />
                </button>
              </div>
            );
          })}

          {googleAccounts.length === 0 && (
            <div style={{ fontSize: 11.5, color: '#64748b', padding: '4px 2px' }}>
              Click <strong>+ Add Google</strong> to sign in with Gmail and attach your Google Drive.
            </div>
          )}
        </div>

        <div>
          <div className="section-label">Quick Locations</div>
          {quickTargets.map((t) => {
            const isActive = selectedTargetPath?.toLowerCase() === t.path.toLowerCase();
            return (
              <button
                key={t.id}
                type="button"
                className={`quick-btn ${isActive ? 'active' : ''}`}
                onClick={() => selectTarget(t.path)}
                title={t.path}
              >
                {t.kind === 'home' ? (
                  <Home size={14} />
                ) : t.kind === 'desktop' ? (
                  <Monitor size={14} />
                ) : (
                  <Folder size={14} />
                )}
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {t.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Delete History & Settings pinned at bottom of DiskLens sidebar */}
        <div style={{ marginTop: 'auto', paddingTop: 10, borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <button
            type="button"
            className={`quick-btn ${activeView === 'history' ? 'active' : ''}`}
            style={{ width: '100%', justifyContent: 'space-between' }}
            onClick={() => setActiveView((v) => (v === 'history' ? 'storage' : 'history'))}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <History size={14} color="#60a5fa" />
              <span>Delete History</span>
            </span>
            <span style={{ fontSize: 10.5, color: '#64748b' }}>Audit</span>
          </button>
          <button
            type="button"
            className={`quick-btn ${activeView === 'settings' ? 'active' : ''}`}
            style={{ width: '100%', justifyContent: 'space-between' }}
            onClick={() => setActiveView((v) => (v === 'settings' ? 'storage' : 'settings'))}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Settings size={14} color="#94a3b8" />
              <span>Settings</span>
              {updateBadgeCount > 0 && (
                <span
                  style={{
                    minWidth: 16,
                    height: 16,
                    padding: '0 5px',
                    borderRadius: 999,
                    background: '#ef4444',
                    color: '#fff',
                    fontSize: 10,
                    fontWeight: 700,
                    lineHeight: '16px',
                    textAlign: 'center',
                  }}
                >
                  {updateBadgeCount}
                </span>
              )}
            </span>
            <span style={{ fontSize: 10.5, color: '#64748b' }}>
              {appSettings.deleteMode === 'recycle' ? 'Recycle Bin' : 'Permanent'}
            </span>
          </button>
        </div>
      </aside>
      )}

      {/* Main Content */}
      <main className="main-area">
        {/* Unified Non-Blocking Active Scan & Delete Panel (Minimize / Maximize) */}
        <ActiveTasksPanel
          activeScanTarget={activeScanTarget}
          scanProgress={scanProgress}
          scanStartedAt={scanStartedAt}
          scanIsGoogle={activeScanIsGoogle}
          onPauseScan={handlePauseActiveScan}
          onStopScan={handleStopActiveScan}
          deleteRunning={batchRunning}
          deleteMode={batchActiveMode}
          deleteStartedAt={batchStartedAt}
          deleteProgress={batchProgress}
          deleteResult={batchResult}
          onCancelDelete={() => window.diskLens.cancelDelete()}
          onDismissDeleteResult={() => setBatchResult(null)}
        />

        {activeView === 'history' ? (
          <HistoryDashboard onBackToExplorer={() => setActiveView('storage')} />
        ) : activeView === 'vault' ? (
          <VaultDashboard />
        ) : activeView === 'git' ? (
          <GitAccountsDashboard />
        ) : activeView === 'settings' ? (
          <SettingsDashboard
            settings={appSettings}
            updateInfo={updateInfo}
            onSave={async (next) => {
              const saved = await window.diskLens.saveSettings(next);
              setAppSettings(saved);
            }}
          />
        ) : (
        <>
        <header className="topbar">
          <div className="breadcrumbs">
            {breadcrumbs.length > 0 ? (
              breadcrumbs.map((c, idx) => (
                <React.Fragment key={c.path}>
                  {idx > 0 && <ChevronRight size={14} color="#64748b" />}
                  <button
                    type="button"
                    className={`crumb-btn ${idx === breadcrumbs.length - 1 ? 'current' : ''}`}
                    onClick={() => navigateToFolder(c.path)}
                    title={c.path}
                  >
                    {c.name}
                  </button>
                </React.Fragment>
              ))
            ) : selectedTargetPath ? (
              <span className="mono" style={{ color: '#e2e8f0', fontSize: 12.5 }}>
                {selectedTargetPath}
              </span>
            ) : (
              <span style={{ color: '#94a3b8', fontSize: 12.5 }}>
                Select a drive, cloud drive, or quick location on the left
              </span>
            )}
          </div>

          {selectedTargetPath && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {scanResult && (
                <span
                  className={`scan-status-pill ${
                    scanResult.status === 'paused'
                      ? ''
                      : scanResult.isCached
                        ? ''
                        : 'fresh'
                  }`}
                  title={
                    scanResult.scannedAt
                      ? `Scanned at ${new Date(scanResult.scannedAt).toLocaleString()}`
                      : undefined
                  }
                >
                  {scanResult.status === 'paused' ? (
                    <>
                      <Pause size={13} />
                      Last Scan Paused ({formatRelativeTime(scanResult.scannedAt)})
                    </>
                  ) : scanResult.isCached ? (
                    <>
                      <History size={13} />
                      Previous Scan: {formatRelativeTime(scanResult.scannedAt)}
                    </>
                  ) : (
                    <>
                      <Clock size={13} />
                      Fresh Scan ({(scanResult.durationMs / 1000).toFixed(2)}s)
                    </>
                  )}
                </span>
              )}

              {scanResult?.status === 'paused' && scanResult.pauseStatePath && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() =>
                    requestStartScan(selectedTargetPath, scanResult.pauseStatePath)
                  }
                >
                  <Play size={13} />
                  Resume Last Scan
                </button>
              )}

              <button
                type="button"
                className="btn-primary"
                style={{ padding: '6px 11px', fontSize: 12 }}
                onClick={() => requestStartScan(selectedTargetPath)}
              >
                <RefreshCw size={13} />
                {scanResult ? 'Fresh Scan' : 'Start Scan'}
              </button>
            </div>
          )}
        </header>

        <div className="main-scroll">
          {scanError && (
            <div
              className="card-box"
              style={{ borderColor: 'rgba(239, 68, 68, 0.5)', color: '#fca5a5' }}
            >
              Scan error: {scanError}
            </div>
          )}

          {!scanResult ? (
            <div className="empty-state">
              <div
                style={{
                  width: 60,
                  height: 60,
                  borderRadius: 16,
                  background: 'rgba(59, 130, 246, 0.14)',
                  color: '#60a5fa',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: 14,
                }}
              >
                <ShieldCheck size={30} />
              </div>
              <h2 style={{ margin: '0 0 8px', color: '#f1f5f9', fontSize: 18 }}>
                {selectedTargetPath
                  ? 'No Previous Scan Found'
                  : 'Select a Location to View or Scan'}
              </h2>
              <p style={{ maxWidth: 460, lineHeight: 1.55, margin: '0 0 18px' }}>
                {selectedTargetPath ? (
                  <>
                    There is no saved scan yet for <span className="mono">{selectedTargetPath}</span>.
                    Click below to start scanning this location.
                  </>
                ) : (
                  <>
                    Pick a local drive, Google Drive account, or quick location from the sidebar to
                    view its previous scan or start a new one.
                  </>
                )}
              </p>
              {selectedTargetPath ? (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => requestStartScan(selectedTargetPath)}
                >
                  <Play size={15} />
                  Start Scan
                </button>
              ) : (
                <button type="button" className="btn-primary" onClick={handlePickFolder}>
                  <FolderSearch size={16} />
                  Choose Folder to Scan
                </button>
              )}
            </div>
          ) : currentFolderNode ? (
            <>
              {/* Stats */}
              <div className="stats-grid">
                <div className="stat-card">
                  <div className="stat-title">Current Folder Size</div>
                  <div className="stat-value">{formatBytes(currentFolderNode.size)}</div>
                  <div className="stat-sub">
                    Root scan: {formatBytes(scanResult.totalBytes)}
                  </div>
                </div>
                <div className="stat-card">
                  <div className="stat-title">Files</div>
                  <div className="stat-value">{currentFolderNode.fileCount.toLocaleString()}</div>
                  <div className="stat-sub">
                    {currentFolderNode.folderCount.toLocaleString()} subfolders
                  </div>
                </div>
                <div className="stat-card">
                  <div className="stat-title">Scan Time & Mode</div>
                  <div className="stat-value">{(scanResult.durationMs / 1000).toFixed(2)}s</div>
                  <div className="stat-sub">
                    {scanResult.timing
                      ? `${scanResult.timing.mode === 'ntfs_mft' ? 'NTFS MFT' : scanResult.timing.mode === 'google_drive' ? 'Google API' : 'Win32'} · ${scanResult.timing.filesPerSec.toLocaleString()} files/s · Enum ${(scanResult.timing.enumMs / 1000).toFixed(2)}s`
                      : scanResult.skippedCount > 0
                        ? `${scanResult.skippedCount} restricted skipped`
                        : 'Completed'}
                  </div>
                </div>
                <div className="stat-card">
                  <div className="stat-title">Top Category</div>
                  <div className="stat-value" style={{ fontSize: 17 }}>
                    {scanResult.categories[0]
                      ? CATEGORY_COLORS[scanResult.categories[0].category].label
                      : '—'}
                  </div>
                  <div className="stat-sub">
                    {scanResult.categories[0]
                      ? `${formatBytes(scanResult.categories[0].size)} (${scanResult.categories[0].percentage}%)`
                      : ''}
                  </div>
                </div>
              </div>

              {/* Safe Cleanup Highlight */}
              {safeCleanupList.length > 0 && (
                <div
                  className="card-box"
                  style={{
                    borderColor: 'rgba(16, 185, 129, 0.4)',
                    background: 'rgba(16, 185, 129, 0.08)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    padding: '11px 14px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <ShieldCheck size={20} color="#34d399" />
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 13, color: '#34d399' }}>
                        Safe to Delete Found: {formatBytes(safeCleanupTotalBytes)} across{' '}
                        {safeCleanupList.length} item(s)
                      </div>
                      <div style={{ fontSize: 11.5, color: '#94a3b8' }}>
                        Recycle Bin, temp files, browser/app caches, crash dumps, and rebuildable dev folders that won&apos;t break your OS.
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ borderColor: 'rgba(16, 185, 129, 0.5)', color: '#34d399' }}
                      onClick={() => setActiveTab('safe_cleanup')}
                    >
                      Review Safe Items
                    </button>
                    <button
                      type="button"
                      className="btn-danger"
                      style={{ padding: '7px 12px', fontSize: 12 }}
                      onClick={() => {
                        setBatchResult(null);
                        setBatchProgress(null);
                        setShowBatchDeleteModal(true);
                      }}
                    >
                      <Trash2 size={13} />
                      Delete All Safe
                    </button>
                  </div>
                </div>
              )}

              {/* Storage Breakdown & Visual Space Map inline with Circle Charts */}
              <div className="visuals-grid">
                <div className="card-box">
                  <div className="card-header">
                    <div className="card-title">
                      <PieChart size={15} color="#60a5fa" />
                      Storage by File Type
                    </div>
                  </div>
                  <CircleChart
                    totalBytes={scanResult.totalBytes}
                    centerLabel="Total Scanned"
                    segments={scanResult.categories.map((c) => ({
                      id: c.category,
                      label: CATEGORY_COLORS[c.category].label,
                      size: c.size,
                      color: CATEGORY_COLORS[c.category].color,
                      meta: `${CATEGORY_COLORS[c.category].label}: ${c.count.toLocaleString()} files`,
                    }))}
                  />
                </div>

                <div className="card-box">
                  <div className="card-header">
                    <div className="card-title">
                      <LayoutGrid size={15} color="#a78bfa" />
                      Visual Space Map — {currentFolderNode.name}
                    </div>
                  </div>
                  <CircleChart
                    totalBytes={currentFolderNode.size}
                    centerLabel="Folder Size"
                    emptyText="No sized items inside this folder."
                    hintText="Click any folder slice to open its subfolders & files"
                    segments={(currentFolderNode.children ?? []).map((child, idx) => {
                      const palette = [
                        '#2563eb',
                        '#4f46e5',
                        '#0891b2',
                        '#0d9488',
                        '#7c3aed',
                        '#db2777',
                        '#ea580c',
                        '#ca8a04',
                      ];
                      return {
                        id: child.path,
                        label: child.name,
                        size: child.size,
                        isDirectory: child.isDirectory,
                        color: child.isDirectory
                          ? palette[idx % palette.length]
                          : CATEGORY_COLORS[child.category]?.color ?? '#64748b',
                        meta: child.isDirectory
                          ? `${child.path} · ${child.fileCount.toLocaleString()} files (click to open)`
                          : child.path,
                        onClick: () => {
                          if (child.isDirectory) {
                            navigateToFolder(child.path);
                          } else {
                            setSelectedItemPath(child.path);
                          }
                        },
                      };
                    })}
                  />
                </div>
              </div>

              {/* Explorer & Space Hogs */}
              <div className="card-box">
                <div className="card-header">
                  <div className="tabs">
                    <button
                      type="button"
                      className={`tab-btn ${activeTab === 'explorer' ? 'active' : ''}`}
                      onClick={() => setActiveTab('explorer')}
                    >
                      Folder Contents ({currentFolderNode.children?.length ?? 0})
                    </button>
                    <button
                      type="button"
                      className={`tab-btn ${activeTab === 'safe_cleanup' ? 'active' : ''}`}
                      style={
                        activeTab === 'safe_cleanup'
                          ? { borderColor: 'rgba(16,185,129,0.5)', color: '#34d399' }
                          : { color: '#34d399' }
                      }
                      onClick={() => setActiveTab('safe_cleanup')}
                    >
                      Safe to Delete ({safeCleanupList.length} · {formatBytes(safeCleanupTotalBytes)})
                    </button>
                    <button
                      type="button"
                      className={`tab-btn ${activeTab === 'largest_files' ? 'active' : ''}`}
                      onClick={() => setActiveTab('largest_files')}
                    >
                      Largest Files ({scanResult.largestFiles.length})
                    </button>
                    <button
                      type="button"
                      className={`tab-btn ${activeTab === 'largest_folders' ? 'active' : ''}`}
                      onClick={() => setActiveTab('largest_folders')}
                    >
                      Largest Folders ({scanResult.largestFolders.length})
                    </button>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {activeTab === 'safe_cleanup' && safeCleanupList.length > 0 && (
                      <button
                        type="button"
                        className="btn-danger"
                        style={{ padding: '6px 12px', fontSize: 12 }}
                        onClick={() => {
                          setBatchResult(null);
                          setBatchProgress(null);
                          setShowBatchDeleteModal(true);
                        }}
                      >
                        <Trash2 size={13} />
                        Delete All Safe Items
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: '5px 8px', opacity: canGoBack ? 1 : 0.4 }}
                      disabled={!canGoBack}
                      onClick={goBackFolder}
                      title="Back to previous folder"
                    >
                      <ArrowLeft size={14} />
                      Back
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: '5px 8px', opacity: canGoForward ? 1 : 0.4 }}
                      disabled={!canGoForward}
                      onClick={goForwardFolder}
                      title="Forward to next folder"
                    >
                      Forward
                      <ArrowRight size={14} />
                    </button>
                  </div>
                </div>

                {activeTab === 'safe_cleanup' ? (
                  safeCleanupList.length === 0 ? (
                    <div style={{ padding: '24px 10px', color: '#94a3b8', textAlign: 'center' }}>
                      No large safe-to-delete caches or temp folders (&ge; 1 MB) were detected in this scan.
                    </div>
                  ) : (
                    <table className="explorer-table">
                      <thead>
                        <tr>
                          <th>Safe Item</th>
                          <th>Type &amp; Reason</th>
                          <th>Size</th>
                          <th>Safety</th>
                          <th style={{ textAlign: 'right' }}>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {safeCleanupList.map((sc) => {
                          const item = sc.node;
                          const isSelected = selectedItemPath === item.path;
                          return (
                            <tr
                              key={item.path}
                              className={`explorer-row ${isSelected ? 'selected' : ''}`}
                              onClick={() => {
                                if (item.isDirectory) {
                                  navigateToFolder(item.path);
                                } else {
                                  setSelectedItemPath(item.path);
                                }
                              }}
                            >
                              <td>
                                <div className="name-cell">
                                  {item.isDirectory ? (
                                    <Folder size={15} color="#34d399" style={{ flexShrink: 0 }} />
                                  ) : (
                                    <File size={15} color="#34d399" style={{ flexShrink: 0 }} />
                                  )}
                                  <div style={{ minWidth: 0 }}>
                                    <div className="name-text" title={item.path}>
                                      {item.name}
                                    </div>
                                    <div
                                      className="mono"
                                      style={{
                                        fontSize: 10.5,
                                        color: '#64748b',
                                        overflow: 'hidden',
                                        textOverflow: 'ellipsis',
                                        whiteSpace: 'nowrap',
                                      }}
                                    >
                                      {item.path}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td>
                                <div style={{ fontWeight: 600, fontSize: 12 }}>{sc.categoryLabel}</div>
                                <div style={{ fontSize: 11, color: '#94a3b8' }}>{sc.reason}</div>
                              </td>
                              <td style={{ fontWeight: 700, color: '#34d399' }}>
                                {formatBytes(item.size)}
                              </td>
                              <td>
                                <span
                                  className="risk-badge"
                                  style={{
                                    background:
                                      appSettings.deleteMode === 'recycle' &&
                                      (sc.categoryLabel === 'Recycle Bin' ||
                                        item.path.toLowerCase().includes('$recycle.bin'))
                                        ? 'rgba(100,116,139,0.18)'
                                        : sc.confidence === 'SAFE'
                                          ? 'rgba(16,185,129,0.14)'
                                          : 'rgba(59,130,246,0.14)',
                                    borderColor:
                                      appSettings.deleteMode === 'recycle' &&
                                      (sc.categoryLabel === 'Recycle Bin' ||
                                        item.path.toLowerCase().includes('$recycle.bin'))
                                        ? 'rgba(100,116,139,0.45)'
                                        : sc.confidence === 'SAFE'
                                          ? 'rgba(16,185,129,0.45)'
                                          : 'rgba(59,130,246,0.45)',
                                    color:
                                      appSettings.deleteMode === 'recycle' &&
                                      (sc.categoryLabel === 'Recycle Bin' ||
                                        item.path.toLowerCase().includes('$recycle.bin'))
                                        ? '#94a3b8'
                                        : sc.confidence === 'SAFE'
                                          ? '#34d399'
                                          : '#60a5fa',
                                  }}
                                >
                                  {appSettings.deleteMode === 'recycle' &&
                                  (sc.categoryLabel === 'Recycle Bin' ||
                                    item.path.toLowerCase().includes('$recycle.bin'))
                                    ? 'ALREADY IN RECYCLE BIN'
                                    : sc.confidence === 'SAFE'
                                      ? 'SAFE'
                                      : 'REBUILDABLE'}
                                </span>
                              </td>
                              <td style={{ textAlign: 'right' }}>
                                <button
                                  type="button"
                                  className="btn-secondary"
                                  style={{ padding: '4px 8px', fontSize: 11, color: '#fca5a5' }}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    inspectItem(item.path);
                                  }}
                                >
                                  <Trash2 size={12} />
                                  Verify &amp; Delete
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )
                ) : (
                <table className="explorer-table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Size</th>
                      <th>Share</th>
                      <th>Items</th>
                      <th>Modified</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(activeTab === 'explorer'
                      ? currentFolderNode.children ?? []
                      : activeTab === 'largest_files'
                        ? scanResult.largestFiles
                        : scanResult.largestFolders
                    )
                      .slice(0, 100)
                      .map((item) => {
                        const baseTotal =
                          activeTab === 'explorer' ? currentFolderNode.size : scanResult.totalBytes;
                        const pct = baseTotal > 0 ? (item.size / baseTotal) * 100 : 0;
                        const isSelected = selectedItemPath === item.path;
                        return (
                          <tr
                            key={item.path}
                            className={`explorer-row ${isSelected ? 'selected' : ''}`}
                            onClick={() => {
                              if (item.isDirectory) {
                                navigateToFolder(item.path);
                              } else {
                                setSelectedItemPath(item.path);
                              }
                            }}
                          >
                            <td>
                              <div className="name-cell">
                                {item.isDirectory ? (
                                  <Folder size={15} color="#60a5fa" style={{ flexShrink: 0 }} />
                                ) : (
                                  <File
                                    size={15}
                                    color={CATEGORY_COLORS[item.category]?.color ?? '#94a3b8'}
                                    style={{ flexShrink: 0 }}
                                  />
                                )}
                                <div style={{ minWidth: 0 }}>
                                  <div className="name-text" title={item.path}>
                                    {item.name}
                                  </div>
                                  {activeTab !== 'explorer' && (
                                    <div
                                      className="mono"
                                      style={{
                                        fontSize: 10.5,
                                        color: '#64748b',
                                        overflow: 'hidden',
                                        textOverflow: 'ellipsis',
                                        whiteSpace: 'nowrap',
                                      }}
                                    >
                                      {item.path}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td style={{ fontWeight: 600 }}>{formatBytes(item.size)}</td>
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <div className="size-bar-wrap">
                                  <div
                                    className="size-bar-fill"
                                    style={{ width: `${Math.min(100, pct)}%` }}
                                  />
                                </div>
                                <span style={{ fontSize: 11.5, color: '#94a3b8', width: 42 }}>
                                  {pct.toFixed(1)}%
                                </span>
                              </div>
                            </td>
                            <td style={{ color: '#94a3b8' }}>
                              {item.isDirectory
                                ? `${item.fileCount.toLocaleString()} files`
                                : item.extension || 'file'}
                            </td>
                            <td style={{ color: '#94a3b8' }}>{formatDate(item.modifiedAt)}</td>
                            <td style={{ textAlign: 'right' }}>
                              {item.isDirectory && activeTab === 'explorer' && (
                                <button
                                  type="button"
                                  className="btn-secondary"
                                  style={{ padding: '4px 8px', fontSize: 11, marginRight: 6 }}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    navigateToFolder(item.path);
                                  }}
                                >
                                  Open
                                </button>
                              )}
                              <button
                                type="button"
                                className="btn-secondary"
                                style={{ padding: '4px 8px', fontSize: 11, color: '#fca5a5' }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  inspectItem(item.path);
                                }}
                                title="Inspect Delete Impact"
                              >
                                <Trash2 size={12} />
                                Impact
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
                )}
              </div>
            </>
          ) : null}
        </div>
        </>
        )}
      </main>

      {/* Right Impact Drawer */}
      <ImpactDrawer
        report={impactReport}
        deleteMode={appSettings.deleteMode}
        loading={impactLoading}
        progress={impactProgress}
        onClose={() => {
          setImpactReport(null);
          setSelectedItemPath(null);
        }}
        onRefreshLocks={(p) => inspectItem(p)}
        onRequestDelete={(rep) => {
          setDeleteError(null);
          setConfirmDeleteReport(rep);
        }}
        onShowInFolder={(p) => window.diskLens.showInFolder(p)}
      />

      {confirmDeleteReport && (
        <DeleteConfirmModal
          report={confirmDeleteReport}
          deleteMode={appSettings.deleteMode}
          deleting={deleting}
          error={deleteError}
          onCancel={() => {
            if (!deleting) setConfirmDeleteReport(null);
          }}
          onConfirm={handleConfirmDelete}
        />
      )}

      {showConnectGoogleModal && (
        <ConnectGoogleModal
          onClose={() => setShowConnectGoogleModal(false)}
          onConnected={async () => {
            await loadOverview();
          }}
        />
      )}
      {confirmDisconnectGoogle && (
        <div className="modal-backdrop">
          <div className="modal-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                <Cloud size={18} color="#f87171" />
                <h2 style={{ margin: 0, fontSize: 16 }}>Disconnect Google Drive</h2>
              </div>
              <button
                type="button"
                className="btn-secondary"
                style={{ padding: '5px 7px' }}
                onClick={() => setConfirmDisconnectGoogle(null)}
              >
                <X size={15} />
              </button>
            </div>
            <p style={{ fontSize: 13, color: '#cbd5e1', lineHeight: 1.5, marginTop: 12 }}>
              Are you sure you want to disconnect{' '}
              <strong className="mono">{confirmDisconnectGoogle.email}</strong> from DiskLens?
            </p>
            <p style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>
              Your Google Drive files will not be modified. You can reconnect this account anytime.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setConfirmDisconnectGoogle(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-danger"
                onClick={() => handleDisconnectGoogle(confirmDisconnectGoogle.id)}
              >
                Disconnect
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingScanConflict && activeScanTarget && (
        <ScanConflictModal
          runningTarget={activeScanTarget}
          newTarget={pendingScanConflict.targetPath}
          canPause={!activeScanIsGoogle}
          onPauseAndStart={handleConflictPauseAndStart}
          onStopAndStart={handleConflictStopAndStart}
          onCancel={() => setPendingScanConflict(null)}
        />
      )}
      {showBatchDeleteModal && (
        <BatchDeleteModal
          items={safeCleanupList}
          deleteMode={appSettings.deleteMode}
          running={batchRunning}
          progress={batchProgress}
          result={batchResult}
          onCancel={() => {
            if (!batchRunning) setShowBatchDeleteModal(false);
          }}
          onCancelRunning={() => {
            window.diskLens.cancelDelete();
          }}
          onConfirm={handleBatchDelete}
        />
      )}
      </div>
    </>
  );
}

export default App;
