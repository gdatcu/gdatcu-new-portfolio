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
tests/visual.spec.mjs     Screenshot comparison (references in tests/__screenshots__/visual/)
tests/layout.spec.mjs     Layout sweep and content states (rules in tests/layout-checks.mjs)
tests/keyboard.spec.mjs   Keyboard navigation and screen-reader structure
tests/serve.mjs           Local static server used by the tests (applies the .htaccess headers)
scripts/build.mjs         CI build step: inline CSS + CSP hash
.htaccess                 Server rules: security headers, caching, 404, no folder listing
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
   - Runs Lighthouse: 3 mobile runs (median) and 1 desktop run of `/`, 1 mobile run of `/ro/`, and
     1 mobile run of every other page (the article lists, the four articles, the two privacy pages).
     Every page must meet the same thresholds; all scores are in `quality.json` (`lighthouse.pages`).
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

## Server rules, security and the build step

- **`.htaccess`** (uploaded with the site) sets the security headers (HSTS, Content-Security-Policy
  without `unsafe-inline`, nosniff, frame blocking, referrer and permissions policy), turns off folder
  listings, serves `404.html` for missing pages, and sets caching: fonts, CSS and JS for a year
  (CSS/JS links carry `?v=<commit>`), images for 30 days, pages and `quality.json` re-checked on
  every visit.
- **`scripts/build.mjs`** runs in CI before the tests and before the upload. It inlines `styles.css`
  into every page (one request fewer before the first paint) and writes the CSS hash into the
  CSP. Never run it on your working copy and commit the result; edit `styles.css` as usual.
- `tests/serve.mjs` sends the same headers locally, and the suite checks that the headers are
  present and that nothing on the pages is blocked by the CSP. After a deploy the live suite also
  checks caching, folder listing and that `.htaccess` itself can't be downloaded.

## Keyboard, screen readers, daily check and updates

- **`tests/keyboard.spec.mjs`** runs with the site suite (desktop, phone, Firefox; WebKit skips the
  Tab tests because it only tabs to links when a macOS setting is on). It checks that the first Tab
  shows the skip link and jumps to the content, that Tab and Shift+Tab reach every link and button in
  reading order with a visible focus ring and never under the sticky header, that the phone menu opens
  with Enter, moves focus into the menu and closes with Escape, and that screen readers get one
  banner/main/footer, a named navigation, a heading outline without skipped levels, and a name for
  every link, button and image.
- **`.github/workflows/daily-check.yml`** runs every morning (05:17 UTC) and on demand: HTTPS
  certificate valid for at least 14 more days, the site answers with a commit id, and the site suite
  passes against the live site. GitHub emails the owner when it fails. GitHub pauses scheduled
  workflows after 60 days without commits; re-enable it on the Actions tab if that happens.
- **`.github/dependabot.yml`** proposes monthly updates for the GitHub Actions and the test tools.
  A Playwright update can change font rendering slightly: if only the screenshot comparison fails,
  check the diff images in the run's artifacts, and if the look is fine, push an empty commit with
  `[update-snapshots]` to the Dependabot branch before merging.

## Visit counter

`stats/hit.php` counts page views, contact clicks, copy-email clicks, booking clicks and followed
outbound links, per day and language, plus the host name of the referring site. `script.js` sends
one `sendBeacon` per event, only on the live HTTPS site and never in automated browsers (tests,
Lighthouse). No cookies, no storage, no IP addresses, no third parties, so no consent banner is needed.

Your own visits: open `https://georgedatcu.com/?nocount` once in each browser you use (laptop, phone).
That browser stores one flag (`gd-nocount` in localStorage, never sent anywhere) and stops counting;
a short note confirms it. `?count` turns counting back on. Visitors never get this flag, so for them
nothing is stored. Tested in `describe('not counting the owner’s visits')`.

- Data: `/home/zzspggvd/georgedatcu-stats/YYYY-MM.json`, outside the public folder.
- Report: `https://georgedatcu.com/stats/report.php?key=<key>`. The key is created on first use in
  `report-key.txt` in the same folder (open it in cPanel File Manager). Wrong or missing key = 404.
- Tested in CI by `tests/stats.test.sh` with PHP's built-in server: counting, refused events, other
  origins, robots, no IP stored, report key.

### Visit report (weekly email + private GitHub repo)

