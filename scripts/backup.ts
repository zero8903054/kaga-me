import fs from 'node:fs';
import path from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const KEEP_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;
const FILE_PATTERN = /^kaga-me-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})\.sqlite$/;

function fileNameFor(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const day = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
  return `kaga-me-${day}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}.sqlite`;
}

function takenAt(fileName: string): Date | null {
  const m = FILE_PATTERN.exec(fileName);
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number);
  return new Date(y, mo - 1, d, h, mi, s);
}

function assertHealthy(file: string): void {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const row = db.prepare('PRAGMA integrity_check').get() as { integrity_check: string };
    if (row.integrity_check !== 'ok') throw new Error(`備份檔損壞：${row.integrity_check}`);
    const { tables } = db.prepare("SELECT count(*) AS tables FROM sqlite_schema WHERE type = 'table'").get() as {
      tables: number;
    };
    if (tables === 0) throw new Error('來源是空的資料庫，請確認 KAGA_DB_PATH');
  } finally {
    db.close();
  }
}

/** 線上備份（伺服器不必停機）。通過完整性檢查才會出現正式檔名，並清掉 14 天前的舊備份。 */
export async function backupDatabase(opts: {
  dbPath: string;
  backupDir: string;
  now?: Date;
}): Promise<{ file: string; removed: string[] }> {
  const { dbPath, backupDir, now = new Date() } = opts;
  const file = path.join(backupDir, fileNameFor(now));
  const partial = `${file}.partial`;

  // readOnly：路徑設錯時直接失敗，而不是建立並備份一個空資料庫
  const source = new DatabaseSync(dbPath, { readOnly: true, timeout: 5000 });
  try {
    fs.mkdirSync(backupDir, { recursive: true });
    await backup(source, partial);
    assertHealthy(partial);
    fs.renameSync(partial, file);
  } finally {
    source.close();
    fs.rmSync(partial, { force: true });
  }

  const cutoff = now.getTime() - KEEP_DAYS * DAY_MS;
  const removed = fs.readdirSync(backupDir).filter((name) => {
    const date = takenAt(name);
    return date !== null && date.getTime() < cutoff;
  });
  for (const name of removed) fs.rmSync(path.join(backupDir, name));
  return { file, removed };
}

// realpath：經由 symlink 執行時，argv 與模組路徑不同，不處理會什麼都沒做卻回報成功
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dbPath = path.resolve(process.env.KAGA_DB_PATH || 'data/kaga-me.sqlite');
  const backupDir = path.resolve(process.env.KAGA_BACKUP_DIR || path.join(path.dirname(dbPath), 'backups'));
  const { file, removed } = await backupDatabase({ dbPath, backupDir });
  console.log(`[backup] ${new Date().toISOString()} 已備份到 ${file}，清除 ${removed.length} 份舊備份`);
}
