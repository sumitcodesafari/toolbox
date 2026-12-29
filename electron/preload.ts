import { contextBridge, ipcRenderer } from 'electron';
import {
  AppSettings,
  CloudDrive,
  CloudProvider,
  DeleteImpactReport,
  DeleteMode,
  DeleteResult,
  DeleteTransaction,
  DiskNode,
  DriveInfo,
  EnvironmentStatus,
  GitAccount,
  GitAccountsSnapshot,
  GitConnectionTestResult,
  GitProvider,
  GitRepoInspection,
  GoogleAccount,
  GoogleOAuthConfig,
  ImpactProgress,
  QuickTarget,
  ScanProgress,
  ScanResult,
  UpdateInfo,
  VaultCategory,
  VaultEntry,
  VaultSnapshot,
} from './types';

export interface ActiveScanProgress extends ScanProgress {
  targetPath: string;
}

export interface DiskLensAPI {
  getHistory: () => Promise<DeleteTransaction[]>;
  clearHistory: () => Promise<boolean>;
  getSettings: () => Promise<AppSettings>;
  saveSettings: (next: AppSettings) => Promise<AppSettings>;
  getUpdateStatus: () => Promise<UpdateInfo | null>;
  checkForUpdates: () => Promise<UpdateInfo | null>;
  downloadAndInstallUpdate: () => Promise<UpdateInfo | null>;
  ignoreUpdate: () => Promise<UpdateInfo | null>;
  onUpdateStatus: (callback: (info: UpdateInfo) => void) => () => void;
  getEnvironmentStatus: () => Promise<EnvironmentStatus>;
  getVaultSnapshot: () => Promise<VaultSnapshot>;
  upsertVaultEntry: (input: {
    id?: string;
    serviceName: string;
    domain: string;
    url?: string;
    username: string;
    password: string;
    category?: VaultCategory;
    notes?: string;
    passwordUpdatedAt?: number;
  }) => Promise<VaultEntry>;
  deleteVaultEntry: (id: string) => Promise<boolean>;
  clearVaultAttempts: () => Promise<boolean>;
  getVaultExtensionDir: () => Promise<string>;
  onVaultChanged: (callback: () => void) => () => void;
  getGitSnapshot: () => Promise<GitAccountsSnapshot>;
  upsertGitAccount: (input: {
    id?: string;
    label: string;
    provider: GitProvider;
    host: string;
    username: string;
    commitName: string;
    commitEmail: string;
    sshKeyPath: string;
  }) => Promise<GitAccount>;
  setGitAccountEnabled: (id: string, enabled: boolean) => Promise<GitAccountsSnapshot>;
  deleteGitAccount: (id: string) => Promise<GitAccountsSnapshot>;
  generateGitSshKey: (input: { label: string; email: string }) => Promise<{ sshKeyPath: string; publicKey: string }>;
  readGitPublicKey: (sshKeyPath: string) => Promise<string>;
  listExistingGitKeys: () => Promise<string[]>;
  pickGitSshKey: () => Promise<string | null>;
  testGitConnection: (id: string) => Promise<GitConnectionTestResult>;
  inspectGitRepo: (repoPath: string) => Promise<GitRepoInspection>;
  convertGitRemoteToSsh: (repoPath: string, remoteName: string, sshUrl: string) => Promise<GitRepoInspection>;
  loginGitWithBrowser: (input: {
    provider: GitProvider;
    host?: string;
    label?: string;
  }) => Promise<{ cancelled?: boolean; account?: GitAccount; publicKey?: string; keyUploaded?: boolean }>;
  openExternal: (url: string) => Promise<boolean>;
  isAdmin: () => Promise<boolean>;
  relaunchAsAdmin: () => Promise<boolean>;
  getOverview: () => Promise<{
    drives: DriveInfo[];
    quickTargets: QuickTarget[];
    cloudDrives: CloudDrive[];
    googleAccounts: GoogleAccount[];
  }>;
  getGoogleConfig: () => Promise<GoogleOAuthConfig | null>;
  setGoogleConfig: (cfg: GoogleOAuthConfig) => Promise<boolean>;
  connectGoogleAccount: () => Promise<GoogleAccount>;
  disconnectGoogleAccount: (accountId: string) => Promise<boolean>;
  addCloudDrive: (input: {
    provider: CloudProvider;
    label: string;
    path: string;
  }) => Promise<CloudDrive>;
  removeCloudDrive: (id: string) => Promise<boolean>;
  pickFolder: () => Promise<string | null>;
  getCachedScan: (targetPath: string) => Promise<ScanResult | null>;
  setViewRoot: (root: DiskNode | null) => Promise<boolean>;
  startScan: (
    targetPath: string,
    resumeStatePath?: string
  ) => Promise<{ ok: boolean; result?: ScanResult; aborted?: boolean; error?: string }>;
  pauseScan: () => Promise<boolean>;
  cancelScan: () => Promise<boolean>;
  onScanProgress: (callback: (progress: ActiveScanProgress) => void) => () => void;
  analyzeImpact: (targetPath: string) => Promise<DeleteImpactReport>;
  onImpactProgress: (callback: (progress: ImpactProgress) => void) => () => void;
  deletePermanent: (targetPath: string, modeOverride?: DeleteMode) => Promise<DeleteResult>;
  deleteSafeBatch: (
    items: { path: string; size: number }[],
    modeOverride?: DeleteMode
  ) => Promise<{
    deletedPaths: string[];
    freedBytes: number;
    remainingBytes: number;
    requestedBytes: number;
    filesDeleted: number;
    failed: { path: string; error: string }[];
    cancelled?: boolean;
  }>;
  cancelDelete: () => Promise<boolean>;
  onCleanupProgress: (
    callback: (p: {
      current: number;
      total: number;
      filesDeleted?: number;
      currentPath: string;
      freedBytes: number;
    }) => void
  ) => () => void;
  deleteCloud: (input: {
    accountId: string;
    fileId: string;
    permanent: boolean;
    estimatedBytes: number;
    targetPath: string;
  }) => Promise<DeleteResult>;
  showInFolder: (targetPath: string) => Promise<boolean>;
}