`stats/daily.php` is started once a day on the server (cPanel cron), not on GitHub, because the
host's bot check sometimes blocks GitHub's runners. It is **weekly** by default: on Mondays it
reports the previous Monday to Sunday (totals, each day, the week before for comparison, the month
so far), and on other days it only writes "nothing to send" to the log. For that week it:

1. copies the data file of each month the week touches to `data/YYYY-MM.json` in the private repo
   `gdatcu/georgedatcu-stats`;
2. closes the previous "Visits, week of …" (or older "Visits on …") issue there and opens a new one;
3. emails the same report, with the link to the full report (key included).

For a report every day instead, add `"frequency": "daily"` to `daily-config.json`.

Settings, in `/home/zzspggvd/georgedatcu-stats/` (never in this public repo):

- `daily-config.json`: `{"email": "<address>", "github_repo": "gdatcu/georgedatcu-stats"}`
- `github-token.txt`: a fine-grained token for that one repository only (Contents and Issues:
  read and write). When it expires, the email says "GitHub update FAILED"; the email itself still
  arrives. Without the token file the script only sends the email.
- `smtp-password.txt`: password of the `stats@georgedatcu.com` mailbox. Hostico disables PHP's
  `mail()`, so the script logs in to the mail server like an email app does. In the config:
  `"from": "stats@georgedatcu.com", "smtp": {"host": "localhost", "port": 465, "secure": "ssl",
  "peer_name": "mail.georgedatcu.com", "user": "stats@georgedatcu.com"}`.

Cron job (cPanel → Cron Jobs). It runs every hour and only acts at 07:00 Bucharest time:

```
0 * * * *  [ "$(TZ=Europe/Bucharest date +\%H)" = "07" ] && /usr/local/bin/php /home/zzspggvd/public_html/stats/daily.php >> /home/zzspggvd/georgedatcu-stats/daily.log 2>&1
```

Every run leaves one line in `daily.log` (sent, not sent and why, or nothing to send today). To
resend a report: `php stats/daily.php 2026-12-27` (the week ending on that day; one day in daily
mode). The web server refuses `daily.php` (404 from the script, 403 from
`stats/.htaccess`). Tested in CI with `STATS_DRY_RUN=1` (address, subject, EN/RO table, referrers,
last 7 days, issue table, report link, token never printed, stops without settings; weekly: week
totals, previous week, silent on other days, Monday covers Monday to Sunday, a week across the new
year — `STATS_TODAY` pretends today is a given date) and with a fake
mail server, `tests/fake-smtp.php` (login, recipient, sender, subject, body, password never printed,
an unreachable server and a disabled `mail()` are reported).

GitHub does not email you about issues you open yourself (the token acts as you), so the email is
the notification and the issues are the archive you can scroll back through.

## Articles on this site

Every article exists in English and in Romanian, linked to each other (`hreflang` both ways, the
language switch in the header, `translationOfWork` / `workTranslation` in the JSON-LD):

| English | Romanian | Original |
|---|---|---|
| `/articles/what-i-look-for-in-qa-and-java-candidates/` | `/ro/articles/ce-caut-la-candidatii-qa-si-java/` | English, LinkedIn 12 Dec 2026 |
| `/articles/istqb-ctfl-30-day-plan/` | `/ro/articles/plan-istqb-ctfl-30-zile/` | Romanian, LinkedIn 5 Dec 2026 |

Originals are copied word for word and say where they were first published; translations say they
are translated and link to the original. The canonical address is the copy on this site. `/articles/`
and `/ro/articles/` list the articles in their own language, newest first. Pages are plain HTML with
the same header, footer and stylesheet (`.article-head`, `.prose`, `.article-foot`); QualiAdept links
point to the version in the page's language.

To add an article: copy an article folder in both languages, change the text and the `<head>`
(title, description, canonical, `hreflang` pair, `og:url`, `og:image`/`twitter:image`, JSON-LD), add
both to the two lists, to `sitemap.xml` (with the `hreflang` pair) and to the RSS feeds (`feed.xml`,
`ro/feed.xml`), then add a card to `scripts/og-images.py` and run it (`python3 scripts/og-images.py`,
needs Pillow) to draw the two preview images. Nothing else needs a list: the build, the cache
busting, the required-files check, Lighthouse, the layout sweep and the page tests all take their
pages from the sitemap or from the folders, and a test fails if a page is missing from the sitemap.
Tested: canonical, hreflang pairs, JSON-LD, sections, links, a translation has the same sections,
list items and links as its original, axe, no third-party requests, Lighthouse, layout sweep
320–1440 px in three browsers, preview image 1200×630, RSS item with the same date and title.

