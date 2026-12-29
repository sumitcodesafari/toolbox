export type FileCategory =
  | 'video'
  | 'image'
  | 'audio'
  | 'document'
  | 'archive'
  | 'code'
  | 'executable'
  | 'system'
  | 'other';

export interface DiskNode {
  name: string;
  path: string;
  size: number;
  isDirectory: boolean;
  fileCount: number;
  folderCount: number;
  extension: string;
  category: FileCategory;
  modifiedAt: number;
  children?: DiskNode[];
  error?: string;
  cloudFileId?: string;
  cloudAccountId?: string;
  mimeType?: string;
  webViewLink?: string;
  shared?: boolean;
}

export interface CategorySummary {
  category: FileCategory;
  size: number;
  count: number;
  percentage: number;
}

export interface ScanProgress {
  scannedFiles: number;
  scannedFolders: number;
  scannedBytes: number;
  currentPath: string;
}

export interface ScanTiming {
  enumMs: number;
  aggregateMs: number;
  serializeMs: number;
  totalMs: number;
  filesPerSec: number;
  mode?: 'ntfs_mft' | 'win32_parallel' | 'node_fallback' | 'google_drive';
}

export interface SafeCleanupItem {
  node: DiskNode;
  categoryLabel: string;
  reason: string;
  confidence: 'SAFE' | 'REBUILDABLE';
}

export interface ScanResult {
  root: DiskNode;
  totalBytes: number;
  totalFiles: number;
  totalFolders: number;
  skippedCount: number;
  durationMs: number;
  scannedAt?: number;
  isCached?: boolean;
  status?: 'completed' | 'paused';
  pauseStatePath?: string;
  timing?: ScanTiming;
  categories: CategorySummary[];
  largestFiles: DiskNode[];
  largestFolders: DiskNode[];
  safeCleanupItems?: SafeCleanupItem[];
}

export interface GoogleAccount {
  id: string;
  email: string;
  name: string;
  picture?: string;
  quotaLimitBytes?: number;
  quotaUsageBytes?: number;
  quotaTrashBytes?: number;
  addedAt: number;
}

export interface GoogleOAuthConfig {
  clientId: string;
  clientSecret?: string;
}

export type DeleteMode = 'permanent' | 'recycle';

export interface AppSettings {
  deleteMode: DeleteMode;
  autoUpdate: boolean;
}

export interface UpdateInfo {
  available: boolean;
  checking: boolean;
  downloading: boolean;
  downloadProgress: number;
  installing: boolean;
  ignored: boolean;
  assetName: string | null;
  assetSize: number | null;
  downloadUrl: string | null;
  publishedAt: string | null;
  releaseName: string | null;
  releaseNotes: string | null;
  assetUpdatedAt: string | null;
  error: string | null;
  lastCheckedAt: number | null;
}

export interface DeleteResult {
  success: boolean;
  deletedPath: string;
  freedBytes: number;
  trashed?: boolean;
  error?: string;
}

export interface DeleteTransactionItem {
  path: string;
  size: number;
  status: 'deleted' | 'partial' | 'skipped' | 'failed';
}

export interface DeleteTransaction {
  id: string;
  timestamp: number;
  kind: 'single' | 'batch' | 'cloud';
  mode: 'permanent' | 'recycle' | 'cloud_trash' | 'cloud_permanent';
  status: 'completed' | 'cancelled' | 'failed';
  targetSummary: string;
  requestedBytes: number;
  freedBytes: number;
  remainingBytes: number;
  filesDeleted: number;
  deletedCount: number;
  failedCount: number;
  items: DeleteTransactionItem[];
}

export type CloudProvider =
  | 'google_drive'
  | 'onedrive'
  | 'dropbox'
  | 'icloud'
  | 'box'
  | 'custom';

export interface CloudDrive {
  id: string;
  provider: CloudProvider;
  label: string;
  path: string;
  detected: boolean;
  email?: string;
  accountId?: string;
  totalBytes?: number;
  freeBytes?: number;
  usedBytes?: number;
}

export interface DriveInfo {
  letter: string;
  label: string;
  fileSystem: string;
  totalBytes: number;
  freeBytes: number;
  usedBytes: number;
  usedPercent: number;
  driveType: string;
}

export interface QuickTarget {
  id: string;
  label: string;
  path: string;
  kind: 'home' | 'desktop' | 'downloads' | 'documents' | 'appdata' | 'workspace';
}

export type RiskLevel = 'SAFE' | 'CAUTION' | 'HIGH' | 'CRITICAL';

