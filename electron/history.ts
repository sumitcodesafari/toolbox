import fs from 'fs';
import path from 'path';
import { DeleteTransaction } from './types';

const MAX_HISTORY = 50;

export class DeleteHistoryManager {
  private filePath: string;

  constructor(userDataDir: string) {
    this.filePath = path.join(userDataDir, 'delete-history.json');
  }

  async list(): Promise<DeleteTransaction[]> {
    try {
      const raw = await fs.promises.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as DeleteTransaction[]) : [];
    } catch {
      return [];
    }
  }

  async add(tx: DeleteTransaction): Promise<DeleteTransaction[]> {
    const existing = await this.list();
    const next = [tx, ...existing].slice(0, MAX_HISTORY);
    await fs.promises.mkdir(path.dirname(this.filePath), { recursive: true });
    await fs.promises.writeFile(this.filePath, JSON.stringify(next, null, 2), 'utf8');
    return next;
  }

  async clear(): Promise<boolean> {
    try {
      await fs.promises.unlink(this.filePath);
    } catch {
      // ignore if missing
    }
    return true;
  }
}