## Preview images

Each article and the quiz has its own 1200×630 `og.jpg` next to its `index.html`, so a link shared on
LinkedIn shows its own title. `scripts/og-images.py` draws them in the site's fonts (Latin Extended
for Romanian letters) with the portrait panel copied from `og-image.jpg`. The home, list and privacy
pages use `og-image.jpg` / `og-image-ro.jpg`. After changing an image, refresh LinkedIn's copy with
the [Post Inspector](https://www.linkedin.com/post-inspector/).

## RSS feeds

`/feed.xml` (English articles) and `/ro/feed.xml` (Romanian), RSS 2.0, linked from the `<head>` of the
home, list and article pages and from the article lists. A test checks that each feed lists the same
articles as its list page, in the same order, with the same title and publication date.

## Quiz

`/quiz/` and `/ro/quiz/`, "Spot the flaky test": six short Playwright tests, four choices each, the
right one in `data-answer` on each question. Without JavaScript every explanation is under "Show the
answer"; with it, `script.js` checks the choice, opens the explanation and keeps the score. Nothing is
sent anywhere (also said on the privacy page). Linked from the Academy section. Tested: six questions
with four choices, every explanation names the same letter as `data-answer`, wrong and right answers,
score, start again, no-JS fallback, plus axe, Lighthouse and the layout sweep like every page.

## Security extras

- `/.well-known/security.txt` (RFC 9116): where to report a security problem. Its `Expires` date must
  stay less than a year ahead; a test fails a month before it runs out (move it one year ahead).
- CAA record in DNS (cPanel > Zone Editor): only the certificate authorities AutoSSL uses may issue
  certificates for the domain. The daily check reads the issuer of the live certificate and fails if
  the CAA record would refuse its next renewal. If the hosting moves, add the new host's authority.
- The daily check also asks the Mozilla HTTP Observatory for the security-headers grade and fails if it
  drops below A+ (it was A+, 125/100, on 22 Dec 2026).

## Privacy page

`/privacy/` and `/ro/confidentialitate/`, linked from the footer of every page. They say what the
visit counter records (daily totals, referring and linked site names) and what it doesn't (IP
addresses, cookies, browser details), what Hostico's server logs keep, how email and Cal.com
bookings are handled, and how to opt out (`?nocount`). If the counter, the booking tool or the host
changes, update both pages. A test reads `stats/hit.php` and fails if it starts reading IP
addresses or setting cookies, so the page can't silently stop being true.

## Writing section

"Writing" / "Articole" (between About and Contact) lists five articles and links to them; it does
not copy them. QualiAdept articles link to the page's language; the LinkedIn piece exists only in
English and is marked "în engleză" on the Romanian page. To change the list, edit the `articles`
list in both `index.html` files. Tested: five items, links out, language, "all articles" link.

## Recommendations section

"Recommendations" / "Recomandări" (between About and Writing) has two groups, copied word for word
and only shortened (a cut is marked with … or […]):

- Colleagues: five LinkedIn recommendations, in English. The Romanian page keeps them in English
  (`lang="en"`) and says so.
- Former students: seven comments on a LinkedIn post, in Romanian, spelling kept as written. The
  English page shows the original (`lang="ro"`) with "Translation:" under it.

No client or employer names, same as the case studies. To change them, edit the `quotes colleagues`
/ `quotes students` lists in both `index.html` files and the `colleagues` / `students` lists in
`tests/site.spec.mjs`. Tested: order of sections, quotes and names, language, translations, no
client names, both links.

## Booking link

The "Book a 30-minute call" button in Contact opens <https://cal.com/georgedatcu/30min>
(account datcugeorgecristian@gmail.com). The event is set so that it cannot be abused:

- every booking needs approval by email before it reaches the calendar; email verification is on
- one required question ("What would you like to discuss?", at least 20 characters)
- 24 hours' notice, at most 21 days ahead, at most 2 calls a day, 1 upcoming booking per person,
  15 minutes' buffer after each call
