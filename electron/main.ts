import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { ChildProcess, execFile, spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { ScanCache } from './cache';
import { CloudDriveManager } from './cloud';
import { getDrives, getQuickTargets } from './drives';
import { getEnvironmentStatus } from './environment';
import { GitAccountsManager } from './gitAccounts';
import { GoogleDriveManager } from './googleDrive';
import { DeleteHistoryManager } from './history';
import { analyzeDeleteImpact } from './impact';
import { isRunningAsAdmin, scanDirectory } from './scanner';
import { UpdateManager } from './updater';
import { VaultManager } from './vault';
import { startVaultBridgeServer } from './vaultBridge';
import {
  AppSettings,
  CloudProvider,
  DeleteMode,
  DeleteResult,
  DeleteTransactionItem,
  DiskNode,
  DriveInfo,
  GitProvider,
  GoogleOAuthConfig,
  UpdateInfo,
  VaultCategory,
} from './types';

let mainWindow: BrowserWindow | null = null;
let activeScanController: AbortController | null = null;
let activePauseTrigger: (() => void) | null = null;
let activeScanPath: string | null = null;
let activeDeleteChild: ChildProcess | null = null;
let activeDeleteCancelled = false;

let currentViewRoot: DiskNode | null = null;
let cachedDrives: DriveInfo[] = [];
let scanCache: ScanCache | null = null;
let cloudManager: CloudDriveManager | null = null;
let googleManager: GoogleDriveManager | null = null;
let historyManager: DeleteHistoryManager | null = null;
let vaultManager: VaultManager | null = null;
let gitAccountsManager: GitAccountsManager | null = null;
let updateManager: UpdateManager | null = null;

function findNodeByPath(root: DiskNode | null, targetPath: string): DiskNode | undefined {
  if (!root) return undefined;
  const targetNorm = targetPath.startsWith('gdrive://')
    ? targetPath
    : path.resolve(targetPath).toLowerCase();

  function search(node: DiskNode): DiskNode | undefined {
    const nodeNorm = node.path.startsWith('gdrive://')
      ? node.path
      : path.resolve(node.path).toLowerCase();
    if (nodeNorm === targetNorm) return node;
    if (node.isDirectory && node.children) {
      for (const child of node.children) {
        const found = search(child);
        if (found) return found;
      }
    }
    return undefined;
  }

  return search(root);
}

function getAppIconPath(): string | undefined {
  const candidates = [
    path.join(__dirname, '../assets/icon.ico'),
    path.resolve(process.cwd(), 'assets/icon.ico'),
    path.join(__dirname, '../assets/icon.png'),
  ];
  return candidates.find((p) => fs.existsSync(p));
}

function getFastScannerExe(): string | null {
  if (process.platform !== 'win32') return null;
  const candidates = [
    typeof process.resourcesPath === 'string' ? path.join(process.resourcesPath, 'FastScanner.exe') : '',
    path.join(__dirname, 'FastScanner.exe'),
    path.resolve(process.cwd(), 'dist-electron', 'FastScanner.exe'),
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p)) || null;
}

function isProtectedRootOrSystem(resolved: string): boolean {
  if (process.platform === 'win32') {
    const winDir = (process.env.WINDIR || 'C:\\Windows').toLowerCase();
    return /^[a-z]:\\?$/i.test(resolved) || resolved.toLowerCase() === winDir;
  }
  const posixProtected = new Set([
    '/',
    '/System',
    '/Library',
    '/Applications',
    '/bin',
    '/sbin',
    '/usr',
    '/etc',
    '/var',
    '/private',
    '/Volumes',
  ]);
  return posixProtected.has(resolved);
}

function isProtectedSystemPath(resolved: string): boolean {
  if (isProtectedRootOrSystem(resolved)) return true;
  const low = resolved.toLowerCase();
  if (process.platform === 'win32') {
    return (
      low.includes('\\windows\\system32') ||
      low.includes('\\windows\\syswow64') ||
      low.includes('\\windows\\winsxs') ||
      low.includes('\\program files\\') ||
      low.includes('\\program files (x86)\\')
    );
  }
  return (
    resolved.startsWith('/System/') ||
    resolved.startsWith('/usr/') ||
    resolved.startsWith('/bin/') ||
    resolved.startsWith('/sbin/') ||
    resolved.startsWith('/private/var/db/')
  );
}

async function readAppSettings(): Promise<AppSettings> {
  const settingsPath = path.join(app.getPath('userData'), 'settings.json');
  try {
    const raw = await fs.promises.readFile(settingsPath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      deleteMode: parsed.deleteMode === 'recycle' ? 'recycle' : 'permanent',
      autoUpdate: parsed.autoUpdate !== false,
    };
  } catch {
    return { deleteMode: 'permanent', autoUpdate: true };
  }
}

