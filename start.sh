#!/usr/bin/env bash
# Khởi động Audio Tools (kiểm tra chất lượng + sắp xếp theo album cho homelab / Navidrome)
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

# NixOS does not expose C/C++ runtime libraries on the default loader path.
# Prepend the nix-ld shim directory so NumPy and other wheels can load libstdc++/zlib.
NIX_LD_LIB_DIR="/run/current-system/sw/share/nix-ld/lib"
if [ -e "$NIX_LD_LIB_DIR/libstdc++.so.6" ] && [ -e "$NIX_LD_LIB_DIR/libz.so.1" ]; then
    case ":${LD_LIBRARY_PATH:-}:" in
        *":$NIX_LD_LIB_DIR:"*) ;;
        *) export LD_LIBRARY_PATH="$NIX_LD_LIB_DIR${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}" ;;
    esac
fi

# Make tools installed in the user profile (Nix, pipx, local scripts) visible
# even when the app is launched from systemd or a minimal environment.
for bin_dir in "$HOME/.nix-profile/bin" "$HOME/.local/bin"; do
    if [ -d "$bin_dir" ]; then
        case ":$PATH:" in
            *":$bin_dir:"*) ;;
            *) PATH="$bin_dir:$PATH" ;;
        esac
    fi
done
export PATH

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
