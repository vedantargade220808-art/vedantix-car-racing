#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RACING_DIR="$PROJECT_ROOT/racing"

if ! command -v pnpm >/dev/null 2>&1; then
  if [[ -x /opt/homebrew/bin/pnpm ]]; then
    export PATH="/opt/homebrew/bin:$PATH"
  else
    echo "pnpm 10+ was not found. Install pnpm 10+ and retry." >&2
    exit 1
  fi
fi

cd "$RACING_DIR"
if [[ ! -d node_modules ]]; then
  if [[ -f pnpm-lock.yaml ]]; then
    pnpm install --frozen-lockfile
  else
    pnpm install
  fi
fi

echo "Starting Vedantix Car Racing at http://127.0.0.1:5190"
echo "Keep this Terminal window open while playing. Press Ctrl+C to stop the server."
exec pnpm dev
