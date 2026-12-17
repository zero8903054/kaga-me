import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { backupDatabase } from '../../scripts/backup';
import { loadGameData } from '../src/dataLoader';
import { createDatabase } from '../src/db';

const data = loadGameData();
let dir: string;
let dbPath: string;
let backupDir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kaga-backup-'));
  dbPath = path.join(dir, 'kaga-me.sqlite');
  backupDir = path.join(dir, 'backups');
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('backupDatabase', () => {
  it('produces a restorable copy while the server still has the database open', async () => {
    const live = createDatabase(dbPath, data);
    live.updateProjectProgress('proj-hakusandai-mvp', 42);
    const { file } = await backupDatabase({ dbPath, backupDir, now: new Date(2026, 11, 17, 4, 0, 0) });
    live.updateProjectProgress('proj-hakusandai-mvp', 90);
    live.close();

    expect(path.basename(file)).toBe('kaga-me-20261217-040000.sqlite');
    expect(fs.readdirSync(backupDir)).toEqual([path.basename(file)]);
    const restored = createDatabase(file, data);
    expect(restored.listProjects().find((p) => p.id === 'proj-hakusandai-mvp')?.progressPct).toBe(42);
    restored.close();
  });

  it('removes only backups older than 14 days and never touches other files', async () => {
    createDatabase(dbPath, data).close();
    fs.mkdirSync(backupDir);
    const exactly14Days = 'kaga-me-20261203-040000.sqlite';
    const tooOld = 'kaga-me-20261203-035959.sqlite';
    const unrelated = ['before-migration.sqlite', 'kaga-me-20200101-000000.sqlite.bak', 'my-kaga-me-20200101-000000.sqlite'];
    for (const name of [exactly14Days, tooOld, ...unrelated]) fs.writeFileSync(path.join(backupDir, name), 'x');

    const { removed } = await backupDatabase({ dbPath, backupDir, now: new Date(2026, 11, 17, 4, 0, 0) });
    expect(removed).toEqual([tooOld]);
    expect(fs.readdirSync(backupDir).sort()).toEqual(
      [exactly14Days, 'kaga-me-20261217-040000.sqlite', ...unrelated].sort()
    );
  });

  it('fails without creating files or pruning when the source is missing or corrupt', async () => {
    await expect(backupDatabase({ dbPath, backupDir })).rejects.toThrow();
    expect(fs.existsSync(backupDir)).toBe(false);

    fs.mkdirSync(backupDir);
    const old = 'kaga-me-20200101-000000.sqlite';
    fs.writeFileSync(path.join(backupDir, old), 'x');

    await expect(backupDatabase({ dbPath, backupDir })).rejects.toThrow();
    expect(fs.existsSync(dbPath)).toBe(false);

    fs.writeFileSync(dbPath, 'this is not a sqlite database file, just some harmless text');
    await expect(backupDatabase({ dbPath, backupDir })).rejects.toThrow();
    expect(fs.readdirSync(backupDir)).toEqual([old]);

    fs.writeFileSync(dbPath, '');
    await expect(backupDatabase({ dbPath, backupDir })).rejects.toThrow('空的資料庫');
    expect(fs.readdirSync(backupDir)).toEqual([old]);
  });

  it('backs up when the script is started through a symlink', () => {
    createDatabase(dbPath, data).close();
    const link = path.join(dir, 'app');
    fs.symlinkSync(process.cwd(), link);
    execFileSync(process.execPath, ['--import', 'tsx', path.join(link, 'scripts/backup.ts')], {
      env: { ...process.env, KAGA_DB_PATH: dbPath, KAGA_BACKUP_DIR: backupDir },
      stdio: 'pipe'
    });
    expect(fs.readdirSync(backupDir)).toHaveLength(1);
  });

  it('rejects a copy whose pages are damaged even though the file still opens', async () => {
    createDatabase(dbPath, data).close();
    const PAGE = 4096;
    const fd = fs.openSync(dbPath, 'r+');
    for (let page = 2; page < 8; page += 1) fs.writeSync(fd, Buffer.alloc(PAGE, 0x78), 0, PAGE, page * PAGE);
    fs.closeSync(fd);

    await expect(backupDatabase({ dbPath, backupDir })).rejects.toThrow('備份檔損壞');
    expect(fs.readdirSync(backupDir)).toEqual([]);
  });
});
