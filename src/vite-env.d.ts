/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
  /** Netlify commit SHA at build time, 'dev' locally. Set in vite.config.ts. */
  readonly VITE_APP_RELEASE: string;
  /** package.json `version`, the one users see. Set in vite.config.ts. */
  readonly VITE_APP_VERSION: string;
  /** Sentry DSN. Unset means errors go to the console only (spec 8 phase 0). */
  readonly VITE_SENTRY_DSN?: string;
}

/** The newest migration number in supabase/migrations at build time. Set in vite.config.ts. */
declare const __SCHEMA_VERSION__: number;