async function writeAppSettings(next: AppSettings): Promise<AppSettings> {
  const settingsPath = path.join(app.getPath('userData'), 'settings.json');
  const clean: AppSettings = {
    deleteMode: next.deleteMode === 'recycle' ? 'recycle' : 'permanent',
    autoUpdate: next.autoUpdate !== false,
  };
  await fs.promises.mkdir(path.dirname(settingsPath), { recursive: true });
  await fs.promises.writeFile(settingsPath, JSON.stringify(clean, null, 2), 'utf8');
  return clean;
}

function createWindow() {
  const iconPath = getAppIconPath();
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1080,
    minHeight: 700,
    backgroundColor: '#0b0f17',
    title: 'DiskLens — Storage & Delete Impact Manager',
    icon: iconPath,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#111827',
      symbolColor: '#94a3b8',
      height: 34,
    },
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';
  const indexHtml = path.join(__dirname, '../dist/index.html');

  if (!app.isPackaged && process.env.NODE_ENV !== 'production') {
    mainWindow.loadURL(devUrl).catch(() => {
      mainWindow?.loadFile(indexHtml);
    });
  } else {
    mainWindow.loadFile(indexHtml);
  }
}

app.whenReady().then(() => {
  if (process.platform === 'win32') {
    app.setAppUserModelId('com.disklens.app');
  }
  const userData = app.getPath('userData');
  scanCache = new ScanCache(userData);
  cloudManager = new CloudDriveManager(userData);
  googleManager = new GoogleDriveManager(userData);
  historyManager = new DeleteHistoryManager(userData);
  vaultManager = new VaultManager(userData);
  gitAccountsManager = new GitAccountsManager(userData);
  updateManager = new UpdateManager(userData, (info: UpdateInfo) => {
    mainWindow?.webContents.send('update:status', info);
  });
  vaultManager.onChange(() => {
    mainWindow?.webContents.send('vault:changed');
  });
  startVaultBridgeServer(vaultManager);
  createWindow();

  readAppSettings().then((settings) => {
    if (settings.autoUpdate) {
      setTimeout(() => {
        updateManager?.checkForUpdates().catch(() => {});
      }, 3000);
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.handle('history:list', async () => {
  return historyManager ? historyManager.list() : [];
});

ipcMain.handle('history:clear', async () => {
  return historyManager ? historyManager.clear() : true;
});

ipcMain.handle('settings:get', async () => {
  return readAppSettings();
});

ipcMain.handle('settings:save', async (_event, next: AppSettings) => {
  const saved = await writeAppSettings(next);
  if (saved.autoUpdate) {
    updateManager?.checkForUpdates().catch(() => {});
  }
  return saved;
});

ipcMain.handle('update:getStatus', async () => {
  return updateManager ? updateManager.getStatus() : null;
});

ipcMain.handle('update:check', async () => {
  return updateManager ? updateManager.checkForUpdates() : null;
});

ipcMain.handle('update:downloadAndInstall', async () => {
  if (!updateManager) throw new Error('Update manager not ready');
  return updateManager.downloadAndInstall();
});

ipcMain.handle('update:ignore', async () => {
  return updateManager ? updateManager.ignoreUpdate() : null;
});

ipcMain.handle('env:getStatus', async () => {
  return getEnvironmentStatus();
});

ipcMain.handle('vault:getSnapshot', async () => {
  if (!vaultManager) throw new Error('Vault not initialized');
  return vaultManager.getSnapshot();
});

ipcMain.handle(
  'vault:upsertEntry',
  async (
    _event,
    input: {
      id?: string;
      serviceName: string;
      domain: string;
      url?: string;
      username: string;
      password: string;
      category?: VaultCategory;
      notes?: string;
      passwordUpdatedAt?: number;
    }
  ) => {
    if (!vaultManager) throw new Error('Vault not initialized');
    return vaultManager.upsertEntry(input);
  }
);

ipcMain.handle('vault:deleteEntry', async (_event, id: string) => {
  if (!vaultManager) return false;
  return vaultManager.deleteEntry(id);
});

ipcMain.handle('vault:clearAttempts', async () => {
  if (!vaultManager) return false;
  return vaultManager.clearAttempts();
});

ipcMain.handle('vault:getExtensionDir', async () => {
  const candidates = [
    typeof process.resourcesPath === 'string' ? path.join(process.resourcesPath, 'browser-extension') : '',
    path.resolve(process.cwd(), 'browser-extension'),
    path.resolve(__dirname, '..', 'browser-extension'),
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p)) || candidates[0];
});

ipcMain.handle('git:getSnapshot', async () => {
  if (!gitAccountsManager) throw new Error('Git Accounts not initialized');
  return gitAccountsManager.getSnapshot();
});

ipcMain.handle(
  'git:upsertAccount',
  async (
    _event,
    input: {
      id?: string;
      label: string;
      provider: GitProvider;
      host: string;
      username: string;
      commitName: string;
      commitEmail: string;
      sshKeyPath: string;
    }
  ) => {
    if (!gitAccountsManager) throw new Error('Git Accounts not initialized');
    return gitAccountsManager.upsertAccount(input);
  }
);

ipcMain.handle('git:setAccountEnabled', async (_event, id: string, enabled: boolean) => {
  if (!gitAccountsManager) throw new Error('Git Accounts not initialized');
  return gitAccountsManager.setAccountEnabled(id, enabled);
});

ipcMain.handle('git:deleteAccount', async (_event, id: string) => {
  if (!gitAccountsManager) throw new Error('Git Accounts not initialized');
  return gitAccountsManager.deleteAccount(id);
});

ipcMain.handle('git:generateKey', async (_event, input: { label: string; email: string }) => {
  if (!gitAccountsManager) throw new Error('Git Accounts not initialized');
  return gitAccountsManager.generateEd25519Key(input);
});

ipcMain.handle('git:readPublicKey', async (_event, sshKeyPath: string) => {
  if (!gitAccountsManager) throw new Error('Git Accounts not initialized');
  return gitAccountsManager.readPublicKey(sshKeyPath);
});

ipcMain.handle('git:listExistingKeys', async () => {
  if (!gitAccountsManager) return [];
  return gitAccountsManager.listExistingSshKeys();
});

ipcMain.handle('git:pickSshKey', async () => {
  if (!mainWindow) return null;
  const defaultPath = gitAccountsManager ? gitAccountsManager.getSshDir() : os.homedir();
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Select Private SSH Key',
    defaultPath: fs.existsSync(defaultPath) ? defaultPath : os.homedir(),
    properties: ['openFile', 'showHiddenFiles'],
  });
  if (res.canceled || res.filePaths.length === 0) return null;
  const picked = res.filePaths[0];
  return picked.endsWith('.pub') ? picked.slice(0, -4) : picked;
});

ipcMain.handle('git:testConnection', async (_event, id: string) => {
  if (!gitAccountsManager) throw new Error('Git Accounts not initialized');
  return gitAccountsManager.testConnection(id);
});

ipcMain.handle('git:inspectRepo', async (_event, repoPath: string) => {
  if (!gitAccountsManager) throw new Error('Git Accounts not initialized');
  return gitAccountsManager.inspectRepo(repoPath);
});

ipcMain.handle(
  'git:convertRemoteToSsh',
  async (_event, repoPath: string, remoteName: string, sshUrl: string) => {
    if (!gitAccountsManager) throw new Error('Git Accounts not initialized');
    return gitAccountsManager.convertRemoteToSsh(repoPath, remoteName, sshUrl);
  }
);

ipcMain.handle(
  'git:loginWithBrowser',
  async (
    _event,
    input: { provider: GitProvider; host?: string; label?: string }
  ): Promise<{ cancelled?: boolean; account?: unknown; publicKey?: string; keyUploaded?: boolean }> => {
    if (!gitAccountsManager) throw new Error('Git Accounts not initialized');

    const provider = input.provider;
    const host =
      (input.host || '').trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '') ||
      (provider === 'github' ? 'github.com' : provider === 'gitlab' ? 'gitlab.com' : '');
    if (!host) throw new Error('Host is required for self-hosted Git');

    const loginUrl =
      provider === 'github'
        ? `https://${host}/login`
        : provider === 'gitlab'
          ? `https://${host}/users/sign_in`
          : `https://${host}/`;

    const authWin = new BrowserWindow({
      width: 520,
      height: 700,
      parent: mainWindow ?? undefined,
      title: `Sign in to ${host}`,
      autoHideMenuBar: true,
      backgroundColor: '#0f172a',
      webPreferences: {
        partition: `git-login-${Date.now()}`,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    return new Promise((resolve, reject) => {
      let settled = false;
      let checking = false;

      const finish = (fn: () => void) => {
        if (settled) return;
        settled = true;
        fn();
      };

      authWin.on('closed', () => {
        finish(() => resolve({ cancelled: true }));
      });

      const tryExtractProfile = async () => {
        if (settled || checking || authWin.isDestroyed()) return;
        checking = true;
        try {
          const currentUrl = authWin.webContents.getURL();
          if (
            currentUrl.includes('/login') ||
            currentUrl.includes('/session') ||
            currentUrl.includes('/users/sign_in') ||
            currentUrl.includes('/two-factor')
          ) {
            return;
          }

          const profile = await authWin.webContents.executeJavaScript(`
            (async () => {
              // 1. GitHub / GitHub Enterprise
              const ghUser = document.querySelector('meta[name="user-login"]')?.getAttribute('content')?.trim();
              if (ghUser) {
                let commitName = ghUser;
                let commitEmail = ghUser + '@users.noreply.github.com';
                try {
                  const profRes = await fetch('/settings/profile', { credentials: 'include' });
                  if (profRes.ok) {
                    const html = await profRes.text();
                    const doc = new DOMParser().parseFromString(html, 'text/html');
                    const nameVal = doc.querySelector('#user_profile_name')?.getAttribute('value')?.trim();
                    if (nameVal) commitName = nameVal;
                  }
                } catch {}
                try {
                  const emailRes = await fetch('/settings/emails', { credentials: 'include' });
                  if (emailRes.ok) {
                    const html = await emailRes.text();
                    const m = html.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}/);
                    if (m && m[0]) commitEmail = m[0];
                  }
                } catch {}
                return { username: ghUser, commitName, commitEmail };
              }

              // 2. GitLab / Self-hosted GitLab
              try {
                const glRes = await fetch('/api/v4/user', { credentials: 'include' });
                if (glRes.ok) {
                  const u = await glRes.json();
                  if (u && u.username) {
                    return {
                      username: u.username,
                      commitName: u.name || u.username,
                      commitEmail: u.email || u.commit_email || (u.username + '@users.noreply.' + location.hostname),
                    };
                  }
                }
              } catch {}

              // 3. Gitea / Forgejo
              try {
                const gtRes = await fetch('/api/v1/user', { credentials: 'include' });
                if (gtRes.ok) {
                  const u = await gtRes.json();
                  if (u && (u.login || u.username)) {
                    const uname = u.login || u.username;
                    return {
                      username: uname,
                      commitName: u.full_name || uname,
                      commitEmail: u.email || (uname + '@noreply.' + location.hostname),
                    };
                  }
                }
              } catch {}

              return null;
            })();
          `);

          if (profile && profile.username) {
            const label =
              (input.label || '').trim() ||
              `${provider === 'github' ? 'GitHub' : provider === 'gitlab' ? 'GitLab' : host} (${profile.username})`;
            const { sshKeyPath, publicKey } = await gitAccountsManager!.generateEd25519Key({
              label: `${provider}_${profile.username}`,
              email: profile.commitEmail,
            });

            // Try to auto-register the new public key in the authenticated browser session
            const keyTitle = `Toolbox (${os.hostname()})`;
            let keyUploaded = false;
            try {
              keyUploaded = await authWin.webContents.executeJavaScript(`
                (async () => {
                  const title = ${JSON.stringify(keyTitle)};
                  const pubKey = ${JSON.stringify(publicKey)};
                  const prov = ${JSON.stringify(provider)};
                  try {
                    if (prov === 'github') {
                      const newRes = await fetch('/settings/ssh/new', { credentials: 'include' });
                      if (!newRes.ok || newRes.url.includes('/sudo')) return false;
                      const html = await newRes.text();
                      const doc = new DOMParser().parseFromString(html, 'text/html');
                      const form = doc.querySelector('form[action*="/settings/keys"], form[action*="/settings/public_keys"]');
                      const token = form?.querySelector('input[name="authenticity_token"]')?.getAttribute('value');
                      if (!form || !token) return false;
                      const body = new URLSearchParams();
                      body.set('authenticity_token', token);
                      body.set('user_public_key[title]', title);
                      body.set('user_public_key[key]', pubKey);
                      const action = form.getAttribute('action') || '/settings/keys';
                      const postRes = await fetch(action, {
                        method: 'POST',
                        credentials: 'include',
                        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                        body: body.toString(),
                      });
                      return postRes.ok && !postRes.url.includes('/sudo') && !postRes.url.includes('/login');
                    }
                    if (prov === 'gitlab') {
                      const csrf = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
                      const glRes = await fetch('/api/v4/user/keys', {
                        method: 'POST',
                        credentials: 'include',
                        headers: {
                          'Content-Type': 'application/json',
                          ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
                        },
                        body: JSON.stringify({ title, key: pubKey }),
                      });
                      return glRes.ok;
                    }
                    const gtRes = await fetch('/api/v1/user/keys', {
                      method: 'POST',
                      credentials: 'include',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ title, key: pubKey }),
                    });
                    return gtRes.ok;
                  } catch {
                    return false;
                  }
                })();
              `);
            } catch {
              keyUploaded = false;
            }

            const account = await gitAccountsManager!.upsertAccount({
              label,
              provider,
              host,
              username: profile.username,
              commitName: profile.commitName,
              commitEmail: profile.commitEmail,
              sshKeyPath,
            });
            // Auto-enable the newly added account so it is immediately ready
            await gitAccountsManager!.setAccountEnabled(account.id, true);
            finish(() => {
              if (!authWin.isDestroyed()) authWin.close();
              resolve({ account, publicKey, keyUploaded: Boolean(keyUploaded) });
            });
          }
        } catch (err) {
          finish(() => {
            if (!authWin.isDestroyed()) authWin.close();
            reject(err);
          });
        } finally {
          checking = false;
        }
      };

      authWin.webContents.on('did-finish-load', () => {
        void tryExtractProfile();
      });
      authWin.webContents.on('did-navigate-in-page', () => {
        void tryExtractProfile();
      });

      void authWin.loadURL(loginUrl);
    });
  }
);

ipcMain.handle('app:openExternal', async (_event, url: string) => {
  if (url.startsWith('https://') || url.startsWith('http://')) {
    await shell.openExternal(url);
    return true;
  }
  return false;
});

ipcMain.handle('app:isAdmin', async () => {
  return isRunningAsAdmin();
});

ipcMain.handle('app:relaunchAsAdmin', async () => {
  if (process.platform !== 'win32') return false;
  const exe = process.execPath;
  const appPath = app.getAppPath();
  const args = app.isPackaged ? [] : [appPath];
  const argList = args.map((a) => `'${a.replace(/'/g, "''")}'`).join(',');
  const psCmd =
    args.length > 0
      ? `Start-Process -FilePath '${exe.replace(/'/g, "''")}' -ArgumentList ${argList} -Verb RunAs`
      : `Start-Process -FilePath '${exe.replace(/'/g, "''")}' -Verb RunAs`;

  return new Promise<boolean>((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psCmd], (err) => {
      if (err) {
        resolve(false);
      } else {
        app.quit();
        resolve(true);
      }
    });
  });
});

ipcMain.handle('drives:overview', async () => {
  const [drives, quickTargets] = await Promise.all([
    getDrives(),
    Promise.resolve(getQuickTargets()),
  ]);
  cachedDrives = drives;
  const localClouds = cloudManager ? await cloudManager.listAll(drives) : [];
  const googleAccounts = googleManager ? await googleManager.listAccounts() : [];
  return { drives, quickTargets, cloudDrives: localClouds, googleAccounts };
});

ipcMain.handle('google:getConfig', async () => {
  return googleManager ? googleManager.getOAuthConfig() : null;
});

ipcMain.handle('google:setConfig', async (_event, cfg: GoogleOAuthConfig) => {
  if (!googleManager) return false;
  await googleManager.setOAuthConfig(cfg);
  return true;
});

ipcMain.handle('google:connect', async () => {
  if (!googleManager) throw new Error('Google Drive manager not ready');
  return googleManager.connectAccountWithOAuth();
});

ipcMain.handle('google:disconnect', async (_event, accountId: string) => {
  if (!googleManager) return false;
  return googleManager.removeAccount(accountId);
});

ipcMain.handle(
  'cloud:add',
  async (_event, input: { provider: CloudProvider; label: string; path: string }) => {
    if (!cloudManager) throw new Error('Cloud manager not ready');
    return cloudManager.addCustom(input);
  }
);

ipcMain.handle('cloud:remove', async (_event, id: string) => {
  if (!cloudManager) return false;
  return cloudManager.removeCustom(id);
});

ipcMain.handle('dialog:pickFolder', async () => {
  if (!mainWindow) return null;
  const res = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory'],
    title: 'Select Folder or Drive to Analyze',
  });
  if (res.canceled || res.filePaths.length === 0) return null;
  return res.filePaths[0];
});

