import { defineConfig, devices } from '@playwright/test';

// Runs against BASE_URL, or the app on the local Supabase stack (`npx supabase
// start` first), which has the test sign-in. A dev server already running on
// the port (`npm run dev:local`) is reused. Otherwise `npm run e2e:serve`
// builds once, in development mode so the test sign-in is in it, and serves
// the bundle. WebKit stalled loading the dev server's hundreds of separate
// modules, worst with a second phone open (#92): a navigation never reached
// "load", or failed with an internal error.
const baseURL = process.env.BASE_URL ?? 'http://localhost:5173';

export default defineConfig({
  testDir: 'e2e',
  // The capture script has its own config and command (playwright.shots.config.ts).
  testIgnore: 'shots.spec.ts',
  // CI (#92) keeps the HTML report and a trace of each failure, uploaded as an
  // artifact; locally the list is enough.
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL, trace: 'retain-on-failure' },
  projects: [{ name: 'mobile', use: { ...devices['iPhone 13'] } }],
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: 'npm run e2e:serve',
        url: baseURL,
        reuseExistingServer: true,
        // The build comes first.
        timeout: 180_000,
      },
});
