import type { EinkCardPayload } from '../types';
import { EINK_PALETTE } from './palette';

function drawMonochromeSprite(ctx: CanvasRenderingContext2D, ox: number, oy: number, jobId: string) {
  ctx.fillStyle = EINK_PALETTE.ink;
  // Hat / hair silhouette
  if (jobId === 'mage' || jobId === 'sage') {
    ctx.fillRect(ox + 16, oy + 2, 12, 4);
    ctx.fillRect(ox + 12, oy + 6, 20, 6);
    ctx.fillRect(ox + 6, oy + 12, 32, 4);
  } else {
    ctx.fillRect(ox + 12, oy + 6, 20, 8);
  }
  // Face
  ctx.fillStyle = EINK_PALETTE.paper;
  ctx.fillRect(ox + 12, oy + 16, 20, 14);
  ctx.strokeStyle = EINK_PALETTE.ink;
  ctx.lineWidth = 2;
  ctx.strokeRect(ox + 12, oy + 16, 20, 14);
  ctx.fillStyle = EINK_PALETTE.ink;
  ctx.fillRect(ox + 16, oy + 21, 3, 4);
  ctx.fillRect(ox + 25, oy + 21, 3, 4);
  // Robe / Armor
  ctx.fillStyle = EINK_PALETTE.mid;
  ctx.fillRect(ox + 10, oy + 32, 24, 24);
  ctx.strokeStyle = EINK_PALETTE.ink;
  ctx.strokeRect(ox + 10, oy + 32, 24, 24);
  ctx.fillStyle = EINK_PALETTE.light;
  ctx.fillRect(ox + 19, oy + 33, 6, 22);
  // Boots
  ctx.fillStyle = EINK_PALETTE.ink;
  ctx.fillRect(ox + 12, oy + 56, 8, 6);
  ctx.fillRect(ox + 24, oy + 56, 8, 6);
  // Weapon/prop on right
  ctx.fillRect(ox + 37, oy + 14, 3, 46);
  ctx.fillStyle = EINK_PALETTE.mid;
  ctx.fillRect(ox + 35, oy + 10, 7, 6);
}

/** 把 UTC 的 ISO 時間轉成瀏覽器當地時間的 MM-DD HH:mm */
export function formatSyncTime(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function renderEinkGuildCard(canvas: HTMLCanvasElement, card: EinkCardPayload) {
  canvas.width = 296;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = EINK_PALETTE.paper;
  ctx.fillRect(0, 0, 296, 128);

  // Header bar
  ctx.fillStyle = EINK_PALETTE.ink;
  ctx.fillRect(0, 0, 296, 20);
  ctx.fillStyle = EINK_PALETTE.paper;
  ctx.font = 'bold 10px Menlo, monospace';
  ctx.textAlign = 'left';
  ctx.fillText('KAGA-ME GUILD CARD', 6, 14);
  ctx.textAlign = 'right';
  ctx.font = 'bold 10px "PingFang TC", Menlo, sans-serif';
  ctx.fillText(`LV.${card.level} [${card.jobName}★${card.jobStar}]`, 290, 14);

  // Left pixel avatar frame
  ctx.fillStyle = EINK_PALETTE.light;
  ctx.fillRect(6, 25, 68, 80);
  ctx.strokeStyle = EINK_PALETTE.ink;
  ctx.lineWidth = 2;
  ctx.strokeRect(6, 25, 68, 80);
  drawMonochromeSprite(ctx, 18, 34, card.jobId);

  // Right stats column
  ctx.textAlign = 'left';
  ctx.fillStyle = EINK_PALETTE.ink;
  ctx.font = 'bold 11px "PingFang TC", Menlo, sans-serif';
  ctx.fillText(`${card.handle}  ${card.propertyTag}`, 82, 37);

  // HP bar
  ctx.font = 'bold 9px Menlo, monospace';
  ctx.fillText('HP', 82, 52);
  ctx.strokeStyle = EINK_PALETTE.ink;
  ctx.lineWidth = 1;
  ctx.strokeRect(100, 44, 130, 9);
  const hpRatio = Math.max(0, Math.min(1, card.hp / Math.max(1, card.maxHp)));
  ctx.fillStyle = EINK_PALETTE.ink;
  ctx.fillRect(102, 46, Math.round(126 * hpRatio), 5);
  ctx.fillText(`${card.hp}/${card.maxHp}`, 236, 52);

  // MP bar
  ctx.fillText('MP', 82, 66);
  ctx.strokeRect(100, 58, 130, 9);
  const mpRatio = Math.max(0, Math.min(1, card.mp / Math.max(1, card.maxMp)));
  ctx.fillStyle = EINK_PALETTE.mid;
  ctx.fillRect(102, 60, Math.round(126 * mpRatio), 5);
  ctx.fillStyle = EINK_PALETTE.ink;
  ctx.fillText(`${card.mp}/${card.maxMp}`, 236, 66);

  // Stats line
  ctx.font = 'bold 10px Menlo, monospace';
  ctx.fillText(`STR:${card.str}  DEX:${card.dex}  INT:${card.int}`, 82, 84);
  ctx.font = '10px "PingFang TC", sans-serif';
  ctx.fillText(`REP:${card.rep}  ${card.buffLabel}`, 82, 100);

  // Footer bar
  ctx.fillStyle = EINK_PALETTE.ink;
  ctx.fillRect(0, 110, 296, 1);
  ctx.font = '9px "PingFang TC", Menlo, sans-serif';
  ctx.fillText(`SYNC ${formatSyncTime(card.syncedAt)}`, 6, 123);
  ctx.textAlign = 'right';
  ctx.fillText(card.deviceBonusLabel, 290, 123);
}
