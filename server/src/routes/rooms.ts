import { Router } from 'express';
import { getLocalDateString, type KagaDb } from '../db';
import { applyDailyReset, computeLevelProgress, evaluateRoomPublishReward } from '../rpgEngine';
import type {
  ApplyPresetRequest,
  ApplyPresetResponse,
  FurnitureDef,
  GameData,
  RoomPlacement,
  RoomResponse,
  RoomState,
  RoomsResponse,
  SavePlacementsRequest,
  SavePlacementsResponse,
  ZonePrivacyRequest
} from '../types';
import type { WsHub } from '../wsHub';

const VALID_ROTATIONS = new Set([0, 90, 180, 270]);

function validatePlacements(
  room: RoomState,
  placements: RoomPlacement[],
  furnitureMap: Map<string, FurnitureDef>,
  isOwner: boolean
): string | null {
  const seenIds = new Set<string>();
  const occupied = new Set<string>();

  for (const p of placements) {
    if (!p || typeof p.id !== 'string' || !p.id.trim()) {
      return '家具項目缺少有效的 id';
    }
    if (seenIds.has(p.id)) {
      return `重複的家具 id：${p.id}`;
    }
    seenIds.add(p.id);

    if (!Number.isInteger(p.gridX) || !Number.isInteger(p.gridY)) {
      return `家具 ${p.id} 座標必須為整數`;
    }
    if (!VALID_ROTATIONS.has(p.rotation)) {
      return `家具 ${p.id} 旋轉角度無效`;
    }

    const def = furnitureMap.get(p.furnitureId);
    if (!def) return `未知家具：${p.furnitureId}`;
    const rot = p.rotation === 90 || p.rotation === 270;
    const w = rot ? def.h : def.w;
    const h = rot ? def.w : def.h;

    if (p.gridX < 0 || p.gridY < 0 || p.gridX + w > room.widthTiles || p.gridY + h > room.heightTiles) {
      return `家具 ${def.name} 超出平面圖範圍`;
    }
    for (let dy = 0; dy < h; dy += 1) {
      for (let dx = 0; dx < w; dx += 1) {
        const tx = p.gridX + dx;
        const ty = p.gridY + dy;
        const ch = room.layout[ty]?.[tx];
        if (!ch || ch === '#' || ch === 'W' || ch === ' ') {
          return `家具 ${def.name} 不可放置於牆面或室外 (${tx}, ${ty})`;
        }
        if (def.blocking) {
          const key = `${tx},${ty}`;
          if (occupied.has(key)) {
            return `家具 ${def.name} 與其他家具重疊 (${tx}, ${ty})`;
          }
          occupied.add(key);
        }
        if (!isOwner) {
          const privZone = room.zones.find(
            (z) => !z.isPublic && tx >= z.x && tx < z.x + z.w && ty >= z.y && ty < z.y + z.h
          );
          if (privZone) {
            return `區域「${privZone.name}」目前為私人隱私模式，僅屋主可編輯`;
          }
        }
      }
    }
  }
  return null;
}

