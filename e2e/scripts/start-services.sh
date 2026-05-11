#!/usr/bin/env bash
set -euo pipefail

# Start backend and frontend for E2E testing.
# Writes PIDs to e2e/.service-pids for later cleanup.
# Usage: ./scripts/start-services.sh

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
E2E_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
PID_FILE="$E2E_DIR/.service-pids"

E2E_TEST_OTP="${E2E_TEST_OTP:-123456}"
DB_HOST="${DB_HOST:-127.0.0.1}"
DB_PORT="${DB_PORT:-3306}"
DB_USER="${DB_USER:-root}"
DB_PASSWORD="${DB_PASSWORD:-password}"
DB_NAME="${DB_NAME:-dsphere_internal}"
DATABASE_URL="${DATABASE_URL:-mysql://${DB_USER}:${DB_PASSWORD}@${DB_HOST}:${DB_PORT}/${DB_NAME}}"

echo "[e2e] Starting backend (NODE_ENV=test, port 8443)..."
cd "$PROJECT_ROOT/server"
NODE_ENV=test \
  E2E_TEST_OTP="$E2E_TEST_OTP" \
  DB_HOST="$DB_HOST" \
  DB_PORT="$DB_PORT" \
  DB_USER="$DB_USER" \
  DB_PASSWORD="$DB_PASSWORD" \
  DB_NAME="$DB_NAME" \
  DATABASE_URL="$DATABASE_URL" \
  node index.js > "$E2E_DIR/.server.log" 2>&1 &
SERVER_PID=$!
echo "[e2e]   backend PID=$SERVER_PID"

VITE_DEV_SERVER_PORT="${VITE_DEV_SERVER_PORT:-${FRONTEND_PORT:-5173}}"
echo "[e2e] Starting frontend (port ${VITE_DEV_SERVER_PORT})..."
cd "$PROJECT_ROOT/client"
VITE_DEV_SERVER_PORT="$VITE_DEV_SERVER_PORT" npx vite --host 127.0.0.1 --port "$VITE_DEV_SERVER_PORT" > "$E2E_DIR/.client.log" 2>&1 &
CLIENT_PID=$!
echo "[e2e]   frontend PID=$CLIENT_PID"

echo "$SERVER_PID" > "$PID_FILE"
echo "$CLIENT_PID" >> "$PID_FILE"

echo "[e2e] PIDs saved to $PID_FILE"
echo "[e2e] Logs: .server.log, .client.log"
