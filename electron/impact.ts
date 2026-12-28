import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { categorizeExtension } from './categories';
import {
  DeleteImpactReport,
  DependencyRef,
  DiskNode,
  ExtensionBreakdown,
  ImpactProgress,
  ImpactProgressStep,
  ProcessLock,
  RiskLevel,
  SafetyWarning,
} from './types';

const execFileAsync = promisify(execFile);

const RISK_ORDER: Record<RiskLevel, number> = {
  SAFE: 0,
  CAUTION: 1,
  HIGH: 2,
  CRITICAL: 3,
};

function maxRisk(a: RiskLevel, b: RiskLevel): RiskLevel {
  return RISK_ORDER[a] >= RISK_ORDER[b] ? a : b;
}

function appendRemainingBreakdown(
  sorted: ExtensionBreakdown[],
  totalBytes: number,
  totalFiles: number,
  maxItems = 12
): ExtensionBreakdown[] {
  const top = sorted.slice(0, maxItems);
  const topBytes = top.reduce((sum, item) => sum + item.size, 0);
  const topCount = top.reduce((sum, item) => sum + item.count, 0);
  const remainingBytes = Math.max(0, totalBytes - topBytes);
  const remainingCount = Math.max(0, totalFiles - topCount);

  if (remainingBytes > 0) {
    top.push({
      extension: sorted.length > maxItems ? 'Other types' : 'Other / unindexed',
      category: 'other',
      size: remainingBytes,
      count: remainingCount,
    });
  }
  return top;
}

function collectBreakdownFromNode(node: DiskNode): {
  extensionBreakdown: ExtensionBreakdown[];
  topItems: DiskNode[];
  traversedBytes: number;
  traversedFiles: number;
} {
  const extMap = new Map<string, ExtensionBreakdown>();
  const allFiles: DiskNode[] = [];
  let traversedBytes = 0;
  let traversedFiles = 0;

  function traverse(n: DiskNode) {
    if (!n.isDirectory) {
      allFiles.push(n);
      traversedBytes += n.size;
      traversedFiles += 1;
      const ext = n.extension || '(no ext)';
      const existing = extMap.get(ext);
      if (existing) {
        existing.size += n.size;
        existing.count += 1;
      } else {
        extMap.set(ext, {
          extension: ext,
          category: n.category || categorizeExtension(n.extension),
          size: n.size,
          count: 1,
        });
      }
      return;
    }
    if (n.children) {
      for (const child of n.children) {
        traverse(child);
      }
    }
  }

  traverse(node);

  const sorted = Array.from(extMap.values()).sort((a, b) => b.size - a.size);
  const extensionBreakdown = appendRemainingBreakdown(sorted, node.size, node.fileCount);

  allFiles.sort((a, b) => b.size - a.size);
  const topItems = node.isDirectory
    ? (node.children && node.children.length > 0 ? node.children.slice(0, 8) : allFiles.slice(0, 8))
    : [node];

  return { extensionBreakdown, topItems, traversedBytes, traversedFiles };
}

