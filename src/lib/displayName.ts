// #70: the one place the client's display-name rule lives. The profiles table
// check (0036_profiles.sql) refuses the same inputs as a backstop; this one
// says why first. Spec: docs/specs/70-household-display-names.md.

export const MAX_DISPLAY_NAME = 30;

export type DisplayNameResult =
  { ok: true; value: string } | { ok: false; reason: 'empty' | 'too-long' | 'control' };

export function normalizeDisplayName(input: string): DisplayNameResult {
  const value = input.trim();
  if (!value) return { ok: false, reason: 'empty' };
  // Code points, like Postgres char_length, so "Zoë" is three either way.
  if ([...value].length > MAX_DISPLAY_NAME) return { ok: false, reason: 'too-long' };
  // A pasted newline would break #71's notification title.
  if (/\p{Cc}/u.test(value)) return { ok: false, reason: 'control' };
  return { ok: true, value };
}

export const DISPLAY_NAME_ERRORS: Record<'empty' | 'too-long' | 'control', string> = {
  empty: 'Enter a name.',
  'too-long': `Keep it to ${MAX_DISPLAY_NAME} characters or fewer.`,
  control: 'Use one line, with no tabs.',
};
