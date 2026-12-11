#!/usr/bin/env bash
set -euo pipefail

LANG_CHOICE=""
AUTO_YES=0
for arg in "$@"; do
  case "$arg" in
    --lang=tr) LANG_CHOICE="tr" ;;
    --lang=en) LANG_CHOICE="en" ;;
    --yes|-y) AUTO_YES=1 ;;
  esac
done

echo ""
echo "╔══════════════════════════════════════════════════════════╗"
echo "║  ⚡ Hesaplayıcı — Antigravity Çoklu AI Kota Takibi       ║"
echo "║  Burak Köse tarafından hazırlanmıştır.                   ║"
echo "║  https://koseburak.com                                 ║"
echo "╚══════════════════════════════════════════════════════════╝"
echo ""

if ! command -v node >/dev/null 2>&1; then
  echo "❌ Hata / Error: Node.js 20+ gereklidir." >&2
  exit 1
fi

NODE_MAJOR=$(node -p "process.versions.node.split('.')[0]")
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "❌ Hata / Error: Node.js 20+ gereklidir (mevcut: $(node -v))." >&2
  exit 1
fi

if [ "$AUTO_YES" -eq 0 ] && [ -t 0 ]; then
  read -r -p "Kuruluma devam edilsin mi? [E/h]: " CONFIRM
  case "${CONFIRM:-E}" in
    [hHnN]*) echo "Kurulum iptal edildi."; exit 0 ;;
  esac
  if [ -z "$LANG_CHOICE" ]; then
    read -r -p "Dil seçin / Select language [1=Türkçe, 2=English] (varsayılan 1): " LSEL
    if [ "${LSEL:-1}" = "2" ]; then LANG_CHOICE="en"; else LANG_CHOICE="tr"; fi
  fi
fi

LANG_CHOICE="${LANG_CHOICE:-tr}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TARGET_DIR="${HOME}/.gemini/config/plugins/hesaplayici"

echo "📦 Kuruluyor: ${TARGET_DIR} (dil=${LANG_CHOICE})..."
mkdir -p "${TARGET_DIR}"

cp -R "${SCRIPT_DIR}/plugin.json" "${SCRIPT_DIR}/mcp_config.json" "${SCRIPT_DIR}/package.json" \
      "${SCRIPT_DIR}/assets" "${SCRIPT_DIR}/bin" "${SCRIPT_DIR}/src" "${SCRIPT_DIR}/scripts" "${TARGET_DIR}/"

cd "${TARGET_DIR}"
npm install --no-audit --no-fund
npm run build

DATA_DIR="${HOME}/.gemini/antigravity/plugin_data/hesaplayici"
mkdir -p "${DATA_DIR}"
if [ ! -f "${DATA_DIR}/state.json" ]; then
  echo "{\"version\":2,\"lang\":\"${LANG_CHOICE}\",\"accounts\":[]}" > "${DATA_DIR}/state.json"
fi

chmod +x "${TARGET_DIR}/bin/ai-pulse-server"
echo ""
echo "✅ Kurulum tamamlandı! Sol menüde 'Hesaplayıcı' eklentisini görmek için Antigravity'yi yeniden başlatın."
