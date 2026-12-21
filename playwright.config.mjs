import { defineConfig, devices } from '@playwright/test';

// Local by default (tests/serve.mjs); set BASE_URL=https://georgedatcu.com LIVE=1 to test the live site.
const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:8080';

export default defineConfig({
  testDir: 'tests',
  timeout: 30_000,
  retries: 0, // a flaky check should fail the build, not be retried until it passes
  forbidOnly: !!process.env.CI,
  workers: process.env.CI ? 2 : undefined,
  reporter: [
    ['list'],
    ['json', { outputFile: 'reports/playwright.json' }],
    ['html', { outputFolder: 'reports/playwright-html', open: 'never' }],
  ],
  use: { baseURL: BASE_URL, trace: 'retain-on-failure' },
  // Reference screenshots live in the repo, one folder per project
  snapshotPathTemplate: '{testDir}/__screenshots__/{projectName}/{arg}{ext}',
  expect: { toHaveScreenshot: { maxDiffPixels: 100, threshold: 0.2, animations: 'disabled' } },
  projects: [
    // Functional, SEO, accessibility and keyboard suite (also run against the live site)
    { name: 'desktop', testMatch: /(site|keyboard)\.spec\.mjs/, use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', testMatch: /(site|keyboard)\.spec\.mjs/, use: { ...devices['Pixel 7'] } },
    // The same suite in the other browser engines
    { name: 'firefox', testMatch: /(site|keyboard)\.spec\.mjs/, use: { ...devices['Desktop Firefox'] } },
    { name: 'iphone-webkit', testMatch: /(site|keyboard)\.spec\.mjs/, use: { ...devices['iPhone 13'] } },
    // Generic layout rules at every width and in unusual content states, in all three engines
    { name: 'layout-chromium', testMatch: 'layout.spec.mjs', use: { ...devices['Desktop Chrome'], bypassCSP: true } },
    { name: 'layout-firefox', testMatch: 'layout.spec.mjs', use: { ...devices['Desktop Firefox'], bypassCSP: true } },
    { name: 'layout-webkit', testMatch: 'layout.spec.mjs', use: { ...devices['Desktop Safari'], bypassCSP: true } },
    // Screenshot comparison against the approved reference images
    { name: 'visual', testMatch: 'visual.spec.mjs', use: { ...devices['Desktop Chrome'], deviceScaleFactor: 1, bypassCSP: true } },
  ],
  webServer: process.env.BASE_URL
    ? undefined
    : { command: 'node tests/serve.mjs', url: BASE_URL, reuseExistingServer: true },
});
