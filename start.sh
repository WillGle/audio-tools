#!/usr/bin/env bash
# Khởi động Audio Tools (kiểm tra chất lượng + sắp xếp theo album cho homelab / Navidrome)
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

export HIRES_VAULT_DIR="${HIRES_VAULT_DIR:-/mnt/vault/GleVault/Hires}"
export AUDIO_TOOLS_CACHE_DIR="${AUDIO_TOOLS_CACHE_DIR:-$SCRIPT_DIR/cache}"
export PORT="${PORT:-5050}"
export HOST="${HOST:-127.0.0.1}"

echo "======================================================================"
echo "    AUDIO TOOLS · KIỂM TRA CHẤT LƯỢNG & SẮP XẾP NHẠC"
echo "    Kho nhạc:  $HIRES_VAULT_DIR"
echo "    Cache:     $AUDIO_TOOLS_CACHE_DIR"
echo "    Web App:   http://$HOST:$PORT"
echo "======================================================================"

if command -v uv >/dev/null 2>&1; then
    exec uv run python app.py
else
    exec python3 app.py
fi
