// The Supabase URL and anon key are baked into the bundle at build time: Vite
// replaces `import.meta.env.*` with literals, so a variable that was unset
// during the build becomes `undefined` in the shipped code. Passing that to
// createClient() throws during module evaluation — before main.tsx reaches
// initReporting() and before React mounts — so the ErrorBoundary cannot catch
// it and the window handler is not installed yet. The result is a blank page
// with nothing reported anywhere. Reading the config through here instead
// turns that into a screen that names the missing variable.

export interface SupabaseConfig {
  url: string;
  anonKey: string;
  /** The variables that are absent or blank, named as they are set on Netlify. */
  missing: string[];
}

/** Takes the env bag and returns what the client needs, plus what is missing. */
export function readConfig(env: Record<string, unknown>): SupabaseConfig {
  const read = (name: string): string => {
    const value = env[name];
    return typeof value === 'string' ? value.trim() : '';
  };
  const url = read('VITE_SUPABASE_URL');
  const anonKey = read('VITE_SUPABASE_ANON_KEY');
  const missing: string[] = [];
  if (!url) missing.push('VITE_SUPABASE_URL');
  if (!anonKey) missing.push('VITE_SUPABASE_ANON_KEY');
  return { url, anonKey, missing };
}

export const supabaseConfig = readConfig(import.meta.env as unknown as Record<string, unknown>);
