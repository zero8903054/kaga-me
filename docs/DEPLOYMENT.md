# 據點 iMac 部署手冊

iMac 是唯一的主機，也是唯一的資料來源。後端、資料庫與 Kiosk 畫面都在同一台；團隊成員透過 Tailscale 私有網路連入，**不公開到網際網路，也不開放據點 Wi-Fi 直接連線**，因為系統目前沒有登入功能。

> 這個 repo 是公開的。主機名稱、Tailscale 網址、帳號密碼都不要寫進來。
>
> 本手冊依官方文件撰寫，macOS 與 Tailscale 的步驟尚未在實機驗證。第一次安裝時請邊做邊修正。

| 項目 | 位置 |
| :--- | :--- |
| 程式 | `/Users/kaga/kaga-me` |
| 資料庫、備份、紀錄檔 | `/Users/kaga/kaga-me-data`（`kaga-me.sqlite`、`backups/`、`logs/`） |
| 系統服務 | `/Library/LaunchDaemons/me.kaga.server.plist`、`me.kaga.backup.plist` |
| 網址 | iMac 本機 `http://localhost:5173`；遠端用 Tailscale 提供的 HTTPS 網址 |

## 事前確認

在 iMac 的「終端機」執行（只讀取資訊）：

```bash
sw_vers; uname -m; sysctl -n hw.memsize; df -h /; fdesetup status; pmset -g | grep -E "sleep|autorestart"
```

- **macOS 13.5 以上**才能用 Node 24 與 Tailscale。較舊的版本請先升級系統。
- **FileVault**：若開啟，停電重開後必須有人在現場輸入密碼，所有服務才會啟動。關閉後可自動恢復，代價是 iMac 失竊時資料較容易被讀取。由 iMac 擁有者決定。

## 一、現場步驟（iMac 擁有者）

目標只有一個：讓維護者能從遠端連進來。

1. 「系統設定 → 使用者與群組」新增**管理者**帳號，帳號名稱填 `kaga`。登入這個帳號，以下都在裡面操作。
2. 安裝開發工具（內含 `git`），依畫面完成：
   ```bash
   xcode-select --install
   ```
3. 到 <https://go.dev/dl/> 下載並安裝 macOS 版 Go。Intel 選 x86-64，Apple 晶片選 ARM64。
4. 開一個**新的**終端機視窗，安裝 Tailscale 系統服務版。安裝前到 <https://github.com/tailscale/tailscale/releases> 確認最新穩定版，並改掉第一行的版本號：
   ```bash
   V=v1.106.7
   go install tailscale.com/cmd/tailscale@$V tailscale.com/cmd/tailscaled@$V
   sudo mkdir -p /usr/local/bin
   sudo cp ~/go/bin/tailscale /usr/local/bin/
   sudo ~/go/bin/tailscaled install-system-daemon
   sudo /usr/local/bin/tailscale up --ssh
   ```
5. 最後一行會顯示一個登入網址。**不要自己打開，用私訊傳給維護者**，由維護者用自己的 Tailscale 帳號登入。先打開網址的人會取得這台 iMac 的連線權，所以不要貼在群組。
6. 用安全的方式把 `kaga` 帳號的密碼交給維護者（安裝系統服務需要）。

不要開啟「系統設定 → 一般 → 共享 → 遠端登入」，那會讓同一個 Wi-Fi 的人也能嘗試連線。也不要改裝 Tailscale 圖形版：它要有人登入桌面後才會執行，而且不能當 SSH 主機。

## 二、遠端步驟（維護者）

### 1. 接手連線

1. 打開對方傳來的網址並登入，iMac 就會加入你的 Tailscale 網路。到管理頁的 Machines 核對出現的是這台 iMac。
2. 到 Tailscale 管理頁的 Machines，對 iMac 選 **Disable key expiry**。否則 180 天後會斷線，需要有人到現場重新登入。
3. 確認能連入：`ssh kaga@<iMac 的 Tailscale 名稱>`

### 2. 系統設定

改之前先取得擁有者同意。

以下設定讓 iMac 不休眠、斷電恢復後自動開機，並使用日本時間。

```bash
sudo pmset -a sleep 0 disksleep 0 autorestart 1
sudo systemsetup -settimezone Asia/Tokyo
```

