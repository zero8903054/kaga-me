import express from 'express';
import type { KagaDb } from './db';
import type { GameData } from './types';
import type { WsHub } from './wsHub';
import { createCharactersRouter } from './routes/characters';
import { createRoomsRouter } from './routes/rooms';
import { createProjectsRouter } from './routes/projects';
import { createEinkRouter } from './routes/eink';

export function createApp(deps: {
  db: KagaDb;
  data: GameData;
  wsHub: WsHub;
  rng?: () => number;
}) {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'kaga-me', property: deps.data.config.propertyAddress });
  });

  app.use('/api', createCharactersRouter(deps));
  app.use('/api', createRoomsRouter(deps));
  app.use('/api', createProjectsRouter(deps));
  app.use('/api', createEinkRouter(deps));

  return app;
}
