#!/bin/bash
# E2E test runner for Delivery Center APIs
# Starts a real server, runs E2E tests, then stops the server

set -e

cd "$(dirname "$0")/../.."

echo "=== Starting E2E tests ==="

# Kill any existing server on port 8443
lsof -ti :8443 | xargs kill -9 2>/dev/null || true
sleep 1

# Start server in background
echo "Starting server..."
ALLOW_HEADER_AUTH=true NODE_ENV=development node index.js > /tmp/e2e-server.log 2>&1 &
SERVER_PID=$!

# Cleanup on exit
cleanup() {
  echo "Stopping server (PID: $SERVER_PID)..."
  kill $SERVER_PID 2>/dev/null || true
  lsof -ti :8443 | xargs kill -9 2>/dev/null || true
}
trap cleanup EXIT

# Wait for server to be ready
echo "Waiting for server to be ready..."
for i in $(seq 1 30); do
  if curl -s http://localhost:8443/api/delivery-center/capacity/templates -H "x-user-id: 6" -H "x-tenant-id: 38be1d65-652b-4384-9e1e-7c2aa2b77478" | grep -q 'code'; then
    echo "Server ready!"
    break
  fi
  if [ $i -eq 30 ]; then
    echo "ERROR: Server not ready after 30s"
    cat /tmp/e2e-server.log
    exit 1
  fi
  sleep 1
done

# Run E2E tests
echo ""
node tests/e2e/deliveryCenter.e2e.test.cjs
TEST_EXIT=$?

echo ""
echo "=== E2E tests finished ==="
exit $TEST_EXIT
