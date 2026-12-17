# PROJECT_MAP.md — kaga-me

## 1. 技術棧與共用資料結構
- **Runtime / Stack**：Node.js 22.18+，部署用 24 (`node:sqlite`), TypeScript, Express 5, `ws`, Vite 6, HTML5 Canvas 2D (16-bit crisp pixel rendering), Vitest, Supertest
- **據點示範物件**：白山台據點（石川縣加賀市白山台 8-112，`1F` ＋ `2F` 連通 `22×16` 格網；2F 編號：右 `A` 10.7帖、左上 `B` 8帖、左下 `C` 10.7帖）
- **核心型別**（`shared/apiTypes.ts`，前後端共用）：`GameConfig`, `RoomFloorDef`, `RoomState`, `RoomZone`, `RoomPlacement`, `FurnitureDef`, `ActionDef`, `JobDef`, `SkillDef`, `CharacterState`, `CharacterJobState`, `CharacterSkillState`, `ActivityLogRecord`, `ProjectSeed`

## 2. 檔案清單與單一職責
- `data/*.json` — 外置數值、白山台平面格網、家具目錄、打卡行動、職業、技能、專案種子
- `shared/apiTypes.ts` — 前後端共用的 API 請求／回應型別（單一來源）
- `server/src/types.ts` — re-export 共用型別，加上後端專用的 `GameData`
- `server/src/dataLoader.ts` — 載入並驗證 `data/*.json`
- `server/src/rpgEngine.ts` — 純函式 RPG 規則（升級、Daily Soft Cap、疲憊、心流、轉職、閃燈泡、房間發布冷卻）
- `server/src/db.ts` / `server/src/dbSchema.ts` — `node:sqlite` 建表、冪等種子資料與資料存取
- `server/src/wsHub.ts` — WebSocket 廣播中樞
- `server/src/routes/characters.ts` — 玩家切換、角色查詢、打卡、心流、轉職 API
- `server/src/routes/rooms.ts` — 房間查詢、家具發布（含碰撞／隱私驗證）、預設模板、隱私切換 API
- `server/src/routes/projects.ts` — 生活實驗室專案查詢與進度更新 API
- `server/src/routes/eink.ts` — `296×128` E-Ink 公會卡資料輸出 API
- `server/src/app.ts` — Express App 工廠
- `server/src/server.ts` / `server/src/index.ts` — 組裝並啟動 HTTP＋WS＋前端（`startServer`）／讀取環境變數的入口
- `scripts/backup.ts` — 線上備份 SQLite，保留 14 天
- `deploy/macos/` — iMac 的 launchd 服務設定與更新腳本
- `client/src/api.ts` / `client/src/localDemoApi.ts` — 前端 REST＋WS 封裝（斷線自動重連），以及 GitHub Pages 靜態展示版 `localStorage` 轉接層
- `client/src/editorSession.ts` — 房間編輯器的草稿與工具狀態，重畫時保留
- `client/src/pixel/palette.ts` — SFC 16-bit 色盤與 E-Ink 四灰階色盤
- `client/src/pixel/gridHelpers.ts` — 旋轉尺寸計算、碰撞格網與家具放置合法性檢查
- `client/src/pixel/tileRenderer.ts` — 白山台 1F/2F 地圖與實拍家具像素繪製
- `client/src/pixel/spriteRenderer.ts` — 16×24 角色精靈圖、四向動畫與台詞氣泡
- `client/src/pixel/einkRenderer.ts` — `296×128` 四灰階 E-Ink 公會卡 Canvas 渲染與 PNG 匯出
- `client/src/views/mapView.ts` — 1F/2F 樓層地圖、外觀徽章、隱私霧面與離線 NPC 漫步
- `client/src/views/roomEditorView.ts` — 半自動點陣房間編輯器（放置/旋轉/模板/隱私/發布）
- `client/src/views/characterView.ts` — 五維面板、DQ6 轉職、MP 心流、模擬 NFC 打卡與 SaGa 閃燈泡演出
- `client/src/views/einkView.ts` — E-Ink 公會卡 1×/2× 預覽、刷屏模擬與下載
- `client/src/views/projectsView.ts` — 生活實驗室專案進度看板
- `client/src/main.ts` — 頂部導覽、住民切換、Kiosk 全螢幕模式與 WS 訂閱

## 3. 模組接口契約（Interface）
- `loadGameData(dataDir?): GameData`
- `computeCheckinOutcome(input): CheckinOutcome` / `activateFocusBuff(char, config)` / `evaluateRoomPublishReward(input)`
- `createDatabase(dbPath, data): KagaDb` / `createWsHub(): WsHub`
- `createApp({ db, data, wsHub, rng? }): Express`
- `startServer({ port, dbPath, dev, hmr? }): Promise<{ port, close }>`（只監聽 `127.0.0.1`）
- 環境變數：`PORT`、`NODE_ENV`、`KAGA_DB_PATH`、`KAGA_BACKUP_DIR`
- REST: `GET /api/health`, `GET /api/users`, `GET /api/characters/:userId`, `POST /api/actions/checkin`, `POST /api/characters/:userId/focus`, `POST /api/characters/:userId/job`, `GET /api/rooms`, `PUT /api/rooms/:roomId/placements`, `POST /api/rooms/:roomId/preset`, `PATCH /api/rooms/:roomId/zones/:zoneId/privacy`, `GET /api/projects`, `PATCH /api/projects/:id`, `GET /api/eink/:userId/card`
- WS Events (`/ws`): `room:updated`, `character:updated`, `project:updated`

## 4. 外部資料設定檔（`data/`）
- `data/config.json`：升級公式、裝置加成 `1.3×`、疲憊 `0.8×`、心流 `1.5×` (`20 MP`)、Daily Soft Cap (`3` 次後 `0.25×`)、閃燈泡機率、房間發布獎勵與冷卻
- `data/rooms.json`：白山台 1F/2F `22×16` 平面格網、具名房間區、NFC 互動點、日常／沙發床／折疊拉門開合預設模板
- `data/furniture.json`：31 項白山台實拍家具尺寸、碰撞旗標與配色
- `data/actions.json` / `data/jobs.json` / `data/skills.json` / `data/projects.json`：打卡行動、6 職業、8 技能與初始專案

## 5. 開發進度與待辦
- [x] 完成三份定案企劃書 PDF 與 Phase 1 MVP 設計規格書
- [x] 完成 Phase 1 Web 主機 MVP（白山台 8-112 1F/2F 點陣地圖、半自動編輯器、沙發床／折疊拉門切換、RPG 打卡轉職與閃燈泡、296×128 E-Ink 公會卡預覽、生活實驗室專案看板、Kiosk 模式；18/18 測試通過）
- [x] 共用 API 型別、即時同步與自動重連、編輯草稿保留、正式環境啟動與備份
- [ ] 依 [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) 在據點 iMac 安裝並驗收
- [ ] 公開給外部玩家前：登入、屋主權限、編輯衝突處理
- [ ] 12/25 客人退房後補拍 1F 玄關／門廳細部照片並更新 `data/rooms.json`
- [ ] Phase 2：ESP32-S3 ＋ 2.9 吋 E-Ink 實機韌體串接 `/api/eink/:userId/card`、遠端組隊 Boss 戰與 PK
