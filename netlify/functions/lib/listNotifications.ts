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

export interface Group {
  itemIds: string[];
  title: string;
  url: string;
  subscriptions: PushTarget[];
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
    const subscriptions = input.subscriptions.filter(
      (s) => s.household_id === first.household_id && s.user_id !== first.added_by,
    );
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
