import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile, spawn } from 'child_process';
import { promisify } from 'util';
import { categorizeExtension } from './categories';
import {
  CategorySummary,
  DiskNode,
  FileCategory,
  ScanProgress,
  ScanResult,
} from './types';

const execFileAsync = promisify(execFile);

const CSC_PATH = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe';

function getFastScannerPaths(): { exePath: string; csPath: string } {
  const exeInResources =
    typeof process.resourcesPath === 'string' ? path.join(process.resourcesPath, 'FastScanner.exe') : '';
  const exeInDist = path.join(__dirname, 'FastScanner.exe');
  const exeInRootDist = path.resolve(process.cwd(), 'dist-electron', 'FastScanner.exe');
  const csInElectron = path.resolve(__dirname, '../electron/native/FastScanner.cs');
  const csInRoot = path.resolve(process.cwd(), 'electron/native/FastScanner.cs');
  const exePath =
    exeInResources && fs.existsSync(exeInResources)
      ? exeInResources
      : fs.existsSync(exeInDist)
        ? exeInDist
        : exeInRootDist;
  return {
    exePath,
    csPath: fs.existsSync(csInElectron) ? csInElectron : csInRoot,
  };
}

async function ensureFastScannerExe(): Promise<string | null> {
  if (process.platform !== 'win32') return null;
  const { exePath, csPath } = getFastScannerPaths();
  if (fs.existsSync(exePath)) return exePath;
  if (!fs.existsSync(CSC_PATH) || !fs.existsSync(csPath)) return null;

  try {
    await fs.promises.mkdir(path.dirname(exePath), { recursive: true });
    await execFileAsync(
      CSC_PATH,
      ['/nologo', '/optimize+', '/platform:x64', `/out:${exePath}`, csPath],
      { timeout: 15000 }
    );
    return fs.existsSync(exePath) ? exePath : null;
  } catch {
    return null;
  }
}

export async function isRunningAsAdmin(): Promise<boolean> {
  if (process.platform !== 'win32') return false;
  const exePath = await ensureFastScannerExe();
  if (!exePath) return false;
  try {
    const { stdout } = await execFileAsync(exePath, ['--is-admin'], {
      timeout: 3000,
      windowsHide: true,
    });
    return stdout.trim() === '1';
  } catch {
    return false;
  }
}

export interface ScanController {
  abort: () => void;
  pause: () => void;
}

async function scanWithFastScanner(
  exePath: string,
  targetPath: string,
  options?: {
    signal?: AbortSignal;
    pauseSignal?: { onPause: (fn: () => void) => void };
    resumeStatePath?: string;
    onProgress?: (progress: ScanProgress) => void;
  }
): Promise<ScanResult> {
  const resolvedRoot = path.resolve(targetPath);
  const outJsonPath = path.join(
    os.tmpdir(),
    `disklens-scan-${process.pid}-${Date.now()}.json`
  );

  try {
    await new Promise<void>((resolve, reject) => {
      if (options?.signal?.aborted) {
        reject(new Error('SCAN_ABORTED'));
        return;
      }

      const args =
        options?.resumeStatePath && fs.existsSync(options.resumeStatePath)
          ? ['--resume', options.resumeStatePath, outJsonPath]
          : [resolvedRoot, outJsonPath];

      const child = spawn(exePath, args, {
        windowsHide: true,
        stdio: ['pipe', 'ignore', 'pipe'],
      });

      let stderrBuf = '';
      const onAbort = () => {
        try {
          child.kill();
        } catch {
          // ignore
        }
        reject(new Error('SCAN_ABORTED'));
      };

      options?.signal?.addEventListener('abort', onAbort, { once: true });
      options?.pauseSignal?.onPause(() => {
        try {
          child.stdin.write('PAUSE\n');
        } catch {
          // ignore
        }
      });

      child.stderr.on('data', (chunk: Buffer) => {
        stderrBuf += chunk.toString('utf8');
        let idx: number;
        while ((idx = stderrBuf.indexOf('\n')) !== -1) {
          const line = stderrBuf.slice(0, idx).trim();
          stderrBuf = stderrBuf.slice(idx + 1);
          if (line.startsWith('PROGRESS|') && options?.onProgress) {
            const parts = line.split('|');
            if (parts.length >= 5) {
              options.onProgress({
                scannedFiles: Number(parts[1]) || 0,
                scannedFolders: Number(parts[2]) || 0,
                scannedBytes: Number(parts[3]) || 0,
                currentPath: parts.slice(4).join('|'),
              });
            }
          }
        }
      });

      child.on('error', (err) => {
        options?.signal?.removeEventListener('abort', onAbort);
        reject(err);
      });

      child.on('exit', (code) => {
        options?.signal?.removeEventListener('abort', onAbort);
        if (options?.signal?.aborted) {
          reject(new Error('SCAN_ABORTED'));
        } else if (code === 0) {
          resolve();
        } else {
          reject(new Error(`FastScanner exited with code ${code}`));
        }
      });
    });

    const raw = await fs.promises.readFile(outJsonPath, 'utf8');
    const result = JSON.parse(raw) as ScanResult;
    return result;
  } finally {
    fs.promises.unlink(outJsonPath).catch(() => {});
  }
}