ipcMain.handle('scan:getCached', async (_event, targetPath: string) => {
  if (!scanCache) return null;
  const cached = await scanCache.get(targetPath);
  if (cached) {
    currentViewRoot = cached.root;
  }
  return cached;
});

ipcMain.handle('scan:setViewRoot', async (_event, root: DiskNode | null) => {
  currentViewRoot = root;
  return true;
});

ipcMain.handle(
  'scan:start',
  async (_event, targetPath: string, resumeStatePath?: string) => {
    if (activeScanController) {
      activeScanController.abort();
    }
    const controller = new AbortController();
    activeScanController = controller;
    activeScanPath = targetPath;
    activePauseTrigger = null;

    try {
      let result;
      if (targetPath.startsWith('gdrive://')) {
        if (!googleManager) throw new Error('Google Drive manager not ready');
        const accountId = targetPath.replace('gdrive://', '').split('/')[0];
        result = await googleManager.scanGoogleDrive(accountId, {
          signal: controller.signal,
          onProgress: (progress) => {
            mainWindow?.webContents.send('scan:progress', { targetPath, ...progress });
          },
        });
      } else {
        result = await scanDirectory(targetPath, {
          signal: controller.signal,
          resumeStatePath,
          pauseSignal: {
            onPause: (fn) => {
              activePauseTrigger = fn;
            },
          },
          onProgress: (progress) => {
            mainWindow?.webContents.send('scan:progress', { targetPath, ...progress });
          },
        });
      }

      if (!result.scannedAt) result.scannedAt = Date.now();
      result.isCached = false;

      if (scanCache) {
        result = await scanCache.set(targetPath, result);
      }
      return { ok: true, result };
    } catch (err) {
      if (err instanceof Error && err.message === 'SCAN_ABORTED') {
        return { ok: false, aborted: true, error: 'Scan stopped' };
      }
      return {
        ok: false,
        aborted: false,
        error: err instanceof Error ? err.message : 'Failed to scan directory',
      };
    } finally {
      if (activeScanController === controller) {
        activeScanController = null;
        activeScanPath = null;
        activePauseTrigger = null;
      }
    }
  }
);

