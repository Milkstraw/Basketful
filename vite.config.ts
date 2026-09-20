/// <reference types="vitest/config" />
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // Netlify sets COMMIT_REF at build time; the release tag for error reports.
  define: { 'import.meta.env.VITE_APP_RELEASE': JSON.stringify(process.env.COMMIT_REF ?? 'dev') },
  // `npm run dev:functions` serves the Netlify functions on 9999 in local dev.
  server: { proxy: { '/.netlify/functions': 'http://localhost:9999' } },
  test: {
    environment: 'jsdom',
    globals: true,
    // Pins Date so the suite does not depend on what week it really is.
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'netlify/**/*.test.ts'],
    env: { VITE_SUPABASE_URL: 'http://localhost:54321', VITE_SUPABASE_ANON_KEY: 'test-anon-key' },
  },
});
