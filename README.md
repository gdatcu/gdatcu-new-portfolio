# georgedatcu.com

[![Test and deploy](https://github.com/gdatcu/gdatcu-new-portfolio/actions/workflows/deploy.yml/badge.svg?branch=main)](https://github.com/gdatcu/gdatcu-new-portfolio/actions/workflows/deploy.yml)

Personal site of George Datcu — QA automation engineer, technical trainer and career mentor.
English at [georgedatcu.com](https://georgedatcu.com/), Romanian at [georgedatcu.com/ro/](https://georgedatcu.com/ro/).

The site is plain HTML, CSS and JavaScript with no build step. Every change is tested with
Playwright, axe-core and Lighthouse before it is uploaded to Hostico, and the measured results
are published on the page itself (the "Tested on every deploy" section).

## Structure

```
index.html            English page
ro/index.html         Romanian page (same sections, root-relative asset paths)
404.html              Not-found page (English, with a Romanian line)
styles.css            All styles, including the self-hosted @font-face rules
script.js             Mobile menu, header state, test-run animation, results panel (EN/RO)
fonts/                Archivo and JetBrains Mono, woff2, latin + latin-ext (SIL OFL, see LICENSE.txt)
portrait.jpg          Hero portrait (960 px) and portrait-480.jpg (480 px)
og-image.jpg          1200×630 link-preview image
robots.txt, sitemap.xml   Sitemap lists both languages with hreflang alternates
favicon*, apple-touch-icon.png, android-chrome-*.png   Icons
tests/site.spec.mjs       Playwright + axe-core suite
tests/quality-report.mjs  Turns the results into quality.json and enforces thresholds
playwright.config.mjs, package.json   Test tooling (never uploaded)
.github/workflows/deploy.yml          Test-and-deploy pipeline
```

Generated during the pipeline and not committed: `version.txt` (the deployed commit) and
`quality.json` (the results shown on the page).

## How a deploy works

Every push runs [`deploy.yml`](.github/workflows/deploy.yml). Pushes that only change
`README.md` are ignored, and a commit message containing `[skip ci]` skips the run.

1. **Test** (any branch)
   - Serves the site locally and runs the Playwright suite on desktop and mobile Chromium.
     It checks content, links, SEO and share tags, self-hosted fonts, no third-party requests,
     no horizontal scrolling, the mobile menu, the 404 page, robots.txt and the sitemap,
     the Romanian page (language tags, hreflang both ways, language switch, no English left),
     and that the hero fits a 1280×720 screen with short headlines in both languages.
   - Runs axe-core (WCAG 2.1 AA) on both pages.
   - Runs Lighthouse: 3 mobile runs (median) and 1 desktop run of `/`, plus 1 mobile run of `/ro/`.
   - Fails the build if any test fails, any accessibility violation is found, or a Lighthouse
     score is below **80 performance / 95 accessibility / 95 best practices / 95 SEO**.
   - Writes `quality.json` and a summary table on the run page.
2. **Upload** (`main` only, after the tests pass)
   - Adds the commit ID to the CSS and JS links (`styles.css?v=…`), so visitors never get
     a mix of old and new files.
   - Writes `version.txt` and uploads changed files over FTPS with
     [FTP-Deploy-Action](https://github.com/SamKirkland/FTP-Deploy-Action). Test tooling,
     `.github/`, `tests/` and this README are excluded. Files it uploaded earlier and that were
     removed from the repo are deleted on the server; anything else on the server is left alone.
3. **Test the live site** (`main` only)
   - Runs the same Playwright suite against https://georgedatcu.com, including a check that
     `version.txt` matches the commit.
   - Hostico's bot protection sometimes answers GitHub's runners with a JavaScript challenge.
     When that happens the live tests are skipped with a warning instead of failing, because
     the site was already tested before upload.

## Setup (already done)

Repository → Settings → Secrets and variables → Actions:

| Name | Kind | Value |
|---|---|---|
| `FTP_SERVER` | secret | Hostico FTP hostname |
| `FTP_USERNAME` | secret | FTP account that opens directly in the georgedatcu.com document root |
| `FTP_PASSWORD` | secret | Its password |
| `FTP_SERVER_DIR` | variable, optional | Upload folder relative to the FTP account home. Default `./`; must end with `/` |

## Run the tests locally

```bash
npm install
npx playwright install chromium
npx playwright test          # starts python3 -m http.server on 127.0.0.1:8080 automatically
npm run test:live            # same suite against https://georgedatcu.com
```

Reports go to `reports/` (Playwright HTML report in `reports/playwright-html/`).

## Editing content

- Change text in **both** `index.html` and `ro/index.html`; keep the section IDs
  (`services`, `work`, `tested`, `academy`, `about`, `contact`) identical.
- In `ro/index.html` use root-relative paths (`/styles.css`, `/portrait.jpg`).
- Keep headlines short: the layout test allows at most 4 lines for the hero and 3 for the
  contact headline at 1280×720.
- If a test checks a specific sentence (for example the hero headline), update it in
  `tests/site.spec.mjs` in the same push.

## Licences

Fonts: Archivo and JetBrains Mono, SIL Open Font License 1.1 (`fonts/LICENSE.txt`).
Site content and photos © George Datcu.