export interface SafetyWarning {
  severity: RiskLevel;
  code: string;
  title: string;
  detail: string;
}

export interface ProcessLock {
  pid: number;
  name: string;
  detail: string;
}

export interface DependencyRef {
  kind: 'shortcut' | 'recent' | 'project_import' | 'config';
  sourcePath: string;
  sourceName: string;
  snippet: string;
}

export interface ExtensionBreakdown {
  extension: string;
  category: FileCategory;
  size: number;
  count: number;
}

export interface DeleteImpactReport {
  targetPath: string;
  targetName: string;
  isDirectory: boolean;
  exists: boolean;
  totalBytes: number;
  percentOfParent: number;
  percentOfDrive: number;
  fileCount: number;
  folderCount: number;
  riskLevel: RiskLevel;
  warnings: SafetyWarning[];
  locks: ProcessLock[];
  lockCheckNote?: string;
  dependencies: DependencyRef[];
  extensionBreakdown: ExtensionBreakdown[];
  topItems: DiskNode[];
  analyzedAt: number;
  cloudMeta?: DeleteImpactReportCloudMeta;
}

export interface ImpactProgressStep {
  id: 'stats' | 'safety' | 'locks' | 'dependencies';
  label: string;
  status: 'pending' | 'in_progress' | 'done';
  ms?: number;
}

export interface ImpactProgress {
  targetPath: string;
  steps: ImpactProgressStep[];
}

export interface DeleteImpactReportCloudMeta {
  accountId: string;
  fileId: string;
  mimeType?: string;
  webViewLink?: string;
}

export interface DependencyCheck {
  id: string;
  name: string;
  purpose: string;
  required: boolean;
  installed: boolean;
  version: string | null;
  source: 'runtime' | 'system' | 'npm' | 'native';
}

export interface EnvironmentStatus {
  platform: string;
  platformLabel: string;
  osRelease: string;
  arch: string;
  appVersion: string;
  checkedAt: number;
  dependencies: DependencyCheck[];
}

export type VaultCategory = 'google' | 'social' | 'developer' | 'finance' | 'work' | 'other';

export interface VaultPasswordHistoryItem {
  password: string;
  changedAt: number;
  machineName: string;
}

export interface VaultChangeAttempt {
  id: string;
  entryId: string | null;
  serviceName: string;
  domain: string;
  username: string;
  decision: 'yes' | 'no';
  source: 'app' | 'extension';
  machineName: string;
  timestamp: number;
}

export interface VaultEntry {
  id: string;
  serviceName: string;
  domain: string;
  url: string;
  username: string;
  password: string;
  category: VaultCategory;
  notes?: string;
  createdAt: number;
  passwordUpdatedAt: number;
  previousPasswords: VaultPasswordHistoryItem[];
}

export interface VaultHealthInfo {
  ageDays: number;
  ageLabel: string;
  strengthScore: number;
  strengthLabel: 'Weak' | 'Fair' | 'Strong';
  reused: boolean;
  recommendation: 'Healthy' | 'Consider Changing' | 'Change Recommended';
  reason: string;
}

export interface VaultEntryWithHealth extends VaultEntry {
  health: VaultHealthInfo;
}

export interface VaultSnapshot {
  entries: VaultEntryWithHealth[];
  attempts: VaultChangeAttempt[];
  bridgePort: number;
  bridgeToken: string;
  machineName: string;
}

export type GitProvider = 'github' | 'gitlab' | 'self-hosted';

export interface GitAccount {
  id: string;
  label: string;
  provider: GitProvider;
  host: string;
  username: string;
  commitName: string;
  commitEmail: string;
  sshKeyPath: string;
  enabled: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface GitAccountView extends GitAccount {
  publicKeyExists: boolean;
  privateKeyExists: boolean;
}

export interface GitGlobalIdentity {
  name: string;
  email: string;
}

export interface GitAccountsSnapshot {
  accounts: GitAccountView[];
  globalIdentity: GitGlobalIdentity;
  sshConfigPath: string;
  gitConfigPath: string;
  backupCreated: boolean;
  lastActiveAccountId: string | null;
}

export interface GitConnectionTestResult {
  ok: boolean;
  authenticatedAs: string | null;
  rawOutput: string;
  error?: string;
}

export interface GitRepoRemoteInfo {
  name: string;
  fetchUrl: string;
  pushUrl: string;
  isHttps: boolean;
  suggestedSshUrl: string | null;
}

export interface GitRepoInspection {
  repoPath: string;
  remotes: GitRepoRemoteInfo[];
  localUserName: string;
  localUserEmail: string;
  error?: string;
}
