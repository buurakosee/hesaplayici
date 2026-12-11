#!/usr/bin/env bash
set -euo pipefail

TARGET_DIR="${HOME}/.gemini/config/plugins/hesaplayici"
if [ -d "${TARGET_DIR}" ]; then
  rm -rf "${TARGET_DIR}"
  echo "Hesaplayıcı eklentisi kaldırıldı: ${TARGET_DIR}"
else
  echo "Hesaplayıcı eklentisi kurulu değil."
fi
