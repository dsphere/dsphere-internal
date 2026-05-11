#!/usr/bin/env bash
set -uo pipefail

# Stop services started by start-services.sh.
# Usage: ./scripts/stop-services.sh

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
E2E_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
PID_FILE="$E2E_DIR/.service-pids"

if [ ! -f "$PID_FILE" ]; then
  echo "[e2e] No .service-pids file found, nothing to stop."
  exit 0
fi

echo "[e2e] Stopping services..."
while IFS= read -r pid; do
  if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
    kill "$pid" 2>/dev/null || true
    echo "[e2e]   killed PID=$pid"
  else
    echo "[e2e]   PID=$pid already stopped"
  fi
done < "$PID_FILE"

rm -f "$PID_FILE"
echo "[e2e] Services stopped."
