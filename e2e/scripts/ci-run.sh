#!/usr/bin/env bash
set -euo pipefail

# One-shot CI/CD pipeline script for E2E tests.
# Starts services → waits for health → runs tests → stops services.
#
# Usage:
#   ./scripts/ci-run.sh              # Run smoke tests (default)
#   ./scripts/ci-run.sh smoke        # Run smoke tests
#   ./scripts/ci-run.sh regression   # Run full regression
#   ./scripts/ci-run.sh critical     # Run critical tests only
#
# Environment variables:
#   DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME  — database connection
#   E2E_TEST_OTP        — fixed OTP for test login (default: 123456)
#   E2E_TEST_EMAIL      — test account email (set in .env.e2e)
#   E2E_BASE_URL        — frontend URL (default: http://127.0.0.1:5173)
#   E2E_BACKEND_URL     — backend health URL (default: http://localhost:8443/api/auth/me)
#   WAIT_TIMEOUT        — seconds to wait for services (default: 90)
#   SKIP_START           — set to "true" to skip service start/stop (services already running)
#   CI                   — set to "true" in CI environments for retry and JUnit output

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
E2E_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
SUITE="${1:-smoke}"
EXIT_CODE=0

cleanup() {
  if [ "${SKIP_START:-false}" != "true" ]; then
    echo ""
    echo "[e2e] === Cleanup ==="
    bash "$SCRIPT_DIR/stop-services.sh"
  fi
}
trap cleanup EXIT

echo "============================================"
echo "  E2E Test Pipeline — suite: $SUITE"
echo "============================================"
echo ""

# Step 1: Install browsers (idempotent)
echo "[e2e] === Step 1: Ensure Playwright browsers ==="
cd "$E2E_DIR"
npx playwright install chromium --with-deps 2>/dev/null || npx playwright install chromium
echo ""

# Step 2: Start services (unless SKIP_START=true)
if [ "${SKIP_START:-false}" != "true" ]; then
  echo "[e2e] === Step 2: Start services ==="
  bash "$SCRIPT_DIR/start-services.sh"
  echo ""

  echo "[e2e] === Step 3: Wait for services ==="
  bash "$SCRIPT_DIR/wait-for-services.sh" "${WAIT_TIMEOUT:-90}"
  echo ""
else
  echo "[e2e] === Step 2-3: Skipped (SKIP_START=true) ==="
  echo ""
fi

# Step 4: Run tests
echo "[e2e] === Step 4: Run E2E tests ($SUITE) ==="
cd "$E2E_DIR"

case "$SUITE" in
  smoke)
    npx playwright test --grep @smoke || EXIT_CODE=$?
    ;;
  critical)
    npx playwright test --grep @critical || EXIT_CODE=$?
    ;;
  regression)
    npx playwright test || EXIT_CODE=$?
    ;;
  *)
    echo "[e2e] Unknown suite: $SUITE (use: smoke | critical | regression)"
    exit 1
    ;;
esac

echo ""

# Step 5: Report summary
echo "[e2e] === Step 5: Test report ==="
if [ -f "$E2E_DIR/reports/results.json" ]; then
  node -e "
    const r = JSON.parse(require('fs').readFileSync('reports/results.json','utf8'));
    const st = r.stats || {};
    const total = (st.expected || 0) + (st.unexpected || 0) + (st.flaky || 0) + (st.skipped || 0);
    const passed = st.expected || 0;
    const failed = st.unexpected || 0;
    const flaky = st.flaky || 0;
    const skipped = st.skipped || 0;
    const dur = ((st.duration || 0) / 1000).toFixed(1);
    console.log('[e2e] Results: ' + total + ' total, ' + passed + ' passed, ' + failed + ' failed, ' + flaky + ' flaky, ' + skipped + ' skipped (' + dur + 's)');
    if (failed > 0) {
      const collectSpecs = (suite) => {
        let specs = suite.specs || [];
        (suite.suites || []).forEach(s => { specs = specs.concat(collectSpecs(s)); });
        return specs;
      };
      const allSpecs = (r.suites || []).flatMap(collectSpecs);
      const failedSpecs = allSpecs.filter(s => s.tests?.some(t => t.status === 'unexpected'));
      if (failedSpecs.length > 0) {
        console.log('[e2e] Failed tests:');
        failedSpecs.forEach(s => console.log('  ✗ ' + s.title));
      }
    }
  " 2>/dev/null || echo "[e2e] (could not parse report)"
fi

echo "[e2e] HTML report: $E2E_DIR/reports/html/index.html"
echo "[e2e] JSON report: $E2E_DIR/reports/results.json"
echo ""

if [ "$EXIT_CODE" -eq 0 ]; then
  echo "[e2e] ✓ Pipeline PASSED"
else
  echo "[e2e] ✗ Pipeline FAILED (exit code: $EXIT_CODE)"
fi

exit "$EXIT_CODE"
