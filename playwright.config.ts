import { defineConfig, devices } from '@playwright/test';

// Runs against BASE_URL (a deploy preview) or a local dev server.
const baseURL = process.env.BASE_URL ?? 'http://localhost:5173';

export default defineConfig({
  testDir: 'e2e',
  use: { baseURL },
  projects: [{ name: 'mobile', use: { ...devices['iPhone 13'] } }],
  webServer: process.env.BASE_URL
    ? undefined
    : { command: 'npm run dev', url: baseURL, reuseExistingServer: true },
});