export function createRoomsRouter(deps: { db: KagaDb; data: GameData; wsHub: WsHub }): Router {
  const { db, data, wsHub } = deps;
  const router = Router();
  const furnitureMap = new Map(data.furniture.map((f) => [f.id, f]));

  router.get('/rooms', (_req, res) => {
    res.json({
      propertyName: data.config.propertyName,
      propertyAddress: data.config.propertyAddress,
      rooms: db.getRoomsState(),
      furniture: data.furniture
    } satisfies RoomsResponse);
  });

  router.put('/rooms/:roomId/placements', (req, res) => {
    const { userId = 'zero', placements } = (req.body ?? {}) as Partial<SavePlacementsRequest>;
    if (!Array.isArray(placements)) {
      res.status(400).json({ error: '缺少 placements 陣列' });
      return;
    }
    const room = db.getRoomsState().find((r) => r.id === req.params.roomId);
    if (!room) {
      res.status(404).json({ error: '找不到該樓層' });
      return;
    }

    const isOwner = userId === 'zero';
    const err = validatePlacements(room, placements, furnitureMap, isOwner);
    if (err) {
      res.status(400).json({ error: err });
      return;
    }

    db.saveRoomPlacements(room.id, placements, userId);

    const today = getLocalDateString();
    const nowIso = new Date().toISOString();
    const history = db.getRoomPublishHistory(userId, today);
    const reward = evaluateRoomPublishReward({
      lastRewardedAt: history.lastRewardedAt,
      dailyRewardCount: history.dailyCount,
      nowIso,
      config: data.config
    });

    if (reward.eligible) {
      const bundle = db.getCharacterBundle(userId, today);
      if (bundle) {
        const baseChar = applyDailyReset(bundle.character, today, data.config);
        const nextTotalExp = baseChar.totalExp + reward.exp;
        const prog = computeLevelProgress(nextTotalExp, data.config);
        const leveledUp = prog.level > baseChar.level;
        const nextMaxHp = 100 + (prog.level - 1) * 10 + Math.max(0, baseChar.str - 10) * 2;
        const nextMaxMp = 60 + (prog.level - 1) * 5 + Math.max(0, baseChar.int - 10) * 2;
        const nextChar = {
          ...baseChar,
          level: prog.level,
          totalExp: nextTotalExp,
          maxHp: nextMaxHp,
          maxMp: nextMaxMp,
          hp: Math.min(nextMaxHp, baseChar.hp + (leveledUp ? 15 : 0)),
          mp: Math.min(nextMaxMp, baseChar.mp + (leveledUp ? 10 : 0)),
          dex: baseChar.dex + reward.dex,
          rep: baseChar.rep + reward.rep
        };
        db.saveCharacterState(nextChar, bundle.jobs, null, {
          sourceType: 'room_editor',
          actionId: 'room-publish',
          category: 'room_editor',
          expGained: reward.exp,
          statDelta: { dex: reward.dex, rep: reward.rep },
          glimmerSkillId: null,
          localDate: today,
          createdAt: nowIso
        });
        wsHub.broadcast('character:updated', { userId });
      }
    }

    const updatedRoom = db.getRoomsState().find((r) => r.id === room.id)!;
    wsHub.broadcast('room:updated', { roomId: room.id });
    res.json({ room: updatedRoom, reward } satisfies SavePlacementsResponse);
  });

  router.post('/rooms/:roomId/preset', (req, res) => {
    const { userId = 'zero', presetId } = (req.body ?? {}) as Partial<ApplyPresetRequest>;
    const room = db.getRoomsState().find((r) => r.id === req.params.roomId);
    if (!room) {
      res.status(404).json({ error: '找不到該樓層' });
      return;
    }
    const preset = room.presets.find((p) => p.id === presetId);
    if (!preset) {
      res.status(404).json({ error: '找不到該佈置模板' });
      return;
    }
    db.saveRoomPlacements(room.id, preset.placements, userId);
    const updatedRoom = db.getRoomsState().find((r) => r.id === room.id)!;
    wsHub.broadcast('room:updated', { roomId: room.id });
    res.json({ room: updatedRoom, appliedPreset: preset.name } satisfies ApplyPresetResponse);
  });

  router.patch('/rooms/:roomId/zones/:zoneId/privacy', (req, res) => {
    const { isPublic } = (req.body ?? {}) as Partial<ZonePrivacyRequest>;
    if (typeof isPublic !== 'boolean') {
      res.status(400).json({ error: '缺少 isPublic 布林值' });
      return;
    }
    const room = db.getRoomsState().find((r) => r.id === req.params.roomId);
    if (!room || !room.zones.some((z) => z.id === req.params.zoneId)) {
      res.status(404).json({ error: '找不到樓層或房間區域' });
      return;
    }
    db.setZonePrivacy(room.id, req.params.zoneId, isPublic);
    const updatedRoom = db.getRoomsState().find((r) => r.id === room.id)!;
    wsHub.broadcast('room:updated', { roomId: room.id });
    res.json({ room: updatedRoom } satisfies RoomResponse);
  });

  return router;
}
