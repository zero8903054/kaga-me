# kaga-me（Kaga × Me × 鏡かがみ）

> **加賀生活圈 16-bit 現實連動 RPG × E-Ink 冒險者公會卡 × 白山台數位鏡像平台**  
> 據點示範物件：石川縣加賀市白山台 8-112

`kaga-me` 結合 **Kaga × Me** 與日文 **「鏡（かがみ）」** 諧音，以 SFC 時代 16-bit 點陣像素美學（致敬《勇者鬥惡龍 6》表裡鏡世界與達瑪神殿轉職、《復活邪神 SaGa》自由成長與閃燈泡領悟）將現實日常行動轉化為角色成長與城鎮演進。

## 線上試玩連結（GitHub Pages）

👉 **https://zero8903054.github.io/kaga-me/**（靜態展示版，資料存於各自瀏覽器 `localStorage`，支援完整 1F/2F 地圖、房間編輯器、RPG 打卡、E-Ink 公會卡預覽與專案看板）

## 快速啟動（Phase 1 Web 主機 MVP，含本機 SQLite ＋ WebSocket）

```bash
npm install
npm run dev
```

- 單一入口：`http://localhost:5173`（整合 Vite 前端、Express `/api`、WebSocket `/ws` 與本機 SQLite `data/kaga-me.sqlite`）
- 執行測試：`npm test`
- 正式執行：`npm run build && npm start`；據點 iMac 的安裝與維護見 [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)
- 需要 Node.js 22.18 以上（建議 24）

## 企劃與規格文件

| 文件 | 說明 |
| :--- | :--- |
| [PROJECT_MAP.md](PROJECT_MAP.md) | 專案技術棧、檔案職責、模組接口契約、外部設定檔與進度 |
| [docs/GAME_DESIGN.md](docs/GAME_DESIGN.md) | 完整 RPG 機制（五維＋REP、DQ6 轉職、SaGa 閃燈泡、離線城鎮生態） |
| [docs/SYSTEM_ARCHITECTURE.md](docs/SYSTEM_ARCHITECTURE.md) | 主機伺服器、半自動點陣房間編輯器、生活誌與橫濱市財政儀表板式公民參與 |
| [docs/HARDWARE_SPEC.md](docs/HARDWARE_SPEC.md) | E-Ink 電子紙冒險者公會卡規格（ESP32-S3 ＋ 2.9 吋四灰階 ＋ NFC） |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | 據點 iMac 安裝、更新、退版、備份還原與分工 |
| [docs/superpowers/specs/2026-12-15-kaga-me-mvp-design.md](docs/superpowers/specs/2026-12-15-kaga-me-mvp-design.md) | Phase 1 Web 主機 MVP 設計規格（含白山台 8-112 實測平面圖） |
