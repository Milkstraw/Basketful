import { describe, expect, it } from 'vitest';
import { atLimit, isFree, planLimitMessage, usageLine, type HouseholdPlan } from './plan';

const limits = { recipes: 20, imports: 5, stores: 2, members: 2 };
const free = (usage: Partial<HouseholdPlan['usage']> = {}): HouseholdPlan => ({
  plan: 'free',
  limits,
  usage: { recipes: 0, imports: 0, stores: 0, members: 1, ...usage },
});

describe('plan', () => {
  it('is at a limit only on free, and only once it is used up', () => {
    expect(atLimit(free({ stores: 1 }), 'stores')).toBe(false);
    expect(atLimit(free({ stores: 2 }), 'stores')).toBe(true);
    expect(atLimit(free({ stores: 3 }), 'stores')).toBe(true);
    expect(atLimit({ ...free({ stores: 9 }), plan: 'premium' }, 'stores')).toBe(false);
    expect(atLimit(undefined, 'stores')).toBe(false);
  });

  it('treats an unknown plan as not free', () => {
    expect(isFree(null)).toBe(false);
    expect(isFree(free())).toBe(true);
  });

  it('words usage as a count of the limit', () => {
    expect(usageLine(free({ recipes: 14 }), 'recipes', 'recipes')).toBe('14 of 20 recipes');
  });

  it('passes the database message through for a plan limit only', () => {
    expect(planLimitMessage({ code: 'BF402', message: 'The free plan has 2 stores.' })).toBe(
      'The free plan has 2 stores.',
    );
    expect(planLimitMessage({ code: '23505', message: 'duplicate' })).toBeNull();
    expect(planLimitMessage({ code: 'BF402' })).toBeNull();
    expect(planLimitMessage(null)).toBeNull();
  });
});
