import type { FurnitureDef, GameConfig, RoomPlacement, RoomState } from '../types';
import { editPlacements, placementsFor, type EditorSession } from '../editorSession';
import { canPlaceFurniture, getRotatedSize } from '../pixel/gridHelpers';
import { drawFloorRoom } from '../pixel/tileRenderer';

export function mountRoomEditorView(
  container: HTMLElement,
  state: {
    rooms: RoomState[];
    furniture: FurnitureDef[];
    furnitureMap: Map<string, FurnitureDef>;
    activeFloorId: string;
    allowPrivate: boolean;
    session: EditorSession;
    publishReward: GameConfig['roomPublishReward'];
    onSelectFloor: (floorId: string) => void;
    onPublish: (room: RoomState) => Promise<void>;
    onApplyPreset: (roomId: string, presetId: string) => Promise<void>;
    onTogglePrivacy: (roomId: string, zoneId: string, isPublic: boolean) => Promise<void>;
  }
): () => void {
  const sourceRoom = state.rooms.find((r) => r.id === state.activeFloorId) ?? state.rooms[0];
  const { session, publishReward } = state;
  const selectedFurnitureId = () => session.selectedFurnitureId ?? state.furniture[0]?.id ?? '';
  const rotateLabel = () => `旋轉 90° (${session.rotation}°)`;
  const eraseLabel = () => `移除模式：${session.eraseMode ? '開（點家具刪除）' : '關'}`;
  let hoverTile: { x: number; y: number } | null = null;
  const tileSize = 28;

  container.innerHTML = `
    <div class="editor-grid">
      <div class="rpg-window">
        <div style="font-weight:800;margin-bottom:8px;color:#facc15;">🪑 實拍家具庫</div>
        <div class="controls-row" style="margin-bottom:8px;">
          <button class="rpg-btn" id="ed-rotate">${rotateLabel()}</button>
          <button class="rpg-btn danger ${session.eraseMode ? 'active' : ''}" id="ed-erase">${eraseLabel()}</button>
        </div>
        <div class="palette-scroll" id="ed-palette">
          ${state.furniture
            .map(
              (f) => `
            <button class="rpg-btn ${f.id === selectedFurnitureId() ? 'active' : ''}" data-fid="${f.id}" style="text-align:left;font-size:0.78rem;">
              <span style="display:inline-block;width:10px;height:10px;background:${f.color};border:1px solid #fff;margin-right:6px;"></span>
              ${f.name} (${f.w}×${f.h})
            </button>`
            )
            .join('')}
        </div>
      </div>

      <div class="rpg-window">
        <div class="controls-row" style="justify-content:space-between;margin-bottom:8px;">
          <strong>${sourceRoom.name} — 編輯中</strong>
          <div class="controls-row">
            ${state.rooms
              .map(
                (r) =>
                  `<button class="rpg-btn ${r.id === sourceRoom.id ? 'active' : ''}" data-floor="${r.id}">${r.floor}</button>`
              )
              .join('')}
          </div>
        </div>
        <canvas id="editor-canvas" class="pixel-canvas" style="cursor:crosshair;"></canvas>
        <div id="ed-hint" style="margin-top:8px;font-size:0.8rem;color:#cbd5e1;">
          點擊格網放置家具；按 <strong>R</strong> 旋轉；切「移除模式」點擊既有家具刪除。
        </div>
      </div>

      <div class="card-list">
        <div class="rpg-window">
          <div style="font-weight:800;margin-bottom:8px;color:#34d399;">✨ 發布同步</div>
          <button class="rpg-btn primary" id="ed-publish" style="width:100%;">發布佈置（+${publishReward.dex} DEX, +${publishReward.rep} REP）</button>
          <div style="font-size:0.76rem;color:#cbd5e1;margin-top:6px;">
            將即時透過 WebSocket 同步至所有連線畫面與據點大螢幕 Kiosk。
          </div>
        </div>

        <div class="rpg-window">
          <div style="font-weight:800;margin-bottom:8px;color:#facc15;">⚡ 一鍵場地預設模板</div>
          <div class="card-list">
            ${sourceRoom.presets
              .map(
                (pr) =>
                  `<button class="rpg-btn warn" data-preset="${pr.id}" style="text-align:left;font-size:0.8rem;">${pr.name}</button>`
              )
              .join('')}
          </div>
        </div>

        <div class="rpg-window">
          <div style="font-weight:800;margin-bottom:8px;color:#f87171;">🔒 客房隱私遮罩</div>
          <div class="card-list">
            ${sourceRoom.zones
              .map(
                (z) => `
              <button class="rpg-btn" data-privacy-zone="${z.id}" data-next="${!z.isPublic}" style="text-align:left;font-size:0.78rem;">
                ${z.isPublic ? '🌐 公開' : '🔒 私人遮罩'}｜${z.name}
              </button>`
              )
              .join('')}
          </div>
        </div>
      </div>
    </div>
  `;

  const canvas = container.querySelector<HTMLCanvasElement>('#editor-canvas')!;
  const hint = container.querySelector<HTMLElement>('#ed-hint')!;
  const rotateBtn = container.querySelector<HTMLButtonElement>('#ed-rotate')!;
  const eraseBtn = container.querySelector<HTMLButtonElement>('#ed-erase')!;
  canvas.width = sourceRoom.widthTiles * tileSize;
  canvas.height = sourceRoom.heightTiles * tileSize;
  const ctx = canvas.getContext('2d')!;

  const draftRoom = (): RoomState => ({ ...sourceRoom, placements: placementsFor(session, sourceRoom) });

  const renderCanvas = () => {
    const room = draftRoom();
    drawFloorRoom(ctx, room, state.furnitureMap, {
      tileSize,
      showGrid: true,
      showNfc: false,
      hidePrivateFurniture: false
    });
    if (hoverTile && !session.eraseMode) {
      const { rotation } = session;
      const def = state.furnitureMap.get(selectedFurnitureId());
      if (def) {
        const check = canPlaceFurniture(room, def, hoverTile.x, hoverTile.y, rotation, state.furnitureMap, undefined, state.allowPrivate);
        const { w, h } = getRotatedSize(def.w, def.h, rotation);
        ctx.fillStyle = check.ok ? 'rgba(52, 211, 153, 0.42)' : 'rgba(248, 113, 113, 0.5)';
        ctx.fillRect(hoverTile.x * tileSize, hoverTile.y * tileSize, w * tileSize, h * tileSize);
        ctx.strokeStyle = check.ok ? '#34d399' : '#f87171';
        ctx.lineWidth = 2;
        ctx.strokeRect(hoverTile.x * tileSize, hoverTile.y * tileSize, w * tileSize, h * tileSize);
        hint.textContent = check.ok ? `可放置「${def.name}」於 (${hoverTile.x}, ${hoverTile.y})` : `不可放置：${check.reason}`;
      }
    }
  };

  renderCanvas();

  const toggleRotate = () => {
    session.rotation = ((session.rotation + 90) % 360) as RoomPlacement['rotation'];
    rotateBtn.textContent = rotateLabel();
    renderCanvas();
  };

  rotateBtn.onclick = toggleRotate;
  eraseBtn.onclick = () => {
    session.eraseMode = !session.eraseMode;
    eraseBtn.textContent = eraseLabel();
    eraseBtn.classList.toggle('active', session.eraseMode);
    renderCanvas();
  };

  container.querySelectorAll<HTMLButtonElement>('[data-fid]').forEach((btn) => {
    btn.onclick = () => {
      session.selectedFurnitureId = btn.dataset.fid!;
      session.eraseMode = false;
      eraseBtn.textContent = eraseLabel();
      eraseBtn.classList.remove('active');
      container.querySelectorAll('[data-fid]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      renderCanvas();
    };
  });

  container.querySelectorAll<HTMLButtonElement>('[data-floor]').forEach((btn) => {
    btn.onclick = () => state.onSelectFloor(btn.dataset.floor!);
  });
  container.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
    btn.onclick = () => void state.onApplyPreset(sourceRoom.id, btn.dataset.preset!);
  });
  container.querySelectorAll<HTMLButtonElement>('[data-privacy-zone]').forEach((btn) => {
    btn.onclick = () => void state.onTogglePrivacy(sourceRoom.id, btn.dataset.privacyZone!, btn.dataset.next === 'true');
  });

  container.querySelector<HTMLButtonElement>('#ed-publish')!.onclick = () => {
    void state.onPublish(sourceRoom);
  };

  const tileAt = (e: MouseEvent) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.floor(((e.clientX - rect.left) / rect.width) * sourceRoom.widthTiles),
      y: Math.floor(((e.clientY - rect.top) / rect.height) * sourceRoom.heightTiles)
    };
  };

  canvas.onmousemove = (e) => {
    hoverTile = tileAt(e);
    renderCanvas();
  };

  canvas.onclick = (e) => {
    const tile = tileAt(e);
    hoverTile = tile;
    const placements = placementsFor(session, sourceRoom);
    if (session.eraseMode) {
      const idx = placements.findIndex((p) => {
        const def = state.furnitureMap.get(p.furnitureId);
        if (!def) return false;
        const { w, h } = getRotatedSize(def.w, def.h, p.rotation);
        return (
          tile.x >= p.gridX &&
          tile.x < p.gridX + w &&
          tile.y >= p.gridY &&
          tile.y < p.gridY + h
        );
      });
      if (idx >= 0) {
        editPlacements(session, sourceRoom, placements.filter((_, i) => i !== idx));
        renderCanvas();
      }
      return;
    }

    const { rotation } = session;
    const def = state.furnitureMap.get(selectedFurnitureId());
    if (!def) return;
    const check = canPlaceFurniture(draftRoom(), def, tile.x, tile.y, rotation, state.furnitureMap, undefined, state.allowPrivate);
    if (!check.ok) return;
    editPlacements(session, sourceRoom, [
      ...placements,
      {
        id: `item-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        furnitureId: def.id,
        gridX: tile.x,
        gridY: tile.y,
        rotation
      }
    ]);
    renderCanvas();
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key.toLowerCase() === 'r') toggleRotate();
  };
  window.addEventListener('keydown', onKey);
  return () => window.removeEventListener('keydown', onKey);
}
