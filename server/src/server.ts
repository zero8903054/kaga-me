import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import express from 'express';
import { loadGameData } from './dataLoader';
import { createDatabase } from './db';
import { createWsHub } from './wsHub';
import { createApp } from './app';

export interface StartOptions {
  port: number;
  dbPath: string;
  /** true：由 Vite 即時編譯前端；false：提供 `npm run build` 產出的 dist/client */
  dev: boolean;
  /** 只影響 dev。測試設為 false，避免與執行中的 dev server 搶 Vite 的 HMR port */
  hmr?: boolean;
}

export interface RunningServer {
  port: number;
  close(): Promise<void>;
}

export async function startServer({ port, dbPath, dev, hmr = true }: StartOptions): Promise<RunningServer> {
  const data = loadGameData();
  const db = createDatabase(dbPath, data);
  const wsHub = createWsHub();
  const app = createApp({ db, data, wsHub });
  const server = http.createServer(app);
  wsHub.attach(server);

  let closeFrontend = async () => {};
  if (dev) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: { server }, ...(hmr ? {} : { ws: false as const }) }
    });
    app.use(vite.middlewares);
    closeFrontend = () => vite.close();
  } else {
    app.use(express.static(path.resolve(process.cwd(), 'dist/client')));
  }

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });

  return {
    port: (server.address() as AddressInfo).port,
    async close() {
      wsHub.close();
      await closeFrontend();
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      });
      db.close();
    }
  };
}
