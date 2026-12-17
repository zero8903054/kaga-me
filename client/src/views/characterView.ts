import type { CharacterBundleResponse } from '../types';

export function mountCharacterView(
  container: HTMLElement,
  bundle: CharacterBundleResponse,
  handlers: {
    onCheckin: (actionId: string) => Promise<void>;
    onActivateFocus: () => Promise<void>;
    onSwitchJob: (jobId: string) => Promise<void>;
  }
) {
  const { user, character, levelProgress, jobs, skills, todayCategoryCounts, dailyCapLimit, catalogs } = bundle;
  const { config } = catalogs;
  const activeJob = catalogs.jobs.find((j) => j.id === character.currentJobId);
  const hpPct = Math.round((character.hp / Math.max(1, character.maxHp)) * 100);
  const mpPct = Math.round((character.mp / Math.max(1, character.maxMp)) * 100);
  const expPct = Math.round((levelProgress.currentLevelExp / Math.max(1, levelProgress.nextLevelExp)) * 100);

  container.innerHTML = `
    <div class="grid-2">
      <div class="card-list">
        <div class="rpg-window">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <div>
              <span style="font-size:1.2rem;font-weight:800;color:#facc15;">${user.displayName}</span>
              <span class="pill" style="margin-left:8px;">LV.${character.level} ${activeJob?.name ?? ''}</span>
              <span class="pill">${user.hasEinkDevice ? `🪪 公會卡 ${config.deviceMultiplier}×` : '🌐 外部玩家 1.0×'}</span>
            </div>
            <button class="rpg-btn warn" id="btn-focus" ${character.mp < config.focusBuffMpCost ? 'disabled' : ''}>
              ⚡ 心流結界 (-${config.focusBuffMpCost} MP → ${config.focusBuffMultiplier}× EXP) ${character.focusBuffCharges > 0 ? `[生效 ×${character.focusBuffCharges}]` : ''}
            </button>
          </div>

          <div style="margin-top:12px;">
            <div style="display:flex;justify-content:space-between;font-size:0.86rem;">
              <span>HP（活力）${character.statusState === 'fatigued' ? `⚠️ 疲憊中 ${config.fatigueMultiplier}×` : ''}</span>
              <strong>${character.hp} / ${character.maxHp}</strong>
            </div>
            <div class="stat-bar-wrap"><div class="stat-bar-fill hp-fill ${character.statusState === 'fatigued' ? 'fatigued' : ''}" style="width:${hpPct}%"></div></div>

            <div style="display:flex;justify-content:space-between;font-size:0.86rem;">
              <span>MP（專注／靈感）</span>
              <strong>${character.mp} / ${character.maxMp}</strong>
            </div>
            <div class="stat-bar-wrap"><div class="stat-bar-fill mp-fill" style="width:${mpPct}%"></div></div>

            <div style="display:flex;justify-content:space-between;font-size:0.86rem;">
              <span>EXP（下一級進度）</span>
              <strong>${levelProgress.currentLevelExp} / ${levelProgress.nextLevelExp}</strong>
            </div>
            <div class="stat-bar-wrap"><div class="stat-bar-fill exp-fill" style="width:${expPct}%"></div></div>
          </div>

          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:10px;text-align:center;">
            <div class="sub-card"><div style="font-size:0.75rem;color:#94a3b8;">力量 STR</div><strong style="font-size:1.2rem;">${character.str}</strong></div>
            <div class="sub-card"><div style="font-size:0.75rem;color:#94a3b8;">靈巧 DEX</div><strong style="font-size:1.2rem;">${character.dex}</strong></div>
            <div class="sub-card"><div style="font-size:0.75rem;color:#94a3b8;">智力 INT</div><strong style="font-size:1.2rem;">${character.int}</strong></div>
            <div class="sub-card"><div style="font-size:0.75rem;color:#94a3b8;">聲望 REP</div><strong style="font-size:1.2rem;color:#facc15;">${character.rep}</strong></div>
          </div>
        </div>

        <div class="rpg-window">
          <div style="font-weight:800;margin-bottom:8px;color:#34d399;">📡 模擬現實 NFC / QR 行動打卡</div>
          <div class="card-list">
            ${catalogs.actions
              .map((a) => {
                const used = todayCategoryCounts[a.category] ?? 0;
                const capText = a.category === 'rest' ? '不限次' : `今日 ${used}/${dailyCapLimit}${used >= dailyCapLimit ? ` (${config.softCapMultiplier}×)` : ''}`;
                return `
                  <div class="sub-card" style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
                    <div>
                      <strong>${a.name}</strong> <span class="pill">${capText}</span>
                      <div style="font-size:0.78rem;color:#cbd5e1;margin-top:3px;">${a.description}（${a.sourceHint}）</div>
                    </div>
                    <button class="rpg-btn primary" data-action="${a.id}">打卡 +${a.baseExp} EXP</button>
                  </div>`;
              })
              .join('')}
          </div>
        </div>
      </div>

      <div class="card-list">
        <div class="rpg-window">
          <div style="font-weight:800;margin-bottom:8px;color:#facc15;">⚔️ DQ6 達瑪神殿轉職</div>
          <div class="card-list">
            ${catalogs.jobs
              .map((jDef) => {
                const st = jobs.find((j) => j.jobId === jDef.id);
                const isCur = character.currentJobId === jDef.id;
                const stars = st?.isUnlocked ? '★'.repeat(Math.max(1, st.masteryStar)) : '🔒 未解鎖';
                return `
                  <div class="sub-card">
                    <div style="display:flex;justify-content:space-between;align-items:center;">
                      <strong>${jDef.name} <span style="color:#facc15;font-size:0.8rem;">${stars}</span></strong>
                      ${
                        st?.isUnlocked
                          ? `<button class="rpg-btn ${isCur ? 'active' : ''}" data-job="${jDef.id}" ${isCur ? 'disabled' : ''}>${isCur ? '裝備中' : '轉職'}</button>`
                          : `<span class="pill">達標自動解鎖</span>`
                      }
                    </div>
                    <div style="font-size:0.76rem;color:#cbd5e1;margin-top:4px;">${jDef.passiveDescription}</div>
                  </div>`;
              })
              .join('')}
          </div>
        </div>

        <div class="rpg-window">
          <div style="font-weight:800;margin-bottom:8px;color:#38bdf8;">💡 SaGa 已領悟技能 (${skills.length}/${catalogs.skills.length})</div>
          <div class="card-list">
            ${
              skills.length === 0
                ? '<div style="font-size:0.82rem;color:#94a3b8;">持續打卡行動就有機會頭上閃出燈泡領悟新技能！</div>'
                : skills
                    .map((s) => {
                      const def = catalogs.skills.find((k) => k.id === s.skillId);
                      return `<div class="sub-card"><strong>💡 ${def?.name ?? s.skillId}</strong><div style="font-size:0.76rem;color:#cbd5e1;">${def?.description ?? ''}（+${Math.round((def?.expBonus ?? 0) * 100)}% EXP）</div></div>`;
                    })
                    .join('')
            }
          </div>
        </div>
      </div>
    </div>
  `;

  container.querySelector<HTMLButtonElement>('#btn-focus')!.onclick = () => void handlers.onActivateFocus();
  container.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((btn) => {
    btn.onclick = () => void handlers.onCheckin(btn.dataset.action!);
  });
  container.querySelectorAll<HTMLButtonElement>('[data-job]').forEach((btn) => {
    btn.onclick = () => void handlers.onSwitchJob(btn.dataset.job!);
  });
}
