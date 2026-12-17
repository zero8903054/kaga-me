import { describe, expect, it } from 'vitest';
import {
  createEditorSession,
  editPlacements,
  placementsFor,
  publishDraft,
  takeOutdatedDrafts
} from '../src/editorSession';
import type { RoomPlacement, RoomState } from '../src/types';

const item = (id: string): RoomPlacement => ({ id, furnitureId: 'leather-chair', gridX: 1, gridY: 1, rotation: 0 });

const room = (over: Partial<RoomState> = {}): RoomState => ({
  id: 'floor-1f',
  name: '1F',
  floor: '1F',
  widthTiles: 22,
  heightTiles: 16,
  layout: [],
  zones: [],
  nfcPoints: [],
  presets: [],
  placements: [item('published')],
  updatedBy: 'zero',
  updatedAt: 'v1',
  ...over
});

describe('editorSession', () => {
  it('shows published placements until edited, then keeps the draft across refetched rooms', () => {
    const session = createEditorSession();
    expect(placementsFor(session, room())).toEqual([item('published')]);

    editPlacements(session, room(), [item('draft')]);
    expect(placementsFor(session, room({ updatedAt: 'v2', placements: [item('other')] }))).toEqual([item('draft')]);
    expect(placementsFor(session, room({ id: 'floor-2f' }))).toEqual([item('published')]);
  });

  it('clears the draft only after a successful publish', async () => {
    const session = createEditorSession();
    editPlacements(session, room(), [item('draft')]);

    await expect(publishDraft(session, room(), () => Promise.reject(new Error('400')))).rejects.toThrow('400');
    expect(placementsFor(session, room())).toEqual([item('draft')]);

    let sent: RoomPlacement[] = [];
    await publishDraft(session, room(), async (p) => {
      sent = p;
      return { room: room({ updatedAt: 'v2' }) };
    });
    expect(sent).toEqual([item('draft')]);
    expect(placementsFor(session, room())).toEqual([item('published')]);
  });

  it('publishes the current placements when nothing was edited', async () => {
    const session = createEditorSession();
    expect(session.eraseMode).toBe(false);
    let sent: RoomPlacement[] = [];
    await publishDraft(session, room(), async (p) => {
      sent = p;
      return { room: room({ updatedAt: 'v2' }) };
    });
    expect(sent).toEqual([item('published')]);
  });

  it('keeps edits made while a publish is in flight', async () => {
    const session = createEditorSession();
    editPlacements(session, room(), [item('first')]);
    const published = room({ updatedAt: 'v2' });
    await publishDraft(session, room(), async () => {
      editPlacements(session, room(), [item('second')]);
      return { room: published };
    });
    expect(placementsFor(session, published)).toEqual([item('second')]);

    // 自己剛發布的版本不算「其他人已更新」，之後別人再發布才算
    expect(takeOutdatedDrafts(session, [published])).toEqual([]);
    expect(takeOutdatedDrafts(session, [room({ updatedAt: 'v3' })])).toHaveLength(1);
  });

  it('reports a draft as outdated once per newer published version', () => {
    const session = createEditorSession();
    expect(takeOutdatedDrafts(session, [room({ updatedAt: 'v2' })])).toEqual([]);

    editPlacements(session, room(), [item('a')]);
    expect(takeOutdatedDrafts(session, [room()])).toEqual([]);

    // 對方發布後又繼續編輯，基準版本不能被洗掉
    const newer = room({ updatedAt: 'v2' });
    editPlacements(session, newer, [item('a'), item('b')]);
    expect(takeOutdatedDrafts(session, [newer])).toEqual([newer]);
    expect(takeOutdatedDrafts(session, [newer])).toEqual([]);
    expect(takeOutdatedDrafts(session, [room({ updatedAt: 'v3' })])).toHaveLength(1);
  });
});
