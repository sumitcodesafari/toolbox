import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { scanDirectory } from '../electron/scanner';
import { analyzeDeleteImpact } from '../electron/impact';

describe('DiskLens scanner & delete impact analyzer', () => {
  let tmpRoot: string;

  beforeAll(async () => {
    tmpRoot = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'disklens-test-'));
    await fs.promises.mkdir(path.join(tmpRoot, 'media'), { recursive: true });
    await fs.promises.mkdir(path.join(tmpRoot, 'project'), { recursive: true });

    await fs.promises.writeFile(path.join(tmpRoot, 'media', 'clip.mp4'), Buffer.alloc(4096));
    await fs.promises.writeFile(path.join(tmpRoot, 'media', 'cover.png'), Buffer.alloc(1024));
    await fs.promises.writeFile(
      path.join(tmpRoot, 'project', 'package.json'),
      JSON.stringify({ name: 'sample-app', main: '../media/clip.mp4' })
    );
    await fs.promises.writeFile(
      path.join(tmpRoot, 'project', 'index.ts'),
      `import data from '../media/clip.mp4';\nconsole.log(data);\n`
    );
  });

  afterAll(async () => {
    await fs.promises.rm(tmpRoot, { recursive: true, force: true });
  });

  it('scans directory sizes, counts, and categories accurately', async () => {
    const result = await scanDirectory(tmpRoot);
    expect(result.totalFiles).toBe(4);
    expect(result.totalBytes).toBeGreaterThanOrEqual(5120);
    expect(result.root.children?.length).toBe(2);
    expect(result.largestFiles[0].name).toBe('clip.mp4');
    const videoCat = result.categories.find((c) => c.category === 'video');
    expect(videoCat).toBeDefined();
    expect(videoCat!.size).toBe(4096);
  });

  it('detects project-root hazards and nearby dependency references', async () => {
    const projectReport = await analyzeDeleteImpact(path.join(tmpRoot, 'project'));
    expect(projectReport.exists).toBe(true);
    expect(projectReport.riskLevel).toBe('HIGH');
    expect(projectReport.warnings.some((w) => w.code === 'DEV_PROJECT')).toBe(true);

    const clipReport = await analyzeDeleteImpact(path.join(tmpRoot, 'media', 'clip.mp4'));
    expect(clipReport.exists).toBe(true);
    expect(clipReport.totalBytes).toBe(4096);
    expect(clipReport.extensionBreakdown[0].extension).toBe('.mp4');
  }, 15000);

  it('flags OS system path as CRITICAL risk', async () => {
    const sysDir = process.platform === 'win32' ? (process.env.WINDIR || 'C:\\Windows') : '/usr';
    // Use cachedNode to avoid scanning the full OS directory in unit test
    const report = await analyzeDeleteImpact(sysDir, {
      cachedNode: {
        name: path.basename(sysDir),
        path: sysDir,
        size: 1024,
        isDirectory: true,
        fileCount: 1,
        folderCount: 0,
        extension: '',
        category: 'system',
        modifiedAt: 0,
      },
    });
    expect(report.riskLevel).toBe('CRITICAL');
    expect(report.warnings.some((w) => w.code === 'SYSTEM_PATH')).toBe(true);
  }, 15000);
});