async function gatherFallbackStats(targetPath: string): Promise<{
  totalBytes: number;
  fileCount: number;
  folderCount: number;
  isDirectory: boolean;
  extensionBreakdown: ExtensionBreakdown[];
  topItems: DiskNode[];
}> {
  const stat = await fs.promises.lstat(targetPath);
  if (!stat.isDirectory()) {
    const ext = path.extname(targetPath).toLowerCase();
    const cat = categorizeExtension(ext);
    const node: DiskNode = {
      name: path.basename(targetPath),
      path: targetPath,
      size: stat.size,
      isDirectory: false,
      fileCount: 1,
      folderCount: 0,
      extension: ext,
      category: cat,
      modifiedAt: stat.mtimeMs,
    };
    return {
      totalBytes: stat.size,
      fileCount: 1,
      folderCount: 0,
      isDirectory: false,
      extensionBreakdown: [{ extension: ext || '(no ext)', category: cat, size: stat.size, count: 1 }],
      topItems: [node],
    };
  }

  let totalBytes = 0;
  let fileCount = 0;
  let folderCount = 0;
  const extMap = new Map<string, ExtensionBreakdown>();
  const topFiles: DiskNode[] = [];

  async function walk(dir: string) {
    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      try {
        const s = await fs.promises.lstat(full);
        if (s.isSymbolicLink()) continue;
        if (s.isDirectory()) {
          folderCount += 1;
          await walk(full);
        } else {
          fileCount += 1;
          totalBytes += s.size;
          const ext = path.extname(entry.name).toLowerCase();
          const cat = categorizeExtension(ext);
          const key = ext || '(no ext)';
          const cur = extMap.get(key);
          if (cur) {
            cur.size += s.size;
            cur.count += 1;
          } else {
            extMap.set(key, { extension: key, category: cat, size: s.size, count: 1 });
          }
          topFiles.push({
            name: entry.name,
            path: full,
            size: s.size,
            isDirectory: false,
            fileCount: 1,
            folderCount: 0,
            extension: ext,
            category: cat,
            modifiedAt: s.mtimeMs,
          });
        }
      } catch {
        // skip inaccessible
      }
    }
  }

  await walk(targetPath);
  topFiles.sort((a, b) => b.size - a.size);

  const sorted = Array.from(extMap.values()).sort((a, b) => b.size - a.size);

  return {
    totalBytes,
    fileCount,
    folderCount,
    isDirectory: true,
    extensionBreakdown: appendRemainingBreakdown(sorted, totalBytes, fileCount),
    topItems: topFiles.slice(0, 8),
  };
}