- 若同意關閉 FileVault：`sudo fdesetup disable`
- 「系統設定 → 一般 → 軟體更新」關閉自動安裝 macOS 更新，改為約定時間手動更新，避免半夜自動重開。

### 3. 安裝 Node 24

```bash
cd /tmp
BASE=https://nodejs.org/dist/latest-v24.x
PKG=$(curl -fsSL $BASE/SHASUMS256.txt | awk '/\.pkg$/ {print $2}')
curl -fsSLO "$BASE/$PKG"
curl -fsSL $BASE/SHASUMS256.txt | grep "$PKG" | shasum -a 256 -c - && sudo installer -pkg "$PKG" -target /
/usr/local/bin/node -v
```

### 4. 安裝程式與服務

```bash
git clone https://github.com/zero8903054/kaga-me.git /Users/kaga/kaga-me
mkdir -p /Users/kaga/kaga-me-data/logs && chmod 700 /Users/kaga/kaga-me-data
cd /Users/kaga/kaga-me && npm ci && npm run build

for name in me.kaga.server me.kaga.backup; do
  sudo cp deploy/macos/$name.plist /Library/LaunchDaemons/
  sudo chown root:wheel /Library/LaunchDaemons/$name.plist
  sudo chmod 644 /Library/LaunchDaemons/$name.plist
  sudo launchctl bootstrap system /Library/LaunchDaemons/$name.plist
done

until curl -fs http://127.0.0.1:5173/api/health; do sleep 1; done
```

應顯示 `"ok":true`。超過 30 秒沒有回應，就按 Ctrl+C 並查看 `logs/server.log`。接著試跑一次備份，應顯示「已備份到 …」：

```bash
sudo launchctl kickstart system/me.kaga.backup
sleep 5; cat /Users/kaga/kaga-me-data/logs/backup.log
```

### 5. 開放給團隊成員

```bash
sudo tailscale serve --bg 5173
tailscale serve status
```

第一次執行可能會要求開啟 HTTPS，依畫面的網址操作。

**邀請成員之前，先限制他們能連到哪裡。** Tailscale 的預設規則讓每個成員都能連到你網路裡的所有裝置，包含你自己的電腦。到管理頁的 Access controls，把允許全部（`"*"` 到 `"*"`）的規則換成下面這份：

```json
{
  "grants": [
    { "src": ["autogroup:member"], "dst": ["autogroup:self"], "ip": ["*"] },
    { "src": ["autogroup:member"], "dst": ["<iMac 的 100.x.y.z>"], "ip": ["tcp:443"] }
  ],
  "ssh": [
    { "action": "check", "src": ["autogroup:member"], "dst": ["autogroup:self"], "users": ["autogroup:nonroot"] }
  ]
}
```

意思是：每個人只能連自己的裝置，加上 iMac 的網站；只有你能 SSH 進 iMac。iMac 的位址用 `tailscale ip -4` 查。規則是相加的，只要留著任何一條允許全部的規則，限制就不會生效。

存檔後先確認自己仍能 SSH 進 iMac，再到管理頁邀請成員。他們裝好 Tailscale 就能打開 `serve status` 顯示的網址。

**不要使用 `tailscale funnel`**，那會公開到網際網路。被邀請的人都能以任何角色操作，包含屋主，所以只邀請信任的成員。

### 6. Kiosk（只有 iMac 要顯示畫面時才需要）

1. 新增一個**一般**（非管理者）帳號 `kiosk`，取得擁有者同意後設為自動登入（FileVault 開啟時無法使用）。**不要讓 `kaga` 自動登入**：它是管理者，也擁有資料庫，現場任何人退出 Chrome 就能接手。後端是系統服務，不需要 `kaga` 登入。
2. 讓螢幕不休眠：`sudo pmset -a displaysleep 0`
3. 安裝 Google Chrome。登入 `kiosk` 帳號，建立 `/Users/kiosk/kiosk.command`，執行 `chmod +x` 後加到該帳號的「登入項目」：
   ```bash
   #!/bin/bash
   until curl -fs http://127.0.0.1:5173/api/health >/dev/null; do sleep 1; done
   open -na "Google Chrome" --args --kiosk "http://localhost:5173/?kiosk=1"
   ```

系統沒有登入功能，所以能碰到 iMac 鍵盤滑鼠的人，仍可在網站上以任何角色操作。只需要展示時，請把鍵盤滑鼠收起來。

