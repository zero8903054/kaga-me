import type { RoomPlacement, RoomState } from './types';

interface RoomDraft {
  placements: RoomPlacement[];
  /** 草稿是從哪一版已發布的擺設改起的 */
  baseUpdatedAt: string | null;
}

/** 房間編輯器的狀態。由 main.ts 持有，畫面重新掛載時沿用，所以重畫不會弄丟草稿。 */
export interface EditorSession {
  drafts: Map<string, RoomDraft>;
  selectedFurnitureId: string | null;
  rotation: RoomPlacement['rotation'];
  eraseMode: boolean;
}

export function createEditorSession(): EditorSession {
  return { drafts: new Map(), selectedFurnitureId: null, rotation: 0, eraseMode: false };
}

export function placementsFor(session: EditorSession, room: RoomState): RoomPlacement[] {
  return session.drafts.get(room.id)?.placements ?? room.placements;
}

export function editPlacements(session: EditorSession, room: RoomState, placements: RoomPlacement[]): void {
  const baseUpdatedAt = session.drafts.has(room.id)
    ? session.drafts.get(room.id)!.baseUpdatedAt
    : room.updatedAt;
  session.drafts.set(room.id, { placements, baseUpdatedAt });
}

export function discardDraft(session: EditorSession, roomId: string): void {
  session.drafts.delete(roomId);
}

/** 儲存成功才清除草稿；儲存期間又有新的編輯時，保留較新的草稿，並改以剛發布的版本為基準。 */
export async function publishDraft<T extends { room: RoomState }>(
  session: EditorSession,
  room: RoomState,
  save: (placements: RoomPlacement[]) => Promise<T>
): Promise<T> {
  const placements = placementsFor(session, room);
  const result = await save(placements);
  const draft = session.drafts.get(room.id);
  if (draft?.placements === placements) {
    discardDraft(session, room.id);
  } else if (draft) {
    draft.baseUpdatedAt = result.room.updatedAt;
  }
  return result;
}

/** 找出「有草稿，但已發布版本被更新過」的樓層。每次更新只回報一次。 */
export function takeOutdatedDrafts(session: EditorSession, rooms: RoomState[]): RoomState[] {
  const outdated = rooms.filter((room) => {
    const draft = session.drafts.get(room.id);
    return draft !== undefined && draft.baseUpdatedAt !== room.updatedAt;
  });
  for (const room of outdated) {
    session.drafts.get(room.id)!.baseUpdatedAt = room.updatedAt;
  }
  return outdated;
}