- its own schedule, "Calls from the website" (Tue and Thu 18:00–20:00, Europe/Bucharest)
- hidden from the public profile page; only the direct link works

To pause bookings, turn the event off in Cal.com. To remove the button, delete the `book-row`
paragraph from both `index.html` files. Clicks are counted as `book` by the visit counter.
Tests: the button and link in both languages, and (live checks only) that the Cal.com page loads and
still says "Requires confirmation".

## Learn with me (labs from Career Radar & Lab)

`/learn/`, `/ro/learn/` and the "Learn with me" section on both home pages list the hands-on labs from
[Career Radar & Lab](https://gdatcu.github.io/career-radar-lab/). Nobody edits this site per lab:

- The list lives in the other repo, `gdatcu/career-radar-lab`, as `labs.json` (one entry per lab: track,
  EN/RO title, summary and "you'll learn" bullets, lesson and lab minutes, lesson link, starter repo,
  optional ZIP). The Career Radar & Lab agent adds an entry when it publishes a lab.
- `scripts/learn.mjs` runs in the pipeline before `scripts/build.mjs`. It reads the list from GitHub Pages
  (then raw GitHub), checks every value (https links to `gdatcu.github.io/career-radar-lab/` or
  `github.com/gdatcu/` only, lengths, dates, no angle brackets), HTML-escapes it and writes plain HTML into
  the `<!-- learn:page -->` / `<!-- learn:home -->` blocks. The browser never fetches anything from another
  site, so the security policy stays `'self'`. A lab that fails a check is left out with a warning.
- If the list can't be read on a push, the committed snapshot `data/labs.json` is used (warning in the run).
  Refresh the snapshot now and then by copying `labs.json` from the other repo.
- `deploy.yml` also runs every morning (`schedule`). Its first job compares the list's hash with the live
  `/learn/labs.json`; only when they differ does it test and deploy, so a new lab is live within a day. A
  scheduled run never falls back to the snapshot (`LABS_STRICT=1`).
- The screenshot and layout tests build from the fixed `tests/fixtures/labs.json` (longest allowed texts),
  so a new lab never changes the approved screenshots. The test job and the deploy use the same real list
  (passed on as an artifact). Unit tests: `node --test tests/learn.test.mjs`.

## Layout and visual tests

A second job, **Screenshots, layout sweep and other browsers**, runs on every push next to the
main test job. Deploys wait for both.

| Test | What it catches |
|---|---|
| `tests/visual.spec.mjs` | Screenshot comparison: both pages at 320, 360, 390, 768, 1024, 1280 and 1440 px, plus the open phone menu, against the approved images in `tests/__screenshots__/visual/`. Any visible change fails the build. |
| `tests/layout.spec.mjs` | Generic layout rules (`tests/layout-checks.mjs`) at every width from 320 to 1440 px: no sideways scrolling, nothing off-screen, no text spilling out of its box, no overlapping text, tap targets of at least 24×24 px (or well spaced), no text under 12 px. Also with the menu open, with the pipeline results missing or very long, with all text ~40% longer (pseudo-localization), at 200%/400% zoom (WCAG 1.4.10) and with user text spacing (WCAG 1.4.12). Runs in Chromium, Firefox and WebKit. |
| `site.spec.mjs` in Firefox and iPhone WebKit | The full functional suite in the other two browser engines. |

The job runs on a pinned runner image (`ubuntu-24.04`) with a pinned Playwright version
(`1.66.1`), so screenshots render the same on every run.

### Changing the design on purpose

Put `[update-snapshots]` in the commit message. The pipeline then accepts the new look, saves
the new reference images and commits them back to the branch (`test: reference screenshots for
… [skip ci]`). Check the changed images in that commit before merging.

### Styles are mobile-first

`styles.css` starts with the phone layout. Larger screens only add rules inside
`@media (min-width: 481px | 721px | 1041px)` (and `1240px` for the header navigation only). Never use `max-width` queries for layout: a
desktop rule written later in the file must not be able to override the phone layout.

Run locally: `npm run test:browsers` and `npm run test:visual` (reference images are made on
Linux in CI, so local screenshot runs on Windows or macOS will differ slightly).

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
npx playwright install chromium firefox webkit
npm test                     # starts tests/serve.mjs on 127.0.0.1:8080 automatically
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
