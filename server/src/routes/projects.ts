import { Router } from 'express';
import type { KagaDb } from '../db';
import type { ProjectResponse, ProjectsResponse, UpdateProjectRequest } from '../types';
import type { WsHub } from '../wsHub';

export function createProjectsRouter(deps: { db: KagaDb; wsHub: WsHub }): Router {
  const { db, wsHub } = deps;
  const router = Router();

  router.get('/projects', (_req, res) => {
    res.json({ projects: db.listProjects() } satisfies ProjectsResponse);
  });

  router.patch('/projects/:id', (req, res) => {
    const { progressPct, status } = req.body as Partial<UpdateProjectRequest>;
    if (typeof progressPct !== 'number' || Number.isNaN(progressPct)) {
      res.status(400).json({ error: 'progressPct 必須為數字' });
      return;
    }
    const updated = db.updateProjectProgress(req.params.id, progressPct, status);
    if (!updated) {
      res.status(404).json({ error: '找不到該專案' });
      return;
    }
    wsHub.broadcast('project:updated', { projectId: updated.id });
    res.json({ project: updated } satisfies ProjectResponse);
  });

  return router;
}
