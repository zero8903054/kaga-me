import configJson from '../../data/config.json';
import roomsJson from '../../data/rooms.json';
import jobsJson from '../../data/jobs.json';
import projectsJson from '../../data/projects.json';
import type { GameConfig, JobDef } from '../../server/src/types';
import type { ActivityLogRecord, CharacterState, ProjectRecord, RoomState, UserSummary } from './types';

export interface DemoStore {
  users: UserSummary[];
  characters: Record<string, CharacterState>;
  jobs: Record<string, Array<{ jobId: string; masteryStar: number; jobExp: number; isUnlocked: boolean }>>;
  skills: Record<string, Array<{ skillId: string; unlockedViaGlimmer: boolean; unlockedAt: string }>>;
  logs: ActivityLogRecord[];
  rooms: RoomState[];
  projects: ProjectRecord[];
}

export function getTodayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function buildInitialDemoStore(): DemoStore {
  const config = configJson as GameConfig;
  const jobs = jobsJson as JobDef[];
  const today = getTodayStr();
  const now = new Date().toISOString();

  const seeds = [
    { id: 'zero', handle: 'zero', displayName: 'Zero（白山台屋主）', hasEink: true, seed: 1, job: 'mage', lv: 3, exp: 260, str: 12, dex: 15, int: 17, rep: 28 },
    { id: 'mika', handle: 'mika', displayName: 'Mika（生活實驗室）', hasEink: true, seed: 2, job: 'artisan', lv: 2, exp: 140, str: 11, dex: 16, int: 13, rep: 20 },
    { id: 'ken', handle: 'ken', displayName: 'Ken（遠端外部玩家）', hasEink: false, seed: 3, job: 'apprentice', lv: 1, exp: 40, str: 11, dex: 10, int: 11, rep: 10 }
  ];

  const users: UserSummary[] = [];
  const characters: Record<string, CharacterState> = {};
  const charJobs: DemoStore['jobs'] = {};
  const charSkills: DemoStore['skills'] = {
    zero: [{ skillId: 'skill-speed-notes', unlockedViaGlimmer: true, unlockedAt: now }],
    mika: [{ skillId: 'skill-god-hand', unlockedViaGlimmer: true, unlockedAt: now }],
    ken: []
  };

  for (const u of seeds) {
    users.push({
      id: u.id,
      handle: u.handle,
      displayName: u.displayName,
      hasEinkDevice: u.hasEink,
      expMultiplier: u.hasEink ? config.deviceMultiplier : 1.0,
      avatarSeed: u.seed,
      level: u.lv,
      currentJobId: u.job
    });
    const maxHp = 100 + (u.lv - 1) * 10 + Math.max(0, u.str - 10) * 2;
    const maxMp = 60 + (u.lv - 1) * 5 + Math.max(0, u.int - 10) * 2;
    characters[u.id] = {
      userId: u.id,
      level: u.lv,
      totalExp: u.exp,
      currentJobId: u.job,
      hp: maxHp,
      maxHp,
      mp: maxMp,
      maxMp,
      str: u.str,
      dex: u.dex,
      int: u.int,
      rep: u.rep,
      statusState: 'normal',
      focusBuffCharges: 0,
      lastResetDate: today
    };
    charJobs[u.id] = jobs.map((j) => {
      const unlocked = j.id === 'apprentice' || j.id === u.job;
      const star = unlocked ? (j.id === u.job ? 2 : 1) : 0;
      return { jobId: j.id, masteryStar: star, jobExp: star * 80, isUnlocked: unlocked };
    });
  }

  const rooms: RoomState[] = (roomsJson as unknown as RoomState[]).map((r) => ({
    ...r,
    zones: r.zones.map((z) => ({ ...z })),
    placements: (r.presets[0]?.placements ?? []).map((p) => ({ ...p })),
    updatedBy: 'system',
    updatedAt: now
  }));

  const projects: ProjectRecord[] = (projectsJson as ProjectRecord[]).map((p) => ({ ...p }));
  return { users, characters, jobs: charJobs, skills: charSkills, logs: [], rooms, projects };
}