interface ScanStats {
  scannedFiles: number;
  scannedFolders: number;
  scannedBytes: number;
  skippedCount: number;
  lastEmitTime: number;
  categoryTotals: Record<FileCategory, { size: number; count: number }>;
  largestFiles: DiskNode[];
  largestFolders: DiskNode[];
}

function createEmptyCategoryTotals(): Record<FileCategory, { size: number; count: number }> {
  return {
    video: { size: 0, count: 0 },
    image: { size: 0, count: 0 },
    audio: { size: 0, count: 0 },
    document: { size: 0, count: 0 },
    archive: { size: 0, count: 0 },
    code: { size: 0, count: 0 },
    executable: { size: 0, count: 0 },
    system: { size: 0, count: 0 },
    other: { size: 0, count: 0 },
  };
}

function insertTopK(list: DiskNode[], node: DiskNode, maxLen: number): void {
  if (list.length < maxLen) {
    list.push(node);
    if (list.length === maxLen) {
      list.sort((a, b) => b.size - a.size);
    }
    return;
  }
  if (node.size > list[list.length - 1].size) {
    list[list.length - 1] = node;
    list.sort((a, b) => b.size - a.size);
  }
}

export async function scanDirectory(
  targetPath: string,
  options?: {
    signal?: AbortSignal;
    pauseSignal?: { onPause: (fn: () => void) => void };
    resumeStatePath?: string;
    onProgress?: (progress: ScanProgress) => void;
    preferNode?: boolean;
  }
): Promise<ScanResult> {
  if (!options?.preferNode) {
    const exePath = await ensureFastScannerExe();
    if (exePath) {
      return scanWithFastScanner(exePath, targetPath, options);
    }
  }

  const startTime = Date.now();
  const resolvedRoot = path.resolve(targetPath);

  const stats: ScanStats = {
    scannedFiles: 0,
    scannedFolders: 0,
    scannedBytes: 0,
    skippedCount: 0,
    lastEmitTime: 0,
    categoryTotals: createEmptyCategoryTotals(),
    largestFiles: [],
    largestFolders: [],
  };

  const emitProgress = (currentPath: string, force = false) => {
    if (!options?.onProgress) return;
    const now = Date.now();
    if (force || now - stats.lastEmitTime >= 120) {
      stats.lastEmitTime = now;
      options.onProgress({
        scannedFiles: stats.scannedFiles,
        scannedFolders: stats.scannedFolders,
        scannedBytes: stats.scannedBytes,
        currentPath,
      });
    }
  };

  const MAX_TREE_DEPTH = 6;
  const MAX_CHILDREN_PER_DIR = 80;
  const isMacRootScan = process.platform === 'darwin' && resolvedRoot === '/';

  async function walk(currentPath: string, depth: number, direntHint?: fs.Dirent): Promise<DiskNode> {
    if (options?.signal?.aborted) {
      throw new Error('SCAN_ABORTED');
    }

    const name = path.basename(currentPath) || currentPath;

    if (isMacRootScan && (currentPath === '/dev' || currentPath === '/System/Volumes')) {
      return {
        name,
        path: currentPath,
        size: 0,
        isDirectory: true,
        fileCount: 0,
        folderCount: 0,
        extension: '',
        category: 'system',
        modifiedAt: 0,
        children: [],
      };
    }

    if (direntHint?.isSymbolicLink()) {
      return {
        name,
        path: currentPath,
        size: 0,
        isDirectory: false,
        fileCount: 1,
        folderCount: 0,
        extension: path.extname(name).toLowerCase(),
        category: 'system',
        modifiedAt: 0,
      };
    }

    let lstat: fs.Stats;
    try {
      lstat = await fs.promises.lstat(currentPath);
    } catch (err) {
      stats.skippedCount += 1;
      return {
        name,
        path: currentPath,
        size: 0,
        isDirectory: false,
        fileCount: 0,
        folderCount: 0,
        extension: '',
        category: 'other',
        modifiedAt: 0,
        error: err instanceof Error ? err.message : 'Access denied',
      };
    }

    if (lstat.isSymbolicLink()) {
      return {
        name,
        path: currentPath,
        size: lstat.size,
        isDirectory: false,
        fileCount: 1,
        folderCount: 0,
        extension: path.extname(name).toLowerCase(),
        category: 'system',
        modifiedAt: lstat.mtimeMs,
      };
    }

    if (!lstat.isDirectory()) {
      const ext = path.extname(name).toLowerCase();
      const category = categorizeExtension(ext);
      const size = lstat.size;

      stats.scannedFiles += 1;
      stats.scannedBytes += size;
      stats.categoryTotals[category].size += size;
      stats.categoryTotals[category].count += 1;

      const fileNode: DiskNode = {
        name,
        path: currentPath,
        size,
        isDirectory: false,
        fileCount: 1,
        folderCount: 0,
        extension: ext,
        category,
        modifiedAt: lstat.mtimeMs,
      };

      if (size > 0) {
        insertTopK(stats.largestFiles, fileNode, 60);
      }
      return fileNode;
    }

    stats.scannedFolders += 1;
    if (stats.scannedFolders % 64 === 0) {
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
    emitProgress(currentPath);

    let entries: fs.Dirent[] = [];
    try {
      entries = await fs.promises.readdir(currentPath, { withFileTypes: true });
    } catch (err) {
      stats.skippedCount += 1;
      return {
        name,
        path: currentPath,
        size: 0,
        isDirectory: true,
        fileCount: 0,
        folderCount: 0,
        extension: '',
        category: 'other',
        modifiedAt: lstat.mtimeMs,
        children: [],
        error: err instanceof Error ? err.message : 'Access denied',
      };
    }

    const children: DiskNode[] = [];
    const BATCH_SIZE = 24;
    for (let i = 0; i < entries.length; i += BATCH_SIZE) {
      if (options?.signal?.aborted) {
        throw new Error('SCAN_ABORTED');
      }
      const batch = entries.slice(i, i + BATCH_SIZE);
      const batchResults = await Promise.all(
        batch.map((entry) => walk(path.join(currentPath, entry.name), depth + 1, entry))
      );
      children.push(...batchResults);
    }

    let totalSize = 0;
    let totalFiles = 0;
    let totalFolders = 0;
    for (const child of children) {
      totalSize += child.size;
      totalFiles += child.fileCount;
      totalFolders += child.isDirectory ? 1 + child.folderCount : 0;
    }

    children.sort((a, b) => b.size - a.size);
    const prunedChildren =
      depth < MAX_TREE_DEPTH ? children.slice(0, MAX_CHILDREN_PER_DIR) : [];

    const folderNode: DiskNode = {
      name,
      path: currentPath,
      size: totalSize,
      isDirectory: true,
      fileCount: totalFiles,
      folderCount: totalFolders,
      extension: '',
      category: 'other',
      modifiedAt: lstat.mtimeMs,
      children: prunedChildren,
    };

    if (depth > 0 && totalSize > 0) {
      insertTopK(stats.largestFolders, folderNode, 40);
    }

    return folderNode;
  }

  const root = await walk(resolvedRoot, 0);
  emitProgress(resolvedRoot, true);

  stats.largestFiles.sort((a, b) => b.size - a.size);
  stats.largestFolders.sort((a, b) => b.size - a.size);

  const categories: CategorySummary[] = (
    Object.entries(stats.categoryTotals) as [FileCategory, { size: number; count: number }][]
  )
    .filter(([, val]) => val.count > 0 || val.size > 0)
    .map(([category, val]) => ({
      category,
      size: val.size,
      count: val.count,
      percentage:
        stats.scannedBytes > 0
          ? Math.round((val.size / stats.scannedBytes) * 1000) / 10
          : 0,
    }))
    .sort((a, b) => b.size - a.size);

  return {
    root,
    totalBytes: root.size,
    totalFiles: stats.scannedFiles,
    totalFolders: stats.scannedFolders,
    skippedCount: stats.skippedCount,
    durationMs: Date.now() - startTime,
    categories,
    largestFiles: stats.largestFiles,
    largestFolders: stats.largestFolders.map((f) => ({
      ...f,
      children: undefined,
    })),
  };
}