function checkStaticSafetyWarnings(
  targetPath: string,
  isDirectory: boolean,
  totalBytes: number,
  fileCount: number
): SafetyWarning[] {
  const warnings: SafetyWarning[] = [];
  const normalized = path.resolve(targetPath).toLowerCase();
  const home = os.homedir().toLowerCase();
  const winDir = (process.env.WINDIR || 'C:\\Windows').toLowerCase();
  const progFiles = (process.env.ProgramFiles || 'C:\\Program Files').toLowerCase();
  const progFiles86 = (process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)').toLowerCase();
  const progData = (process.env.ProgramData || 'C:\\ProgramData').toLowerCase();

  // Drive root check (e.g. C:\ or /)
  if (/^[a-z]:\\?$/i.test(normalized) || normalized === '/') {
    warnings.push({
      severity: 'CRITICAL',
      code: 'DRIVE_ROOT',
      title: 'Drive Root Directory',
      detail: 'Deleting a drive root will wipe the entire volume.',
    });
  }

  // User profile root
  if (normalized === home) {
    warnings.push({
      severity: 'CRITICAL',
      code: 'USER_PROFILE_ROOT',
      title: process.platform === 'win32' ? 'Windows User Profile Root' : 'User Home Directory',
      detail: 'Contains Desktop, Documents, application data, and user settings.',
    });
  }

  // OS / Program Files / System folders
  const systemPrefixes =
    process.platform === 'win32'
      ? [
          { prefix: winDir, label: 'Windows OS directory' },
          { prefix: progFiles, label: 'Program Files directory' },
          { prefix: progFiles86, label: 'Program Files (x86) directory' },
          { prefix: progData, label: 'ProgramData shared app directory' },
        ]
      : [
          { prefix: '/system', label: 'macOS System directory' },
          { prefix: '/library', label: 'macOS Library directory' },
          { prefix: '/applications', label: 'Applications directory' },
          { prefix: '/usr', label: 'System /usr directory' },
          { prefix: '/bin', label: 'System /bin directory' },
          { prefix: '/sbin', label: 'System /sbin directory' },
        ];

  for (const sys of systemPrefixes) {
    if (normalized === sys.prefix || normalized.startsWith(sys.prefix + path.sep)) {
      warnings.push({
        severity: 'CRITICAL',
        code: 'SYSTEM_PATH',
        title: `Protected ${sys.label}`,
        detail: 'Modifying or deleting system/installed program files can break the OS or applications.',
      });
      break;
    }
  }

  // AppData / Application Support warning
  const appDataPrefix =
    process.platform === 'win32'
      ? path.join(home, 'appdata').toLowerCase()
      : path.join(home, 'library', 'application support').toLowerCase();
  if (normalized === appDataPrefix || normalized.startsWith(appDataPrefix + path.sep)) {
    warnings.push({
      severity: 'HIGH',
      code: 'APPDATA',
      title: process.platform === 'win32' ? 'Application Data (AppData)' : 'Application Support Data',
      detail: 'Contains app settings, browser profiles, caches, and local databases.',
    });
  }

  // OneDrive / Cloud sync warning
  if (normalized.includes('\\onedrive\\') || normalized.endsWith('\\onedrive')) {
    warnings.push({
      severity: 'CAUTION',
      code: 'ONEDRIVE_SYNC',
      title: 'OneDrive Cloud-Synced Location',
      detail: 'Permanent deletion here may also remove these files from OneDrive cloud and other synced devices.',
    });
  }

  // Critical file extensions
  if (!isDirectory) {
    const ext = path.extname(normalized);
    if (['.sys', '.dll', '.exe', '.drv', '.vhdx', '.vmdk'].includes(ext)) {
      warnings.push({
        severity: 'HIGH',
        code: 'EXECUTABLE_OR_SYSTEM_FILE',
        title: `Executable or System File (${ext})`,
        detail: 'Deleting binaries or virtual disk images may break installed software or VMs.',
      });
    }
  }

  // Git / Dev project detection
  if (isDirectory) {
    const devMarkers = ['.git', 'package.json', 'pyproject.toml', 'Cargo.toml', 'go.mod'];
    const foundMarkers = devMarkers.filter((m) => {
      try {
        return fs.existsSync(path.join(targetPath, m));
      } catch {
        return false;
      }
    });
    if (foundMarkers.length > 0) {
      warnings.push({
        severity: 'HIGH',
        code: 'DEV_PROJECT',
        title: 'Software Project / Repository',
        detail: `Contains ${foundMarkers.join(', ')}. Permanent deletion will erase project files and/or Git history.`,
      });
    }
  }

  // Large deletion warning
  if (totalBytes >= 1024 * 1024 * 1024) {
    const gb = (totalBytes / (1024 * 1024 * 1024)).toFixed(2);
    warnings.push({
      severity: 'CAUTION',
      code: 'LARGE_DELETION',
      title: `Large Permanent Deletion (${gb} GB)`,
      detail: `This will permanently erase ${fileCount.toLocaleString()} file(s) without using the Recycle Bin.`,
    });
  }

  return warnings;
}

async function checkFileAttributes(targetPath: string): Promise<SafetyWarning[]> {
  const warnings: SafetyWarning[] = [];
  if (process.platform !== 'win32') {
    if (path.basename(targetPath).startsWith('.')) {
      warnings.push({
        severity: 'CAUTION',
        code: 'ATTR_HIDDEN',
        title: 'Hidden File or Folder',
        detail: 'Dot-prefixed items are hidden by default in Finder and POSIX shells.',
      });
    }
    return warnings;
  }
  try {
    const escaped = targetPath.replace(/'/g, "''");
    const { stdout } = await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `$item = Get-Item -LiteralPath '${escaped}' -Force -ErrorAction SilentlyContinue; if ($item) { $item.Attributes.ToString() }`,
      ],
      { timeout: 3000 }
    );
    const attrs = stdout.trim();
    if (attrs.includes('System')) {
      warnings.push({
        severity: 'HIGH',
        code: 'ATTR_SYSTEM',
        title: 'System Attribute Set',
        detail: 'Windows marks this item with the System attribute.',
      });
    }
    if (attrs.includes('Hidden')) {
      warnings.push({
        severity: 'CAUTION',
        code: 'ATTR_HIDDEN',
        title: 'Hidden File or Folder',
        detail: 'This item is hidden by default in File Explorer.',
      });
    }
    if (attrs.includes('ReadOnly')) {
      warnings.push({
        severity: 'CAUTION',
        code: 'ATTR_READONLY',
        title: 'Read-Only Attribute',
        detail: 'Marked read-only; may be protected by an application or repository.',
      });
    }
  } catch {
    // Non-fatal
  }
  return warnings;
}

