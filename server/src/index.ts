import path from 'node:path';
import { startServer } from './server';

const { port } = await startServer({
  port: Number(process.env.PORT ?? 5173),
  dbPath: path.resolve(process.env.KAGA_DB_PATH || 'data/kaga-me.sqlite'),
  dev: process.env.NODE_ENV !== 'production'
});

console.log(`[kaga-me] Full-stack server listening on http://localhost:${port} (API /api, WS /ws)`);
