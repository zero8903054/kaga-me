import type {
  ActionCategory,
  ActionDef,
  CharacterJobState,
  CharacterState,
  GameConfig,
  JobDef,
  LevelProgress,
  MultiplierBreakdown,
  RoomPublishReward,
  SkillDef,
  StatKey
} from './types';

export interface CheckinInput {
  character: CharacterState;
  hasEinkDevice: boolean;
  action: ActionDef;
  jobs: JobDef[];
  charJobs: CharacterJobState[];
  skills: SkillDef[];
  ownedSkillIds: string[];
  todayCategoryCount: number;
  lifetimeCategoryCounts: Partial<Record<ActionCategory, number>>;
  today: string;
  config: GameConfig;
  rng?: () => number;
}

export interface CheckinOutcome {
  nextCharacter: CharacterState;
  nextCharJobs: CharacterJobState[];
  expGained: number;
  statDelta: Record<string, number>;
  multipliers: MultiplierBreakdown;
  leveledUp: boolean;
  previousLevel: number;
  newlyUnlockedJobs: string[];
  glimmerSkill: SkillDef | null;
}

export function applyDailyReset(
  char: CharacterState,
  today: string,
  config: GameConfig
): CharacterState {
  if (char.lastResetDate === today) {
    return { ...char };
  }
  const restoredHp = Math.min(char.maxHp, char.hp + config.dailyBaseHpRestore);
  return {
    ...char,
    hp: restoredHp,
    mp: char.maxMp,
    statusState: restoredHp > 0 ? 'normal' : 'fatigued',
    lastResetDate: today
  };
}

export function computeLevelProgress(totalExp: number, config: GameConfig): LevelProgress {
  let level = 1;
  let remaining = Math.max(0, totalExp);
  let needed = config.expBasePerLevel;
  while (remaining >= needed) {
    remaining -= needed;
    level += 1;
    needed = config.expBasePerLevel + (level - 1) * config.expGrowthPerLevel;
  }
  return { level, currentLevelExp: remaining, nextLevelExp: needed };
}

export function activateFocusBuff(
  char: CharacterState,
  config: GameConfig
): { ok: true; nextChar: CharacterState } | { ok: false; error: string } {
  if (char.mp < config.focusBuffMpCost) {
    return { ok: false, error: `MP 不足（需要 ${config.focusBuffMpCost} MP）` };
  }
  return {
    ok: true,
    nextChar: {
      ...char,
      mp: char.mp - config.focusBuffMpCost,
      focusBuffCharges: char.focusBuffCharges + 1
    }
  };
}

function computeStarFromJobExp(jobExp: number, thresholds: number[]): number {
  let star = 1;
  for (let i = 0; i < thresholds.length; i += 1) {
    if (jobExp >= thresholds[i]) {
      star = i + 1;
    }
  }
  return Math.min(star, thresholds.length);
}

