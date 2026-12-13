#!/usr/bin/env bash
# Run apps/api's vitest suite locally without the three environment traps that
# otherwise produce failures that look like code regressions:
#
#   1. apps/api/.env is loaded by the suite and overrides provider selection
#      (query/generic-ai expect the defaults), so it is moved aside for the run.
#   2. USE_GO_MARKDOWN_PARSER is set by the image, not by the shell; without it
#      html-to-markdown falls back to Turndown and renders "*   " bullets where
#      the tests expect "-".
#   3. Tests that hit the local test-site need it up and TEST_SUITE_WEBSITE set.
#
# Tests that reach live endpoints (httpstat.us, scrapethissite.com) cannot pass
# on a network that filters those hosts; see NETWORK_TESTS below.
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
API="$ROOT/apps/api"
SITE="$ROOT/apps/test-site"
SITE_URL="http://127.0.0.1:4321"

start_test_site() {
  if curl -sf -o /dev/null -m 2 "$SITE_URL/"; then
    echo "test-site already up on $SITE_URL"
    return
  fi
  echo "starting test-site on $SITE_URL"
  # Detach it completely: `pnpm exec` here re-verifies dependencies and can
  # stall, and a child that keeps the caller's stdout open makes
  # `scripts/test-api.sh | tail` hang long after the tests finished.
  ( cd "$SITE" && nohup "$SITE/node_modules/.bin/astro" preview --port 4321 --host 127.0.0.1 </dev/null >/tmp/firecrawl-test-site.log 2>&1 & )
  for _ in $(seq 1 30); do
    curl -sf -o /dev/null -m 2 "$SITE_URL/" && return
    sleep 1
  done
  echo "test-site did not come up; see /tmp/firecrawl-test-site.log" >&2
  exit 1
}

start_test_site

# Move the local env aside for the run and always restore it.
if [ -f "$API/.env" ]; then
  mv "$API/.env" "$API/.env.test-hidden"
  trap 'mv "$API/.env.test-hidden" "$API/.env"' EXIT
fi

cd "$API"
# Call vitest's binary directly: `pnpm exec` re-verifies the dependency tree
# first, and in this checkout that step stalls with no output.
# TEST_SUITE_SELF_HOSTED is what lets the snips accept a local TEST_SUITE_WEBSITE; the
# stack under test is self-hosted, so this is the truthful setting.
TEST_SUITE_WEBSITE="$SITE_URL" \
TEST_SUITE_SELF_HOSTED=true \
ALLOW_TEST_SUITE_WEBSITE=true \
USE_GO_MARKDOWN_PARSER=true \
  node node_modules/vitest/vitest.mjs run "$@"
