#!/usr/bin/env bash
# Prepares a fresh Linux machine (e.g. a Google Antigravity remote agent) to run scripts/check.sh.
# Run automatically through .agents/environment.json; safe to run again.
set -uo pipefail

SUDO=""
if [ "$(id -u)" -ne 0 ] && command -v sudo > /dev/null; then SUDO="sudo -n"; fi

# PHP (visit counter tests) and curl
need=""
command -v php > /dev/null || need="$need php-cli"
command -v curl > /dev/null || need="$need curl"
if [ -n "$need" ]; then
  { $SUDO apt-get update -qq && $SUDO apt-get install -y -qq $need; } || echo "WARN: could not install:$need"
fi

# Node.js 22 is what CI uses
node -v || echo "WARN: Node.js is missing"

FAIL=0
# No lock file: the repo does not track one, and it would leave the working tree dirty
npm install --no-audit --no-fund --no-package-lock || { echo "ERROR: npm install failed"; FAIL=1; }
# Browsers for the quick and full checks; without system packages if apt is not available
npx playwright install --with-deps chromium firefox webkit || npx playwright install chromium firefox webkit || { echo "ERROR: Playwright browsers could not be installed"; FAIL=1; }

echo "--- Tool versions"
node -v; npx playwright --version; php -v | head -n 1 || echo "WARN: PHP is not available, the visit counter tests will fail"
exit $FAIL
