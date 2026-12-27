import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  VaultCategory,
  VaultChangeAttempt,
  VaultEntry,
  VaultEntryWithHealth,
  VaultHealthInfo,
  VaultSnapshot,
} from './types';

interface VaultDiskPayload {
  version: 1;
  bridgeToken: string;
  entries: VaultEntry[];
  attempts: VaultChangeAttempt[];
}

export const DEFAULT_BRIDGE_PORT = 47832;
const MAX_PASSWORD_HISTORY = 10;
const MAX_ATTEMPTS = 200;

export function normalizeDomain(input: string): string {
  const raw = input.trim().toLowerCase();
  if (!raw) return '';
  try {
    const withProto = raw.includes('://') ? raw : `https://${raw}`;
    const host = new URL(withProto).hostname.toLowerCase();
    return host.replace(/^www\./, '');
  } catch {
    return raw.replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0] || raw;
  }
}

export function inferCategory(domainOrName: string): VaultCategory {
  const low = domainOrName.toLowerCase();
  if (low.includes('google') || low.includes('gmail') || low.includes('youtube')) return 'google';
  if (
    low.includes('instagram') ||
    low.includes('facebook') ||
    low.includes('twitter') ||
    low.includes('x.com') ||
    low.includes('linkedin') ||
    low.includes('reddit')
  ) {
    return 'social';
  }
  if (
    low.includes('github') ||
    low.includes('gitlab') ||
    low.includes('bitbucket') ||
    low.includes('npmjs') ||
    low.includes('vercel') ||
    low.includes('cloudflare')
  ) {
    return 'developer';
  }
  if (low.includes('bank') || low.includes('paypal') || low.includes('stripe')) return 'finance';
  return 'other';
}

export function scorePasswordStrength(password: string): {
  score: number;
  label: 'Weak' | 'Fair' | 'Strong';
} {
  if (!password) return { score: 0, label: 'Weak' };
  let score = 0;
  if (password.length >= 8) score += 20;
  if (password.length >= 12) score += 20;
  if (password.length >= 16) score += 10;
  if (/[a-z]/.test(password)) score += 10;
  if (/[A-Z]/.test(password)) score += 15;
  if (/\d/.test(password)) score += 10;
  if (/[^A-Za-z0-9]/.test(password)) score += 15;

  const low = password.toLowerCase();
  if (/^(password|123456|qwerty|admin|letmein)/.test(low)) {
    score = Math.min(score, 20);
  }
  score = Math.max(0, Math.min(100, score));
  const label = score >= 75 ? 'Strong' : score >= 45 ? 'Fair' : 'Weak';
  return { score, label };
}

export function formatAgeLabel(ageDays: number): string {
  if (ageDays <= 0) return 'Today';
  if (ageDays === 1) return '1 day old';
  if (ageDays < 30) return `${ageDays} days old`;
  const months = Math.floor(ageDays / 30);
  if (months < 12) return months === 1 ? '1 month old' : `${months} months old`;
  const years = Math.floor(months / 12);
  const remMonths = months % 12;
  if (remMonths === 0) return years === 1 ? '1 year old' : `${years} years old`;
  return `${years}y ${remMonths}m old`;
}

export function evaluatePasswordHealth(
  entry: VaultEntry,
  reused: boolean,
  now = Date.now()
): VaultHealthInfo {
  const ageDays = Math.max(0, Math.floor((now - entry.passwordUpdatedAt) / 86_400_000));
  const ageLabel = formatAgeLabel(ageDays);
  const { score, label } = scorePasswordStrength(entry.password);

  const reasons: string[] = [];
  if (reused) reasons.push('Password is reused across multiple accounts');
  if (label === 'Weak') reasons.push('Password strength is weak');
  if (ageDays >= 180) reasons.push(`Password is ${ageDays} days old (> 180 days)`);
  else if (ageDays >= 90) reasons.push(`Password is ${ageDays} days old (> 90 days)`);

  let recommendation: VaultHealthInfo['recommendation'] = 'Healthy';
  if (reused || label === 'Weak' || ageDays >= 180) {
    recommendation = 'Change Recommended';
  } else if (label === 'Fair' || ageDays >= 90) {
    recommendation = 'Consider Changing';
  }

  const reason =
    reasons.length > 0
      ? reasons.join(' · ')
      : `Updated ${ageLabel.toLowerCase()} · ${label} password`;

  return {
    ageDays,
    ageLabel,
    strengthScore: score,
    strengthLabel: label,
    reused,
    recommendation,
    reason,
  };
}

export class VaultManager {
  private readonly dataDir: string;
  private readonly vaultPath: string;
  private readonly keyPath: string;
  private cached: VaultDiskPayload | null = null;
  private onChangeCallbacks: Array<() => void> = [];

  constructor(dataDir: string) {
    this.dataDir = dataDir;
    this.vaultPath = path.join(dataDir, 'vault.enc.json');
    this.keyPath = path.join(dataDir, 'vault.key');
  }