網址帶 `?kiosk=1` 會直接進入大螢幕模式。後端重啟或更新後，畫面會自動重新載入。

## 日常維護

### 更新

```bash
/Users/kaga/kaga-me/deploy/macos/update.sh
```

依序執行備份、拉新版、安裝、建置、重啟與健康檢查，任一步失敗就停止並印出退版指令。重啟前會要求輸入 `kaga` 的密碼。更新期間打卡或發布可能失敗，請挑沒人使用的時段。若 `deploy/macos/*.plist` 有變更，要重做「安裝程式與服務」中複製 plist 的步驟，並先執行 `sudo launchctl bootout system/<服務名稱>`。

### 退版

```bash
cd /Users/kaga/kaga-me
git log --oneline -10
git switch --detach <要退回的版本>
npm ci && npm run build
sudo launchctl kickstart -k system/me.kaga.server
```

問題修好後執行 `git switch main`，再跑 `update.sh`。

### 還原資料

每天 04:00 與每次更新前會自動備份，保留 14 天。還原會失去該備份之後的所有變更。

1. 停止服務，列出備份：
   ```bash
   cd /Users/kaga/kaga-me-data
   sudo launchctl bootout system/me.kaga.server
   ls backups
   ```
2. 把第一行改成要還原的檔名再執行。現有的資料庫會移到 `replaced-…` 資料夾，確認沒問題後再刪：
   ```bash
   FILE=kaga-me-YYYYMMDD-HHMMSS.sqlite
   OLD=replaced-$(date +%Y%m%d-%H%M%S)
   ls "backups/$FILE" && mkdir "$OLD" && mv kaga-me.sqlite* "$OLD"/ && cp "backups/$FILE" kaga-me.sqlite && echo 還原完成
   ```
   如果資料庫已經移走，卻沒有看到「還原完成」，先把它搬回來再重試：
   ```bash
   mv "$OLD"/kaga-me.sqlite* .
   ```
3. **看到「還原完成」才啟動服務**，否則會建立一個全新的空白資料庫：
   ```bash
   sudo launchctl bootstrap system /Library/LaunchDaemons/me.kaga.server.plist
   until curl -fs http://127.0.0.1:5173/api/health; do sleep 1; done
   ```

### 異地備份

iMac 硬碟壞掉時，上面的備份會一起消失。請維護者定期從自己的電腦執行：

```bash
rsync -av kaga@<iMac 的 Tailscale 名稱>:kaga-me-data/backups/ ~/kaga-me-backups/
```

### 更新 Tailscale

系統服務版不會自動更新，建議每季檢查一次。用新的版本號重做「現場步驟」第 4 步中 `go install`、`cp`、`install-system-daemon` 三行。過程中 SSH 可能中斷，請在現場有人時進行。

### 查問題

| 狀況 | 檢查 |
| :--- | :--- |
| 網站打不開 | `sudo launchctl print system/me.kaga.server`；`tail -50 /Users/kaga/kaga-me-data/logs/server.log` |
| 本機可以、遠端不行 | `tailscale status`、`tailscale serve status` |
| 備份沒有產生 | `tail /Users/kaga/kaga-me-data/logs/backup.log` |

## 安裝驗收

- [ ] 拔電重開、不碰鍵盤，網站恢復，維護者能從外部 SSH 連入
- [ ] `sudo launchctl kill SIGKILL system/me.kaga.server` 後，服務自動重新啟動
- [ ] 拔掉網路，iMac 本機仍可操作
- [ ] 沒有加入 Tailscale 的手機連同一個 Wi-Fi，打不開網站，也連不到 SSH
- [ ] 受邀成員打得開網站，但連不到 iMac 的 SSH，也連不到維護者的其他裝置
- [ ] 兩台裝置用 Tailscale 網址開啟，一邊打卡，另一邊即時更新
- [ ] 實際做過一次更新、退版與資料還原

## 分工

| 範圍 | 負責 |
| :--- | :--- |
| `client/`、`data/` 的畫面、玩法與數值 | 開案者 |
| `server/`、`scripts/`、`deploy/` | 後端與部署維護者 |
| `shared/`（API 型別） | 改動前互相知會，兩邊都要通過 `npm run build` |
