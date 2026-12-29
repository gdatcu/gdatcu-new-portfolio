#!/usr/bin/env bash
# Runs the checks a branch must pass before it is merged, on any Linux machine (used by the
# Antigravity test agent, see AGENTS.md). Same steps as the CI "Test" job, without Lighthouse
# and without deploying. Prepare the machine once with scripts/agent-setup.sh.
#
#   bash scripts/check.sh         quick: PHP syntax, visit counter, labs list unit tests, build, Playwright desktop + mobile
#   bash scripts/check.sh full    also the layout sweep and the site suite in Firefox and iPhone WebKit
#
# The build rewrites tracked files (inlined CSS, CSP hash, versioned links). They are restored
# when the script ends, so the working tree is left exactly as it was.
set -uo pipefail

MODE="${1:-quick}"
case "$MODE" in quick|full) ;; *) echo "Usage: bash scripts/check.sh [quick|full]"; exit 2 ;; esac
cd "$(git rev-parse --show-toplevel)" || exit 2

if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "The working tree has uncommitted changes. Commit or stash them first:"
  echo "the build rewrites tracked files and they are reset when this script ends."
  exit 2
fi

export CI=1
# Always test the local build, never a remote site
unset BASE_URL LIVE
RESULTS=()
FAILED=0

cleanup() {
  git checkout -- . 2> /dev/null
  rm -f version.txt quality.json learn/labs.json
}
trap cleanup EXIT

step() {
  local name="$1"; shift
  local start=$SECONDS
  echo; echo "=== $name"
  if "$@"; then RESULTS+=("PASS  $name ($((SECONDS - start))s)")
  else RESULTS+=("FAIL  $name ($((SECONDS - start))s)"); FAILED=1; fi
}

php_syntax() {
  local ok=0 f
  while IFS= read -r f; do
    php -l "$f" > /dev/null 2>&1 || { php -l "$f"; ok=1; }
  done < <(git ls-files '*.php')
  return $ok
}

# Same as the "Stamp the build" and "Version the CSS and JS links" steps in deploy.yml
stamp_and_version() {
  local sha v pages f
  sha="$(git rev-parse HEAD)"; v="${sha::8}"
  echo "$sha" > version.txt
  echo '{"status":"pending"}' > quality.json
  pages=$(find . -name '*.html' -not -path './node_modules/*' -not -path './tests/*' -not -path './reports/*' -not -path './test-results/*' -not -path './scripts/*' | sort)
  sed -i -E "s#href=\"(/?)styles\.css\"#href=\"\1styles.css?v=$v\"#; s#src=\"(/?)script\.js\"#src=\"\1script.js?v=$v\"#" $pages
  for f in $pages; do grep -q "?v=$v" "$f" || { echo "$f has no versioned CSS/JS link"; return 1; }; done
}

step "PHP syntax (php -l)" php_syntax
step "Visit counter tests (PHP)" bash tests/stats.test.sh
step "Labs list: unit tests (checks, escaping, fallback)" node --test tests/learn.test.mjs
# The committed snapshot, so this check never depends on the network (CI builds from the live list)
step "Build the Learn with me lists (snapshot data/labs.json)" env LABS_FILE=data/labs.json node scripts/learn.mjs
step "Stamp the build, version the CSS/JS links" stamp_and_version
step "Build (inline the CSS, CSP hash)" node scripts/build.mjs
step "Playwright + axe: desktop and mobile" npx playwright test --project=desktop --project=mobile
if [ "$MODE" = full ]; then
  step "Layout sweep: Chromium, Firefox, WebKit" npx playwright test --project=layout-chromium --project=layout-firefox --project=layout-webkit
  step "Site suite: Firefox and iPhone WebKit" npx playwright test --project=firefox --project=iphone-webkit
fi

echo
echo "=== Summary: $MODE check of $(git rev-parse --abbrev-ref HEAD) @ $(git rev-parse --short HEAD)"
printf '%s\n' "${RESULTS[@]}"
echo "Not run here: Lighthouse and the screenshot comparison (CI only, pinned runner image)."
exit $FAILED
