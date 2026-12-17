import './styles/retro.css';
import { api, connectWs } from './api';
import { createEditorSession, discardDraft, publishDraft, takeOutdatedDrafts } from './editorSession';
import type { CharacterBundleResponse, EinkCardPayload, FurnitureDef, ProjectRecord, RoomState, UserSummary } from './types';
import { mountMapView } from './views/mapView';
import { mountRoomEditorView } from './views/roomEditorView';
import { mountCharacterView } from './views/characterView';
import { mountEinkView } from './views/einkView';
import { mountProjectsView } from './views/projectsView';

type TabKey = 'map' | 'editor' | 'character' | 'eink' | 'projects';

let activeTab: TabKey = 'map';
let activeFloorId = 'floor-1f';
let activeUserId = 'zero';
let kioskMode = new URLSearchParams(location.search).get('kiosk') === '1';

let users: UserSummary[] = [];
let rooms: RoomState[] = [];
let furniture: FurnitureDef[] = [];
let furnitureMap = new Map<string, FurnitureDef>();
let projects: ProjectRecord[] = [];
let charBundle: CharacterBundleResponse | null = null;
let einkCard: EinkCardPayload | null = null;
let cleanupView: (() => void) | null = null;
const editorSession = createEditorSession();
const REFRESH_RETRY_MS = 3000;
let refreshSeq = 0;
let refreshRetryTimer: number | undefined;

function showToast(message: string) {
  const existing = document.querySelector('.toast');
  if (existing) existing.remove();
  const el = document.createElement('div');
  el.className = 'rpg-window toast';
  el.innerHTML = message;
  document.body.appendChild(el);
  window.setTimeout(() => el.remove(), 4200);
}

function showGlimmerModal(skill: { name: string; description: string }) {
  const modal = document.createElement('div');
  modal.className = 'glimmer-modal';
  modal.innerHTML = `
    <div class="rpg-window glimmer-box">
      <div style="font-size:2.2rem;">💡</div>
      <div style="font-size:1.25rem;font-weight:800;color:#facc15;margin:6px 0;">閃き！領悟新技能</div>
      <div style="font-size:1.1rem;font-weight:700;margin-bottom:8px;">《${skill.name}》</div>
      <div style="font-size:0.86rem;color:#cbd5e1;margin-bottom:14px;">${skill.description}</div>
      <button class="rpg-btn primary" id="close-glimmer">太棒了！</button>
    </div>
  `;
  modal.querySelector('#close-glimmer')!.addEventListener('click', () => modal.remove());
  document.body.appendChild(modal);
}

async function refreshAll() {
  refreshSeq += 1;
  const seq = refreshSeq;
  window.clearTimeout(refreshRetryTimer);
  try {
    const [uRes, rRes, pRes, cRes, eRes] = await Promise.all([
      api.getUsers(),
      api.getRooms(),
      api.getProjects(),
      api.getCharacter(activeUserId),
      api.getEinkCard(activeUserId)
    ]);
    if (seq !== refreshSeq) return; // 已有更新的請求，不讓較慢的舊回應蓋掉新資料
    users = uRes.users;
    rooms = rRes.rooms;
    furniture = rRes.furniture;
    furnitureMap = new Map(furniture.map((f) => [f.id, f]));
    projects = pRes.projects;
    charBundle = cRes;
    einkCard = eRes;
    renderApp();
    const outdated = takeOutdatedDrafts(editorSession, rooms);
    if (outdated.length > 0) {
      const names = outdated.map((room) => `「${room.name}」`).join('、');
      showToast(`⚠️ 其他人已更新${names}，你尚未發布的擺設若現在發布會覆蓋對方的版本`);
    }
  } catch (err) {
    console.error('[kaga-me] refresh failed', err);
    if (seq !== refreshSeq) return;
    // 必須重試到成功為止：漏掉的更新可能是「把房間設為私人」
    refreshRetryTimer = window.setTimeout(() => void refreshAll(), REFRESH_RETRY_MS);
    if (charBundle) {
      // 已有畫面時保留舊資料，避免一次抓取失敗就讓整個畫面（例如無人看管的 Kiosk）消失
      showToast(`⚠️ 資料更新失敗，畫面可能不是最新：${(err as Error).message}`);
      return;
    }
    const root = document.getElementById('app');
    if (root) {
      root.innerHTML = `<div class="app-shell"><div class="rpg-window"><strong>⚠️ 載入失敗</strong><p>${(err as Error).message}</p></div></div>`;
    }
  }
}

