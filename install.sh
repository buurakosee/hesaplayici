#!/usr/bin/env bash
set -euo pipefail

LANG_CHOICE="en"
for arg in "$@"; do
  case "$arg" in
    --lang=tr) LANG_CHOICE="tr" ;;
    --lang=en) LANG_CHOICE="en" ;;
  esac
done

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js 20+ is required." >&2
  exit 1
fi

NODE_MAJOR=$(node -p "process.versions.node.split('.')[0]")
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "Error: Node.js 20+ required (found $(node -v))." >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TARGET_DIR="${HOME}/.gemini/config/plugins/ai-pulse"

echo "Installing AI Pulse to ${TARGET_DIR} (lang=${LANG_CHOICE})..."
mkdir -p "${TARGET_DIR}"

cp -R "${SCRIPT_DIR}/plugin.json" "${SCRIPT_DIR}/mcp_config.json" "${SCRIPT_DIR}/package.json" \
      "${SCRIPT_DIR}/bin" "${SCRIPT_DIR}/src" "${SCRIPT_DIR}/scripts" "${TARGET_DIR}/"

cd "${TARGET_DIR}"
npm install --no-audit --no-fund
npm run build

if [ "$LANG_CHOICE" = "tr" ]; then
  DATA_DIR="${HOME}/.gemini/antigravity/plugin_data/ai-pulse"
  mkdir -p "${DATA_DIR}"
  if [ ! -f "${DATA_DIR}/state.json" ]; then
    echo '{"version":1,"lang":"tr","accounts":[]}' > "${DATA_DIR}/state.json"
  fi
fi

chmod +x "${TARGET_DIR}/bin/ai-pulse-server"
echo "Done! Restart Antigravity if it is currently running."