export function computeCheckinOutcome(input: CheckinInput): CheckinOutcome {
  const {
    hasEinkDevice,
    action,
    jobs,
    charJobs,
    skills,
    ownedSkillIds,
    todayCategoryCount,
    lifetimeCategoryCounts,
    today,
    config,
    rng = Math.random
  } = input;

  const baseChar = applyDailyReset(input.character, today, config);
  const activeJob = jobs.find((j) => j.id === baseChar.currentJobId);
  const ownedSet = new Set(ownedSkillIds);

  const device = hasEinkDevice ? config.deviceMultiplier : 1;
  const fatigue = baseChar.statusState === 'fatigued' ? config.fatigueMultiplier : 1;
  const useFocus = baseChar.focusBuffCharges > 0 && action.category !== 'rest';
  const focus = useFocus ? config.focusBuffMultiplier : 1;
  const jobPassive =
    activeJob && activeJob.passiveCategories.includes(action.category)
      ? activeJob.passiveBonus
      : 1;
  const skillBonusAdd = skills
    .filter((s) => ownedSet.has(s.id) && s.category === action.category)
    .reduce((sum, s) => sum + s.expBonus, 0);
  const skillBonus = Number((1 + skillBonusAdd).toFixed(4));
  const softCap =
    action.category !== 'rest' && todayCategoryCount >= config.dailySoftCapCount
      ? config.softCapMultiplier
      : 1;

  const expGained = Math.max(
    1,
    Math.round(action.baseExp * device * fatigue * focus * jobPassive * skillBonus * softCap)
  );

  const statDelta: Record<string, number> = {};
  const nextStats: Record<StatKey, number> = {
    str: baseChar.str,
    dex: baseChar.dex,
    int: baseChar.int,
    rep: baseChar.rep
  };
  for (const key of ['str', 'dex', 'int', 'rep'] as StatKey[]) {
    const raw = action.statDeltas[key] ?? 0;
    if (raw > 0) {
      const gained = softCap < 1 ? Math.max(1, Math.floor(raw * softCap)) : raw;
      nextStats[key] += gained;
      statDelta[key] = gained;
    }
  }

  const nextTotalExp = baseChar.totalExp + expGained;
  const progress = computeLevelProgress(nextTotalExp, config);
  const leveledUp = progress.level > baseChar.level;
  const nextMaxHp = 100 + (progress.level - 1) * 10 + Math.max(0, nextStats.str - 10) * 2;
  const nextMaxMp = 60 + (progress.level - 1) * 5 + Math.max(0, nextStats.int - 10) * 2;
  const rawHp = baseChar.hp + action.hpDelta + (leveledUp ? 15 : 0);
  const rawMp = baseChar.mp + action.mpDelta + (leveledUp ? 10 : 0);
  const nextHp = Math.max(0, Math.min(nextMaxHp, rawHp));
  const nextMp = Math.max(0, Math.min(nextMaxMp, rawMp));

  const nextCharacter: CharacterState = {
    ...baseChar,
    level: progress.level,
    totalExp: nextTotalExp,
    hp: nextHp,
    maxHp: nextMaxHp,
    mp: nextMp,
    maxMp: nextMaxMp,
    str: nextStats.str,
    dex: nextStats.dex,
    int: nextStats.int,
    rep: nextStats.rep,
    statusState: nextHp === 0 ? 'fatigued' : 'normal',
    focusBuffCharges: useFocus ? baseChar.focusBuffCharges - 1 : baseChar.focusBuffCharges
  };

  const updatedLifetime: Partial<Record<ActionCategory, number>> = {
    ...lifetimeCategoryCounts,
    [action.category]: (lifetimeCategoryCounts[action.category] ?? 0) + 1
  };

  const newlyUnlockedJobs: string[] = [];
  const nextCharJobs = charJobs.map((cj) => {
    const def = jobs.find((j) => j.id === cj.jobId);
    let isUnlocked = cj.isUnlocked;
    let jobExp = cj.jobExp;
    let masteryStar = cj.masteryStar;

    if (cj.jobId === nextCharacter.currentJobId) {
      jobExp += expGained;
      masteryStar = computeStarFromJobExp(jobExp, config.jobStarThresholds);
    }

    if (!isUnlocked && def) {
      const statsOk = Object.entries(def.unlockRequirements.stats).every(
        ([k, min]) => nextStats[k as StatKey] >= (min ?? 0)
      );
      const countsOk = Object.entries(def.unlockRequirements.actionCounts).every(
        ([cat, min]) => (updatedLifetime[cat as ActionCategory] ?? 0) >= (min ?? 0)
      );
      if (statsOk && countsOk) {
        isUnlocked = true;
        masteryStar = Math.max(1, masteryStar);
        newlyUnlockedJobs.push(def.id);
      }
    }
    return { jobId: cj.jobId, masteryStar, jobExp, isUnlocked };
  });

  const glimmerCandidates = skills.filter((s) => {
    if (ownedSet.has(s.id) || s.category !== action.category) return false;
    if (s.requiredJob && s.requiredJob !== nextCharacter.currentJobId) return false;
    if (s.minStat && nextStats[s.minStat.stat] < s.minStat.value) return false;
    return true;
  });

  let glimmerSkill: SkillDef | null = null;
  if (glimmerCandidates.length > 0 && rng() < config.glimmerChance) {
    glimmerSkill = glimmerCandidates[0];
  }

  return {
    nextCharacter,
    nextCharJobs,
    expGained,
    statDelta,
    multipliers: { device, fatigue, focus, jobPassive, skillBonus, softCap },
    leveledUp,
    previousLevel: baseChar.level,
    newlyUnlockedJobs,
    glimmerSkill
  };
}

export function evaluateRoomPublishReward(input: {
  lastRewardedAt: string | null;
  dailyRewardCount: number;
  nowIso: string;
  config: GameConfig;
}): RoomPublishReward {
  const { lastRewardedAt, dailyRewardCount, nowIso, config } = input;
  if (dailyRewardCount >= config.roomPublishMaxDailyRewards) {
    return {
      eligible: false,
      reason: `今日房間整備獎勵已達上限（${config.roomPublishMaxDailyRewards} 次），擺設仍已同步保存`,
      dex: 0,
      rep: 0,
      exp: 0
    };
  }
  if (lastRewardedAt) {
    const diffMs = new Date(nowIso).getTime() - new Date(lastRewardedAt).getTime();
    const cooldownMs = config.roomPublishCooldownMinutes * 60 * 1000;
    if (diffMs < cooldownMs) {
      return {
        eligible: false,
        reason: `房間整備獎勵冷卻中（每 ${config.roomPublishCooldownMinutes} 分鐘可領取一次），擺設仍已同步保存`,
        dex: 0,
        rep: 0,
        exp: 0
      };
    }
  }
  return {
    eligible: true,
    dex: config.roomPublishReward.dex,
    rep: config.roomPublishReward.rep,
    exp: config.roomPublishReward.exp
  };
}
