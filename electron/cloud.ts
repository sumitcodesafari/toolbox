import fs from 'fs';
import os from 'os';
import path from 'path';
import { CloudDrive, CloudProvider, DriveInfo } from './types';

export class CloudDriveManager {
  private configPath: string;

  constructor(userDataDir: string) {
    this.configPath = path.join(userDataDir, 'cloud-drives.json');
  }

  private async readCustom(): Promise<CloudDrive[]> {
    try {
      const raw = await fs.promises.readFile(this.configPath, 'utf8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private async writeCustom(list: CloudDrive[]): Promise<void> {
    await fs.promises.mkdir(path.dirname(this.configPath), { recursive: true });
    await fs.promises.writeFile(this.configPath, JSON.stringify(list, null, 2), 'utf8');
  }

  detectSystemCloudDrives(drives: DriveInfo[]): CloudDrive[] {
    const home = os.homedir();
    const detected: CloudDrive[] = [];
    const seenPaths = new Set<string>();

    const addIfExists = (
      id: string,
      provider: CloudProvider,
      label: string,
      candidatePath: string | undefined,
      driveInfo?: DriveInfo
    ) => {
      if (!candidatePath) return;
      const resolved = path.resolve(candidatePath);
      const norm = resolved.toLowerCase();
      if (seenPaths.has(norm)) return;
      try {
        if (fs.existsSync(resolved)) {
          seenPaths.add(norm);
          detected.push({
            id,
            provider,
            label,
            path: resolved,
            detected: true,
            totalBytes: driveInfo?.totalBytes,
            freeBytes: driveInfo?.freeBytes,
            usedBytes: driveInfo?.usedBytes,
          });
        }
      } catch {
        // ignore
      }
    };

    // Microsoft OneDrive
    addIfExists('onedrive-env', 'onedrive', 'Microsoft OneDrive', process.env.OneDrive);
    addIfExists(
      'onedrive-consumer',
      'onedrive',
      'OneDrive (Personal)',
      process.env.OneDriveConsumer
    );
    addIfExists(
      'onedrive-commercial',
      'onedrive',
      'OneDrive (Work)',
      process.env.OneDriveCommercial
    );
    addIfExists('onedrive-home', 'onedrive', 'Microsoft OneDrive', path.join(home, 'OneDrive'));

    // Google Drive (mounted drive letter or local sync folder)
    for (const d of drives) {
      const myDrive = path.join(d.letter, 'My Drive');
      if (d.label.toLowerCase().includes('google drive') || fs.existsSync(myDrive)) {
        addIfExists(
          `gdrive-${d.letter[0]}`,
          'google_drive',
          `Google Drive (${d.letter})`,
          fs.existsSync(myDrive) ? myDrive : d.letter,
          d
        );
      }
    }
    addIfExists('gdrive-home', 'google_drive', 'Google Drive', path.join(home, 'Google Drive'));
    addIfExists('gdrive-mydrive', 'google_drive', 'Google Drive (My Drive)', path.join(home, 'My Drive'));

    // Dropbox, iCloud, Box
    addIfExists('dropbox-home', 'dropbox', 'Dropbox', path.join(home, 'Dropbox'));
    addIfExists('icloud-home', 'icloud', 'iCloud Drive', path.join(home, 'iCloudDrive'));
    addIfExists('box-home', 'box', 'Box Drive', path.join(home, 'Box'));

    return detected;
  }

  async listAll(drives: DriveInfo[]): Promise<CloudDrive[]> {
    const auto = this.detectSystemCloudDrives(drives);
    const custom = await this.readCustom();
    const seen = new Set(auto.map((d) => d.path.toLowerCase()));
    const merged = [...auto];
    for (const c of custom) {
      if (!seen.has(path.resolve(c.path).toLowerCase())) {
        merged.push(c);
      }
    }
    return merged;
  }

  async addCustom(input: {
    provider: CloudProvider;
    label: string;
    path: string;
  }): Promise<CloudDrive> {
    const resolved = path.resolve(input.path);
    const list = await this.readCustom();
    const entry: CloudDrive = {
      id: `cloud-${Date.now()}`,
      provider: input.provider,
      label: input.label.trim() || path.basename(resolved) || resolved,
      path: resolved,
      detected: false,
    };
    const filtered = list.filter(
      (c) => path.resolve(c.path).toLowerCase() !== resolved.toLowerCase()
    );
    filtered.push(entry);
    await this.writeCustom(filtered);
    return entry;
  }

  async removeCustom(id: string): Promise<boolean> {
    const list = await this.readCustom();
    const next = list.filter((c) => c.id !== id);
    await this.writeCustom(next);
    return true;
  }
}
