import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';

// Only the anon key ships to the browser; RLS does the rest (spec 3).
export const supabase = createClient<Database>(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
);