async function executeCheckin(actionId: string, label?: string) {
  const res = await api.checkin(activeUserId, actionId);
  const mults = Object.entries(res.multipliers)
    .filter(([, v]) => v !== 1)
    .map(([k, v]) => `${k} ${v}×`)
    .join(' · ');
  const deltaStr = Object.entries(res.statDelta)
    .map(([k, v]) => `${k.toUpperCase()} +${v}`)
    .join(' ');
  showToast(
    `<strong>${label ? `📡 ${label}：` : '✨ 行動完成！'}</strong> +${res.expGained} EXP ${deltaStr ? `(${deltaStr})` : ''}` +
      `${mults ? `<div style="font-size:0.76rem;color:#cbd5e1;">倍率明細：${mults}</div>` : ''}` +
      `${res.leveledUp ? `<div style="color:#facc15;font-weight:800;">🎉 升級！LV.${res.previousLevel} → LV.${res.character.level}</div>` : ''}` +
      `${res.newlyUnlockedJobs.length ? `<div style="color:#34d399;font-weight:800;">⚔️ 解鎖新職業：${res.newlyUnlockedJobs.join(', ')}</div>` : ''}`
  );
  if (res.glimmerSkill) showGlimmerModal(res.glimmerSkill);
  await refreshAll();
}

