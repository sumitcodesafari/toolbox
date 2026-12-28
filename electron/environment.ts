import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import { DependencyCheck, EnvironmentStatus } from './types';

const execFileAsync = promisify(execFile);

async function runVersionCmd(
  cmd: string,
  args: string[],
  parse?: (stdout: string, stderr: string) => string | null
): Promise<{ installed: boolean; version: string | null }> {
  try {
    const { stdout, stderr } = await execFileAsync(cmd, args, {
      timeout: 3500,
      windowsHide: true,
    });
    const combined = `${stdout || ''}\n${stderr || ''}`.trim();
    const version = parse ? parse(stdout || '', stderr || '') : combined.split(/\r?\n/)[0]?.trim() || null;
    return { installed: true, version };
  } catch (err: unknown) {
    // Some tools (like csc.exe or lsof -v) print version to stderr/stdout even with non-zero exit
    if (err && typeof err === 'object' && ('stdout' in err || 'stderr' in err)) {
      const e = err as { stdout?: string; stderr?: string; code?: string };
      if (e.code === 'ENOENT') {
        return { installed: false, version: null };
      }
      const out = `${e.stdout || ''}`.trim();
      const errOut = `${e.stderr || ''}`.trim();
      if (parse) {
        const parsed = parse(out, errOut);
        if (parsed) return { installed: true, version: parsed };
      }
    }
    return { installed: false, version: null };
  }
}

function readInstalledPackageVersion(pkgName: string): { installed: boolean; version: string | null } {
  const candidates = [
    path.resolve(process.cwd(), 'node_modules', pkgName, 'package.json'),
    path.resolve(__dirname, '..', 'node_modules', pkgName, 'package.json'),
  ];
  for (const pkgPath of candidates) {
    try {
      if (fs.existsSync(pkgPath)) {
        const raw = fs.readFileSync(pkgPath, 'utf8');
        const parsed = JSON.parse(raw) as { version?: string };
        return { installed: true, version: parsed.version ? `v${parsed.version}` : 'installed' };
      }
    } catch {
      // ignore
    }
  }
  return { installed: false, version: null };
}

function getAppVersion(): string {
  const candidates = [
    path.resolve(process.cwd(), 'package.json'),
    path.resolve(__dirname, '..', 'package.json'),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        const parsed = JSON.parse(fs.readFileSync(p, 'utf8')) as { version?: string };
        if (parsed.version) return parsed.version;
      }
    } catch {
      // ignore
    }
  }
  return '1.0.0';
}

function getPlatformLabel(platform: string): string {
  if (platform === 'win32') return 'Windows';
  if (platform === 'darwin') return 'macOS';
  if (platform === 'linux') return 'Linux';
  return platform;
}

