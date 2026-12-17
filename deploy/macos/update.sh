#!/bin/bash
# 更新據點 iMac 上的 kaga-me：備份 → 拉新版 → 安裝 → 建置 → 重啟 → 健康檢查。
# 任何一步失敗就停止，並印出退版指令。用 kaga 帳號執行，重啟時會要求 sudo 密碼。
set -Eeuo pipefail

APP_DIR="${KAGA_APP_DIR:-/Users/kaga/kaga-me}"
export KAGA_DB_PATH="${KAGA_DB_PATH:-/Users/kaga/kaga-me-data/kaga-me.sqlite}"
export TZ="Asia/Tokyo"
export PATH="/usr/local/bin:$PATH"
HEALTH_URL="http://127.0.0.1:5173/api/health"
LAST_GOOD_REF="refs/kaga/last-good"   # 最後一個確認正常的版本
PREVIOUS=""

rollback_hint() {
  echo "✗ 更新未完成。網站可能還開著，但重新開機後不一定能啟動。請排除問題後重跑本腳本，或退回上一個正常的版本：" >&2
  echo "    cd $APP_DIR && git switch --detach $PREVIOUS && npm ci && npm run build" >&2
  echo "    sudo launchctl kickstart -k system/me.kaga.server" >&2
}

# 整段包在函式裡：git pull 可能換掉這個檔案，bash 必須先把內容讀完才安全
main() {
  cd "$APP_DIR"
  if [ "$(git rev-parse --abbrev-ref HEAD)" != "main" ]; then
    echo "✗ 目前不在 main（可能還停在退版狀態）。確認後先執行 git switch main" >&2
    exit 1
  fi
  if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
    echo "✗ 程式資料夾有未提交的修改，請先處理：" >&2
    git status --short --untracked-files=no >&2
    exit 1
  fi

  # 第一次更新時記下安裝的版本。之後即使更新失敗、HEAD 停在壞版本，仍退得回正常版本
  git rev-parse --verify --quiet "$LAST_GOOD_REF" >/dev/null || git update-ref "$LAST_GOOD_REF" HEAD
  PREVIOUS="$(git rev-parse --short "$LAST_GOOD_REF")"
  # 清掉先前的 sudo 授權，不讓 npm 套件的安裝腳本在 sudo 已解鎖時執行。只有重啟那一步才要求密碼
  sudo -k
  trap rollback_hint ERR

  echo "→ 備份資料庫"
  npm run --silent backup
  echo "→ 取得新版本"
  git pull --ff-only
  echo "→ 安裝依賴並建置"
  npm ci
  npm run build
  echo "→ 重新啟動服務"
  sudo launchctl kickstart -k system/me.kaga.server

  echo "→ 等待服務就緒"
  for _ in $(seq 30); do
    if curl -fsS --max-time 2 "$HEALTH_URL" >/dev/null 2>&1; then
      git update-ref "$LAST_GOOD_REF" HEAD
      echo "✓ 已從 $PREVIOUS 更新到 $(git rev-parse --short HEAD)"
      exit 0
    fi
    sleep 1
  done
  echo "✗ 服務沒有回應，請查看 /Users/kaga/kaga-me-data/logs/server.log" >&2
  rollback_hint
  exit 1
}

main "$@"
