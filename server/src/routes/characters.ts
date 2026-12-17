import { Router } from 'express';
import { getLocalDateString, type KagaDb } from '../db';
import { activateFocusBuff, applyDailyReset, computeCheckinOutcome, computeLevelProgress } from '../rpgEngine';
import type {
  CharacterBundleResponse,
  CheckinRequest,
  CheckinResponse,
  FocusResponse,
  GameData,
  SwitchJobRequest,
  SwitchJobResponse,
  UsersResponse
} from '../types';
import type { WsHub } from '../wsHub';

export function createCharactersRouter(deps: {
  db: KagaDb;
  data: GameData;
  wsHub: WsHub;
  rng?: () => number;
}): Router {
  const { db, data, wsHub, rng } = deps;
  const router = Router();

  router.get('/users', (_req, res) => {
    const users = db.listUsers().map((u) => {
      const bundle = db.getCharacterBundle(u.id);
      return {
        ...u,
        level: bundle?.character.level ?? 1,
        currentJobId: bundle?.character.currentJobId ?? 'apprentice'
      };
    });
    res.json({ users } satisfies UsersResponse);
  });

  router.get('/characters/:userId', (req, res) => {
    const today = getLocalDateString();
    const bundle = db.getCharacterBundle(req.params.userId, today);
    if (!bundle) {
      res.status(404).json({ error: '找不到該角色' });
      return;
    }
    const resetChar = applyDailyReset(bundle.character, today, data.config);
    if (resetChar.lastResetDate !== bundle.character.lastResetDate) {
      db.saveCharacterState(resetChar, bundle.jobs, null, null);
    }
    const progress = computeLevelProgress(resetChar.totalExp, data.config);
    res.json({
      user: bundle.user,
      character: resetChar,
      levelProgress: progress,
      jobs: bundle.jobs,
      skills: bundle.skills,
      todayCategoryCounts: bundle.todayCategoryCounts,
      dailyCapLimit: data.config.dailySoftCapCount,
      recentLogs: bundle.recentLogs,
      catalogs: {
        actions: data.actions,
        jobs: data.jobs,
        skills: data.skills,
        config: data.config
      }
    } satisfies CharacterBundleResponse);
  });

  router.post('/characters/:userId/focus', (req, res) => {
    const today = getLocalDateString();
    const bundle = db.getCharacterBundle(req.params.userId, today);
    if (!bundle) {
      res.status(404).json({ error: '找不到該角色' });
      return;
    }
    const resetChar = applyDailyReset(bundle.character, today, data.config);
    const result = activateFocusBuff(resetChar, data.config);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    db.saveCharacterState(result.nextChar, bundle.jobs, null, null);
    wsHub.broadcast('character:updated', { userId: req.params.userId });
    res.json({ character: result.nextChar } satisfies FocusResponse);
  });

  router.post('/characters/:userId/job', (req, res) => {
    const { jobId } = req.body as Partial<SwitchJobRequest>;
    if (!jobId) {
      res.status(400).json({ error: '缺少 jobId' });
      return;
    }
    const ok = db.switchCharacterJob(req.params.userId, jobId);
    if (!ok) {
      res.status(400).json({ error: '該職業尚未解鎖或不存在' });
      return;
    }
    wsHub.broadcast('character:updated', { userId: req.params.userId });
    res.json({ ok: true, currentJobId: jobId } satisfies SwitchJobResponse);
  });

  router.post('/actions/checkin', (req, res) => {
    const { userId, actionId, sourceType = 'nfc_tag' } = req.body as Partial<CheckinRequest>;
    if (!userId || !actionId) {
      res.status(400).json({ error: '缺少 userId 或 actionId' });
      return;
    }
    const today = getLocalDateString();
    const bundle = db.getCharacterBundle(userId, today);
    const action = data.actions.find((a) => a.id === actionId);
    if (!bundle || !action) {
      res.status(404).json({ error: '角色或行動不存在' });
      return;
    }

    const outcome = computeCheckinOutcome({
      character: bundle.character,
      hasEinkDevice: bundle.user.hasEinkDevice,
      action,
      jobs: data.jobs,
      charJobs: bundle.jobs,
      skills: data.skills,
      ownedSkillIds: bundle.skills.map((s) => s.skillId),
      todayCategoryCount: bundle.todayCategoryCounts[action.category] ?? 0,
      lifetimeCategoryCounts: bundle.lifetimeCategoryCounts,
      today,
      config: data.config,
      rng
    });

    const nowIso = new Date().toISOString();
    db.saveCharacterState(
      outcome.nextCharacter,
      outcome.nextCharJobs,
      outcome.glimmerSkill ? { skillId: outcome.glimmerSkill.id, unlockedAt: nowIso } : null,
      {
        sourceType,
        actionId: action.id,
        category: action.category,
        expGained: outcome.expGained,
        statDelta: outcome.statDelta,
        glimmerSkillId: outcome.glimmerSkill?.id ?? null,
        localDate: today,
        createdAt: nowIso
      }
    );

    wsHub.broadcast('character:updated', { userId });
    res.json({
      character: outcome.nextCharacter,
      levelProgress: computeLevelProgress(outcome.nextCharacter.totalExp, data.config),
      expGained: outcome.expGained,
      statDelta: outcome.statDelta,
      multipliers: outcome.multipliers,
      leveledUp: outcome.leveledUp,
      previousLevel: outcome.previousLevel,
      newlyUnlockedJobs: outcome.newlyUnlockedJobs,
      glimmerSkill: outcome.glimmerSkill
    } satisfies CheckinResponse);
  });

  return router;
}
