import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';
import { supabaseConfig } from './env';

// Only the anon key ships to the browser; RLS does the rest (spec 3).
//
// The placeholders are what keeps a missing variable from throwing here.
// createClient() rejects a falsy url or key, and a throw at module scope
// happens before React mounts, so it is a blank page rather than an error
// anyone can read (see lib/env.ts). With them the app boots far enough for
// DatabaseGate to name what is missing; no request is ever made against them,
// because the gate renders in place of the app.
const PLACEHOLDER_URL = 'https://missing-config.invalid';
const PLACEHOLDER_KEY = 'missing-config';

export const supabase = createClient<Database>(
  supabaseConfig.url || PLACEHOLDER_URL,
  supabaseConfig.anonKey || PLACEHOLDER_KEY,
);
