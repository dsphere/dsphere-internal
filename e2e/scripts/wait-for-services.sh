#!/usr/bin/env bash
set -euo pipefail

# Wait for backend and frontend to become healthy before running E2E tests.
# Usage: ./scripts/wait-for-services.sh [timeout_seconds]

TIMEOUT=${1:-60}
BACKEND_URL="${E2E_BACKEND_URL:-http://localhost:8443/api/auth/me}"
FRONTEND_URL="${E2E_BASE_URL:-http://127.0.0.1:5173}"

elapsed=0
interval=2

echo "[e2e] Waiting for services (timeout: ${TIMEOUT}s)..."

while [ "$elapsed" -lt "$TIMEOUT" ]; do
  backend_ok=false
  frontend_ok=false

  http_code=$(curl -s -o /dev/null -w "%{http_code}" "$BACKEND_URL" 2>/dev/null || echo "000")
  if [ "$http_code" != "000" ]; then
    backend_ok=true
  fi

  http_code=$(curl -s -o /dev/null -w "%{http_code}" "$FRONTEND_URL" 2>/dev/null || echo "000")
  if [ "$http_code" = "200" ]; then
    frontend_ok=true
  fi

  if $backend_ok && $frontend_ok; then
    echo "[e2e] ✓ Backend and frontend are ready (${elapsed}s)"
    exit 0
  fi

  sleep "$interval"
  elapsed=$((elapsed + interval))

  status=""
  $backend_ok && status="backend=OK" || status="backend=WAITING"
  $frontend_ok && status="$status frontend=OK" || status="$status frontend=WAITING"
  echo "[e2e]   ${elapsed}s — $status"
done

echo "[e2e] ✗ Services not ready after ${TIMEOUT}s"
exit 1
