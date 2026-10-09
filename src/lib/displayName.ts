// #70: the one place the client's display-name rule lives. The profiles table
// check (0036_profiles.sql) refuses the same inputs as a backstop; this one
// says why first. Spec: docs/specs/70-household-display-names.md.

export const MAX_DISPLAY_NAME = 30;

type Reason = 'empty' | 'too-long' | 'control';
export type DisplayNameResult = { ok: true; value: string } | { ok: false; reason: Reason };

export function normalizeDisplayName(input: string): DisplayNameResult {
  const value = input.trim();
  if (!value) return { ok: false, reason: 'empty' };
  // Code points, like Postgres char_length, so "Zoë" is three either way.
  if ([...value].length > MAX_DISPLAY_NAME) return { ok: false, reason: 'too-long' };
  // A pasted newline would break #71's notification title. The line and
  // paragraph separators too: they break a line without being control
  // characters, and the table's [[:cntrl:]] depends on the database locale.
  if (/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value)) return { ok: false, reason: 'control' };
  return { ok: true, value };
}

export const DISPLAY_NAME_ERRORS: Record<Reason, string> = {
  empty: 'Enter a name.',
  'too-long': `Keep it to ${MAX_DISPLAY_NAME} characters or fewer.`,
  control: 'Use one line, with no tabs.',
};