async function checkActiveLocks(
  targetPath: string,
  isDirectory: boolean
): Promise<{ locks: ProcessLock[]; note?: string }> {
  const locks: ProcessLock[] = [];
  const seenPids = new Set<number>();

  // Collect up to 20 sample files to test via Windows Restart Manager
  const filesToCheck: string[] = [];
  if (!isDirectory) {
    filesToCheck.push(targetPath);
  } else {
    const queue = [targetPath];
    while (queue.length > 0 && filesToCheck.length < 20) {
      const dir = queue.shift()!;
      try {
        const entries = await fs.promises.readdir(dir, { withFileTypes: true });
        for (const e of entries) {
          if (filesToCheck.length >= 20) break;
          const full = path.join(dir, e.name);
          if (e.isFile()) {
            filesToCheck.push(full);
          } else if (e.isDirectory() && queue.length < 15) {
            queue.push(full);
          }
        }
      } catch {
        // ignore
      }
    }
  }

  // Fast path: use pre-compiled FastScanner.exe --locks (~80ms instead of 4s PowerShell Add-Type)
  if (process.platform !== 'win32') {
    try {
      const lsofArgs = isDirectory ? ['+D', targetPath, '-F', 'pcn'] : [targetPath, '-F', 'pcn'];
      const { stdout } = await execFileAsync('lsof', lsofArgs, { timeout: 3500 });
      let curPid = 0;
      let curName = '';
      for (const line of stdout.split(/\r?\n/)) {
        if (line.startsWith('p')) {
          curPid = Number(line.slice(1)) || 0;
          curName = '';
        } else if (line.startsWith('c')) {
          curName = line.slice(1);
        } else if (line.startsWith('n') && curPid && curPid !== process.pid && !seenPids.has(curPid)) {
          seenPids.add(curPid);
          locks.push({
            pid: curPid,
            name: curName || `PID ${curPid}`,
            detail: line.slice(1),
          });
        }
      }
      return { locks };
    } catch {
      return {
        locks,
        note: 'No open file locks detected (or lsof unavailable).',
      };
    }
  }

  const exeInResources =
    typeof process.resourcesPath === 'string' ? path.join(process.resourcesPath, 'FastScanner.exe') : '';
  const exeInDist = path.join(__dirname, 'FastScanner.exe');
  const exeInRoot = path.resolve(process.cwd(), 'dist-electron', 'FastScanner.exe');
  const fastExe =
    [exeInResources, exeInDist, exeInRoot].find((p) => p && fs.existsSync(p)) || null;

  if (fastExe) {
    try {
      const { stdout } = await execFileAsync(
        fastExe,
        ['--locks', targetPath, ...filesToCheck],
        { timeout: 4000, windowsHide: true }
      );
      const lines = stdout
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      for (const line of lines) {
        const parts = line.split('|');
        if (parts.length >= 3) {
          const pid = Number(parts[0]);
          if (Number.isFinite(pid) && pid !== process.pid && !seenPids.has(pid)) {
            seenPids.add(pid);
            locks.push({
              pid,
              name: parts[1],
              detail: parts.slice(2).join('|'),
            });
          }
        }
      }
      return {
        locks,
        note:
          isDirectory && filesToCheck.length >= 20
            ? 'Checked running processes + first 20 files in folder for active handles.'
            : undefined,
      };
    } catch {
      return {
        locks,
        note: 'Lock scan timed out or was restricted by system permissions.',
      };
    }
  }

  return {
    locks,
    note: 'Native lock checker unavailable.',
  };
}

