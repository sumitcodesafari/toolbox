import { execFile } from 'child_process';
import { promisify } from 'util';
import os from 'os';
import path from 'path';
import fs from 'fs';
import { DriveInfo, QuickTarget } from './types';

const execFileAsync = promisify(execFile);

async function getPosixDrives(): Promise<DriveInfo[]> {
  try {
    const { stdout } = await execFileAsync('df', ['-kP'], { timeout: 5000 });
    const lines = stdout.trim().split(/\r?\n/).slice(1);
    const drives: DriveInfo[] = [];
    const seenMounts = new Set<string>();

    for (const line of lines) {
      const parts = line.trim().split(/\s+/);
      if (parts.length < 6) continue;
      const fsName = parts[0];
      const totalKb = Number(parts[1]);
      const usedKb = Number(parts[2]);
      const availKb = Number(parts[3]);
      const mountPoint = parts.slice(5).join(' ');

      if (!fsName.startsWith('/dev/')) continue;
      if (mountPoint !== '/' && !mountPoint.startsWith('/Volumes/')) continue;
      if (seenMounts.has(mountPoint)) continue;
      seenMounts.add(mountPoint);

      const total = totalKb * 1024;
      const free = availKb * 1024;
      const used = Math.max(0, total > 0 ? usedKb * 1024 : 0);
      if (total <= 0) continue;

      const label =
        mountPoint === '/'
          ? os.platform() === 'darwin'
            ? 'Macintosh HD'
            : 'Root Filesystem'
          : path.basename(mountPoint) || mountPoint;

      drives.push({
        letter: mountPoint,
        label,
        fileSystem: os.platform() === 'darwin' ? 'APFS' : 'POSIX',
        totalBytes: total,
        freeBytes: free,
        usedBytes: used,
        usedPercent: total > 0 ? Math.round((used / total) * 1000) / 10 : 0,
        driveType: mountPoint.startsWith('/Volumes/') ? 'External / Volume' : 'Local Disk',
      });
    }

    if (drives.length > 0) return drives;
  } catch {
    // fall through to fs.statfsSync('/')
  }

  try {
    const stats = fs.statfsSync('/');
    const total = stats.blocks * stats.bsize;
    const free = stats.bfree * stats.bsize;
    const used = Math.max(0, total - free);
    return [
      {
        letter: '/',
        label: os.platform() === 'darwin' ? 'Macintosh HD' : 'Root Filesystem',
        fileSystem: os.platform() === 'darwin' ? 'APFS' : 'POSIX',
        totalBytes: total,
        freeBytes: free,
        usedBytes: used,
        usedPercent: total > 0 ? Math.round((used / total) * 1000) / 10 : 0,
        driveType: 'Local Disk',
      },
    ];
  } catch {
    return [];
  }
}

export async function getDrives(): Promise<DriveInfo[]> {
  if (process.platform !== 'win32') {
    return getPosixDrives();
  }

  try {
    const psScript = `
      Get-CimInstance Win32_LogicalDisk | Select-Object DeviceID, VolumeName, FileSystem, Size, FreeSpace, DriveType | ConvertTo-Json -Compress
    `;
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', psScript],
      { timeout: 6000 }
    );
    const trimmed = stdout.trim();
    if (!trimmed) return [];
    const parsed = JSON.parse(trimmed);
    const list = Array.isArray(parsed) ? parsed : [parsed];
    const driveTypeMap: Record<number, string> = {
      2: 'Removable',
      3: 'Local Disk',
      4: 'Network Drive',
      5: 'Optical',
      6: 'RAM Disk',
    };

    return list
      .filter((d) => d && d.DeviceID && typeof d.Size === 'number' && d.Size > 0)
      .map((d) => {
        const total = Number(d.Size) || 0;
        const free = Number(d.FreeSpace) || 0;
        const used = Math.max(0, total - free);
        return {
          letter: `${d.DeviceID}\\`,
          label: d.VolumeName || driveTypeMap[d.DriveType] || 'Local Disk',
          fileSystem: d.FileSystem || 'NTFS',
          totalBytes: total,
          freeBytes: free,
          usedBytes: used,
          usedPercent: total > 0 ? Math.round((used / total) * 1000) / 10 : 0,
          driveType: driveTypeMap[d.DriveType] || 'Disk',
        };
      });
  } catch {
    // Fallback to C:\ using Node fs.statfsSync if PowerShell fails
    try {
      const stats = fs.statfsSync('C:\\');
      const total = stats.blocks * stats.bsize;
      const free = stats.bfree * stats.bsize;
      const used = Math.max(0, total - free);
      return [
        {
          letter: 'C:\\',
          label: 'Local Disk',
          fileSystem: 'NTFS',
          totalBytes: total,
          freeBytes: free,
          usedBytes: used,
          usedPercent: total > 0 ? Math.round((used / total) * 1000) / 10 : 0,
          driveType: 'Local Disk',
        },
      ];
    } catch {
      return [];
    }
  }
}

export function getQuickTargets(): QuickTarget[] {
  const home = os.homedir();
  const isWin = process.platform === 'win32';
  const isMac = process.platform === 'darwin';

  const candidates: QuickTarget[] = [
    {
      id: 'workspace',
      label: 'Current Workspace',
      path: path.resolve(process.cwd(), '..'),
      kind: 'workspace',
    },
    { id: 'desktop', label: 'Desktop', path: path.join(home, 'Desktop'), kind: 'desktop' },
    { id: 'downloads', label: 'Downloads', path: path.join(home, 'Downloads'), kind: 'downloads' },
    { id: 'documents', label: 'Documents', path: path.join(home, 'Documents'), kind: 'documents' },
    ...(isWin
      ? [{ id: 'appdata', label: 'AppData', path: path.join(home, 'AppData'), kind: 'appdata' as const }]
      : []),
    ...(isMac
      ? [
          {
            id: 'appdata',
            label: 'Application Support',
            path: path.join(home, 'Library', 'Application Support'),
            kind: 'appdata' as const,
          },
        ]
      : []),
    { id: 'home', label: 'User Profile', path: home, kind: 'home' },
  ];

  // Also check OneDrive Desktop if it exists
  const oneDriveDesktop = path.join(home, 'OneDrive', 'Desktop');
  if (fs.existsSync(oneDriveDesktop)) {
    const desktopTarget = candidates.find((c) => c.id === 'desktop');
    if (desktopTarget && !fs.existsSync(desktopTarget.path)) {
      desktopTarget.path = oneDriveDesktop;
    }
  }

  return candidates.filter((t) => {
    try {
      return fs.existsSync(t.path);
    } catch {
      return false;
    }
  });
}
