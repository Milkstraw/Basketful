import type { ErrorCode } from '@/lib/errorCodes';
import { STALE_SAVE } from './detailApi';

const BY_CODE: Record<string, string> = {
  [STALE_SAVE]:
    'Someone else saved this recipe first. Go back and open it again to see their changes.',
  '42501': 'You can’t edit this version. Use “Save as our version” instead.',
  '22023': 'The recipe could not be read. Check the ingredients and try again.',
  P0002: 'This recipe no longer exists.',
};

/** #115: the code each of those failures shows; anything else is E1205. */
const CODES: Record<string, ErrorCode> = {
  [STALE_SAVE]: 'E1201',
  '42501': 'E1202',
  '22023': 'E1203',
  P0002: 'E1204',
};

export function saveErrorCode(error: unknown): ErrorCode {
  const { code } = (error ?? {}) as { code?: unknown };
  return typeof code === 'string' && Object.hasOwn(CODES, code) ? CODES[code]! : 'E1205';
}

/** Postgres SQLSTATEs save_recipe_version raises (migration 0006), as sentences. */
export function saveErrorMessage(error: unknown): string {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  if (typeof code === 'string' && BY_CODE[code]) return BY_CODE[code];
  if (typeof message === 'string' && message) return message;
  return 'Could not save the recipe. Try again.';
}
