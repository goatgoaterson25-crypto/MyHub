#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST="$HOME/myhub/bin/myhub"
mkdir -p "$HOME/myhub/bin" "$HOME/myhub"
install -m 700 "$ROOT/scripts/myhub-cli.mjs" "$DEST"
if [ ! -f "$HOME/myhub/.env" ]; then install -m 600 /dev/null "$HOME/myhub/.env"; else chmod 600 "$HOME/myhub/.env"; fi
node "$DEST" status
printf '\nInstalled: %s\n' "$DEST"
