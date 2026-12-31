import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  GitAccountsManager,
  httpsRemoteToSsh,
  parseSshGreeting,
  SSH_MANAGED_END,
  SSH_MANAGED_START,
} from '../electron/gitAccounts';

describe('Toolbox Git Accounts Manager (isolated temp HOME)', () => {
  const tempDirs: string[] = [];

  function makeTempDir(prefix: string): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
  }

  afterEach(() => {
    for (const d of tempDirs.splice(0)) {
      fs.rmSync(d, { recursive: true, force: true });
    }
  });

  it('backs up existing configs, enforces one-active-per-host, preserves outside SSH config, and keeps keys on delete', async () => {
    const dataDir = makeTempDir('tb-git-data-');
    const tempHome = makeTempDir('tb-git-home-');
    const sshDir = path.join(tempHome, '.ssh');
    fs.mkdirSync(sshDir, { recursive: true });

    const existingSsh = 'Host custom-box\n  HostName 10.0.0.5\n  User ops\n';
    const existingGit = '[alias]\n  st = status\n';
    fs.writeFileSync(path.join(sshDir, 'config'), existingSsh, 'utf8');
    fs.writeFileSync(path.join(tempHome, '.gitconfig'), existingGit, 'utf8');

    const key1 = path.join(sshDir, 'id_ed25519_work');
    const key2 = path.join(sshDir, 'id_ed25519_personal');
    const key3 = path.join(sshDir, 'id_ed25519_gitlab');
    for (const k of [key1, key2, key3]) {
      fs.writeFileSync(k, 'PRIVATE_KEY_SECRET_DO_NOT_LEAK', 'utf8');
      fs.writeFileSync(`${k}.pub`, `ssh-ed25519 AAAA_PUBLIC_${path.basename(k)} test@example.com`, 'utf8');
    }

    const manager = new GitAccountsManager(dataDir, { homeDir: tempHome });

    const ghWork = await manager.upsertAccount({
      label: 'Work GitHub',
      provider: 'github',
      host: 'github.com',
      username: 'work-dev',
      commitName: 'Work Dev',
      commitEmail: 'work@company.com',
      sshKeyPath: key1,
    });

    const ghPersonal = await manager.upsertAccount({
      label: 'Personal GitHub',
      provider: 'github',
      host: 'github.com',
      username: 'personal-dev',
      commitName: 'Personal Dev',
      commitEmail: 'personal@example.com',
      sshKeyPath: key2,
    });

    const glWork = await manager.upsertAccount({
      label: 'Work GitLab',
      provider: 'gitlab',
      host: 'gitlab.com',
      username: 'gl-dev',
      commitName: 'GL Dev',
      commitEmail: 'gl@company.com',
      sshKeyPath: key3,
    });

    // Enable Work GitHub & Work GitLab
    await manager.setAccountEnabled(ghWork.id, true);
    let snap = await manager.setAccountEnabled(glWork.id, true);

    // Backups created before first modification
    expect(fs.existsSync(path.join(sshDir, 'config.toolbox.bak'))).toBe(true);
    expect(fs.existsSync(path.join(tempHome, '.gitconfig.toolbox.bak'))).toBe(true);

    // Private key contents are never returned in snapshot
    expect(JSON.stringify(snap)).not.toContain('PRIVATE_KEY_SECRET_DO_NOT_LEAK');

    // Enable Personal GitHub -> should automatically disable Work GitHub, keep Work GitLab active
    snap = await manager.setAccountEnabled(ghPersonal.id, true);
    const workState = snap.accounts.find((a) => a.id === ghWork.id);
    const personalState = snap.accounts.find((a) => a.id === ghPersonal.id);
    const glState = snap.accounts.find((a) => a.id === glWork.id);

    expect(workState?.enabled).toBe(false);
    expect(personalState?.enabled).toBe(true);
    expect(glState?.enabled).toBe(true);
    expect(snap.globalIdentity.name).toBe('Personal Dev');
    expect(snap.globalIdentity.email).toBe('personal@example.com');

    // Verify ~/.ssh/config preserves outside block and writes managed block
    const sshContent = fs.readFileSync(path.join(sshDir, 'config'), 'utf8');
    expect(sshContent).toContain('Host custom-box');
    expect(sshContent).toContain(SSH_MANAGED_START);
    expect(sshContent).toContain(SSH_MANAGED_END);
    expect(sshContent).toContain('id_ed25519_personal');
    expect(sshContent).not.toContain('id_ed25519_work');
    expect(sshContent).toContain('IdentitiesOnly yes');

    // Verify ~/.gitconfig rewrites HTTPS URLs to SSH for active hosts
    const gitConfigAfterEnable = fs.readFileSync(path.join(tempHome, '.gitconfig'), 'utf8');
    expect(gitConfigAfterEnable).toContain('[url "git@github.com:"]');
    expect(gitConfigAfterEnable).toContain('insteadOf = https://github.com/');
    expect(gitConfigAfterEnable).toContain('[url "git@gitlab.com:"]');
    expect(gitConfigAfterEnable).toContain('insteadOf = https://gitlab.com/');

    // Disable Personal GitHub -> should fall back global identity to remaining active account (Work GitLab)
    // and remove github.com insteadOf while keeping gitlab.com insteadOf
    snap = await manager.setAccountEnabled(ghPersonal.id, false);
    expect(snap.globalIdentity.name).toBe('GL Dev');
    expect(snap.globalIdentity.email).toBe('gl@company.com');
    const gitConfigAfterDisable = fs.readFileSync(path.join(tempHome, '.gitconfig'), 'utf8');
    expect(gitConfigAfterDisable).not.toContain('[url "git@github.com:"]');
    expect(gitConfigAfterDisable).toContain('[url "git@gitlab.com:"]');

    // Delete Work GitHub -> key files must remain on disk
    snap = await manager.deleteAccount(ghWork.id);
    expect(snap.accounts.find((a) => a.id === ghWork.id)).toBeUndefined();
    expect(fs.existsSync(key1)).toBe(true);
    expect(fs.existsSync(`${key1}.pub`)).toBe(true);
  }, 15000);

  it('rolls back ~/.ssh/config, ~/.gitconfig, and store when switching fails', async () => {
    const dataDir = makeTempDir('tb-git-fail-data-');
    const tempHome = makeTempDir('tb-git-fail-home-');
    const sshDir = path.join(tempHome, '.ssh');
    fs.mkdirSync(sshDir, { recursive: true });

    const initialSsh = 'Host keep-me\n  HostName example.org\n';
    const initialGit = '[user]\n  name = Original User\n  email = orig@example.com\n';
    fs.writeFileSync(path.join(sshDir, 'config'), initialSsh, 'utf8');
    fs.writeFileSync(path.join(tempHome, '.gitconfig'), initialGit, 'utf8');

    const keyPath = path.join(sshDir, 'id_ed25519_fail');
    fs.writeFileSync(keyPath, 'PRIVATE', 'utf8');
    fs.writeFileSync(`${keyPath}.pub`, 'PUBLIC', 'utf8');

    const manager = new GitAccountsManager(dataDir, {
      homeDir: tempHome,
      gitConfigRunner: async (args) => {
        if (args.includes('user.email')) {
          throw new Error('Simulated git config failure');
        }
        return { stdout: '', stderr: '' };
      },
    });

    const acc = await manager.upsertAccount({
      label: 'Fail Test',
      provider: 'github',
      host: 'github.com',
      username: 'tester',
      commitName: 'New Name',
      commitEmail: 'new@example.com',
      sshKeyPath: keyPath,
    });

    await expect(manager.setAccountEnabled(acc.id, true)).rejects.toThrow(
      'Simulated git config failure'
    );

    // Previous ~/.ssh/config, ~/.gitconfig, and enabled=false must be restored
    expect(fs.readFileSync(path.join(sshDir, 'config'), 'utf8')).toBe(initialSsh);
    expect(fs.readFileSync(path.join(tempHome, '.gitconfig'), 'utf8')).toBe(initialGit);
    const snap = await manager.getSnapshot();
    expect(snap.accounts[0].enabled).toBe(false);
  });

  it('parses ssh -T greetings and converts HTTPS remotes to SSH', async () => {
    expect(
      parseSshGreeting("Hi octocat! You've successfully authenticated, but GitHub does not provide shell access.")
    ).toEqual({ ok: true, authenticatedAs: 'octocat' });

    expect(parseSshGreeting('Welcome to GitLab, @devuser!')).toEqual({
      ok: true,
      authenticatedAs: 'devuser',
    });

    expect(httpsRemoteToSsh('https://github.com/owner/repo')).toBe('git@github.com:owner/repo.git');
    expect(httpsRemoteToSsh('https://gitlab.com/group/sub/project.git')).toBe(
      'git@gitlab.com:group/sub/project.git'
    );
  });
});