  onChange(cb: () => void): () => void {
    this.onChangeCallbacks.push(cb);
    return () => {
      this.onChangeCallbacks = this.onChangeCallbacks.filter((fn) => fn !== cb);
    };
  }

  private notifyChange() {
    for (const cb of this.onChangeCallbacks) {
      try {
        cb();
      } catch {
        // ignore
      }
    }
  }

  private async ensureKey(): Promise<Buffer> {
    await fs.promises.mkdir(this.dataDir, { recursive: true });
    try {
      const hex = (await fs.promises.readFile(this.keyPath, 'utf8')).trim();
      const buf = Buffer.from(hex, 'hex');
      if (buf.length === 32) return buf;
    } catch {
      // generate new key
    }
    const key = crypto.randomBytes(32);
    await fs.promises.writeFile(this.keyPath, key.toString('hex'), { encoding: 'utf8', mode: 0o600 });
    return key;
  }

  private async load(): Promise<VaultDiskPayload> {
    if (this.cached) return this.cached;
    const key = await this.ensureKey();
    try {
      const raw = await fs.promises.readFile(this.vaultPath, 'utf8');
      const envelope = JSON.parse(raw) as { iv: string; tag: string; data: string };
      const decipher = crypto.createDecipheriv(
        'aes-256-gcm',
        key,
        Buffer.from(envelope.iv, 'hex')
      );
      decipher.setAuthTag(Buffer.from(envelope.tag, 'hex'));
      const decrypted = Buffer.concat([
        decipher.update(Buffer.from(envelope.data, 'hex')),
        decipher.final(),
      ]).toString('utf8');
      const parsed = JSON.parse(decrypted) as VaultDiskPayload;
      this.cached = {
        version: 1,
        bridgeToken: parsed.bridgeToken || crypto.randomBytes(16).toString('hex'),
        entries: Array.isArray(parsed.entries) ? parsed.entries : [],
        attempts: Array.isArray(parsed.attempts) ? parsed.attempts : [],
      };
      return this.cached;
    } catch {
      const initial: VaultDiskPayload = {
        version: 1,
        bridgeToken: crypto.randomBytes(16).toString('hex'),
        entries: [],
        attempts: [],
      };
      this.cached = initial;
      await this.save(initial);
      return initial;
    }
  }

  private async save(payload: VaultDiskPayload): Promise<void> {
    const key = await this.ensureKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
    const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const tag = cipher.getAuthTag();
    const envelope = {
      iv: iv.toString('hex'),
      tag: tag.toString('hex'),
      data: encrypted.toString('hex'),
    };
    await fs.promises.writeFile(this.vaultPath, JSON.stringify(envelope), {
      encoding: 'utf8',
      mode: 0o600,
    });
    this.cached = payload;
  }

  async getBridgeToken(): Promise<string> {
    const data = await this.load();
    return data.bridgeToken;
  }

  async getSnapshot(): Promise<VaultSnapshot> {
    const data = await this.load();
    const passwordCounts = new Map<string, number>();
    for (const e of data.entries) {
      if (e.password) {
        passwordCounts.set(e.password, (passwordCounts.get(e.password) || 0) + 1);
      }
    }

    const now = Date.now();
    const entries: VaultEntryWithHealth[] = data.entries.map((e) => ({
      ...e,
      health: evaluatePasswordHealth(e, (passwordCounts.get(e.password) || 0) > 1, now),
    }));

    return {
      entries,
      attempts: data.attempts,
      bridgePort: DEFAULT_BRIDGE_PORT,
      bridgeToken: data.bridgeToken,
      machineName: os.hostname(),
    };
  }

