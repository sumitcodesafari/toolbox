import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import {
  GitAccount,
  GitAccountsSnapshot,
  GitAccountView,
  GitConnectionTestResult,
  GitGlobalIdentity,
  GitProvider,
  GitRepoInspection,
  GitRepoRemoteInfo,
} from './types';

const execFileAsync = promisify(execFile);

export const SSH_MANAGED_START = '# >>> TOOLBOX GIT ACCOUNTS START';
const SSH_MANAGED_NOTE = '# Managed by Toolbox Git Accounts. Do not edit inside this block.';
export const SSH_MANAGED_END = '# <<< TOOLBOX GIT ACCOUNTS END';

interface GitAccountsStore {
  version: 1;
  backupCreated: boolean;
  lastActiveAccountId: string | null;
  managedInsteadOfHosts?: string[];
  accounts: GitAccount[];
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export interface GitAccountsManagerOptions {
  homeDir?: string;
  gitConfigRunner?: (args: string[], env: NodeJS.ProcessEnv) => Promise<{ stdout: string; stderr: string }>;
  sshTestRunner?: (args: string[], env: NodeJS.ProcessEnv) => Promise<{ stdout: string; stderr: string; code: number }>;
}

export function defaultHostForProvider(provider: GitProvider): string {
  if (provider === 'github') return 'github.com';
  if (provider === 'gitlab') return 'gitlab.com';
  return '';
}

export function normalizeHost(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return '';
  return trimmed.replace(/^https?:\/\//, '').replace(/\/.*$/, '').trim();
}

export function httpsRemoteToSsh(httpsUrl: string): string | null {
  try {
    const u = new URL(httpsUrl.trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    const host = u.hostname;
    let repoPath = u.pathname.replace(/^\/+/, '').replace(/\/+$/, '');
    if (!host || !repoPath) return null;
    if (!repoPath.endsWith('.git')) {
      repoPath = `${repoPath}.git`;
    }
    return `git@${host}:${repoPath}`;
  } catch {
    return null;
  }
}

export function buildManagedSshBlock(activeAccounts: GitAccount[]): string {
  if (activeAccounts.length === 0) return '';
  const blocks = activeAccounts.map((acc) => {
    const keyPath = acc.sshKeyPath.replace(/\\/g, '/');
    return [
      `Host ${acc.host}`,
      `  HostName ${acc.host}`,
      `  User git`,
      `  IdentityFile "${keyPath}"`,
      `  IdentitiesOnly yes`,
    ].join('\n');
  });
  return [SSH_MANAGED_START, SSH_MANAGED_NOTE, ...blocks, SSH_MANAGED_END].join('\n');
}

export function mergeManagedSshConfig(existingContent: string, activeAccounts: GitAccount[]): string {
  const startIdx = existingContent.indexOf(SSH_MANAGED_START);
  const endIdx = existingContent.indexOf(SSH_MANAGED_END);

  let outside = existingContent;
  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    const before = existingContent.slice(0, startIdx).replace(/\s+$/, '');
    const after = existingContent.slice(endIdx + SSH_MANAGED_END.length).replace(/^\s+/, '');
    if (before && after) outside = `${before}\n\n${after}`;
    else outside = before || after;
  } else {
    outside = existingContent.replace(/\s+$/, '');
  }

  const managed = buildManagedSshBlock(activeAccounts);
  if (!managed) {
    return outside ? `${outside}\n` : '';
  }
  return outside ? `${outside}\n\n${managed}\n` : `${managed}\n`;
}

export function parseSshGreeting(output: string): { ok: boolean; authenticatedAs: string | null } {
  const gh = output.match(/Hi\s+([^!]+)!\s+You've successfully authenticated/i);
  if (gh && gh[1]) {
    return { ok: true, authenticatedAs: gh[1].trim() };
  }
  const gl = output.match(/Welcome to GitLab,\s*@?([^\s!]+)!/i);
  if (gl && gl[1]) {
    return { ok: true, authenticatedAs: gl[1].trim() };
  }
  if (/successfully authenticated|welcome to|shell access is not/i.test(output)) {
    return { ok: true, authenticatedAs: null };
  }
  return { ok: false, authenticatedAs: null };
}

export class GitAccountsManager {
  private readonly dataDir: string;
  private readonly storePath: string;
  private readonly homeDir: string;
  private readonly sshDir: string;
  private readonly sshConfigPath: string;
  private readonly gitConfigPath: string;
  private readonly gitConfigRunner: NonNullable<GitAccountsManagerOptions['gitConfigRunner']>;
  private readonly sshTestRunner: NonNullable<GitAccountsManagerOptions['sshTestRunner']>;

  constructor(dataDir: string, options?: GitAccountsManagerOptions) {
    this.dataDir = dataDir;
    this.storePath = path.join(dataDir, 'git-accounts.json');
    this.homeDir = options?.homeDir ? path.resolve(options.homeDir) : os.homedir();
    this.sshDir = path.join(this.homeDir, '.ssh');
    this.sshConfigPath = path.join(this.sshDir, 'config');
    this.gitConfigPath = path.join(this.homeDir, '.gitconfig');

    this.gitConfigRunner =
      options?.gitConfigRunner ||
      (async (args, env) => {
        const res = await execFileAsync('git', args, { env, timeout: 5000, windowsHide: true });
        return { stdout: res.stdout || '', stderr: res.stderr || '' };
      });

    this.sshTestRunner =
      options?.sshTestRunner ||
      (async (args, env) => {
        try {
          const res = await execFileAsync('ssh', args, { env, timeout: 10000, windowsHide: true });
          return { stdout: res.stdout || '', stderr: res.stderr || '', code: 0 };
        } catch (err: unknown) {
          if (err && typeof err === 'object' && ('stdout' in err || 'stderr' in err)) {
            const e = err as { stdout?: string; stderr?: string; code?: number | string };
            if (e.code === 'ENOENT') {
              throw new Error('ssh client is not installed or not in PATH');
            }
            return {
              stdout: e.stdout || '',
              stderr: e.stderr || '',
              code: typeof e.code === 'number' ? e.code : 1,
            };
          }
          throw err;
        }
      });
  }

  private getScopedEnv(): NodeJS.ProcessEnv {
    return {
      ...process.env,
      HOME: this.homeDir,
      USERPROFILE: this.homeDir,
      GIT_CONFIG_GLOBAL: this.gitConfigPath,
    };
  }

  private async loadStore(): Promise<GitAccountsStore> {
    await fs.promises.mkdir(this.dataDir, { recursive: true });
    try {
      const raw = await fs.promises.readFile(this.storePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<GitAccountsStore>;
      return {
        version: 1,
        backupCreated: Boolean(parsed.backupCreated),
        lastActiveAccountId: parsed.lastActiveAccountId ?? null,
        managedInsteadOfHosts: Array.isArray(parsed.managedInsteadOfHosts)
          ? parsed.managedInsteadOfHosts
          : [],
        accounts: Array.isArray(parsed.accounts) ? parsed.accounts : [],
      };
    } catch {
      const initial: GitAccountsStore = {
        version: 1,
        backupCreated: false,
        lastActiveAccountId: null,
        managedInsteadOfHosts: [],
        accounts: [],
      };
      await this.saveStore(initial);
      return initial;
    }
  }

  private async saveStore(store: GitAccountsStore): Promise<void> {
    await fs.promises.mkdir(this.dataDir, { recursive: true });
    await fs.promises.writeFile(this.storePath, JSON.stringify(store, null, 2), 'utf8');
  }

  private async ensureBackups(store: GitAccountsStore): Promise<void> {
    if (store.backupCreated) return;
    await fs.promises.mkdir(this.sshDir, { recursive: true });
    if (fs.existsSync(this.sshConfigPath)) {
      const bak = `${this.sshConfigPath}.toolbox.bak`;
      if (!fs.existsSync(bak)) {
        await fs.promises.copyFile(this.sshConfigPath, bak);
      }
    }
    if (fs.existsSync(this.gitConfigPath)) {
      const bak = `${this.gitConfigPath}.toolbox.bak`;
      if (!fs.existsSync(bak)) {
        await fs.promises.copyFile(this.gitConfigPath, bak);
      }
    }
    store.backupCreated = true;
  }

  private async readGlobalIdentity(): Promise<GitGlobalIdentity> {
    const env = this.getScopedEnv();
    const readKey = async (key: string): Promise<string> => {
      try {
        const { stdout } = await this.gitConfigRunner(['config', '--global', '--get', key], env);
        return stdout.trim();
      } catch {
        return '';
      }
    };
    const [name, email] = await Promise.all([readKey('user.name'), readKey('user.email')]);
    return { name, email };
  }

  private async applySystemConfig(
    nextStore: GitAccountsStore,
    identityToApply: { name: string; email: string } | null
  ): Promise<void> {
    const prevStoreExists = fs.existsSync(this.storePath);
    const prevStoreRaw = prevStoreExists ? await fs.promises.readFile(this.storePath, 'utf8') : null;
    const prevSshExists = fs.existsSync(this.sshConfigPath);
    const prevSshRaw = prevSshExists ? await fs.promises.readFile(this.sshConfigPath, 'utf8') : '';
    const prevGitExists = fs.existsSync(this.gitConfigPath);
    const prevGitRaw = prevGitExists ? await fs.promises.readFile(this.gitConfigPath, 'utf8') : '';

    try {
      await this.ensureBackups(nextStore);
      await fs.promises.mkdir(this.sshDir, { recursive: true });
      if (process.platform !== 'win32') {
        await fs.promises.chmod(this.sshDir, 0o700).catch(() => {});
      }

      const activeAccounts = nextStore.accounts.filter((a) => a.enabled);
      const nextSshConfig = mergeManagedSshConfig(prevSshRaw, activeAccounts);
      await fs.promises.writeFile(this.sshConfigPath, nextSshConfig, { encoding: 'utf8', mode: 0o600 });

      const env = this.getScopedEnv();
      const activeHosts = Array.from(new Set(activeAccounts.map((a) => a.host).filter(Boolean)));
      const prevManagedHosts = nextStore.managedInsteadOfHosts ?? [];

      // Rewrite https://<host>/ -> git@<host>: so `git clone https://...` and HTTPS remotes use the active SSH key
      for (const host of activeHosts) {
        await this.gitConfigRunner(
          ['config', '--global', '--replace-all', `url.git@${host}:.insteadOf`, `https://${host}/`],
          env
        );
      }

      for (const host of prevManagedHosts) {
        if (!activeHosts.includes(host)) {
          try {
            await this.gitConfigRunner(
              [
                'config',
                '--global',
                '--unset-all',
                `url.git@${host}:.insteadOf`,
                `^https://${escapeRegExp(host)}/$`,
              ],
              env
            );
          } catch {
            // git config exits with code 5 when key/section is already absent
          }
        }
      }

      nextStore.managedInsteadOfHosts = activeHosts;

      if (identityToApply) {
        await this.gitConfigRunner(['config', '--global', 'user.name', identityToApply.name], env);
        await this.gitConfigRunner(['config', '--global', 'user.email', identityToApply.email], env);
      }

      await this.saveStore(nextStore);
    } catch (err) {
      // Atomic rollback of SSH config, Git config, and store
      try {
        if (prevSshExists) {
          await fs.promises.writeFile(this.sshConfigPath, prevSshRaw, { encoding: 'utf8', mode: 0o600 });
        } else if (fs.existsSync(this.sshConfigPath)) {
          await fs.promises.unlink(this.sshConfigPath);
        }
      } catch {
        // best-effort rollback
      }
      try {
        if (prevGitExists) {
          await fs.promises.writeFile(this.gitConfigPath, prevGitRaw, 'utf8');
        } else if (fs.existsSync(this.gitConfigPath)) {
          await fs.promises.unlink(this.gitConfigPath);
        }
      } catch {
        // best-effort rollback
      }
      try {
        if (prevStoreExists && prevStoreRaw !== null) {
          await fs.promises.writeFile(this.storePath, prevStoreRaw, 'utf8');
        }
      } catch {
        // best-effort rollback
      }
      throw err;
    }
  }

  async getSnapshot(): Promise<GitAccountsSnapshot> {
    const store = await this.loadStore();
    const globalIdentity = await this.readGlobalIdentity();
    const accounts: GitAccountView[] = store.accounts.map((acc) => ({
      ...acc,
      publicKeyExists: Boolean(acc.sshKeyPath && fs.existsSync(`${acc.sshKeyPath}.pub`)),
      privateKeyExists: Boolean(acc.sshKeyPath && fs.existsSync(acc.sshKeyPath)),
    }));

    return {
      accounts,
      globalIdentity,
      sshConfigPath: this.sshConfigPath,
      gitConfigPath: this.gitConfigPath,
      backupCreated: store.backupCreated,
      lastActiveAccountId: store.lastActiveAccountId,
    };
  }

  async upsertAccount(input: {
    id?: string;
    label: string;
    provider: GitProvider;
    host: string;
    username: string;
    commitName: string;
    commitEmail: string;
    sshKeyPath: string;
  }): Promise<GitAccount> {
    const store = await this.loadStore();
    const now = Date.now();
    const host = normalizeHost(input.host || defaultHostForProvider(input.provider));
    if (!host) throw new Error('Host is required (e.g. github.com or gitlab.com)');
    if (!input.label.trim()) throw new Error('Account label is required');
    if (!input.username.trim()) throw new Error('Username is required');
    if (!input.commitName.trim() || !input.commitEmail.trim()) {
      throw new Error('Commit name and commit email are required');
    }
    if (!input.sshKeyPath.trim()) throw new Error('SSH key path is required');

    const idx = input.id ? store.accounts.findIndex((a) => a.id === input.id) : -1;
    if (idx >= 0) {
      const existing = store.accounts[idx];
      const updated: GitAccount = {
        ...existing,
        label: input.label.trim(),
        provider: input.provider,
        host,
        username: input.username.trim(),
        commitName: input.commitName.trim(),
        commitEmail: input.commitEmail.trim(),
        sshKeyPath: input.sshKeyPath.trim(),
        updatedAt: now,
      };
      store.accounts[idx] = updated;
      if (updated.enabled) {
        await this.applySystemConfig(
          store,
          store.lastActiveAccountId === updated.id
            ? { name: updated.commitName, email: updated.commitEmail }
            : null
        );
      } else {
        await this.saveStore(store);
      }
      return updated;
    }

    const created: GitAccount = {
      id: `git-${now}-${Math.random().toString(36).slice(2, 7)}`,
      label: input.label.trim(),
      provider: input.provider,
      host,
      username: input.username.trim(),
      commitName: input.commitName.trim(),
      commitEmail: input.commitEmail.trim(),
      sshKeyPath: input.sshKeyPath.trim(),
      enabled: false,
      createdAt: now,
      updatedAt: now,
    };
    store.accounts = [created, ...store.accounts];
    await this.saveStore(store);
    return created;
  }

  async setAccountEnabled(id: string, enabled: boolean): Promise<GitAccountsSnapshot> {
    const store = await this.loadStore();
    const target = store.accounts.find((a) => a.id === id);
    if (!target) throw new Error('Account not found');

    if (enabled) {
      // Only one account can be active per host
      for (const acc of store.accounts) {
        if (acc.host === target.host) {
          acc.enabled = acc.id === target.id;
        }
      }
      target.updatedAt = Date.now();
      store.lastActiveAccountId = target.id;
      await this.applySystemConfig(store, {
        name: target.commitName,
        email: target.commitEmail,
      });
    } else {
      target.enabled = false;
      target.updatedAt = Date.now();
      let nextIdentity: { name: string; email: string } | null = null;
      if (store.lastActiveAccountId === target.id) {
        const nextActive = store.accounts.find((a) => a.enabled);
        store.lastActiveAccountId = nextActive ? nextActive.id : null;
        if (nextActive) {
          nextIdentity = { name: nextActive.commitName, email: nextActive.commitEmail };
        }
      }
      await this.applySystemConfig(store, nextIdentity);
    }

    return this.getSnapshot();
  }

  async deleteAccount(id: string): Promise<GitAccountsSnapshot> {
    const store = await this.loadStore();
    const target = store.accounts.find((a) => a.id === id);
    if (!target) return this.getSnapshot();

    const wasEnabled = target.enabled;
    store.accounts = store.accounts.filter((a) => a.id !== id);
    let nextIdentity: { name: string; email: string } | null = null;
    if (store.lastActiveAccountId === id) {
      const nextActive = store.accounts.find((a) => a.enabled);
      store.lastActiveAccountId = nextActive ? nextActive.id : null;
      if (nextActive) {
        nextIdentity = { name: nextActive.commitName, email: nextActive.commitEmail };
      }
    }

    // Never delete SSH key files on disk
    if (wasEnabled) {
      await this.applySystemConfig(store, nextIdentity);
    } else {
      await this.saveStore(store);
    }
    return this.getSnapshot();
  }

  async generateEd25519Key(input: { label: string; email: string }): Promise<{
    sshKeyPath: string;
    publicKey: string;
  }> {
    await fs.promises.mkdir(this.sshDir, { recursive: true });
    if (process.platform !== 'win32') {
      await fs.promises.chmod(this.sshDir, 0o700).catch(() => {});
    }
    const slug =
      input.label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '') || 'account';

    let candidate = path.join(this.sshDir, `id_ed25519_${slug}`);
    let counter = 2;
    while (fs.existsSync(candidate) || fs.existsSync(`${candidate}.pub`)) {
      candidate = path.join(this.sshDir, `id_ed25519_${slug}_${counter}`);
      counter += 1;
    }

    await execFileAsync(
      'ssh-keygen',
      ['-t', 'ed25519', '-C', input.email.trim(), '-f', candidate, '-N', ''],
      { timeout: 10000, windowsHide: true }
    );

    if (process.platform !== 'win32') {
      await fs.promises.chmod(candidate, 0o600).catch(() => {});
    }
    const publicKey = (await fs.promises.readFile(`${candidate}.pub`, 'utf8')).trim();
    return { sshKeyPath: candidate, publicKey };
  }

  async readPublicKey(sshKeyPath: string): Promise<string> {
    const pubPath = sshKeyPath.endsWith('.pub') ? sshKeyPath : `${sshKeyPath}.pub`;
    if (!fs.existsSync(pubPath)) {
      throw new Error(`Public key not found at ${pubPath}`);
    }
    return (await fs.promises.readFile(pubPath, 'utf8')).trim();
  }

  async listExistingSshKeys(): Promise<string[]> {
    try {
      const files = await fs.promises.readdir(this.sshDir);
      return files
        .filter((f) => f.endsWith('.pub'))
        .map((f) => path.join(this.sshDir, f.slice(0, -4)))
        .filter((priv) => fs.existsSync(priv));
    } catch {
      return [];
    }
  }

  async testConnection(id: string): Promise<GitConnectionTestResult> {
    const store = await this.loadStore();
    const account = store.accounts.find((a) => a.id === id);
    if (!account) {
      return { ok: false, authenticatedAs: null, rawOutput: '', error: 'Account not found' };
    }
    if (!fs.existsSync(account.sshKeyPath)) {
      return {
        ok: false,
        authenticatedAs: null,
        rawOutput: '',
        error: `Private key file not found at ${account.sshKeyPath}`,
      };
    }

    try {
      const { stdout, stderr } = await this.sshTestRunner(
        [
          '-T',
          '-o',
          'BatchMode=yes',
          '-o',
          'ConnectTimeout=8',
          '-o',
          'StrictHostKeyChecking=accept-new',
          '-i',
          account.sshKeyPath,
          '-o',
          'IdentitiesOnly=yes',
          `git@${account.host}`,
        ],
        this.getScopedEnv()
      );
      const combined = `${stdout}\n${stderr}`.trim();
      const parsed = parseSshGreeting(combined);
      return {
        ok: parsed.ok,
        authenticatedAs: parsed.authenticatedAs,
        rawOutput: combined || '(No output from SSH server)',
        error: parsed.ok ? undefined : combined || 'Authentication failed',
      };
    } catch (err) {
      return {
        ok: false,
        authenticatedAs: null,
        rawOutput: '',
        error: err instanceof Error ? err.message : 'SSH test failed',
      };
    }
  }

  async inspectRepo(repoPath: string): Promise<GitRepoInspection> {
    const resolved = path.resolve(repoPath);
    const env = this.getScopedEnv();
    try {
      const { stdout } = await this.gitConfigRunner(['-C', resolved, 'remote', '-v'], env);
      const remoteMap = new Map<string, { fetchUrl: string; pushUrl: string }>();
      for (const line of stdout.split(/\r?\n/)) {
        const m = line.trim().match(/^(\S+)\s+(\S+)\s+\((fetch|push)\)$/);
        if (!m) continue;
        const [, name, url, kind] = m;
        const cur = remoteMap.get(name) || { fetchUrl: '', pushUrl: '' };
        if (kind === 'fetch') cur.fetchUrl = url;
        else cur.pushUrl = url;
        remoteMap.set(name, cur);
      }

      const remotes: GitRepoRemoteInfo[] = Array.from(remoteMap.entries()).map(([name, urls]) => {
        const primary = urls.fetchUrl || urls.pushUrl;
        const isHttps = /^https?:\/\//i.test(primary);
        return {
          name,
          fetchUrl: urls.fetchUrl,
          pushUrl: urls.pushUrl,
          isHttps,
          suggestedSshUrl: isHttps ? httpsRemoteToSsh(primary) : null,
        };
      });

      let localUserName = '';
      let localUserEmail = '';
      try {
        localUserName = (
          await this.gitConfigRunner(['-C', resolved, 'config', '--local', '--get', 'user.name'], env)
        ).stdout.trim();
      } catch {
        // no local override
      }
      try {
        localUserEmail = (
          await this.gitConfigRunner(['-C', resolved, 'config', '--local', '--get', 'user.email'], env)
        ).stdout.trim();
      } catch {
        // no local override
      }

      return { repoPath: resolved, remotes, localUserName, localUserEmail };
    } catch (err) {
      return {
        repoPath: resolved,
        remotes: [],
        localUserName: '',
        localUserEmail: '',
        error: err instanceof Error ? err.message : 'Not a Git repository',
      };
    }
  }

  async convertRemoteToSsh(
    repoPath: string,
    remoteName: string,
    sshUrl: string
  ): Promise<GitRepoInspection> {
    const resolved = path.resolve(repoPath);
    await this.gitConfigRunner(
      ['-C', resolved, 'remote', 'set-url', remoteName, sshUrl],
      this.getScopedEnv()
    );
    return this.inspectRepo(resolved);
  }

  getSshDir(): string {
    return this.sshDir;
  }
}