ipcMain.handle('scan:pause', async () => {
  if (activePauseTrigger) {
    activePauseTrigger();
    return true;
  }
  return false;
});

ipcMain.handle('scan:cancel', async () => {
  if (activeScanController) {
    activeScanController.abort();
    activeScanController = null;
    activeScanPath = null;
    activePauseTrigger = null;
  }
  return true;
});

ipcMain.handle('impact:analyze', async (_event, targetPath: string) => {
  if (targetPath.startsWith('gdrive://') && googleManager) {
    const node = findNodeByPath(currentViewRoot, targetPath);
    if (!node) {
      return analyzeDeleteImpact(targetPath);
    }
    const accountId = node.cloudAccountId || targetPath.replace('gdrive://', '').split('/')[0];
    const accounts = await googleManager.listAccounts();
    const acc = accounts.find((a) => a.id === accountId);
    return googleManager.analyzeCloudDeleteImpact(
      node,
      acc?.quotaLimitBytes ?? 0,
      currentViewRoot?.size ?? 0
    );
  }

  const resolved = path.resolve(targetPath);
  const cachedNode = findNodeByPath(currentViewRoot, resolved);
  const parentPath = path.dirname(resolved);
  const parentNode =
    parentPath !== resolved ? findNodeByPath(currentViewRoot, parentPath) : undefined;

  const driveRoot = path.parse(resolved).root.toLowerCase();
  const matchingDrive = cachedDrives.find((d) => d.letter.toLowerCase() === driveRoot);

  return analyzeDeleteImpact(resolved, {
    cachedNode,
    parentBytes: parentNode?.size ?? currentViewRoot?.size ?? 0,
    driveBytes: matchingDrive?.totalBytes ?? 0,
    onProgress: (progress) => {
      mainWindow?.webContents.send('impact:progress', progress);
    },
  });
});

