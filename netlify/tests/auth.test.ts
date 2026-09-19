// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { apiKeyRole, authenticateRequest } from '../functions/lib/auth';

/** A legacy Supabase API key: three dot-separated base64url parts, claims in the middle. */
const legacyKey = (claims: Record<string, unknown>) =>
  ['header', Buffer.from(JSON.stringify(claims)).toString('base64url'), 'signature'].join('.');

describe('apiKeyRole', () => {
  test('reads the role out of a legacy key', () => {
    expect(apiKeyRole(legacyKey({ iss: 'supabase', role: 'service_role' }))).toBe('service_role');
    expect(apiKeyRole(legacyKey({ iss: 'supabase', role: 'anon' }))).toBe('anon');
  });

  test('a new-style secret key has nothing to read', () => {
    expect(apiKeyRole('sb_secret_abc123')).toBeNull();
    expect(apiKeyRole('sb_publishable_abc123')).toBeNull();
  });

  test('nothing readable is null rather than a throw', () => {
    expect(apiKeyRole('')).toBeNull();
    expect(apiKeyRole('not-a-key')).toBeNull();
    expect(apiKeyRole('a.not-base64-json.c')).toBeNull();
    expect(apiKeyRole(legacyKey({ iss: 'supabase' }))).toBeNull();
  });
});

describe('authenticateRequest', () => {
  const req = (authorization?: string) =>
    new Request('https://basketful.netlify.app/.netlify/functions/import-recipe', {
      method: 'POST',
      headers: authorization ? { authorization } : {},
    });

  test('no header and a header without a bearer token are both no_session', async () => {
    const never = async () => {
      throw new Error('should not be called');
    };
    expect(await authenticateRequest(req(), never)).toEqual({ failure: 'no_session' });
    expect(await authenticateRequest(req('Basic abc'), never)).toEqual({ failure: 'no_session' });
  });

  test('passes the bearer token on, whatever the header case', async () => {
    const seen: string[] = [];
    const authenticate = async (jwt: string) => {
      seen.push(jwt);
      return { userId: 'user-1' };
    };
    expect(await authenticateRequest(req('Bearer abc.def.ghi'), authenticate)).toEqual({
      userId: 'user-1',
    });
    expect(await authenticateRequest(req('bearer abc.def.ghi'), authenticate)).toEqual({
      userId: 'user-1',
    });
    expect(seen).toEqual(['abc.def.ghi', 'abc.def.ghi']);
  });

  test('a caller the lookup turns away keeps its own reason', async () => {
    expect(
      await authenticateRequest(req('Bearer x'), async () => ({ failure: 'no_household' })),
    ).toEqual({ failure: 'no_household' });
  });
});
