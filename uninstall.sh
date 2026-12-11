#!/usr/bin/env bash
set -euo pipefail

TARGET_DIR="${HOME}/.gemini/config/plugins/ai-pulse"
if [ -d "${TARGET_DIR}" ]; then
  rm -rf "${TARGET_DIR}"
  echo "AI Pulse plugin removed from ${TARGET_DIR}."
else
  echo "AI Pulse plugin is not installed at ${TARGET_DIR}."
fi
