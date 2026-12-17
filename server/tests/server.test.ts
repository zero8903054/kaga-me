import { networkInterfaces } from 'node:os';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { startServer, type RunningServer } from '../src/server';

let running: RunningServer | null = null;

afterEach(async () => {
  await running?.close();
  running = null;
});

function nextMessage(ws: WebSocket): Promise<{ type: string; payload: unknown }> {
  return new Promise((resolve, reject) => {
    ws.once('message', (raw) => resolve(JSON.parse(String(raw))));
    ws.once('close', (code) => reject(new Error(`WebSocket 在收到廣播前就被關閉（code ${code}）`)));
    ws.once('error', reject);
  });
}

const lanAddress = Object.values(networkInterfaces())
  .flat()
  .find((i) => i && i.family === 'IPv4' && !i.internal)?.address;

describe.each([
  { mode: 'dev（Vite middleware）', dev: true },
  { mode: 'production（靜態檔）', dev: false }
])('startServer：$mode', ({ dev }) => {
  it('keeps /ws open and delivers broadcasts triggered through the API', async () => {
    running = await startServer({ port: 0, dbPath: ':memory:', dev, hmr: false });
    const ws = new WebSocket(`ws://127.0.0.1:${running.port}/ws`);
    const message = nextMessage(ws);
    message.catch(() => {});
    await new Promise((resolve, reject) => {
      ws.once('open', resolve);
      ws.once('error', reject);
    });
    // 留時間讓其他 upgrade 監聽者（例如多餘的 proxy）有機會弄斷連線
    await new Promise((r) => setTimeout(r, 200));

    const res = await fetch(`http://127.0.0.1:${running.port}/api/projects/proj-hakusandai-mvp`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ progressPct: 70 })
    });
    expect(res.status).toBe(200);
    expect(await message).toMatchObject({
      type: 'project:updated',
      payload: { projectId: 'proj-hakusandai-mvp' }
    });
    expect(ws.readyState).toBe(WebSocket.OPEN);
  });

  it('serves client source only in dev mode', async () => {
    running = await startServer({ port: 0, dbPath: ':memory:', dev, hmr: false });
    const res = await fetch(`http://127.0.0.1:${running.port}/src/main.ts`);
    expect(res.status).toBe(dev ? 200 : 404);
  });

  it('does not let other websites read the API', async () => {
    running = await startServer({ port: 0, dbPath: ':memory:', dev, hmr: false });
    const res = await fetch(`http://127.0.0.1:${running.port}/api/users`, {
      headers: { Origin: 'https://example.com' }
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });

  // 系統沒有登入機制，直接開放區網等於讓同一個 Wi-Fi 的人都能修改資料
  it.skipIf(!lanAddress)('is not reachable through the LAN address', async () => {
    running = await startServer({ port: 0, dbPath: ':memory:', dev, hmr: false });
    await expect(fetch(`http://${lanAddress}:${running.port}/api/health`)).rejects.toThrow();
  });
});
