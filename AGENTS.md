# AGENTS.md: rules for AI agents in this repo

This file is read automatically by Google Antigravity (and other coding agents) in every conversation.

## The repo
- georgedatcu.com: a static, bilingual site. English pages live at `/`, Romanian pages under `/ro/`.
- Plain HTML, CSS and JavaScript, with no framework. `stats/` holds a small PHP visit counter.
- Playwright and axe tests live in `tests/`. GitHub Actions tests every branch and deploys only `main` over FTPS (`.github/workflows/deploy.yml`).

## Your role: tester and reviewer only
The code is written by the owner's other assistant. Your job is to **run the checks and review the diff**, then report.

Hard rules:
1. **Do not change the repo.** No edits, commits, pushes, merges, rebases, branch deletions or force pushes, and no pull requests. Never touch `main`. If a fix is obvious, describe it in your report (file, line, what to change) instead of applying it.
2. **Do not change GitHub settings**, secrets, workflows or releases, and do not re-run or cancel workflow runs.
3. **Do not deploy** and do not connect to the FTP server. Against https://georgedatcu.com, make read-only GET requests, and only when you are asked to check the live site.
4. **No secrets in output.** Do not print environment variables, tokens or `.env` files.
5. **Non-interactive commands only** (`CI=1`, `--yes`), so nothing waits for input.
6. **Stay small.** Run the checks, read the diff, report. Do not explore unrelated files or refactor anything.

## How to test a branch
```bash
git fetch origin main <branch>
git checkout <branch>             # reading a branch is fine
bash scripts/check.sh             # quick: PHP syntax, visit counter, build, Playwright desktop + mobile
bash scripts/check.sh full        # also the layout sweep and Firefox / iPhone WebKit (use for bigger changes)
git diff origin/main...HEAD       # the change to review
```
- `scripts/agent-setup.sh` prepares a fresh machine (`.agents/environment.json` runs it automatically).
- `scripts/check.sh` restores every file the build rewrites, so the working tree stays clean.
- **Lighthouse and the screenshot comparison run only in CI** (pinned runner image). Do not run them here and never update the reference screenshots.

## Use the plan's usage carefully
- Do what the prompt asks. Explore other files or suggest a refactor only when it is needed to explain a failure or a finding, and say why.
- Start with `git diff --stat`, then read only the changed files.
- Run the quick check unless the prompt says "full". Do not re-run steps that passed; if something fails, re-run only the failing test (`npx playwright test <file> -g "<name>"`).
- Do not open the browser, use helpers or subagents, or start `/swarm` unless the prompt asks for a visual check.
- Keep reports short, with only the relevant log lines.
- If a failure is still unclear after 2 attempts, stop and report what you found.

## What to review
- **EN/RO parity.** Every page has its pair in the other language, with `hreflang` both ways and a working language switch. Both versions have the same sections.
- **Romanian text.** Correct diacritics (ș and ț with a comma below, not ş/ţ with a cedilla), natural grammar and agreement.
- **Tone.** Sober and factual: no hype, no emojis, no exclamation marks.
- **New pages** are listed in `sitemap.xml`, and new articles also in `feed.xml` / `ro/feed.xml`, with an `og.jpg`.
- **No new external scripts, fonts or CDNs.** The site has a strict Content-Security-Policy in `.htaccess`.
- **Links, alt text, labels** and keyboard access.
- **PHP.** Keep it conservative and flag syntax that needs a recent PHP version (8.2+), because the shared host may run an older one.
- **Tests.** New behaviour has a test. No test was weakened or skipped to make it pass.

## How to report
Post **one comment on the pull request** (if there is no PR yet, reply in the conversation). Keep it under about 60 lines and paste only the relevant log lines:

```
## Antigravity check: <branch> @ <short sha>
Result: PASS | FAIL

| Check | Result | Time |
|---|---|---|
(copy the summary printed by scripts/check.sh)

### Failures
1. <check>: exact error, file:line, likely cause, suggested fix

### Review findings
1. [blocker | should-fix | nit] file:line: finding and suggested change

### Not checked
- what you could not run, and why

Model fit: <model> / <effort>: enough | lighter would do | needs stronger, and why (one line)
```
