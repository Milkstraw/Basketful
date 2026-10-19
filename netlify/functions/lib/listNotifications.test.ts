import { describe, expect, test } from 'vitest';
import {
  eventTitle,
  notificationTitle,
  planListEvents,
  planNotifications,
  type ListEventKind,
  type PendingEvent,
  type PendingItem,
  type PushTarget,
} from './listNotifications';

const NOW = new Date('2026-10-10T12:00:00Z');
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();

const SARAH = 'u-sarah';
const WILL = 'u-will';
const item = (id: string, minutesAgo: number, over: Partial<PendingItem> = {}): PendingItem => ({
  id,
  plan_id: 'p1',
  week_start: '2026-10-04',
  household_id: 'h1',
  store_id: 's-winco',
  store_name: 'Winco',
  added_by: SARAH,
  adder_name: 'Sarah',
  created_at: ago(minutesAgo),
  ...over,
});
const device = (user_id: string, endpoint: string, household_id = 'h1'): PushTarget => ({
  user_id,
  household_id,
  endpoint,
  p256dh: 'k',
  auth: 'a',
});
const subscriptions = [
  device(WILL, 'will-phone'),
  device(WILL, 'will-laptop'),
  device(SARAH, 'sarah-phone'),
];

describe('notificationTitle', () => {
  test('plural and singular', () => {
    expect(notificationTitle('Sarah', 'Winco', 3)).toBe('Sarah has added items to the Winco list!');
    expect(notificationTitle('Sarah', 'Winco', 1)).toBe(
      'Sarah has added an item to the Winco list!',
    );
  });

  test('no name is Someone, no store is the list', () => {
    expect(notificationTitle(null, 'Winco', 2)).toBe('Someone has added items to the Winco list!');
    expect(notificationTitle('Sarah', null, 2)).toBe('Sarah has added items to the list!');
  });
});

describe('planNotifications', () => {
  test('three adds a minute apart, quiet for five minutes: one group to every other device', () => {
    const plan = planNotifications(
      { items: [item('a', 7), item('b', 6), item('c', 5)], subscriptions },
      NOW,
    );
    expect(plan.send).toEqual([
      {
        itemIds: ['a', 'b', 'c'],
        title: 'Sarah has added items to the Winco list!',
        url: '/plan/2026-10-04/shop?store=s-winco',
        subscriptions: [device(WILL, 'will-phone'), device(WILL, 'will-laptop')],
      },
    ]);
    expect(plan.markOnly).toEqual({ expired: [], noRecipients: [] });
  });

  test('one second short of five minutes is not ready', () => {
    const justUnder = new Date(NOW.getTime() - 299_000).toISOString();
    const plan = planNotifications(
      { items: [item('a', 0, { created_at: justUnder })], subscriptions },
      NOW,
    );
    expect(plan.send).toEqual([]);
  });

  test('the newest add decides: 4 minutes old is not ready though the oldest is 20', () => {
    const plan = planNotifications({ items: [item('a', 20), item('b', 4)], subscriptions }, NOW);
    expect(plan.send).toEqual([]);
    expect(plan.markOnly).toEqual({ expired: [], noRecipients: [] });
  });

  test('two stores are two groups', () => {
    const plan = planNotifications(
      {
        items: [item('a', 15), item('b', 15, { store_id: 's-costco', store_name: 'Costco' })],
        subscriptions,
      },
      NOW,
    );
    expect(plan.send.map((g) => g.title)).toEqual([
      'Sarah has added an item to the Winco list!',
      'Sarah has added an item to the Costco list!',
    ]);
  });

  test('two adders are two groups, and nobody is told about their own', () => {
    const plan = planNotifications(
      {
        items: [item('a', 15), item('b', 15, { added_by: WILL, adder_name: 'Will' })],
        subscriptions,
      },
      NOW,
    );
    expect(plan.send.map((g) => [g.title, g.subscriptions.map((s) => s.endpoint)])).toEqual([
      ['Sarah has added an item to the Winco list!', ['will-phone', 'will-laptop']],
      ['Will has added an item to the Winco list!', ['sarah-phone']],
    ]);
  });

  test('no other device in the household: marked without sending', () => {
    const plan = planNotifications(
      {
        items: [item('a', 15)],
        subscriptions: [device(SARAH, 'sarah-phone'), device('x', 'other', 'h2')],
      },
      NOW,
    );
    expect(plan.send).toEqual([]);
    expect(plan.markOnly.noRecipients).toEqual(['a']);
  });

  test('two hours old and unsent: expired', () => {
    const plan = planNotifications({ items: [item('a', 121), item('b', 120)], subscriptions }, NOW);
    expect(plan.send).toEqual([]);
    expect(plan.markOnly.expired).toEqual(['a', 'b']);
  });

  test('a store deleted since: the link has no store and the title says the list', () => {
    const plan = planNotifications(
      { items: [item('a', 15, { store_id: null, store_name: null })], subscriptions },
      NOW,
    );
    expect(plan.send[0]).toMatchObject({
      title: 'Sarah has added an item to the list!',
      url: '/plan/2026-10-04/shop',
    });
  });
});

describe('list events (#130)', () => {
  const event = (
    id: string,
    kind: ListEventKind,
    minutesAgo = 1,
    over: Partial<PendingEvent> = {},
  ): PendingEvent => ({
    id,
    plan_id: 'p1',
    week_start: '2026-10-04',
    household_id: 'h1',
    kind,
    actor: SARAH,
    actor_name: 'Sarah',
    plan_status: 'shopping',
    created_at: ago(minutesAgo),
    ...over,
  });

  test('titles, with Someone when there is no name', () => {
    expect(eventTitle('list_finished', 'Sarah')).toBe('Sarah finished the shopping list!');
    expect(eventTitle('list_made', 'Sarah')).toBe("Sarah made this week's shopping list.");
    expect(eventTitle('list_finished', null)).toBe('Someone finished the shopping list!');
  });

  test('sent straight away to every device but the actor’s, opening that week’s Shop', () => {
    const plan = planListEvents({ events: [event('e1', 'list_finished', 0)], subscriptions }, NOW);
    expect(plan.send).toEqual([
      {
        eventId: 'e1',
        title: 'Sarah finished the shopping list!',
        url: '/plan/2026-10-04/shop',
        subscriptions: [device(WILL, 'will-phone'), device(WILL, 'will-laptop')],
      },
    ]);
    expect(plan.markOnly).toEqual({ expired: [], noRecipients: [] });
  });

  test('a finished list is still sent when the week was finished after it', () => {
    const plan = planListEvents(
      { events: [event('e1', 'list_finished', 1, { plan_status: 'done' })], subscriptions },
      NOW,
    );
    expect(plan.send.map((g) => g.eventId)).toEqual(['e1']);
  });

  test('a list made on a finished week is marked without sending', () => {
    const plan = planListEvents(
      { events: [event('e1', 'list_made', 1, { plan_status: 'done' })], subscriptions },
      NOW,
    );
    expect(plan.send).toEqual([]);
    expect(plan.markOnly.expired).toEqual(['e1']);
  });

  test('two hours old: expired; nobody else subscribed: marked without sending', () => {
    const plan = planListEvents(
      {
        events: [event('old', 'list_made', 120), event('lonely', 'list_finished')],
        subscriptions: [device(SARAH, 'sarah-phone')],
      },
      NOW,
    );
    expect(plan.send).toEqual([]);
    expect(plan.markOnly).toEqual({ expired: ['old'], noRecipients: ['lonely'] });
  });
});
