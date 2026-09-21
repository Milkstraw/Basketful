import { defineConfig, devices } from '@playwright/test';

// `npm run shots`: regenerates public/screenshots/ from the demo household.
// Its own config so `npm run test:e2e` never runs it (see e2e/shots.spec.ts).
const baseURL = process.env.BASE_URL ?? 'http://localhost:5173';

export default defineConfig({
  testDir: 'e2e',
  testMatch: 'shots.spec.ts',
  use: { baseURL },
  projects: [
    {
      name: 'shots',
      use: {
        ...devices['iPhone 13'],
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
        reducedMotion: 'reduce',
      },
    },
  ],
  webServer: process.env.BASE_URL
    ? undefined
    : { command: 'npm run dev:local', url: baseURL, reuseExistingServer: true },
});
