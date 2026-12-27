import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { shell } from 'electron';
import { categorizeExtension } from './categories';
import {
  CategorySummary,
  DeleteImpactReport,
  DeleteResult,
  DiskNode,
  ExtensionBreakdown,
  FileCategory,
  GoogleAccount,
  GoogleOAuthConfig,
  SafetyWarning,
  ScanProgress,
  ScanResult,
} from './types';

interface StoredGoogleAccount extends GoogleAccount {
  refreshToken: string;
  accessToken?: string;
  expiresAt?: number;
}

function base64Url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export class GoogleDriveManager {
  private accountsPath: string;
  private oauthConfigPath: string;

  constructor(userDataDir: string) {
    this.accountsPath = path.join(userDataDir, 'google-accounts.json');
    this.oauthConfigPath = path.join(userDataDir, 'google-oauth.json');
  }

  async getOAuthConfig(): Promise<GoogleOAuthConfig | null> {
    if (process.env.GOOGLE_CLIENT_ID) {
      return {
        clientId: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET || undefined,
      };
    }
    try {
      const raw = await fs.promises.readFile(this.oauthConfigPath, 'utf8');
      const parsed = JSON.parse(raw) as GoogleOAuthConfig;
      if (parsed && parsed.clientId) return parsed;
    } catch {
      // No saved OAuth config found
    }
    return null;
  }

  async setOAuthConfig(config: GoogleOAuthConfig): Promise<void> {
    await fs.promises.mkdir(path.dirname(this.oauthConfigPath), { recursive: true });
    await fs.promises.writeFile(
      this.oauthConfigPath,
      JSON.stringify({ clientId: config.clientId.trim(), clientSecret: config.clientSecret?.trim() || undefined }, null, 2),
      'utf8'
    );
  }

  private async readAccounts(): Promise<StoredGoogleAccount[]> {
    try {
      const raw = await fs.promises.readFile(this.accountsPath, 'utf8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private async writeAccounts(list: StoredGoogleAccount[]): Promise<void> {
    await fs.promises.mkdir(path.dirname(this.accountsPath), { recursive: true });
    await fs.promises.writeFile(this.accountsPath, JSON.stringify(list, null, 2), 'utf8');
  }

  async listAccounts(): Promise<GoogleAccount[]> {
    const stored = await this.readAccounts();
    return stored.map(({ refreshToken: _rt, accessToken: _at, expiresAt: _ex, ...pub }) => pub);
  }

  async removeAccount(accountId: string): Promise<boolean> {
    const stored = await this.readAccounts();
    await this.writeAccounts(stored.filter((a) => a.id !== accountId));
    return true;
  }

  private async getValidAccessToken(accountId: string): Promise<string> {
    const accounts = await this.readAccounts();
    const acc = accounts.find((a) => a.id === accountId);
    if (!acc) throw new Error('Google account not found');

    if (acc.accessToken && acc.expiresAt && acc.expiresAt > Date.now() + 60000) {
      return acc.accessToken;
    }

    const cfg = await this.getOAuthConfig();
    if (!cfg?.clientId) throw new Error('Google OAuth Client ID is not configured');

    const params = new URLSearchParams({
      client_id: cfg.clientId,
      refresh_token: acc.refreshToken,
      grant_type: 'refresh_token',
    });
    if (cfg.clientSecret) params.set('client_secret', cfg.clientSecret);

    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
    });
    const data = (await res.json()) as {
      access_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    };
    if (!res.ok || !data.access_token) {
      throw new Error(data.error_description || data.error || 'Failed to refresh Google access token');
    }

    acc.accessToken = data.access_token;
    acc.expiresAt = Date.now() + (data.expires_in || 3600) * 1000;
    await this.writeAccounts(accounts);
    return acc.accessToken;
  }

  async connectAccountWithOAuth(): Promise<GoogleAccount> {
    const cfg = await this.getOAuthConfig();
    if (!cfg?.clientId) {
      throw new Error('OAUTH_NOT_CONFIGURED');
    }

    const codeVerifier = base64Url(crypto.randomBytes(32));
    const codeChallenge = base64Url(crypto.createHash('sha256').update(codeVerifier).digest());
    const state = base64Url(crypto.randomBytes(16));

    const { code, redirectUri } = await new Promise<{ code: string; redirectUri: string }>(
      (resolve, reject) => {
        const server = http.createServer((req, res) => {
          try {
            const url = new URL(req.url || '/', 'http://127.0.0.1');
            if (url.pathname !== '/callback') {
              res.writeHead(404);
              res.end('Not found');
              return;
            }
            const err = url.searchParams.get('error');
            const returnedState = url.searchParams.get('state');
            const authCode = url.searchParams.get('code');

            if (err) {
              res.writeHead(200, { 'Content-Type': 'text/html' });
              res.end('<h3>Google sign-in was cancelled or denied. You can close this tab.</h3>');
              server.close();
              reject(new Error(`Google OAuth error: ${err}`));
              return;
            }
            if (!authCode || returnedState !== state) {
              res.writeHead(400, { 'Content-Type': 'text/html' });
              res.end('<h3>Invalid OAuth state. Please try again.</h3>');
              server.close();
              reject(new Error('Invalid OAuth state'));
              return;
            }

            const port = (server.address() as { port: number } | null)?.port;
            res.writeHead(200, { 'Content-Type': 'text/html' });
            res.end(
              '<body style="font-family:sans-serif;background:#0b0f17;color:#f1f5f9;display:flex;align-items:center;justify-content:center;height:100vh;"><div><h2>Connected to DiskLens</h2><p>You can close this browser tab and return to DiskLens.</p></div></body>'
            );
            server.close();
            resolve({ code: authCode, redirectUri: `http://127.0.0.1:${port}/callback` });
          } catch (e) {
            server.close();
            reject(e);
          }
        });

        server.listen(0, '127.0.0.1', () => {
          const port = (server.address() as { port: number }).port;
          const rUri = `http://127.0.0.1:${port}/callback`;
          const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
          authUrl.searchParams.set('client_id', cfg.clientId);
          authUrl.searchParams.set('redirect_uri', rUri);
          authUrl.searchParams.set('response_type', 'code');
          authUrl.searchParams.set('scope', 'https://www.googleapis.com/auth/drive openid email profile');
          authUrl.searchParams.set('access_type', 'offline');
          authUrl.searchParams.set('prompt', 'select_account consent');
          authUrl.searchParams.set('code_challenge', codeChallenge);
          authUrl.searchParams.set('code_challenge_method', 'S256');
          authUrl.searchParams.set('state', state);
          shell.openExternal(authUrl.toString());
        });

        setTimeout(() => {
          try {
            server.close();
          } catch {
            // ignore
          }
          reject(new Error('Google sign-in timed out (3 minutes)'));
        }, 180000);
      }
    );

    const tokenParams = new URLSearchParams({
      client_id: cfg.clientId,
      code,
      code_verifier: codeVerifier,
      grant_type: 'authorization_code',
      redirect_uri: redirectUri,
    });
    if (cfg.clientSecret) tokenParams.set('client_secret', cfg.clientSecret);

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenParams.toString(),
    });
    const tokenData = (await tokenRes.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    };
    if (!tokenRes.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || tokenData.error || 'Token exchange failed');
    }

    // Fetch user info + Drive quota
    const aboutRes = await fetch(
      'https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress,photoLink),storageQuota(limit,usage,usageInDriveTrash)',
      { headers: { Authorization: `Bearer ${tokenData.access_token}` } }
    );
    const aboutData = (await aboutRes.json()) as {
      user?: { displayName?: string; emailAddress?: string; photoLink?: string };
      storageQuota?: { limit?: string; usage?: string; usageInDriveTrash?: string };
    };

    const email = aboutData.user?.emailAddress || 'unknown@gmail.com';
    const accountId = email.toLowerCase();
    const accounts = await this.readAccounts();
    const existing = accounts.find((a) => a.id === accountId);

    const stored: StoredGoogleAccount = {
      id: accountId,
      email,
      name: aboutData.user?.displayName || email,
      picture: aboutData.user?.photoLink,
      quotaLimitBytes: aboutData.storageQuota?.limit ? Number(aboutData.storageQuota.limit) : undefined,
      quotaUsageBytes: aboutData.storageQuota?.usage ? Number(aboutData.storageQuota.usage) : undefined,
      quotaTrashBytes: aboutData.storageQuota?.usageInDriveTrash
        ? Number(aboutData.storageQuota.usageInDriveTrash)
        : undefined,
      addedAt: existing?.addedAt || Date.now(),
      refreshToken: tokenData.refresh_token || existing?.refreshToken || '',
      accessToken: tokenData.access_token,
      expiresAt: Date.now() + (tokenData.expires_in || 3600) * 1000,
    };

    const next = accounts.filter((a) => a.id !== accountId);
    next.push(stored);
    await this.writeAccounts(next);

    const { refreshToken: _rt, accessToken: _at, expiresAt: _ex, ...pub } = stored;
    return pub;
  }

  async scanGoogleDrive(
    accountId: string,
    options?: { signal?: AbortSignal; onProgress?: (p: ScanProgress) => void }
  ): Promise<ScanResult> {
    const startTime = Date.now();
    const token = await this.getValidAccessToken(accountId);
    const rootUri = `gdrive://${accountId}`;

    interface GFile {
      id: string;
      name: string;
      mimeType: string;
      size?: string;
      parents?: string[];
      modifiedTime?: string;
      shared?: boolean;
      webViewLink?: string;
    }

    const allFiles: GFile[] = [];
    let pageToken: string | undefined;
    let totalBytesSoFar = 0;

    do {
      if (options?.signal?.aborted) throw new Error('SCAN_ABORTED');
      const url = new URL('https://www.googleapis.com/drive/v3/files');
      url.searchParams.set('q', 'trashed = false');
      url.searchParams.set('pageSize', '1000');
      url.searchParams.set(
        'fields',
        'nextPageToken,files(id,name,mimeType,size,parents,modifiedTime,shared,webViewLink)'
      );
      if (pageToken) url.searchParams.set('pageToken', pageToken);

      const res = await fetch(url.toString(), {
        headers: { Authorization: `Bearer ${token}` },
        signal: options?.signal,
      });
      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`Google Drive API error (${res.status}): ${errText}`);
      }
      const data = (await res.json()) as { nextPageToken?: string; files?: GFile[] };
      const batch = data.files || [];
      for (const f of batch) {
        allFiles.push(f);
        totalBytesSoFar += f.size ? Number(f.size) : 0;
      }
      pageToken = data.nextPageToken;
      options?.onProgress?.({
        scannedFiles: allFiles.length,
        scannedFolders: allFiles.filter((f) => f.mimeType === 'application/vnd.google-apps.folder').length,
        scannedBytes: totalBytesSoFar,
        currentPath: `${rootUri} (${allFiles.length} items fetched...)`,
      });
    } while (pageToken);

    const rootNode: DiskNode = {
      name: `Google Drive (${accountId})`,
      path: rootUri,
      size: 0,
      isDirectory: true,
      fileCount: 0,
      folderCount: 0,
      extension: '',
      category: 'other',
      modifiedAt: Date.now(),
      children: [],
      cloudAccountId: accountId,
    };

    const folderMap = new Map<string, DiskNode>();
    for (const f of allFiles) {
      if (f.mimeType === 'application/vnd.google-apps.folder') {
        folderMap.set(f.id, {
          name: f.name,
          path: `${rootUri}/${f.id}`,
          size: 0,
          isDirectory: true,
          fileCount: 0,
          folderCount: 0,
          extension: '',
          category: 'other',
          modifiedAt: f.modifiedTime ? Date.parse(f.modifiedTime) : 0,
          children: [],
          cloudFileId: f.id,
          cloudAccountId: accountId,
          mimeType: f.mimeType,
          webViewLink: f.webViewLink,
          shared: f.shared,
        });
      }
    }

    const catTotals: Record<FileCategory, { size: number; count: number }> = {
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

    const fileNodes: DiskNode[] = [];
    for (const f of allFiles) {
      if (f.mimeType === 'application/vnd.google-apps.folder') {
        const node = folderMap.get(f.id)!;
        const parentId = f.parents?.[0];
        const parentNode = parentId ? folderMap.get(parentId) : undefined;
        if (parentNode && parentNode !== node) {
          parentNode.children!.push(node);
        } else {
          rootNode.children!.push(node);
        }
        continue;
      }

      const size = f.size ? Number(f.size) : 0;
      const dot = f.name.lastIndexOf('.');
      const ext = dot > 0 ? f.name.slice(dot).toLowerCase() : '';
      const category: FileCategory = f.mimeType.startsWith('application/vnd.google-apps.')
        ? 'document'
        : categorizeExtension(ext);

      catTotals[category].size += size;
      catTotals[category].count += 1;

      const fNode: DiskNode = {
        name: f.name,
        path: `${rootUri}/${f.id}`,
        size,
        isDirectory: false,
        fileCount: 1,
        folderCount: 0,
        extension: ext,
        category,
        modifiedAt: f.modifiedTime ? Date.parse(f.modifiedTime) : 0,
        cloudFileId: f.id,
        cloudAccountId: accountId,
        mimeType: f.mimeType,
        webViewLink: f.webViewLink,
        shared: f.shared,
      };
      fileNodes.push(fNode);

      const parentId = f.parents?.[0];
      const parentNode = parentId ? folderMap.get(parentId) : undefined;
      if (parentNode) {
        parentNode.children!.push(fNode);
      } else {
        rootNode.children!.push(fNode);
      }
    }

    const visited = new Set<DiskNode>();
    function aggregate(node: DiskNode) {
      if (visited.has(node)) return;
      visited.add(node);
      if (!node.isDirectory || !node.children) return;
      let sz = 0;
      let fc = 0;
      let dc = 0;
      for (const c of node.children) {
        if (c.isDirectory) {
          aggregate(c);
          dc += 1 + c.folderCount;
        }
        sz += c.size;
        fc += c.fileCount;
      }
      node.size = sz;
      node.fileCount = fc;
      node.folderCount = dc;
      node.children.sort((a, b) => b.size - a.size);
    }

    aggregate(rootNode);

    const largestFiles = [...fileNodes].sort((a, b) => b.size - a.size).slice(0, 60);
    const largestFolders = Array.from(folderMap.values())
      .filter((d) => d.size > 0)
      .sort((a, b) => b.size - a.size)
      .slice(0, 40)
      .map((d) => ({ ...d, children: undefined }));

    const categories: CategorySummary[] = (
      Object.entries(catTotals) as [FileCategory, { size: number; count: number }][]
    )
      .filter(([, v]) => v.count > 0 || v.size > 0)
      .map(([category, v]) => ({
        category,
        size: v.size,
        count: v.count,
        percentage: rootNode.size > 0 ? Math.round((v.size / rootNode.size) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.size - a.size);

    const durationMs = Math.max(1, Date.now() - startTime);
    return {
      root: rootNode,
      totalBytes: rootNode.size,
      totalFiles: rootNode.fileCount,
      totalFolders: rootNode.folderCount,
      skippedCount: 0,
      durationMs,
      scannedAt: Date.now(),
      status: 'completed',
      timing: {
        enumMs: durationMs,
        aggregateMs: 1,
        serializeMs: 0,
        totalMs: durationMs,
        filesPerSec: Math.round((allFiles.length * 1000) / durationMs),
        mode: 'google_drive',
      },
      categories,
      largestFiles,
      largestFolders,
    };
  }

  analyzeCloudDeleteImpact(node: DiskNode, quotaLimitBytes = 0, parentBytes = 0): DeleteImpactReport {
    const warnings: SafetyWarning[] = [
      {
        severity: 'CAUTION',
        code: 'CLOUD_ITEM',
        title: 'Google Drive Cloud Item',
        detail: 'Deleting here removes the item from your Google Drive cloud storage.',
      },
    ];
    if (node.shared) {
      warnings.push({
        severity: 'HIGH',
        code: 'SHARED_FILE',
        title: 'Shared with Other People',
        detail: 'Collaborators may lose access to this file or folder if deleted.',
      });
    }

    const extMap = new Map<string, ExtensionBreakdown>();
    function walk(n: DiskNode) {
      if (!n.isDirectory) {
        const ext = n.extension || '(google doc/file)';
        const cur = extMap.get(ext);
        if (cur) {
          cur.size += n.size;
          cur.count += 1;
        } else {
          extMap.set(ext, { extension: ext, category: n.category, size: n.size, count: 1 });
        }
        return;
      }
      n.children?.forEach(walk);
    }
    walk(node);

    return {
      targetPath: node.path,
      targetName: node.name,
      isDirectory: node.isDirectory,
      exists: true,
      totalBytes: node.size,
      percentOfParent: parentBytes > 0 ? Math.min(100, Math.round((node.size / parentBytes) * 1000) / 10) : 0,
      percentOfDrive: quotaLimitBytes > 0 ? Math.min(100, Math.round((node.size / quotaLimitBytes) * 10000) / 100) : 0,
      fileCount: node.fileCount,
      folderCount: node.folderCount,
      riskLevel: node.shared ? 'HIGH' : 'CAUTION',
      warnings,
      locks: [],
      lockCheckNote: 'Cloud item — local Windows file locks do not apply.',
      dependencies: [],
      extensionBreakdown: Array.from(extMap.values()).sort((a, b) => b.size - a.size).slice(0, 12),
      topItems: node.children?.slice(0, 8) ?? [node],
      analyzedAt: Date.now(),
      cloudMeta: {
        accountId: node.cloudAccountId || '',
        fileId: node.cloudFileId || '',
        mimeType: node.mimeType,
        webViewLink: node.webViewLink,
      },
    };
  }

  async deleteCloudFile(
    accountId: string,
    fileId: string,
    permanent: boolean,
    estimatedBytes: number,
    targetPath: string
  ): Promise<DeleteResult> {
    try {
      const token = await this.getValidAccessToken(accountId);
      const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`;
      const res = permanent
        ? await fetch(url, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } })
        : await fetch(url, {
            method: 'PATCH',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ trashed: true }),
          });

      if (!res.ok) {
        const err = await res.text();
        return { success: false, deletedPath: targetPath, freedBytes: 0, error: `Google Drive API (${res.status}): ${err}` };
      }

      return {
        success: true,
        deletedPath: targetPath,
        freedBytes: estimatedBytes,
        trashed: !permanent,
      };
    } catch (err) {
      return {
        success: false,
        deletedPath: targetPath,
        freedBytes: 0,
        error: err instanceof Error ? err.message : 'Google Drive delete failed',
      };
    }
  }
}
