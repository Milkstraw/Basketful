// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { hasImportsLeft } from '../functions/lib/plan';

const row = (plan: string, used: number) => ({
  plan,
  limits: { imports: 5 },
  usage: { imports: used },
});

describe('hasImportsLeft', () => {
  test('a free household has imports left until it has used the limit', () => {
    expect(hasImportsLeft(row('free', 4))).toBe(true);
    expect(hasImportsLeft(row('free', 5))).toBe(false);
  });
  test('premium has no import limit', () => {
    expect(hasImportsLeft(row('premium', 50))).toBe(true);
  });
});
