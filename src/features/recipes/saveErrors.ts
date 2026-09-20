import { STALE_SAVE } from './detailApi';

const BY_CODE: Record<string, string> = {
  [STALE_SAVE]:
    'Someone else saved this recipe first. Go back and open it again to see their changes.',
  '42501': 'You can’t edit this version. Use “Save as our version” instead.',
  '22023': 'The recipe could not be read. Check the ingredients and try again.',
  P0002: 'This recipe no longer exists.',
};

/** Postgres SQLSTATEs save_recipe_version raises (migration 0006), as sentences. */
export function saveErrorMessage(error: unknown): string {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  if (typeof code === 'string' && BY_CODE[code]) return BY_CODE[code];
  if (typeof message === 'string' && message) return message;
  return 'Could not save the recipe. Try again.';
}