const api: DiskLensAPI = {
  getHistory: () => ipcRenderer.invoke('history:list'),
  clearHistory: () => ipcRenderer.invoke('history:clear'),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (next) => ipcRenderer.invoke('settings:save', next),
  getUpdateStatus: () => ipcRenderer.invoke('update:getStatus'),
  checkForUpdates: () => ipcRenderer.invoke('update:check'),
  downloadAndInstallUpdate: () => ipcRenderer.invoke('update:downloadAndInstall'),
  ignoreUpdate: () => ipcRenderer.invoke('update:ignore'),
  onUpdateStatus: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, info: UpdateInfo) => callback(info);
    ipcRenderer.on('update:status', listener);
    return () => ipcRenderer.removeListener('update:status', listener);
  },
  getEnvironmentStatus: () => ipcRenderer.invoke('env:getStatus'),
  getVaultSnapshot: () => ipcRenderer.invoke('vault:getSnapshot'),
  upsertVaultEntry: (input) => ipcRenderer.invoke('vault:upsertEntry', input),
  deleteVaultEntry: (id) => ipcRenderer.invoke('vault:deleteEntry', id),
  clearVaultAttempts: () => ipcRenderer.invoke('vault:clearAttempts'),
  getVaultExtensionDir: () => ipcRenderer.invoke('vault:getExtensionDir'),
  onVaultChanged: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('vault:changed', listener);
    return () => ipcRenderer.removeListener('vault:changed', listener);
  },
  getGitSnapshot: () => ipcRenderer.invoke('git:getSnapshot'),
  upsertGitAccount: (input) => ipcRenderer.invoke('git:upsertAccount', input),
  setGitAccountEnabled: (id, enabled) => ipcRenderer.invoke('git:setAccountEnabled', id, enabled),
  deleteGitAccount: (id) => ipcRenderer.invoke('git:deleteAccount', id),
  generateGitSshKey: (input) => ipcRenderer.invoke('git:generateKey', input),
  readGitPublicKey: (sshKeyPath) => ipcRenderer.invoke('git:readPublicKey', sshKeyPath),
  listExistingGitKeys: () => ipcRenderer.invoke('git:listExistingKeys'),
  pickGitSshKey: () => ipcRenderer.invoke('git:pickSshKey'),
  testGitConnection: (id) => ipcRenderer.invoke('git:testConnection', id),
  inspectGitRepo: (repoPath) => ipcRenderer.invoke('git:inspectRepo', repoPath),
  convertGitRemoteToSsh: (repoPath, remoteName, sshUrl) =>
    ipcRenderer.invoke('git:convertRemoteToSsh', repoPath, remoteName, sshUrl),
  loginGitWithBrowser: (input) => ipcRenderer.invoke('git:loginWithBrowser', input),
  openExternal: (url) => ipcRenderer.invoke('app:openExternal', url),
  isAdmin: () => ipcRenderer.invoke('app:isAdmin'),
  relaunchAsAdmin: () => ipcRenderer.invoke('app:relaunchAsAdmin'),
  getOverview: () => ipcRenderer.invoke('drives:overview'),
  getGoogleConfig: () => ipcRenderer.invoke('google:getConfig'),
  setGoogleConfig: (cfg) => ipcRenderer.invoke('google:setConfig', cfg),
  connectGoogleAccount: () => ipcRenderer.invoke('google:connect'),
  disconnectGoogleAccount: (accountId) => ipcRenderer.invoke('google:disconnect', accountId),
  addCloudDrive: (input) => ipcRenderer.invoke('cloud:add', input),
  removeCloudDrive: (id) => ipcRenderer.invoke('cloud:remove', id),
  pickFolder: () => ipcRenderer.invoke('dialog:pickFolder'),
  getCachedScan: (targetPath) => ipcRenderer.invoke('scan:getCached', targetPath),
  setViewRoot: (root) => ipcRenderer.invoke('scan:setViewRoot', root),
  startScan: (targetPath, resumeStatePath) =>
    ipcRenderer.invoke('scan:start', targetPath, resumeStatePath),
  pauseScan: () => ipcRenderer.invoke('scan:pause'),
  cancelScan: () => ipcRenderer.invoke('scan:cancel'),
  onScanProgress: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, progress: ActiveScanProgress) => {
      callback(progress);
    };
    ipcRenderer.on('scan:progress', listener);
    return () => {
      ipcRenderer.removeListener('scan:progress', listener);
    };
  },
  analyzeImpact: (targetPath) => ipcRenderer.invoke('impact:analyze', targetPath),
  onImpactProgress: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, progress: ImpactProgress) => {
      callback(progress);
    };
    ipcRenderer.on('impact:progress', listener);
    return () => {
      ipcRenderer.removeListener('impact:progress', listener);
    };
  },
  deletePermanent: (targetPath, modeOverride) =>
    ipcRenderer.invoke('file:deletePermanent', targetPath, modeOverride),
  deleteSafeBatch: (items, modeOverride) =>
    ipcRenderer.invoke('file:deleteSafeBatch', items, modeOverride),
  cancelDelete: () => ipcRenderer.invoke('file:cancelDelete'),
  onCleanupProgress: (callback) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      p: { current: number; total: number; filesDeleted?: number; currentPath: string; freedBytes: number }
    ) => callback(p);
    ipcRenderer.on('cleanup:progress', listener);
    return () => ipcRenderer.removeListener('cleanup:progress', listener);
  },
  deleteCloud: (input) => ipcRenderer.invoke('file:deleteCloud', input),
  showInFolder: (targetPath) => ipcRenderer.invoke('shell:showInFolder', targetPath),
};

contextBridge.exposeInMainWorld('diskLens', api);