async function checkDependencies(targetPath: string): Promise<DependencyRef[]> {
  const deps: DependencyRef[] = [];
  const targetNorm = path.resolve(targetPath).toLowerCase();
  const targetName = path.basename(targetPath);
  const targetNameNoExt = path.basename(targetPath, path.extname(targetPath));

  // 1. Check Desktop & Start Menu .lnk shortcuts + Windows Recent items via PowerShell
  const psScript = `
$ErrorActionPreference = 'SilentlyContinue'
$target = '${targetNorm.replace(/'/g, "''")}'
$targetName = '${targetName.toLowerCase().replace(/'/g, "''")}'
$shell = New-Object -ComObject WScript.Shell
$out = @()

$searchDirs = @(
  [Environment]::GetFolderPath('Desktop'),
  [Environment]::GetFolderPath('CommonDesktopDirectory'),
  [Environment]::GetFolderPath('Programs'),
  (Join-Path $env:APPDATA 'Microsoft\\Windows\\Recent')
) | Where-Object { $_ -and (Test-Path $_) }

foreach ($dir in $searchDirs) {
  $isRecent = $dir -like '*\\Recent'
  $lnks = Get-ChildItem -Path $dir -Filter '*.lnk' -Recurse:(!$isRecent) -ErrorAction SilentlyContinue | Select-Object -First 120
  foreach ($lnk in $lnks) {
    $sc = $shell.CreateShortcut($lnk.FullName)
    $tp = if ($sc.TargetPath) { $sc.TargetPath.ToLower() } else { '' }
    $wd = if ($sc.WorkingDirectory) { $sc.WorkingDirectory.ToLower() } else { '' }
    if ($tp -eq $target -or $tp.StartsWith($target + '\\') -or $wd -eq $target -or $wd.StartsWith($target + '\\')) {
      $out += [PSCustomObject]@{
        kind = if ($isRecent) { 'recent' } else { 'shortcut' }
        sourcePath = $lnk.FullName
        sourceName = $lnk.Name
        snippet = if ($tp) { "Points to: $tp" } else { "Working dir: $wd" }
      }
    }
  }
}
$out | ConvertTo-Json -Compress
`;

  const shortcutPromise =
    process.platform !== 'win32'
      ? Promise.resolve()
      : execFileAsync(
          'powershell.exe',
          ['-NoProfile', '-NonInteractive', '-Command', psScript],
          { timeout: 4500 }
        )
          .then(({ stdout }) => {
            const trimmed = stdout.trim();
            if (!trimmed) return;
            const parsed = JSON.parse(trimmed);
            const list = Array.isArray(parsed) ? parsed : [parsed];
            for (const item of list) {
              if (item && item.sourcePath) {
                deps.push({
                  kind: item.kind === 'recent' ? 'recent' : 'shortcut',
                  sourcePath: item.sourcePath,
                  sourceName: item.sourceName || path.basename(item.sourcePath),
                  snippet: item.snippet || '',
                });
              }
            }
          })
          .catch(() => {});

  // 2. Scan nearby project/config files in parent directory for references
  const parentDir = path.dirname(targetPath);
  const codeRefPromise = (async () => {
    if (!parentDir || parentDir === targetPath || targetName.length < 3) return;
    const textExts = new Set([
      '.json',
      '.ts',
      '.tsx',
      '.js',
      '.jsx',
      '.py',
      '.yml',
      '.yaml',
      '.toml',
      '.md',
      '.sln',
      '.csproj',
      '.html',
      '.css',
    ]);

    const candidates: string[] = [];
    try {
      const parentEntries = await fs.promises.readdir(parentDir, { withFileTypes: true });
      for (const entry of parentEntries) {
        if (candidates.length >= 100) break;
        const full = path.join(parentDir, entry.name);
        if (full.toLowerCase() === targetNorm) continue;
        if (entry.isFile() && textExts.has(path.extname(entry.name).toLowerCase())) {
          candidates.push(full);
        } else if (
          entry.isDirectory() &&
          !['node_modules', '.git', 'dist', 'build', '.venv', '__pycache__'].includes(entry.name)
        ) {
          try {
            const subEntries = await fs.promises.readdir(full, { withFileTypes: true });
            for (const sub of subEntries) {
              if (candidates.length >= 100) break;
              if (sub.isFile() && textExts.has(path.extname(sub.name).toLowerCase())) {
                candidates.push(path.join(full, sub.name));
              }
            }
          } catch {
            // ignore
          }
        }
      }
    } catch {
      return;
    }

    const searchTerms = [targetName];
    if (targetNameNoExt && targetNameNoExt !== targetName && targetNameNoExt.length >= 3) {
      searchTerms.push(targetNameNoExt);
    }

    for (const filePath of candidates) {
      if (deps.length >= 20) break;
      try {
        const stat = await fs.promises.stat(filePath);
        if (stat.size > 256 * 1024) continue;
        const content = await fs.promises.readFile(filePath, 'utf8');
        const lines = content.split(/\r?\n/);
        for (let idx = 0; idx < lines.length; idx++) {
          const line = lines[idx];
          if (searchTerms.some((term) => line.includes(term))) {
            const isConfig = ['.json', '.yml', '.yaml', '.toml', '.sln', '.csproj'].includes(
              path.extname(filePath).toLowerCase()
            );
            deps.push({
              kind: isConfig ? 'config' : 'project_import',
              sourcePath: filePath,
              sourceName: `${path.basename(filePath)}:${idx + 1}`,
              snippet: line.trim().slice(0, 120),
            });
            break;
          }
        }
      } catch {
        // ignore unreadable
      }
    }
  })();

  await Promise.all([shortcutPromise, codeRefPromise]);
  return deps.slice(0, 20);
}

