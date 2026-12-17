import configJson from '../../data/config.json';
import furnitureJson from '../../data/furniture.json';
import actionsJson from '../../data/actions.json';
import jobsJson from '../../data/jobs.json';
import skillsJson from '../../data/skills.json';
import {
  activateFocusBuff,
  applyDailyReset,
  computeCheckinOutcome,
  computeLevelProgress,
  evaluateRoomPublishReward
} from '../../server/src/rpgEngine';
import type { ActionCategory, GameConfig, JobDef, SkillDef, ActionDef } from '../../server/src/types';
import { buildInitialDemoStore, getTodayStr, type DemoStore } from './localDemoSeed';
import type {
  CharacterBundleResponse,
  EinkCardPayload,
  FurnitureDef,
  RoomPlacement
} from './types';

const STORAGE_KEY = 'kaga-me-static-demo-v1';

export function createLocalDemoApi(storage: Storage = window.localStorage, rng = Math.random) {
  const config = configJson as GameConfig;
  const actions = actionsJson as ActionDef[];
  const jobs = jobsJson as JobDef[];
  const skills = skillsJson as SkillDef[];
  const furniture = furnitureJson as FurnitureDef[];

  const loadStore = (): DemoStore => {
    const raw = storage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        return JSON.parse(raw) as DemoStore;
      } catch {
        // reset corrupted local state
      }
    }
    const fresh = buildInitialDemoStore();
    storage.setItem(STORAGE_KEY, JSON.stringify(fresh));
    return fresh;
  };

  const saveStore = (store: DemoStore) => {
    storage.setItem(STORAGE_KEY, JSON.stringify(store));
  };

  return {
    async getUsers() {
      const store = loadStore();
      return {
        users: store.users.map((u) => ({
          ...u,
          level: store.characters[u.id]?.level ?? u.level,
          currentJobId: store.characters[u.id]?.currentJobId ?? u.currentJobId
        }))
      };
    },

    async getCharacter(userId: string): Promise<CharacterBundleResponse> {
      const store = loadStore();
      const today = getTodayStr();
      const user = store.users.find((u) => u.id === userId);
      const rawChar = store.characters[userId];
      if (!user || !rawChar) throw new Error('找不到該角色');
      const char = applyDailyReset(rawChar, today, config);
      store.characters[userId] = char;
      saveStore(store);

      const todayCategoryCounts: Record<string, number> = {};
      for (const l of store.logs) {
        if (l.userId === userId && l.localDate === today) {
          todayCategoryCounts[l.category] = (todayCategoryCounts[l.category] ?? 0) + 1;
        }
      }

      return {
        user,
        character: char,
        levelProgress: computeLevelProgress(char.totalExp, config),
        jobs: store.jobs[userId] ?? [],
        skills: store.skills[userId] ?? [],
        todayCategoryCounts,
        dailyCapLimit: config.dailySoftCapCount,
        recentLogs: store.logs.filter((l) => l.userId === userId).slice(-12).reverse(),
        catalogs: { actions, jobs, skills, config }
      };
    },

    async activateFocus(userId: string) {
      const store = loadStore();
      const today = getTodayStr();
      const char = applyDailyReset(store.characters[userId], today, config);
      const res = activateFocusBuff(char, config);
      if (!res.ok) throw new Error(res.error);
      store.characters[userId] = res.nextChar;
      saveStore(store);
      return { character: res.nextChar };
    },

    async switchJob(userId: string, jobId: string) {
      const store = loadStore();
      const job = (store.jobs[userId] ?? []).find((j) => j.jobId === jobId);
      if (!job?.isUnlocked) throw new Error('該職業尚未解鎖');
      store.characters[userId].currentJobId = jobId;
      saveStore(store);
      return { ok: true as const, currentJobId: jobId };
    },

    async checkin(userId: string, actionId: string, sourceType = 'nfc_tag') {
      const store = loadStore();
      const today = getTodayStr();
      const user = store.users.find((u) => u.id === userId)!;
      const action = actions.find((a) => a.id === actionId)!;
      const todayCategoryCount = store.logs.filter(
        (l) => l.userId === userId && l.localDate === today && l.category === action.category
      ).length;
      const lifetimeCategoryCounts: Partial<Record<ActionCategory, number>> = {};
      for (const l of store.logs.filter((x) => x.userId === userId)) {
        const cat = l.category as ActionCategory;
        lifetimeCategoryCounts[cat] = (lifetimeCategoryCounts[cat] ?? 0) + 1;
      }

      const outcome = computeCheckinOutcome({
        character: store.characters[userId],
        hasEinkDevice: user.hasEinkDevice,
        action,
        jobs,
        charJobs: store.jobs[userId],
        skills,
        ownedSkillIds: (store.skills[userId] ?? []).map((s) => s.skillId),
        todayCategoryCount,
        lifetimeCategoryCounts,
        today,
        config,
        rng
      });

      const nowIso = new Date().toISOString();
      store.characters[userId] = outcome.nextCharacter;
      store.jobs[userId] = outcome.nextCharJobs;
      if (outcome.glimmerSkill) {
        store.skills[userId].push({ skillId: outcome.glimmerSkill.id, unlockedViaGlimmer: true, unlockedAt: nowIso });
      }
      store.logs.push({
        id: store.logs.length + 1,
        userId,
        actionId: action.id,
        category: action.category,
        sourceType,
        expGained: outcome.expGained,
        statDelta: outcome.statDelta,
        glimmerSkillId: outcome.glimmerSkill?.id ?? null,
        localDate: today,
        createdAt: nowIso
      });
      saveStore(store);
      return {
        expGained: outcome.expGained,
        statDelta: outcome.statDelta,
        levelProgress: computeLevelProgress(outcome.nextCharacter.totalExp, config),
        multipliers: outcome.multipliers,
        leveledUp: outcome.leveledUp,
        previousLevel: outcome.previousLevel,
        newlyUnlockedJobs: outcome.newlyUnlockedJobs,
        glimmerSkill: outcome.glimmerSkill,
        character: outcome.nextCharacter
      };
    },

    async getRooms() {
      const store = loadStore();
      return {
        propertyName: config.propertyName,
        propertyAddress: config.propertyAddress,
        rooms: store.rooms,
        furniture
      };
    },

    async saveRoomPlacements(roomId: string, userId: string, placements: RoomPlacement[]) {
      const store = loadStore();
      const room = store.rooms.find((r) => r.id === roomId);
      if (!room) throw new Error('找不到樓層');
      const today = getTodayStr();
      const nowIso = new Date().toISOString();
      room.placements = placements.map((p) => ({ ...p }));
      room.updatedBy = userId;
      room.updatedAt = nowIso;

      const pubLogs = store.logs.filter(
        (l) => l.userId === userId && l.actionId === 'room-publish' && l.localDate === today
      );
      const reward = evaluateRoomPublishReward({
        lastRewardedAt: pubLogs.length ? pubLogs[pubLogs.length - 1].createdAt : null,
        dailyRewardCount: pubLogs.length,
        nowIso,
        config
      });
      if (reward.eligible && store.characters[userId]) {
        const base = applyDailyReset(store.characters[userId], today, config);
        const nextTotalExp = base.totalExp + reward.exp;
        const prog = computeLevelProgress(nextTotalExp, config);
        store.characters[userId] = {
          ...base,
          level: prog.level,
          totalExp: nextTotalExp,
          dex: base.dex + reward.dex,
          rep: base.rep + reward.rep
        };
        store.logs.push({
          id: store.logs.length + 1,
          userId,
          actionId: 'room-publish',
          category: 'room_editor',
          sourceType: 'room_editor',
          expGained: reward.exp,
          statDelta: { dex: reward.dex, rep: reward.rep },
          glimmerSkillId: null,
          localDate: today,
          createdAt: nowIso
        });
      }
      saveStore(store);
      return { room, reward };
    },

    async applyPreset(roomId: string, userId: string, presetId: string) {
      const store = loadStore();
      const room = store.rooms.find((r) => r.id === roomId)!;
      const preset = room.presets.find((p) => p.id === presetId)!;
      room.placements = preset.placements.map((p) => ({ ...p }));
      room.updatedBy = userId;
      room.updatedAt = new Date().toISOString();
      saveStore(store);
      return { room, appliedPreset: preset.name };
    },

    async setZonePrivacy(roomId: string, zoneId: string, isPublic: boolean) {
      const store = loadStore();
      const room = store.rooms.find((r) => r.id === roomId)!;
      const zone = room.zones.find((z) => z.id === zoneId)!;
      zone.isPublic = isPublic;
      saveStore(store);
      return { room };
    },

    async getProjects() {
      return { projects: loadStore().projects };
    },

    async updateProject(id: string, progressPct: number) {
      const store = loadStore();
      const proj = store.projects.find((p) => p.id === id)!;
      proj.progressPct = Math.max(0, Math.min(100, Math.round(progressPct)));
      proj.status = proj.progressPct >= 100 ? 'completed' : proj.progressPct > 0 ? 'in_progress' : 'planning';
      saveStore(store);
      return { project: proj };
    },

    async getEinkCard(userId: string): Promise<EinkCardPayload> {
      const bundle = await this.getCharacter(userId);
      const jobDef = jobs.find((j) => j.id === bundle.character.currentJobId);
      const jobSt = bundle.jobs.find((j) => j.jobId === bundle.character.currentJobId);
      return {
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
          ? `● KAGA 公會卡加成 ${config.deviceMultiplier}x`
          : '○ 外部免費玩家 1.0x',
        level: bundle.character.level,
        jobId: bundle.character.currentJobId,
        jobName: jobDef?.name ?? '見習旅人',
        jobStar: jobSt?.masteryStar ?? 1,
        hp: bundle.character.hp,
        maxHp: bundle.character.maxHp,
        mp: bundle.character.mp,
        maxMp: bundle.character.maxMp,
        str: bundle.character.str,
        dex: bundle.character.dex,
        int: bundle.character.int,
        rep: bundle.character.rep,
        buffLabel:
          bundle.character.statusState === 'fatigued'
            ? `疲憊中 (${config.fatigueMultiplier}x)`
            : bundle.character.focusBuffCharges > 0
              ? `心流結界 ×${bundle.character.focusBuffCharges}`
              : '狀態良好',
        skillCount: bundle.skills.length,
        syncedAt: new Date().toISOString()
      };
    }
  };
}
