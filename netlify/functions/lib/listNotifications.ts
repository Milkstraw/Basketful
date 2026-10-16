// #71: which list notifications to send, and when. Pure: the notifier passes
// the RPC's rows and a clock, and gets back what to send and what to mark.
// Spec: docs/specs/71-list-push-notifications.md.

export interface PendingItem {
  id: string;
  plan_id: string;
  week_start: string;
  household_id: string;
  store_id: string | null;
  store_name: string | null;
  added_by: string;
  adder_name: string | null;
  created_at: string;
}

export interface PushTarget {
  user_id: string;
  household_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** What one push needs, whatever announced it. */
export interface Notification {
  title: string;
  url: string;
  subscriptions: PushTarget[];
}

export interface Group extends Notification {
  itemIds: string[];
}

/** Every device in the household but the actor's. */
function recipients(subscriptions: PushTarget[], householdId: string, actor: string | null) {
  return subscriptions.filter((s) => s.household_id === householdId && s.user_id !== actor);
}

export interface Plan {
  send: Group[];
  markOnly: { expired: string[]; noRecipients: string[] };
}

/** The title is the whole message: a person and a store, never item names, so a lock screen shows nothing more. */
export function notificationTitle(
  name: string | null,
  store: string | null,
  count: number,
): string {
  const who = name?.trim() || 'Someone';
  const what = count === 1 ? 'an item' : 'items';
  const where = store ? `the ${store} list` : 'the list';
  return `${who} has added ${what} to ${where}!`;
}

export function planNotifications(
  input: { items: PendingItem[]; subscriptions: PushTarget[] },
  now: Date,
  { quietMs = 300_000, expireMs = 7_200_000 } = {},
): Plan {
  const groups = new Map<string, PendingItem[]>();
  for (const item of input.items) {
    const key = `${item.plan_id}|${item.store_id ?? ''}|${item.added_by}`;
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }

  const plan: Plan = { send: [], markOnly: { expired: [], noRecipients: [] } };
  for (const items of groups.values()) {
    const first = items[0]!;
    const ids = items.map((i) => i.id);
    // The newest add decides: someone still adding keeps the group open.
    const age = now.getTime() - Math.max(...items.map((i) => Date.parse(i.created_at)));
    if (age >= expireMs) {
      plan.markOnly.expired.push(...ids);
      continue;
    }
    if (age < quietMs) continue;
    const subscriptions = recipients(input.subscriptions, first.household_id, first.added_by);
    // Marked anyway, so the group is not reselected forever and cannot arrive
    // stale when somebody subscribes next week.
    if (subscriptions.length === 0) {
      plan.markOnly.noRecipients.push(...ids);
      continue;
    }
    plan.send.push({
      itemIds: ids,
      title: notificationTitle(first.adder_name, first.store_name, items.length),
      url: `/plan/${first.week_start}/shop${first.store_id ? `?store=${first.store_id}` : ''}`,
      subscriptions,
    });
  }
  return plan;
}

// #130: the list finished and the list made. One notification per event, no
// quiet window. Spec: docs/specs/130-list-milestone-notifications.md.

export type ListEventKind = 'list_finished' | 'list_made';

export interface PendingEvent {
  id: string;
  plan_id: string;
  week_start: string;
  household_id: string;
  kind: ListEventKind;
  actor: string | null;
  actor_name: string | null;
  plan_status: 'planning' | 'shopping' | 'done';
  created_at: string;
}

export interface EventGroup extends Notification {
  eventId: string;
}

export interface EventPlan {
  send: EventGroup[];
  markOnly: { expired: string[]; noRecipients: string[] };
}

export function eventTitle(kind: ListEventKind, name: string | null): string {
  const who = name?.trim() || 'Someone';
  return kind === 'list_finished'
    ? `${who} finished the shopping list!`
    : `${who} made this week's shopping list.`;
}

export function planListEvents(
  input: { events: PendingEvent[]; subscriptions: PushTarget[] },
  now: Date,
  { expireMs = 7_200_000 } = {},
): EventPlan {
  const plan: EventPlan = { send: [], markOnly: { expired: [], noRecipients: [] } };
  for (const event of input.events) {
    // A finished list is still worth celebrating when the week was finished a
    // minute later; a list made for a week that is already over is not news.
    const stale =
      now.getTime() - Date.parse(event.created_at) >= expireMs ||
      (event.kind === 'list_made' && event.plan_status === 'done');
    if (stale) {
      plan.markOnly.expired.push(event.id);
      continue;
    }
    const subscriptions = recipients(input.subscriptions, event.household_id, event.actor);
    if (subscriptions.length === 0) {
      plan.markOnly.noRecipients.push(event.id);
      continue;
    }
    plan.send.push({
      eventId: event.id,
      title: eventTitle(event.kind, event.actor_name),
      url: `/plan/${event.week_start}/shop`,
      subscriptions,
    });
  }
  return plan;
}
