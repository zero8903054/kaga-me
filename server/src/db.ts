import { DatabaseSync } from 'node:sqlite';
import { initSchemaAndSeed } from './dbSchema';
import type {
  ActionCategory,
  ActivityLogRecord,
  CharacterJobState,
  CharacterSkillState,
  CharacterState,
  GameData,
  ProjectSeed,
  RoomPlacement,
  RoomState,
  UserRecord
} from './types';

export interface CharacterBundle {
  user: UserRecord;
  character: CharacterState;
  jobs: CharacterJobState[];
  skills: CharacterSkillState[];
  todayCategoryCounts: Record<string, number>;
  lifetimeCategoryCounts: Partial<Record<ActionCategory, number>>;
  recentLogs: ActivityLogRecord[];
}

export interface KagaDb {
  listUsers(): UserRecord[];
  getCharacterBundle(userId: string, today?: string): CharacterBundle | null;
  saveCharacterState(
    char: CharacterState,
    jobs: CharacterJobState[],
    newSkill: { skillId: string; unlockedAt: string } | null,
    log: {
      sourceType: string;
      actionId: string;
      category: string;
      expGained: number;
      statDelta: Record<string, number>;
      glimmerSkillId: string | null;
      localDate: string;
      createdAt: string;
    } | null
  ): void;
  switchCharacterJob(userId: string, jobId: string): boolean;
  getRoomsState(): RoomState[];
  saveRoomPlacements(roomId: string, placements: RoomPlacement[], updatedBy: string): void;
  setZonePrivacy(roomId: string, zoneId: string, isPublic: boolean): void;
  getRoomPublishHistory(userId: string, localDate: string): { lastRewardedAt: string | null; dailyCount: number };
  listProjects(): ProjectSeed[];
  updateProjectProgress(id: string, progressPct: number, status?: string): ProjectSeed | null;
  close(): void;
}

