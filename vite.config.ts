/// <reference types="vitest/config" />
import { fileURLToPath } from 'node:url';
import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { latestMigrationNumber } from './src/lib/migrations/schemaVersion.ts';

// REL-01: the version users see comes from package.json; the build id is the
// commit. REL-04: dist/version.json carries both, so a running app can tell a
// newer deploy is waiting.
const APP_VERSION: string = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
).version;
const APP_RELEASE = process.env.COMMIT_REF ?? 'dev';

// #87: the newest migration this build was written against. The app compares it
// with the number the database reports, and says so when the database is behind.
const SCHEMA_VERSION = latestMigrationNumber(
  readdirSync(new URL('./supabase/migrations/', import.meta.url)),
);

function versionFile(): Plugin {
  return {
    name: 'basketful-version-file',
    apply: 'build',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ version: APP_VERSION, build: APP_RELEASE }),
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), versionFile()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // Netlify sets COMMIT_REF at build time; the release tag for error reports.
  define: {
    __SCHEMA_VERSION__: JSON.stringify(SCHEMA_VERSION),
    'import.meta.env.VITE_APP_RELEASE': JSON.stringify(APP_RELEASE),
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(APP_VERSION),
  },
  // `scripts/netlify-local.sh` serves the Netlify functions on 9999 in local dev.
  server: { proxy: { '/.netlify/functions': 'http://localhost:9999' } },
  test: {
    environment: 'jsdom',
    // One jsdom per worker instead of one per test file, with each file still
    // in its own VM context: about three times faster than the default pool.
    pool: 'vmThreads',
    globals: true,
    // Pins Date so the suite does not depend on what week it really is.
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'netlify/**/*.test.ts'],
    env: { VITE_SUPABASE_URL: 'http://localhost:54321', VITE_SUPABASE_ANON_KEY: 'test-anon-key' },
  },
});
