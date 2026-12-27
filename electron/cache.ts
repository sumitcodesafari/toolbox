import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { ScanResult } from './types';

export class ScanCache {
  private mem = new Map<string, ScanResult>();
  private cacheDir: string;

  constructor(userDataDir: string) {
    this.cacheDir = path.join(userDataDir, 'scan-cache');
  }

  private keyFor(targetPath: string): string {
    if (targetPath.startsWith('gdrive://')) return targetPath;
    return path.resolve(targetPath).toLowerCase();
  }

  private hashFor(targetPath: string): string {
    return crypto.createHash('sha1').update(this.keyFor(targetPath)).digest('hex');
  }

  private fileFor(targetPath: string): string {
    return path.join(this.cacheDir, `${this.hashFor(targetPath)}.json`);
  }

  async get(targetPath: string): Promise<ScanResult | null> {
    const key = this.keyFor(targetPath);
    const inMem = this.mem.get(key);
    if (inMem) {
      return { ...inMem, isCached: true };
    }

    const file = this.fileFor(targetPath);
    try {
      const raw = await fs.promises.readFile(file, 'utf8');
      const parsed = JSON.parse(raw) as ScanResult;
      if (parsed && parsed.root) {
        this.mem.set(key, parsed);
        return { ...parsed, isCached: true };
      }
    } catch {
      // Cache miss
    }
    return null;
  }

  async set(targetPath: string, result: ScanResult): Promise<ScanResult> {
    const key = this.keyFor(targetPath);
    let persistedPausePath = result.pauseStatePath;

    await fs.promises.mkdir(this.cacheDir, { recursive: true });

    // If scan was paused, move/copy its .pause state file into persistent cacheDir
    if (result.status === 'paused' && result.pauseStatePath && fs.existsSync(result.pauseStatePath)) {
      const destPause = path.join(this.cacheDir, `${this.hashFor(targetPath)}.pause`);
      try {
        await fs.promises.copyFile(result.pauseStatePath, destPause);
        persistedPausePath = destPause;
      } catch {
        // keep original
      }
    } else if (result.status !== 'paused') {
      // Clean up any old .pause file when completed
      const oldPause = path.join(this.cacheDir, `${this.hashFor(targetPath)}.pause`);
      fs.promises.unlink(oldPause).catch(() => {});
      persistedPausePath = undefined;
    }

    const stamped: ScanResult = {
      ...result,
      scannedAt: result.scannedAt ?? Date.now(),
      isCached: false,
      status: result.status ?? 'completed',
      pauseStatePath: persistedPausePath,
    };
    this.mem.set(key, stamped);

    try {
      await fs.promises.writeFile(this.fileFor(targetPath), JSON.stringify(stamped), 'utf8');
    } catch {
      // Non-fatal
    }
    return stamped;
  }
}
