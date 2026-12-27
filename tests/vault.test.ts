import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { VaultManager } from '../electron/vault';

describe('DiskLens Password Vault', () => {
  const tempDirs: string[] = [];

  function makeTempDir(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'disklens-vault-test-'));
    tempDirs.push(dir);
    return dir;
  }

  afterEach(() => {
    for (const d of tempDirs.splice(0)) {
      fs.rmSync(d, { recursive: true, force: true });
    }
  });

  it('encrypts vault on disk, evaluates password age & health, and caps previous passwords at 10', async () => {
    const dir = makeTempDir();
    const vm = new VaultManager(dir);

    const oldDate = Date.now() - 200 * 86_400_000; // 200 days ago
    const created = await vm.upsertEntry({
      serviceName: 'GitHub',
      domain: 'github.com',
      username: 'dev@example.com',
      password: 'InitialStrongPassword!1',
      passwordUpdatedAt: oldDate,
    });

    const snap1 = await vm.getSnapshot();
    expect(snap1.entries).toHaveLength(1);
    expect(snap1.entries[0].health.ageDays).toBeGreaterThanOrEqual(199);
    expect(snap1.entries[0].health.recommendation).toBe('Change Recommended');

    // Verify encrypted file on disk does not contain plaintext password
    const rawEnc = fs.readFileSync(path.join(dir, 'vault.enc.json'), 'utf8');
    expect(rawEnc).not.toContain('InitialStrongPassword!1');

    // Update password 12 times and ensure only last 10 old passwords are kept
    for (let i = 1; i <= 12; i++) {
      await vm.upsertEntry({
        id: created.id,
        serviceName: 'GitHub',
        domain: 'github.com',
        username: 'dev@example.com',
        password: `RotatedPass#${i}!Strong`,
      });
    }

    const snap2 = await vm.getSnapshot();
    expect(snap2.entries[0].password).toBe('RotatedPass#12!Strong');
    expect(snap2.entries[0].previousPasswords).toHaveLength(10);
    expect(snap2.entries[0].previousPasswords[0].password).toBe('RotatedPass#11!Strong');
  });

  it('handles extension yes (updates vault) and no (keeps old password, logs date/time/machine)', async () => {
    const dir = makeTempDir();
    const vm = new VaultManager(dir);

    await vm.upsertEntry({
      serviceName: 'Google',
      domain: 'accounts.google.com',
      username: 'user@gmail.com',
      password: 'OldGooglePassword!99',
    });

    // User clicks "No" in browser extension
    const noRes = await vm.recordExtensionDecision({
      domain: 'accounts.google.com',
      username: 'user@gmail.com',
      decision: 'no',
      machineName: 'MacBook-Pro-Test',
    });

    expect(noRes.ok).toBe(true);
    expect(noRes.attempt.decision).toBe('no');
    expect(noRes.attempt.machineName).toBe('MacBook-Pro-Test');

    const snapAfterNo = await vm.getSnapshot();
    expect(snapAfterNo.entries[0].password).toBe('OldGooglePassword!99');
    expect(snapAfterNo.entries[0].previousPasswords).toHaveLength(0);
    expect(snapAfterNo.attempts).toHaveLength(1);
    expect(snapAfterNo.attempts[0].decision).toBe('no');
    expect(snapAfterNo.attempts[0].machineName).toBe('MacBook-Pro-Test');

    // User clicks "Yes" in browser extension
    const yesRes = await vm.recordExtensionDecision({
      domain: 'accounts.google.com',
      username: 'user@gmail.com',
      newPassword: 'NewGooglePassword!2026',
      decision: 'yes',
      machineName: 'MacBook-Pro-Test',
    });

    expect(yesRes.ok).toBe(true);
    const snapAfterYes = await vm.getSnapshot();
    expect(snapAfterYes.entries[0].password).toBe('NewGooglePassword!2026');
    expect(snapAfterYes.entries[0].previousPasswords).toHaveLength(1);
    expect(snapAfterYes.entries[0].previousPasswords[0].password).toBe('OldGooglePassword!99');
    expect(snapAfterYes.attempts).toHaveLength(2);
    expect(snapAfterYes.attempts[0].decision).toBe('yes');
  });
});