  async upsertEntry(input: {
    id?: string;
    serviceName: string;
    domain: string;
    url?: string;
    username: string;
    password: string;
    category?: VaultCategory;
    notes?: string;
    passwordUpdatedAt?: number;
  }): Promise<VaultEntry> {
    const data = await this.load();
    const now = Date.now();
    const machineName = os.hostname();
    const domain = normalizeDomain(input.domain || input.url || input.serviceName);
    const existingIdx = input.id ? data.entries.findIndex((e) => e.id === input.id) : -1;

    if (existingIdx >= 0) {
      const existing = data.entries[existingIdx];
      const passwordChanged = input.password && input.password !== existing.password;
      const previousPasswords = passwordChanged
        ? [
            {
              password: existing.password,
              changedAt: now,
              machineName,
            },
            ...existing.previousPasswords,
          ].slice(0, MAX_PASSWORD_HISTORY)
        : existing.previousPasswords;

      const updated: VaultEntry = {
        ...existing,
        serviceName: input.serviceName.trim() || existing.serviceName,
        domain: domain || existing.domain,
        url: input.url?.trim() || existing.url,
        username: input.username.trim(),
        password: input.password || existing.password,
        category: input.category || existing.category,
        notes: input.notes,
        passwordUpdatedAt: passwordChanged
          ? input.passwordUpdatedAt ?? now
          : input.passwordUpdatedAt ?? existing.passwordUpdatedAt,
        previousPasswords,
      };
      data.entries[existingIdx] = updated;

      if (passwordChanged) {
        data.attempts = [
          {
            id: `att-${now}-${Math.random().toString(36).slice(2, 7)}`,
            entryId: updated.id,
            serviceName: updated.serviceName,
            domain: updated.domain,
            username: updated.username,
            decision: 'yes' as const,
            source: 'app' as const,
            machineName,
            timestamp: now,
          },
          ...data.attempts,
        ].slice(0, MAX_ATTEMPTS);
      }

      await this.save(data);
      this.notifyChange();
      return updated;
    }

    const created: VaultEntry = {
      id: `vault-${now}-${Math.random().toString(36).slice(2, 7)}`,
      serviceName: input.serviceName.trim() || domain || 'Account',
      domain,
      url: input.url?.trim() || (domain ? `https://${domain}` : ''),
      username: input.username.trim(),
      password: input.password,
      category: input.category || inferCategory(domain || input.serviceName),
      notes: input.notes,
      createdAt: now,
      passwordUpdatedAt: input.passwordUpdatedAt ?? now,
      previousPasswords: [],
    };
    data.entries = [created, ...data.entries];
    await this.save(data);
    this.notifyChange();
    return created;
  }

  async deleteEntry(id: string): Promise<boolean> {
    const data = await this.load();
    const before = data.entries.length;
    data.entries = data.entries.filter((e) => e.id !== id);
    if (data.entries.length === before) return false;
    await this.save(data);
    this.notifyChange();
    return true;
  }

  async clearAttempts(): Promise<boolean> {
    const data = await this.load();
    data.attempts = [];
    await this.save(data);
    this.notifyChange();
    return true;
  }

  async recordExtensionDecision(input: {
    domain: string;
    url?: string;
    username?: string;
    newPassword?: string;
    decision: 'yes' | 'no';
    machineName?: string;
  }): Promise<{ ok: boolean; updatedEntryId: string | null; attempt: VaultChangeAttempt }> {
    const data = await this.load();
    const now = Date.now();
    const domain = normalizeDomain(input.domain || input.url || '');
    const username = (input.username || '').trim();
    const machineName = (input.machineName || '').trim() || os.hostname();

    // Find matching entry by domain (exact or base domain) + optional username
    const match = this.findMatchingEntry(data.entries, domain, username);
    let updatedEntryId: string | null = match?.id ?? null;

    if (input.decision === 'yes' && input.newPassword) {
      if (match) {
        if (input.newPassword !== match.password) {
          match.previousPasswords = [
            {
              password: match.password,
              changedAt: now,
              machineName,
            },
            ...match.previousPasswords,
          ].slice(0, MAX_PASSWORD_HISTORY);
          match.password = input.newPassword;
          match.passwordUpdatedAt = now;
        }
        if (username && !match.username) {
          match.username = username;
        }
        if (input.url && !match.url) {
          match.url = input.url;
        }
      } else {
        const serviceName = domain ? domain.split('.')[0].replace(/^./, (c) => c.toUpperCase()) : 'Account';
        const created: VaultEntry = {
          id: `vault-${now}-${Math.random().toString(36).slice(2, 7)}`,
          serviceName,
          domain,
          url: input.url || (domain ? `https://${domain}` : ''),
          username: username || 'Unknown user',
          password: input.newPassword,
          category: inferCategory(domain),
          createdAt: now,
          passwordUpdatedAt: now,
          previousPasswords: [],
        };
        data.entries = [created, ...data.entries];
        updatedEntryId = created.id;
      }
    }

    const attempt: VaultChangeAttempt = {
      id: `att-${now}-${Math.random().toString(36).slice(2, 7)}`,
      entryId: updatedEntryId,
      serviceName: match?.serviceName || domain || 'Unknown Site',
      domain,
      username: username || match?.username || 'Unknown user',
      decision: input.decision,
      source: 'extension',
      machineName,
      timestamp: now,
    };

    data.attempts = [attempt, ...data.attempts].slice(0, MAX_ATTEMPTS);
    await this.save(data);
    this.notifyChange();
    return { ok: true, updatedEntryId, attempt };
  }

  private findMatchingEntry(entries: VaultEntry[], domain: string, username: string): VaultEntry | undefined {
    if (!domain) return undefined;
    const domainMatches = entries.filter((e) => {
      const ed = normalizeDomain(e.domain || e.url);
      if (!ed) return false;
      return ed === domain || domain.endsWith(`.${ed}`) || ed.endsWith(`.${domain}`);
    });
    if (domainMatches.length === 0) return undefined;
    if (username) {
      const exactUser = domainMatches.find(
        (e) => e.username.toLowerCase() === username.toLowerCase()
      );
      if (exactUser) return exactUser;
    }
    return domainMatches[0];
  }
}
