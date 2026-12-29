import { app } from 'electron';
import { spawn, execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import { UpdateInfo } from './types';

const execFileAsync = promisify(execFile);

const GITHUB_REPO = 'sumitcodesafari/toolbox';
const RELEASE_API_URL = `https://api.github.com/repos/${GITHUB_REPO}/releases/tags/latest`;

interface UpdateStateFile {
  installedUpdatedAt?: string;
  ignoredUpdatedAt?: string;
}

interface GitHubAsset {
  name: string;
  size: number;
  browser_download_url: string;
  updated_at: string;
}

interface GitHubRelease {
  name?: string;
  body?: string;
  published_at?: string;
  assets?: GitHubAsset[];
}

function getExpectedAssetName(): string | null {
  if (process.platform === 'win32') return 'Toolbox-Windows.exe';
  if (process.platform === 'darwin') {
    return process.arch === 'arm64' ? 'Toolbox-Mac-arm64.dmg' : 'Toolbox-Mac-x64.dmg';
  }
  return null;
}

function getLocalBuildTimeMs(): number {
  const candidates = [
    path.join(process.resourcesPath || '', 'app.asar'),
    process.execPath,
  ];
  for (const p of candidates) {
    try {
      if (p && fs.existsSync(p)) {
        return fs.statSync(p).mtimeMs;
      }
    } catch {
      // ignore
    }
  }
  return Date.now();
}

export class UpdateManager {
  private statePath: string;
  private onStatusChange: (info: UpdateInfo) => void;
  private info: UpdateInfo = {
    available: false,
    checking: false,
    downloading: false,
    downloadProgress: 0,
    installing: false,
    ignored: false,
    assetName: null,
    assetSize: null,
    downloadUrl: null,
    publishedAt: null,
    releaseName: null,
    releaseNotes: null,
    assetUpdatedAt: null,
    error: null,
    lastCheckedAt: null,
  };

  constructor(userDataDir: string, onStatusChange: (info: UpdateInfo) => void) {
    this.statePath = path.join(userDataDir, 'update-state.json');
    this.onStatusChange = onStatusChange;
  }

  getStatus(): UpdateInfo {
    return { ...this.info };
  }

  private emit(patch: Partial<UpdateInfo>): UpdateInfo {
    this.info = { ...this.info, ...patch };
    this.onStatusChange(this.getStatus());
    return this.getStatus();
  }

  private async readState(): Promise<UpdateStateFile> {
    try {
      const raw = await fs.promises.readFile(this.statePath, 'utf8');
      return JSON.parse(raw.replace(/^\uFEFF/, '')) as UpdateStateFile;
    } catch {
      return {};
    }
  }

  private async writeState(patch: Partial<UpdateStateFile>): Promise<void> {
    const current = await this.readState();
    const next = { ...current, ...patch };
    await fs.promises.mkdir(path.dirname(this.statePath), { recursive: true });
    await fs.promises.writeFile(this.statePath, JSON.stringify(next, null, 2), 'utf8');
  }

  async checkForUpdates(): Promise<UpdateInfo> {
    if (this.info.checking || this.info.downloading || this.info.installing) {
      return this.getStatus();
    }

    const expectedAsset = getExpectedAssetName();
    if (!expectedAsset) {
      return this.emit({
        checking: false,
        available: false,
        error: 'Auto-update is only supported on Windows and macOS.',
        lastCheckedAt: Date.now(),
      });
    }

    this.emit({ checking: true, error: null });

    try {
      const res = await fetch(RELEASE_API_URL, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'Toolbox-Updater',
        },
      });
      if (!res.ok) {
        throw new Error(`GitHub API returned ${res.status}`);
      }
      const release = (await res.json()) as GitHubRelease;
      const asset = release.assets?.find((a) => a.name === expectedAsset);
      if (!asset) {
        return this.emit({
          checking: false,
          available: false,
          error: `No release asset found for ${expectedAsset}`,
          lastCheckedAt: Date.now(),
        });
      }

      const state = await this.readState();
      const assetTimeMs = Date.parse(asset.updated_at);
      const localTimeMs = getLocalBuildTimeMs();

      const isNewer = state.installedUpdatedAt
        ? asset.updated_at !== state.installedUpdatedAt &&
          assetTimeMs > Date.parse(state.installedUpdatedAt)
        : assetTimeMs > localTimeMs + 15 * 60 * 1000;

      const ignored = Boolean(state.ignoredUpdatedAt && state.ignoredUpdatedAt === asset.updated_at);

      return this.emit({
        checking: false,
        available: isNewer,
        ignored: isNewer ? ignored : false,
        assetName: asset.name,
        assetSize: asset.size,
        downloadUrl: asset.browser_download_url,
        publishedAt: release.published_at || asset.updated_at,
        releaseName: release.name || 'Toolbox Latest',
        releaseNotes: release.body || 'Latest build for Windows and macOS.',
        assetUpdatedAt: asset.updated_at,
        error: null,
        lastCheckedAt: Date.now(),
      });
    } catch (err) {
      return this.emit({
        checking: false,
        error: err instanceof Error ? err.message : 'Failed to check for updates',
        lastCheckedAt: Date.now(),
      });
    }
  }

  async ignoreUpdate(): Promise<UpdateInfo> {
    if (this.info.assetUpdatedAt) {
      await this.writeState({ ignoredUpdatedAt: this.info.assetUpdatedAt });
    }
    return this.emit({ ignored: true });
  }

  async downloadAndInstall(): Promise<UpdateInfo> {
    if (!this.info.downloadUrl || !this.info.assetName) {
      throw new Error('No update available to download');
    }
    if (this.info.downloading || this.info.installing) {
      return this.getStatus();
    }

    this.emit({ downloading: true, downloadProgress: 0, error: null });
    const tempFile = path.join(app.getPath('temp'), `toolbox-update-${Date.now()}-${this.info.assetName}`);

    try {
      const res = await fetch(this.info.downloadUrl, {
        headers: { 'User-Agent': 'Toolbox-Updater' },
      });
      if (!res.ok || !res.body) {
        throw new Error(`Download failed (${res.status})`);
      }

      const total = Number(res.headers.get('content-length')) || this.info.assetSize || 0;
      const writer = fs.createWriteStream(tempFile);
      const reader = res.body.getReader();
      let received = 0;
      let lastPct = -1;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          writer.write(Buffer.from(value));
          received += value.byteLength;
          if (total > 0) {
            const pct = Math.min(100, Math.round((received / total) * 100));
            if (pct !== lastPct) {
              lastPct = pct;
              this.emit({ downloadProgress: pct });
            }
          }
        }
      }

      await new Promise<void>((resolve, reject) => {
        writer.on('finish', () => resolve());
        writer.on('error', reject);
        writer.end();
      });

      this.emit({ downloading: false, downloadProgress: 100, installing: true });

      const nextStateJson = this.info.assetUpdatedAt
        ? JSON.stringify({ installedUpdatedAt: this.info.assetUpdatedAt }, null, 2)
        : '';

      if (process.platform === 'win32') {
        await this.installWindows(tempFile, nextStateJson);
      } else if (process.platform === 'darwin') {
        await this.installMac(tempFile, nextStateJson);
      } else {
        throw new Error('Unsupported platform for auto-install');
      }

      return this.getStatus();
    } catch (err) {
      fs.promises.unlink(tempFile).catch(() => {});
      return this.emit({
        downloading: false,
        installing: false,
        error: err instanceof Error ? err.message : 'Failed to install update',
      });
    }
  }

  private async installWindows(downloadedExe: string, nextStateJson: string): Promise<void> {
    const targetExe = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
    if (!app.isPackaged) {
      throw new Error('In-app install requires the packaged app. Downloaded to: ' + downloadedExe);
    }

    const scriptPath = path.join(app.getPath('temp'), `toolbox-apply-${Date.now()}.ps1`);
    const escapedSrc = downloadedExe.replace(/'/g, "''");
    const escapedDst = targetExe.replace(/'/g, "''");
    const escapedState = this.statePath.replace(/'/g, "''");
    const escapedStateJson = nextStateJson.replace(/'/g, "''");

    const logPath = path.join(app.getPath('temp'), 'toolbox-updater.log').replace(/'/g, "''");
    const psScript = [
      `$ErrorActionPreference = 'Continue'`,
      `$pidToWait = ${process.pid}`,
      `while (Get-Process -Id $pidToWait -ErrorAction SilentlyContinue) { Start-Sleep -Milliseconds 300 }`,
      `$copied = $false`,
      `for ($i = 0; $i -lt 50; $i++) {`,
      `  try {`,
      `    Copy-Item -LiteralPath '${escapedSrc}' -Destination '${escapedDst}' -Force -ErrorAction Stop`,
      `    $copied = $true`,
      `    break`,
      `  } catch {`,
      `    if ($i -eq 49) { Add-Content -LiteralPath '${logPath}' -Value "$(Get-Date) Copy failed: $_" }`,
      `    Start-Sleep -Milliseconds 400`,
      `  }`,
      `}`,
      `if ($copied) {`,
      nextStateJson
        ? `  [System.IO.File]::WriteAllText('${escapedState}', '${escapedStateJson}', (New-Object System.Text.UTF8Encoding $false))`
        : '',
      `  Remove-Item -LiteralPath '${escapedSrc}' -Force -ErrorAction SilentlyContinue`,
      `  Start-Process -FilePath '${escapedDst}'`,
      `}`,
    ]
      .filter(Boolean)
      .join('\r\n');

    await fs.promises.writeFile(scriptPath, psScript, 'utf8');
    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', scriptPath],
      { detached: true, stdio: 'ignore' }
    );
    child.unref();
    app.quit();
  }

  private async installMac(downloadedDmg: string, nextStateJson: string): Promise<void> {
    if (!app.isPackaged) {
      throw new Error('In-app install requires the packaged app. Downloaded to: ' + downloadedDmg);
    }

    // Resolve current .app bundle path (e.g. /Applications/Toolbox.app)
    const exePath = app.getPath('exe');
    const appMatch = exePath.match(/^(.*?\.app)\/Contents\/MacOS\//);
    const targetApp = appMatch ? appMatch[1] : '/Applications/Toolbox.app';

    const mountDir = path.join(app.getPath('temp'), `toolbox-mount-${Date.now()}`);
    await fs.promises.mkdir(mountDir, { recursive: true });
    await execFileAsync('hdiutil', [
      'attach',
      downloadedDmg,
      '-nobrowse',
      '-readonly',
      '-mountpoint',
      mountDir,
    ]);

    const sourceApp = path.join(mountDir, 'Toolbox.app');
    if (!fs.existsSync(sourceApp)) {
      await execFileAsync('hdiutil', ['detach', mountDir, '-quiet']).catch(() => {});
      throw new Error('Toolbox.app not found inside downloaded DMG');
    }

    const script = [
      `while kill -0 ${process.pid} 2>/dev/null; do sleep 0.3; done`,
      `rm -rf "${targetApp}"`,
      `ditto "${sourceApp}" "${targetApp}"`,
      `xattr -cr "${targetApp}" || true`,
      nextStateJson ? `cat <<'EOF' > "${this.statePath}"\n${nextStateJson}\nEOF` : '',
      `hdiutil detach "${mountDir}" -quiet || true`,
      `rm -f "${downloadedDmg}"`,
      `open "${targetApp}"`,
    ]
      .filter(Boolean)
      .join('\n');

    const child = spawn('/bin/sh', ['-c', script], {
      detached: true,
      stdio: 'ignore',
    });
    child.unref();
    app.quit();
  }
}