export function getLocalDateString(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createDatabase(dbPath: string, data: GameData): KagaDb {
  // 備份程序會短暫鎖住資料庫，等待而不是立刻失敗
  const sqlite = new DatabaseSync(dbPath, { timeout: 5000 });
  initSchemaAndSeed(sqlite, data, getLocalDateString());

  return {
    listUsers() {
      const rows = sqlite.prepare('SELECT * FROM users ORDER BY avatar_seed ASC').all() as Array<Record<string, unknown>>;
      return rows.map((r) => ({
        id: String(r.id),
        handle: String(r.handle),
        displayName: String(r.display_name),
        hasEinkDevice: Boolean(r.has_eink_device),
        expMultiplier: Number(r.exp_multiplier),
        avatarSeed: Number(r.avatar_seed)
      }));
    },

    getCharacterBundle(userId, targetDate = getLocalDateString()) {
      const uRow = sqlite.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Record<string, unknown> | undefined;
      const cRow = sqlite.prepare('SELECT * FROM characters WHERE user_id = ?').get(userId) as Record<string, unknown> | undefined;
      if (!uRow || !cRow) return null;

      const user: UserRecord = {
        id: String(uRow.id),
        handle: String(uRow.handle),
        displayName: String(uRow.display_name),
        hasEinkDevice: Boolean(uRow.has_eink_device),
        expMultiplier: Number(uRow.exp_multiplier),
        avatarSeed: Number(uRow.avatar_seed)
      };

      const character: CharacterState = {
        userId: String(cRow.user_id),
        level: Number(cRow.level),
        totalExp: Number(cRow.total_exp),
        currentJobId: String(cRow.current_job_id),
        hp: Number(cRow.hp),
        maxHp: Number(cRow.max_hp),
        mp: Number(cRow.mp),
        maxMp: Number(cRow.max_mp),
        str: Number(cRow.str),
        dex: Number(cRow.dex),
        int: Number(cRow.int),
        rep: Number(cRow.rep),
        statusState: cRow.status_state === 'fatigued' ? 'fatigued' : 'normal',
        focusBuffCharges: Number(cRow.focus_buff_charges),
        lastResetDate: String(cRow.last_reset_date)
      };

      const jobRows = sqlite.prepare('SELECT * FROM character_jobs WHERE user_id = ?').all(userId) as Array<Record<string, unknown>>;
      const jobs: CharacterJobState[] = jobRows.map((j) => ({
        jobId: String(j.job_id),
        masteryStar: Number(j.mastery_star),
        jobExp: Number(j.job_exp),
        isUnlocked: Boolean(j.is_unlocked)
      }));

      const skillRows = sqlite.prepare('SELECT * FROM character_skills WHERE user_id = ? ORDER BY unlocked_at DESC').all(userId) as Array<Record<string, unknown>>;
      const skills: CharacterSkillState[] = skillRows.map((s) => ({
        skillId: String(s.skill_id),
        unlockedViaGlimmer: Boolean(s.unlocked_via_glimmer),
        unlockedAt: String(s.unlocked_at)
      }));

      const todayRows = sqlite.prepare(
        'SELECT category, COUNT(*) as c FROM activity_logs WHERE user_id = ? AND local_date = ? GROUP BY category'
      ).all(userId, targetDate) as Array<{ category: string; c: number }>;
      const todayCategoryCounts: Record<string, number> = {};
      for (const r of todayRows) todayCategoryCounts[r.category] = Number(r.c);

      const lifeRows = sqlite.prepare(
        'SELECT category, COUNT(*) as c FROM activity_logs WHERE user_id = ? GROUP BY category'
      ).all(userId) as Array<{ category: string; c: number }>;
      const lifetimeCategoryCounts: Partial<Record<ActionCategory, number>> = {};
      for (const r of lifeRows) lifetimeCategoryCounts[r.category as ActionCategory] = Number(r.c);

      const logRows = sqlite.prepare(
        'SELECT * FROM activity_logs WHERE user_id = ? ORDER BY id DESC LIMIT 12'
      ).all(userId) as Array<Record<string, unknown>>;
      const recentLogs: ActivityLogRecord[] = logRows.map((l) => ({
        id: Number(l.id),
        userId: String(l.user_id),
        sourceType: String(l.source_type),
        actionId: String(l.action_id),
        category: String(l.category),
        expGained: Number(l.exp_gained),
        statDelta: JSON.parse(String(l.stat_delta_json)) as Record<string, number>,
        glimmerSkillId: l.glimmer_skill_id ? String(l.glimmer_skill_id) : null,
        localDate: String(l.local_date),
        createdAt: String(l.created_at)
      }));

      return { user, character, jobs, skills, todayCategoryCounts, lifetimeCategoryCounts, recentLogs };
    },

    saveCharacterState(char, jobs, newSkill, log) {
      const ts = new Date().toISOString();
      sqlite.exec('BEGIN');
      try {
        sqlite.prepare(`
          UPDATE characters SET level=?, total_exp=?, current_job_id=?, hp=?, max_hp=?, mp=?, max_mp=?,
          str=?, dex=?, int=?, rep=?, status_state=?, focus_buff_charges=?, last_reset_date=?, updated_at=?
          WHERE user_id=?
        `).run(
          char.level, char.totalExp, char.currentJobId, char.hp, char.maxHp, char.mp, char.maxMp,
          char.str, char.dex, char.int, char.rep, char.statusState, char.focusBuffCharges, char.lastResetDate, ts, char.userId
        );
        for (const j of jobs) {
          sqlite.prepare('UPDATE character_jobs SET mastery_star=?, job_exp=?, is_unlocked=? WHERE user_id=? AND job_id=?')
            .run(j.masteryStar, j.jobExp, j.isUnlocked ? 1 : 0, char.userId, j.jobId);
        }
        if (newSkill) {
          sqlite.prepare('INSERT OR IGNORE INTO character_skills VALUES (?, ?, 1, ?)').run(char.userId, newSkill.skillId, newSkill.unlockedAt);
        }
        if (log) {
          sqlite.prepare(
            'INSERT INTO activity_logs (user_id, source_type, action_id, category, exp_gained, stat_delta_json, glimmer_skill_id, local_date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
          ).run(
            char.userId, log.sourceType, log.actionId, log.category, log.expGained,
            JSON.stringify(log.statDelta), log.glimmerSkillId, log.localDate, log.createdAt
          );
        }
        sqlite.exec('COMMIT');
      } catch (err) {
        sqlite.exec('ROLLBACK');
        throw err;
      }
    },

    switchCharacterJob(userId, jobId) {
      const row = sqlite.prepare('SELECT is_unlocked FROM character_jobs WHERE user_id=? AND job_id=?').get(userId, jobId) as { is_unlocked: number } | undefined;
      if (!row || !row.is_unlocked) return false;
      sqlite.prepare('UPDATE characters SET current_job_id=?, updated_at=? WHERE user_id=?').run(jobId, new Date().toISOString(), userId);
      return true;
    },

    getRoomsState() {
      const privRows = sqlite.prepare('SELECT * FROM room_zone_privacy').all() as Array<{ room_id: string; zone_id: string; is_public: number }>;
      const privMap = new Map<string, boolean>();
      for (const r of privRows) privMap.set(`${r.room_id}:${r.zone_id}`, Boolean(r.is_public));

      return data.rooms.map((room) => {
        const pRows = sqlite.prepare('SELECT * FROM room_placements WHERE room_id = ?').all(room.id) as Array<Record<string, unknown>>;
        const placements: RoomPlacement[] = pRows.map((p) => ({
          id: String(p.id),
          furnitureId: String(p.furniture_id),
          gridX: Number(p.grid_x),
          gridY: Number(p.grid_y),
          rotation: (Number(p.rotation) as 0 | 90 | 180 | 270) || 0
        }));
        const latest = pRows[0];
        return {
          ...room,
          zones: room.zones.map((z) => ({
            ...z,
            isPublic: privMap.get(`${room.id}:${z.id}`) ?? z.isPublic
          })),
          placements,
          updatedBy: latest?.updated_by ? String(latest.updated_by) : null,
          updatedAt: latest?.updated_at ? String(latest.updated_at) : null
        };
      });
    },

    saveRoomPlacements(roomId, placements, updatedBy) {
      const ts = new Date().toISOString();
      sqlite.exec('BEGIN');
      try {
        sqlite.prepare('DELETE FROM room_placements WHERE room_id = ?').run(roomId);
        for (const p of placements) {
          sqlite.prepare('INSERT INTO room_placements VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
            p.id, roomId, p.furnitureId, p.gridX, p.gridY, p.rotation, updatedBy, ts
          );
        }
        sqlite.exec('COMMIT');
      } catch (err) {
        sqlite.exec('ROLLBACK');
        throw err;
      }
    },

    setZonePrivacy(roomId, zoneId, isPublic) {
      sqlite.prepare('INSERT OR REPLACE INTO room_zone_privacy VALUES (?, ?, ?)').run(roomId, zoneId, isPublic ? 1 : 0);
    },

    getRoomPublishHistory(userId, localDate) {
      const row = sqlite.prepare(
        "SELECT MAX(created_at) as last_at, COUNT(*) as c FROM activity_logs WHERE user_id = ? AND action_id = 'room-publish' AND local_date = ?"
      ).get(userId, localDate) as { last_at: string | null; c: number };
      return { lastRewardedAt: row.last_at, dailyCount: Number(row.c) };
    },

    listProjects() {
      const rows = sqlite.prepare('SELECT * FROM projects').all() as Array<Record<string, unknown>>;
      return rows.map((p) => ({
        id: String(p.id),
        title: String(p.title),
        type: String(p.type),
        description: String(p.description),
        progressPct: Number(p.progress_pct),
        status: String(p.status),
        linkedRoomId: String(p.linked_room_id)
      }));
    },

    updateProjectProgress(id, progressPct, status) {
      const clamped = Math.max(0, Math.min(100, Math.round(progressPct)));
      const nextStatus = status ?? (clamped >= 100 ? 'completed' : clamped > 0 ? 'in_progress' : 'planning');
      const res = sqlite.prepare('UPDATE projects SET progress_pct=?, status=?, updated_at=? WHERE id=?')
        .run(clamped, nextStatus, new Date().toISOString(), id);
      if (res.changes === 0) return null;
      return this.listProjects().find((p) => p.id === id) ?? null;
    },

    close() {
      sqlite.close();
    }
  };
}