export async function analyzeDeleteImpact(
  targetPath: string,
  options?: {
    cachedNode?: DiskNode;
    parentBytes?: number;
    driveBytes?: number;
    onProgress?: (progress: ImpactProgress) => void;
  }
): Promise<DeleteImpactReport> {
  const resolved = path.resolve(targetPath);
  const targetName = path.basename(resolved) || resolved;

  const steps: ImpactProgressStep[] = [
    { id: 'stats', label: 'Calculating size & file-type breakdown', status: 'in_progress' },
    { id: 'safety', label: 'Checking system safety, attributes & OneDrive sync', status: 'pending' },
    { id: 'locks', label: 'Scanning active process locks (Restart Manager)', status: 'pending' },
    { id: 'dependencies', label: 'Scanning shortcuts, recent items & project imports', status: 'pending' },
  ];
  const emit = () => {
    options?.onProgress?.({
      targetPath: resolved,
      steps: steps.map((s) => ({ ...s })),
    });
  };
  emit();

  if (!fs.existsSync(resolved)) {
    return {
      targetPath: resolved,
      targetName,
      isDirectory: false,
      exists: false,
      totalBytes: 0,
      percentOfParent: 0,
      percentOfDrive: 0,
      fileCount: 0,
      folderCount: 0,
      riskLevel: 'SAFE',
      warnings: [],
      locks: [],
      dependencies: [],
      extensionBreakdown: [],
      topItems: [],
      analyzedAt: Date.now(),
    };
  }

  let totalBytes = 0;
  let fileCount = 0;
  let folderCount = 0;
  let isDirectory = false;
  let extensionBreakdown: ExtensionBreakdown[] = [];
  let topItems: DiskNode[] = [];

  const tStats = Date.now();
  if (options?.cachedNode) {
    const n = options.cachedNode;
    totalBytes = n.size;
    fileCount = n.fileCount;
    folderCount = n.folderCount;
    isDirectory = n.isDirectory;
    const collected = collectBreakdownFromNode(n);
    extensionBreakdown = collected.extensionBreakdown;
    topItems = collected.topItems;

    // Cached DiskNode trees from FastScanner are depth/child-limited; if they don't cover
    // most of the folder's bytes, walk the directory (with a short timeout) for an accurate breakdown.
    const isTruncatedTree =
      n.isDirectory &&
      n.size > 0 &&
      collected.traversedBytes < n.size * 0.95 &&
      collected.traversedFiles < n.fileCount;

    if (isTruncatedTree) {
      try {
        const fullStats = await Promise.race([
          gatherFallbackStats(resolved),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
        ]);
        if (fullStats && fullStats.extensionBreakdown.length > 0) {
          extensionBreakdown = fullStats.extensionBreakdown;
          if (fullStats.totalBytes > 0) {
            totalBytes = fullStats.totalBytes;
            fileCount = fullStats.fileCount;
            folderCount = fullStats.folderCount;
          }
        }
      } catch {
        // Keep collected breakdown with "Other / unindexed" remainder
      }
    }
  } else {
    const fallback = await gatherFallbackStats(resolved);
    totalBytes = fallback.totalBytes;
    fileCount = fallback.fileCount;
    folderCount = fallback.folderCount;
    isDirectory = fallback.isDirectory;
    extensionBreakdown = fallback.extensionBreakdown;
    topItems = fallback.topItems;
  }
  steps[0].status = 'done';
  steps[0].ms = Date.now() - tStats;
  steps[1].status = 'in_progress';
  steps[2].status = 'in_progress';
  steps[3].status = 'in_progress';
  emit();

  const staticWarnings = checkStaticSafetyWarnings(resolved, isDirectory, totalBytes, fileCount);

  const tSafety = Date.now();
  const attrPromise = checkFileAttributes(resolved).then((res) => {
    steps[1].status = 'done';
    steps[1].ms = Date.now() - tSafety;
    emit();
    return res;
  });

  const tLocks = Date.now();
  const lockPromise = checkActiveLocks(resolved, isDirectory).then((res) => {
    steps[2].status = 'done';
    steps[2].ms = Date.now() - tLocks;
    emit();
    return res;
  });

  const tDeps = Date.now();
  const depsPromise = checkDependencies(resolved).then((res) => {
    steps[3].status = 'done';
    steps[3].ms = Date.now() - tDeps;
    emit();
    return res;
  });

  const [attrWarnings, lockResult, dependencies] = await Promise.all([
    attrPromise,
    lockPromise,
    depsPromise,
  ]);

  const warnings: SafetyWarning[] = [...staticWarnings, ...attrWarnings];

  if (lockResult.locks.length > 0) {
    warnings.unshift({
      severity: 'HIGH',
      code: 'ACTIVE_LOCKS',
      title: `Locked by ${lockResult.locks.length} Running Process(es)`,
      detail: 'Close the locking application(s) before deleting, or deletion may fail.',
    });
  }

  if (dependencies.length > 0) {
    warnings.push({
      severity: 'CAUTION',
      code: 'DEPENDENCIES_FOUND',
      title: `${dependencies.length} Reference(s) Found`,
      detail: 'Shortcuts, recent items, or nearby project files reference this path.',
    });
  }

  let riskLevel: RiskLevel = 'SAFE';
  for (const w of warnings) {
    riskLevel = maxRisk(riskLevel, w.severity);
  }

  const parentBytes = options?.parentBytes || 0;
  const driveBytes = options?.driveBytes || 0;

  return {
    targetPath: resolved,
    targetName,
    isDirectory,
    exists: true,
    totalBytes,
    percentOfParent:
      parentBytes > 0 ? Math.min(100, Math.round((totalBytes / parentBytes) * 1000) / 10) : 0,
    percentOfDrive:
      driveBytes > 0 ? Math.min(100, Math.round((totalBytes / driveBytes) * 10000) / 100) : 0,
    fileCount,
    folderCount,
    riskLevel,
    warnings,
    locks: lockResult.locks,
    lockCheckNote: lockResult.note,
    dependencies,
    extensionBreakdown,
    topItems,
    analyzedAt: Date.now(),
  };
}