function renderApp() {
  if (cleanupView) {
    cleanupView();
    cleanupView = null;
  }
  document.body.classList.toggle('kiosk-mode', kioskMode);
  const root = document.getElementById('app')!;
  root.innerHTML = `
    <div class="app-shell">
      <div class="rpg-window topbar">
        <div class="brand-box">
          <img src="${import.meta.env.BASE_URL}assets/hakusandai-exterior.png" class="brand-emblem" alt="kaga-me 白山台" />
          <div>
            <div class="brand-title">kaga-me｜加賀・鏡之現實世界模擬器</div>
            <div class="brand-sub">白山台據點（石川縣加賀市白山台 8-112）· SFC 16-bit × E-Ink 公會卡</div>
          </div>
        </div>
        <div class="controls-row">
          <select id="user-select" class="rpg-select hide-in-kiosk">
            ${users
              .map(
                (u) =>
                  `<option value="${u.id}" ${u.id === activeUserId ? 'selected' : ''}>${u.displayName} (LV.${u.level})</option>`
              )
              .join('')}
          </select>
          <button class="rpg-btn ${kioskMode ? 'warn' : ''}" id="btn-kiosk">
            ${kioskMode ? '退出大螢幕 Kiosk' : '📺 據點大螢幕 Kiosk'}
          </button>
        </div>
      </div>

      <div class="tab-bar">
        <button class="rpg-btn ${activeTab === 'map' ? 'active' : ''}" data-tab="map">🗺️ 白山台 16-bit 地圖</button>
        <button class="rpg-btn ${activeTab === 'editor' ? 'active' : ''}" data-tab="editor">🪑 半自動房間編輯器</button>
        <button class="rpg-btn ${activeTab === 'character' ? 'active' : ''}" data-tab="character">⚔️ 角色・轉職・NFC 打卡</button>
        <button class="rpg-btn ${activeTab === 'eink' ? 'active' : ''}" data-tab="eink">🪪 E-Ink 公會卡預覽</button>
        <button class="rpg-btn ${activeTab === 'projects' ? 'active' : ''}" data-tab="projects">🏗️ 生活實驗室專案</button>
      </div>

      <div id="view-root"></div>
    </div>
  `;

  root.querySelector<HTMLSelectElement>('#user-select')!.onchange = (e) => {
    activeUserId = (e.target as HTMLSelectElement).value;
    editorSession.drafts.clear(); // 草稿屬於原本的使用者，不能用新身分發布
    void refreshAll();
  };
  root.querySelector<HTMLButtonElement>('#btn-kiosk')!.onclick = () => {
    kioskMode = !kioskMode;
    if (kioskMode) activeTab = 'map';
    const url = new URL(location.href);
    if (kioskMode) url.searchParams.set('kiosk', '1');
    else url.searchParams.delete('kiosk');
    history.replaceState(null, '', url);
    renderApp();
  };
  root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
    btn.onclick = () => {
      activeTab = btn.dataset.tab as TabKey;
      renderApp();
    };
  });

  const viewRoot = root.querySelector<HTMLElement>('#view-root')!;
  if (activeTab === 'map' && rooms.length > 0) {
    cleanupView = mountMapView(viewRoot, {
      rooms,
      furnitureMap,
      users,
      projects,
      activeFloorId,
      activeUserId,
      kioskMode,
      onSelectFloor: (fid) => {
        activeFloorId = fid;
        renderApp();
      },
      onTriggerNfc: (actionId, label) => void executeCheckin(actionId, label)
    });
  } else if (activeTab === 'editor' && rooms.length > 0 && charBundle) {
    cleanupView = mountRoomEditorView(viewRoot, {
      rooms,
      furniture,
      furnitureMap,
      activeFloorId,
      allowPrivate: activeUserId === 'zero',
      session: editorSession,
      publishReward: charBundle.catalogs.config.roomPublishReward,
      onSelectFloor: (fid) => {
        activeFloorId = fid;
        renderApp();
      },
      onPublish: async (room) => {
        try {
          const res = await publishDraft(editorSession, room, (placements) =>
            api.saveRoomPlacements(room.id, activeUserId, placements)
          );
          showToast(
            res.reward.eligible
              ? `✅ 房間擺設已即時同步！獲得空間整備獎勵 <strong>DEX +${res.reward.dex}, REP +${res.reward.rep}, +${res.reward.exp} EXP</strong>`
              : `✅ 房間擺設已即時同步（${res.reward.reason ?? '冷卻中'}）`
          );
          await refreshAll();
        } catch (err) {
          showToast(`❌ 發布失敗：${(err as Error).message}`);
        }
      },
      onApplyPreset: async (roomId, presetId) => {
        const res = await api.applyPreset(roomId, activeUserId, presetId);
        discardDraft(editorSession, roomId);
        showToast(`⚡ 已切換模板：<strong>${res.appliedPreset}</strong>`);
        await refreshAll();
      },
      onTogglePrivacy: async (roomId, zoneId, isPublic) => {
        await api.setZonePrivacy(roomId, zoneId, isPublic);
        showToast(isPublic ? '🌐 已設為公開顯示' : '🔒 已切換為住客隱私霧面遮罩');
        await refreshAll();
      }
    });
  } else if (activeTab === 'character' && charBundle) {
    const { focusBuffMultiplier } = charBundle.catalogs.config;
    mountCharacterView(viewRoot, charBundle, {
      onCheckin: (actionId) => executeCheckin(actionId),
      onActivateFocus: async () => {
        await api.activateFocus(activeUserId);
        showToast(`⚡ 已啟動《心流結界》！下一次非休息行動獲得 <strong>${focusBuffMultiplier}× EXP</strong>`);
        await refreshAll();
      },
      onSwitchJob: async (jobId) => {
        await api.switchJob(activeUserId, jobId);
        showToast(`⚔️ 轉職成功！目前職業已切換為 ${jobId}`);
        await refreshAll();
      }
    });
  } else if (activeTab === 'eink' && einkCard) {
    mountEinkView(viewRoot, einkCard, refreshAll);
  } else if (activeTab === 'projects') {
    mountProjectsView(viewRoot, projects, async (id, pct) => {
      await api.updateProject(id, pct);
      showToast(`🏗️ 專案進度已更新為 ${pct}%`);
      await refreshAll();
    });
  }
}

/**
 * 重新連上後更新畫面。斷線常常是因為部署了新版，而 Kiosk 沒有人能手動重新整理，所以整頁重載。
 * 首頁拿得到才重載，否則瀏覽器會停在錯誤頁回不來；等待期間仍持續補上錯過的變更。
 */
async function resyncAfterReconnect() {
  const isUnattended = () => kioskMode && editorSession.drafts.size === 0;
  const pageReady = isUnattended() && (await fetch(location.href, { cache: 'no-store' }).then((res) => res.ok, () => false));
  if (pageReady && isUnattended()) {
    location.reload();
    return;
  }
  void refreshAll();
  if (isUnattended()) window.setTimeout(() => void resyncAfterReconnect(), REFRESH_RETRY_MS);
}

connectWs({
  onEvent: () => void refreshAll(),
  onReconnect: () => void resyncAfterReconnect()
});

void refreshAll();