export async function getEnvironmentStatus(): Promise<EnvironmentStatus> {
  const platform = process.platform;
  const isWin = platform === 'win32';
  const isMac = platform === 'darwin';

  const npmCmd = isWin ? 'npm.cmd' : 'npm';

  const [nodeCheck, npmCheck, gitCheck] = await Promise.all([
    runVersionCmd('node', ['-v'], (out) => out.trim() || null),
    runVersionCmd(npmCmd, ['-v'], (out) => (out.trim() ? `v${out.trim()}` : null)),
    runVersionCmd('git', ['--version'], (out) => out.replace(/^git version\s+/i, '').trim() || null),
  ]);

  const electronVer = process.versions.electron ? `v${process.versions.electron}` : null;
  const bundledNodeVer = process.versions.node ? `v${process.versions.node}` : null;

  const reactPkg = readInstalledPackageVersion('react');
  const vitePkg = readInstalledPackageVersion('vite');
  const tsPkg = readInstalledPackageVersion('typescript');
  const lucidePkg = readInstalledPackageVersion('lucide-react');

  const dependencies: DependencyCheck[] = [
    {
      id: 'node',
      name: 'Node.js (System)',
      purpose: 'Required to install packages and launch DiskLens from source',
      required: true,
      installed: nodeCheck.installed || Boolean(bundledNodeVer),
      version: nodeCheck.version || (bundledNodeVer ? `${bundledNodeVer} (bundled)` : null),
      source: 'runtime',
    },
    {
      id: 'npm',
      name: 'npm',
      purpose: 'Installs React, Vite, Electron, and TypeScript dependencies',
      required: true,
      installed: npmCheck.installed,
      version: npmCheck.version,
      source: 'runtime',
    },
    {
      id: 'electron',
      name: 'Electron',
      purpose: 'Desktop application shell and native OS integration',
      required: true,
      installed: Boolean(electronVer),
      version: electronVer,
      source: 'npm',
    },
    {
      id: 'react',
      name: 'React',
      purpose: 'UI framework (installed automatically via npm)',
      required: true,
      installed: reactPkg.installed,
      version: reactPkg.version,
      source: 'npm',
    },
    {
      id: 'vite',
      name: 'Vite',
      purpose: 'Frontend bundler and dev server (installed via npm)',
      required: true,
      installed: vitePkg.installed,
      version: vitePkg.version,
      source: 'npm',
    },
    {
      id: 'typescript',
      name: 'TypeScript',
      purpose: 'Compiles Electron and UI source code (installed via npm)',
      required: true,
      installed: tsPkg.installed,
      version: tsPkg.version,
      source: 'npm',
    },
    {
      id: 'lucide-react',
      name: 'Lucide Icons',
      purpose: 'UI icon set (installed automatically via npm)',
      required: true,
      installed: lucidePkg.installed,
      version: lucidePkg.version,
      source: 'npm',
    },
  ];

  if (isWin) {
    const cscPath = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe';
    const fastScannerResources =
      typeof process.resourcesPath === 'string' ? path.join(process.resourcesPath, 'FastScanner.exe') : '';
    const fastScannerDist = path.join(__dirname, 'FastScanner.exe');
    const fastScannerRoot = path.resolve(process.cwd(), 'dist-electron', 'FastScanner.exe');
    const hasFastScanner =
      (Boolean(fastScannerResources) && fs.existsSync(fastScannerResources)) ||
      fs.existsSync(fastScannerDist) ||
      fs.existsSync(fastScannerRoot);

    const [psCheck, cscCheck] = await Promise.all([
      runVersionCmd(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', '$PSVersionTable.PSVersion.ToString()'],
        (out) => (out.trim() ? `v${out.trim()}` : null)
      ),
      fs.existsSync(cscPath)
        ? runVersionCmd(cscPath, ['-version'], (out) => {
            const match = out.match(/version\s+([\d.]+)/i);
            return match ? `v${match[1]}` : 'installed';
          })
        : Promise.resolve({ installed: false, version: null }),
    ]);

    dependencies.push(
      {
        id: 'powershell',
        name: 'Windows PowerShell',
        purpose: 'Built-in OS tool for drive detection and shortcut impact checks',
        required: true,
        installed: psCheck.installed,
        version: psCheck.version,
        source: 'system',
      },
      {
        id: 'csc',
        name: '.NET C# Compiler (csc.exe)',
        purpose: 'Built-in Windows compiler for native FastScanner.exe',
        required: false,
        installed: cscCheck.installed,
        version: cscCheck.version,
        source: 'system',
      },
      {
        id: 'fastscanner',
        name: 'FastScanner.exe (Native)',
        purpose: 'High-speed NTFS/Win32 scanner, lock detector, and deleter',
        required: false,
        installed: hasFastScanner,
        version: hasFastScanner ? 'built' : null,
        source: 'native',
      }
    );
  } else if (isMac) {
    const [dfCheck, lsofCheck] = await Promise.all([
      runVersionCmd('df', ['-k', '/'], (out) => (out ? 'built-in' : null)),
      runVersionCmd('lsof', ['-v'], (_out, err) => {
        const match = err.match(/revision:\s*([\d.]+)/i);
        return match ? `v${match[1]}` : 'built-in';
      }),
    ]);

    dependencies.push(
      {
        id: 'df',
        name: 'macOS Disk Utility (df)',
        purpose: 'Built-in OS tool for mounted volume & free space detection',
        required: true,
        installed: dfCheck.installed,
        version: dfCheck.version,
        source: 'system',
      },
      {
        id: 'lsof',
        name: 'lsof (Open File Inspector)',
        purpose: 'Built-in macOS tool for detecting open file/process locks',
        required: false,
        installed: lsofCheck.installed,
        version: lsofCheck.version,
        source: 'system',
      }
    );
  }

  dependencies.push({
    id: 'git',
    name: 'Git',
    purpose: 'Optional: clone or sync updates from GitHub',
    required: false,
    installed: gitCheck.installed,
    version: gitCheck.version,
    source: 'system',
  });

  return {
    platform,
    platformLabel: getPlatformLabel(platform),
    osRelease: os.release(),
    arch: os.arch(),
    appVersion: getAppVersion(),
    checkedAt: Date.now(),
    dependencies,
  };
}