async function runFastNativeDelete(
  mode: DeleteMode,
  paths: string[],
  onProgress?: (
    idx: number,
    total: number,
    filesDeleted: number,
    bytesFreed: number,
    curPath: string,
    completedCount: number
  ) => void
): Promise<{
  deleted: string[];
  failed: string[];
  cancelled?: boolean;
  liveBytesFreed: number;
  filesDeleted: number;
}> {
  const exe = getFastScannerExe();
  if (paths.length === 0) {
    return { deleted: [], failed: paths, liveBytesFreed: 0, filesDeleted: 0 };
  }
  if (!exe) {
    // Cross-platform fallback (macOS / Linux / when FastScanner.exe is unavailable)
    activeDeleteCancelled = false;
    const deleted: string[] = [];
    const failed: string[] = [];
    let filesDeleted = 0;
    let liveBytesFreed = 0;

    for (let i = 0; i < paths.length; i++) {
      if (activeDeleteCancelled) {
        return { deleted, failed, cancelled: true, liveBytesFreed, filesDeleted };
      }
      const target = paths[i];
      try {
        let itemSize = 0;
        try {
          const st = await fs.promises.lstat(target);
          if (st.isFile()) itemSize = st.size;
        } catch {
          // ignore stat errors
        }
        if (mode === 'recycle') {
          await shell.trashItem(target);
        } else {
          await fs.promises.rm(target, { recursive: true, force: false, maxRetries: 1, retryDelay: 50 });
        }
        deleted.push(target);
        filesDeleted += 1;
        liveBytesFreed += itemSize;
      } catch {
        failed.push(target);
      }
      if (onProgress) {
        onProgress(i + 1, paths.length, filesDeleted, liveBytesFreed, target, deleted.length);
      }
    }
    return { deleted, failed, liveBytesFreed, filesDeleted };
  }

  const listFile = path.join(os.tmpdir(), `disklens-del-${process.pid}-${Date.now()}.txt`);
  await fs.promises.writeFile(listFile, paths.join('\n'), 'utf8');
  activeDeleteCancelled = false;
  const completedPaths: string[] = [];
  let lastFiles = 0;
  let lastBytes = 0;

  try {
    const stdout = await new Promise<string>((resolve, reject) => {
      const child = spawn(exe, ['--delete', mode, listFile], {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      activeDeleteChild = child;
      let out = '';
      let errBuf = '';
      let lastIdx = 0;
      let lastTotal = paths.length;
      let lastPath = paths[0] || '';

      child.stdout.on('data', (c: Buffer) => {
        out += c.toString('utf8');
      });
      child.stderr.on('data', (c: Buffer) => {
        errBuf += c.toString('utf8');
        let idx: number;
        while ((idx = errBuf.indexOf('\n')) !== -1) {
          const line = errBuf.slice(0, idx).trim();
          errBuf = errBuf.slice(idx + 1);
          if (line.startsWith('DEL_DONE|')) {
            const donePath = line.slice('DEL_DONE|'.length);
            if (donePath) completedPaths.push(donePath);
            if (onProgress) {
              onProgress(lastIdx, lastTotal, lastFiles, lastBytes, lastPath, completedPaths.length);
            }
          } else if (line.startsWith('DEL_PROGRESS|') && onProgress) {
            const parts = line.split('|');
            if (parts.length >= 6) {
              lastIdx = Number(parts[1]) || 0;
              lastTotal = Number(parts[2]) || paths.length;
              lastFiles = Number(parts[3]) || 0;
              lastBytes = Number(parts[4]) || 0;
              lastPath = parts.slice(5).join('|');
              onProgress(lastIdx, lastTotal, lastFiles, lastBytes, lastPath, completedPaths.length);
            } else if (parts.length >= 5) {
              lastIdx = Number(parts[1]) || 0;
              lastTotal = Number(parts[2]) || paths.length;
              lastFiles = Number(parts[3]) || 0;
              lastPath = parts.slice(4).join('|');
              onProgress(lastIdx, lastTotal, lastFiles, lastBytes, lastPath, completedPaths.length);
            }
          }
        }
      });
      child.on('error', (err) => {
        if (activeDeleteChild === child) activeDeleteChild = null;
        reject(err);
      });
      child.on('exit', (code) => {
        if (activeDeleteChild === child) activeDeleteChild = null;
        if (activeDeleteCancelled) {
          resolve(
            JSON.stringify({
              deleted: completedPaths,
              failed: [],
              cancelled: true,
            })
          );
        } else if (code === 0) {
          resolve(out.trim());
        } else {
          reject(new Error(`FastDelete exited with code ${code}`));
        }
      });
    });

    const parsed = JSON.parse(stdout) as {
      deleted?: string[];
      failed?: string[];
      cancelled?: boolean;
    };
    return {
      deleted: parsed.deleted || [],
      failed: parsed.failed || [],
      cancelled: parsed.cancelled,
      liveBytesFreed: lastBytes,
      filesDeleted: lastFiles,
    };
  } finally {
    fs.promises.unlink(listFile).catch(() => {});
  }
}

ipcMain.handle('file:cancelDelete', async () => {
  activeDeleteCancelled = true;
  if (activeDeleteChild) {
    const pid = activeDeleteChild.pid;
    try {
      activeDeleteChild.kill('SIGKILL');
    } catch {
      // ignore
    }
    if (pid && process.platform === 'win32') {
      execFile('taskkill', ['/F', '/T', '/PID', String(pid)], () => {});
    }
    activeDeleteChild = null;
  }
  return true;
});

ipcMain.handle(
  'file:deletePermanent',
  async (_event, targetPath: string, modeOverride?: DeleteMode): Promise<DeleteResult> => {
    const resolved = path.resolve(targetPath);

    if (isProtectedRootOrSystem(resolved)) {
      return {
        success: false,
        deletedPath: resolved,
        freedBytes: 0,
        error: 'Refusing to delete a protected OS or root directory.',
      };
    }

    const settings = await readAppSettings();
    const mode = modeOverride ?? settings.deleteMode;
    const cachedNode = findNodeByPath(currentViewRoot, resolved);
    const estimatedBytes = cachedNode?.size ?? 0;

    try {
      const { deleted, filesDeleted, liveBytesFreed } = await runFastNativeDelete(mode, [resolved]);
      const ok = deleted.length > 0;
      if (!ok && mode === 'permanent') {
        await fs.promises.rm(resolved, { recursive: true, force: false, maxRetries: 1, retryDelay: 50 });
      }
      const actualFreed = Math.max(estimatedBytes, liveBytesFreed);
      await historyManager?.add({
        id: `tx-${Date.now()}`,
        timestamp: Date.now(),
        kind: 'single',
        mode,
        status: 'completed',
        targetSummary: resolved,
        requestedBytes: estimatedBytes,
        freedBytes: actualFreed,
        remainingBytes: 0,
        filesDeleted: Math.max(1, filesDeleted),
        deletedCount: 1,
        failedCount: 0,
        items: [{ path: resolved, size: estimatedBytes, status: 'deleted' }],
      });
      return {
        success: true,
        deletedPath: resolved,
        freedBytes: actualFreed,
        trashed: mode === 'recycle',
      };
    } catch (err) {
      await historyManager?.add({
        id: `tx-${Date.now()}`,
        timestamp: Date.now(),
        kind: 'single',
        mode,
        status: 'failed',
        targetSummary: resolved,
        requestedBytes: estimatedBytes,
        freedBytes: 0,
        remainingBytes: estimatedBytes,
        filesDeleted: 0,
        deletedCount: 0,
        failedCount: 1,
        items: [{ path: resolved, size: estimatedBytes, status: 'failed' }],
      });
      return {
        success: false,
        deletedPath: resolved,
        freedBytes: 0,
        error: err instanceof Error ? err.message : 'Failed to delete item',
      };
    }
  }
);

ipcMain.handle(
  'file:deleteCloud',
  async (
    _event,
    input: { accountId: string; fileId: string; permanent: boolean; estimatedBytes: number; targetPath: string }
  ): Promise<DeleteResult> => {
    if (!googleManager) {
      return {
        success: false,
        deletedPath: input.targetPath,
        freedBytes: 0,
        error: 'Google Drive manager not ready',
      };
    }
    const res = await googleManager.deleteCloudFile(
      input.accountId,
      input.fileId,
      input.permanent,
      input.estimatedBytes,
      input.targetPath
    );
    await historyManager?.add({
      id: `tx-${Date.now()}`,
      timestamp: Date.now(),
      kind: 'cloud',
      mode: input.permanent ? 'cloud_permanent' : 'cloud_trash',
      status: res.success ? 'completed' : 'failed',
      targetSummary: input.targetPath,
      requestedBytes: input.estimatedBytes,
      freedBytes: res.success ? input.estimatedBytes : 0,
      remainingBytes: res.success ? 0 : input.estimatedBytes,
      filesDeleted: res.success ? 1 : 0,
      deletedCount: res.success ? 1 : 0,
      failedCount: res.success ? 0 : 1,
      items: [{ path: input.targetPath, size: input.estimatedBytes, status: res.success ? 'deleted' : 'failed' }],
    });
    return res;
  }
);

ipcMain.handle(
  'file:deleteSafeBatch',
  async (
    _event,
    items: { path: string; size: number }[],
    modeOverride?: DeleteMode
  ): Promise<{
    deletedPaths: string[];
    freedBytes: number;
    remainingBytes: number;
    requestedBytes: number;
    filesDeleted: number;
    failed: { path: string; error: string }[];
    cancelled?: boolean;
  }> => {
    const settings = await readAppSettings();
    const mode = modeOverride ?? settings.deleteMode;

    const safeItems: { path: string; size: number }[] = [];
    const failed: { path: string; error: string }[] = [];
    const sizeByPath = new Map<string, number>();
    let totalRequestedBytes = 0;

    for (const item of items) {
      const resolved = path.resolve(item.path);
      totalRequestedBytes += item.size;
      if (isProtectedSystemPath(resolved)) {
        failed.push({ path: resolved, error: 'Protected system path' });
      } else {
        safeItems.push({ path: resolved, size: item.size });
        sizeByPath.set(resolved.toLowerCase(), item.size);
      }
    }

    const { deleted, failed: nativeFailed, cancelled, liveBytesFreed, filesDeleted } =
      await runFastNativeDelete(
        mode,
        safeItems.map((i) => i.path),
        (current, total, filesDone, liveBytes, curPath, completedCount) => {
          let completedBytes = 0;
          for (let k = 0; k < Math.min(completedCount, safeItems.length); k++) {
            completedBytes += safeItems[k].size;
          }
          mainWindow?.webContents.send('cleanup:progress', {
            current,
            total,
            filesDeleted: filesDone,
            currentPath: curPath,
            freedBytes: Math.max(liveBytes, completedBytes),
          });
        }
      );

    let completedBytes = 0;
    const deletedSet = new Set(deleted.map((d) => d.toLowerCase()));
    for (const d of deleted) {
      completedBytes += sizeByPath.get(d.toLowerCase()) || 0;
    }
    const failedSet = new Set(nativeFailed.map((f) => f.toLowerCase()));
    for (const f of nativeFailed) {
      failed.push({ path: f, error: 'In use by another process or access denied' });
    }

    const freedBytes = Math.min(totalRequestedBytes, Math.max(completedBytes, liveBytesFreed));
    const remainingBytes = Math.max(0, totalRequestedBytes - freedBytes);

    const txItems: DeleteTransactionItem[] = safeItems.slice(0, 100).map((it) => {
      const low = it.path.toLowerCase();
      if (deletedSet.has(low)) return { path: it.path, size: it.size, status: 'deleted' };
      if (failedSet.has(low)) return { path: it.path, size: it.size, status: 'failed' };
      return { path: it.path, size: it.size, status: cancelled ? 'partial' : 'skipped' };
    });

    await historyManager?.add({
      id: `tx-${Date.now()}`,
      timestamp: Date.now(),
      kind: 'batch',
      mode,
      status: cancelled ? 'cancelled' : 'completed',
      targetSummary: `${safeItems.length} Safe Item(s)`,
      requestedBytes: totalRequestedBytes,
      freedBytes,
      remainingBytes,
      filesDeleted,
      deletedCount: deleted.length,
      failedCount: failed.length,
      items: txItems,
    });

    return {
      deletedPaths: deleted,
      freedBytes,
      remainingBytes,
      requestedBytes: totalRequestedBytes,
      filesDeleted,
      failed,
      cancelled,
    };
  }
);

ipcMain.handle('shell:showInFolder', async (_event, targetPath: string) => {
  if (targetPath.startsWith('http://') || targetPath.startsWith('https://')) {
    await shell.openExternal(targetPath);
    return true;
  }
  shell.showItemInFolder(path.resolve(targetPath));
  return true;
});
