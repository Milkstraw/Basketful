/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
  /** Netlify commit SHA at build time, 'dev' locally. Set in vite.config.ts. */
  readonly VITE_APP_RELEASE: string;
}
