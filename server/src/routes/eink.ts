import { Router } from 'express';
import { getLocalDateString, type KagaDb } from '../db';
import { applyDailyReset } from '../rpgEngine';
import type { EinkCardPayload, GameData } from '../types';

export function createEinkRouter(deps: { db: KagaDb; data: GameData }): Router {
  const { db, data } = deps;
  const router = Router();

  router.get('/eink/:userId/card', (req, res) => {
    const today = getLocalDateString();
    const bundle = db.getCharacterBundle(req.params.userId, today);
    if (!bundle) {
      res.status(404).json({ error: '找不到該角色' });
      return;
    }
    const char = applyDailyReset(bundle.character, today, data.config);
    if (char.lastResetDate !== bundle.character.lastResetDate) {
      db.saveCharacterState(char, bundle.jobs, null, null);
    }
    const activeJobDef = data.jobs.find((j) => j.id === char.currentJobId);
    const activeJobState = bundle.jobs.find((j) => j.jobId === char.currentJobId);
    const buffLabel =
      char.statusState === 'fatigued'
        ? `疲憊中 (${data.config.fatigueMultiplier}x)`
        : char.focusBuffCharges > 0
          ? `心流結界 ×${char.focusBuffCharges}`
          : '狀態良好';

    res.json({
      width: 296,
      height: 128,
      grayscaleLevels: 4,
      propertyTag: 'KAGA 白山台 8-112',
      userId: bundle.user.id,
      displayName: bundle.user.displayName,
      handle: bundle.user.handle.toUpperCase(),
      avatarSeed: bundle.user.avatarSeed,
      hasEinkDevice: bundle.user.hasEinkDevice,
      deviceBonusLabel: bundle.user.hasEinkDevice
        ? `● KAGA 公會卡加成 ${data.config.deviceMultiplier}x`
        : '○ 外部免費玩家 1.0x',
      level: char.level,
      jobId: char.currentJobId,
      jobName: activeJobDef?.name ?? '見習旅人',
      jobStar: activeJobState?.masteryStar ?? 1,
      hp: char.hp,
      maxHp: char.maxHp,
      mp: char.mp,
      maxMp: char.maxMp,
      str: char.str,
      dex: char.dex,
      int: char.int,
      rep: char.rep,
      buffLabel,
      skillCount: bundle.skills.length,
      syncedAt: new Date().toISOString()
    } satisfies EinkCardPayload);
  });

  return router;
}
