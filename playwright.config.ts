import { defineConfig, devices } from '@playwright/test';

// Runs against BASE_URL, or the dev server on the local Supabase stack
// (`npx supabase start` first), which has the test sign-in.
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
    : { command: 'npm run dev:local', url: baseURL, reuseExistingServer: true },
});
