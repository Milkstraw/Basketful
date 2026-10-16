# #130 — Notify when the list is finished, and when this week's list is made

|                |                                                                                      |
| -------------- | ------------------------------------------------------------------------------------ |
| **Issue**      | [#130](https://github.com/Milkstraw/Grocery-List/issues/130)                         |
| **Spec**       | This file. Builds on `71-list-push-notifications.md`.                                |
| **Migration**  | `0039` — claimed in `supabase/migrations/CLAIMS.md`                                  |
| **Depends on** | #71 (push, `push_subscriptions`, the notifier), #129 (5-minute quiet window)         |
| **Blocks**     | nothing                                                                              |
| **Status**     | Done                                                                                 |

## Context

#71 sends a push when someone quick-adds to a store's list. The household
wants two more moments announced to the other person: the shopping is done,
and this week's list exists. The owner approved the issue's proposed answers
(comment on #130, 2026-10-15).

- **Today, nothing records who checked an item or who made the list.**
  Checking off is a direct client update, `useToggleField`
  (`src/features/plans/shopApi.ts`), `update plan_items set is_checked` (or
  `is_skipped`, same hook). Making the list is the `generate_plan_items` RPC
  (last redefined in `0035_liquid_fl_oz.sql`, `security invoker`, called from
  `src/features/plans/listApi.ts`), which ends
  `update plans set generated_at = now()`. It runs again on every regenerate.
- **The notifier already exists.** `netlify/functions/notify-list-additions.mts`
  runs every 5 minutes, reads `list_pending_list_additions()` (service role
  only, `0037`), lets the pure planner `netlify/functions/lib/listNotifications.ts`
  decide, sends with `web-push`, prunes 404/410 devices, marks what it dealt
  with, and writes one log line.
- **`plans.status`:** finishing the week (`finish_plan`, 0016) sets `done`.
  Checking the last item and then finishing the week a minute later is the
  normal flow, so the "finished" notification cannot be dropped for `done`
  plans the way #71 drops quick-adds on them.
- **Files touched:**
  - `supabase/migrations/0039_list_milestone_notifications.sql` — **new.**
  - `supabase/tests/0039_list_milestone_notifications.test.sql` — **new.**
  - `src/types/database.ts` — regenerated.
  - `netlify/functions/lib/listNotifications.ts` (+ test) — `planListEvents`.
  - `netlify/functions/notify-list-additions.mts` (+ test) — sends and marks events.
  - `src/features/releases/notes.ts`, `package.json` — release line.
- **Files read for reference:** `0037_list_notifications.sql` (guard and RPC
  shape), `0016_finish_plan.sql`, `0035_liquid_fl_oz.sql` (`generate_plan_items`).

## Goal

- When someone checks off (or skips) the last open item on a week's list,
  the other members' devices get "Wil finished the shopping list!", once per
  week's list.
- When someone makes this week's list for the first time, the other members'
  devices get "Wil made this week's shopping list."
- Both arrive on the notifier's next run (within 5 minutes) and open that
  week's Shop.

## Non-goals

- Notifications for checking or unchecking individual items.
- Per-person or per-kind settings: the existing per-device switch covers all kinds.
- Items, counts or totals in the message.
- Changing how quick-add notifications work.

## Acceptance Criteria

- [ ] Given Will checks the last item on this week's list that is neither
      checked nor skipped, when the notifier next runs, then each of
      Schylar's devices gets exactly one "Wil finished the shopping list!",
      and Will's devices get nothing.
- [ ] Given the last open item is skipped instead of checked, then the same
      notification is sent.
- [ ] Given the list was finished, when someone unchecks and re-checks an
      item, then no second notification is sent for that week.
- [ ] Given items are still open on another store's tab, when the last item
      on one tab is checked, then nothing is sent.
- [ ] Given the week is finished (`done`) right after the last item is
      checked, then the "finished" notification is still sent.
- [ ] Given Will generates the list for this week's plan for the first time,
      when the notifier next runs, then Schylar's devices get "Wil made this
      week's shopping list." and Will's get nothing.
- [ ] Given the list is regenerated, then no notification is sent.
- [ ] Given the list is generated for a week that does not contain today,
      then no notification is sent.
- [ ] Given an event more than 2 hours old and unsent, or with no other
      member's device, then it is marked without sending.
- [ ] Given an authenticated or anonymous client, then it can neither read nor
      write `list_events`, and cannot call the notifier's RPC.
- [ ] Tapping either notification opens `/plan/{week_start}/shop`.
- [ ] One log line per run, now also carrying `events` (event notifications
      planned) and `events_expired`, with no names or endpoints.
- [ ] `npm run lint && npm run typecheck && npm test`, `supabase test db` and
      the CI `e2e` job pass.

## Edge Cases

- **null/empty:** an event whose actor has no profile reads "Someone finished
  the shopping list!". A list with no items can never be finished: the
  trigger only fires on an item update.
- **duplicates/idempotency:** `list_events` is unique on `(plan_id, kind)`, so
  a plan is finished or made at most once, whatever happens after. Marking is
  after sending, by event id, same reasoning as #71 (a duplicate beats a lost
  notification).
- **concurrency/race:** two phones ticking the last two items at once would
  each see the other's item still open, and neither would record the event.
  The trigger locks the plan row first, so the second waits for the first and
  sees its tick (checked by hand with two `psql` sessions). A bulk update that
  closes several items fires the trigger per row; the unique key keeps it to
  one, `on conflict do nothing`.
- **Which lists can be "finished":** only a generated list (`generated_at` set)
  on a week that is not `done`. A few rolled-over items ticked before the list
  is made, or a leftover ticked on an old finished week, must not use up the
  one announcement. A household that only quick-adds and never generates the
  list gets no "finished" notification.
- **permissions/visibility:** `list_events` has RLS on and no policies, so
  only the service role and owner-run triggers touch it. The triggers are
  `security definer` and take the actor from `auth.uid()`; with no user (a
  service-role or owner update) they record nothing. The list is never
  "finished" by deleting the last open item, or by undoing a delete; only a
  person ticking or skipping counts.
- **"This week":** judged in UTC at the moment the list is made:
  `week_start <= current_date < week_start + 7`. A household planning on
  Saturday evening in the US for a week starting Sunday may already be past
  midnight UTC, which counts. Planning further ahead never does.
- **"Done" plans:** a "made" event on a plan that is already `done` is marked
  without sending. A "finished" event is sent whatever the status; the 2-hour
  expiry is what keeps it from arriving stale.

## Output / Deliverables

**DB** — `supabase/migrations/0039_list_milestone_notifications.sql`:

- `list_events (id uuid pk, plan_id uuid not null references plans on delete
  cascade, kind text not null check (kind in ('list_finished','list_made')),
  actor uuid references auth.users on delete set null, created_at timestamptz
  not null default now(), notified_at timestamptz, unique (plan_id, kind))`.
  RLS enabled, no policies. Partial index on `created_at where notified_at is null`.
- `record_list_finished()`: `after update of is_checked, is_skipped on
  plan_items for each row when (new.is_checked or new.is_skipped)`, security
  definer. If `auth.uid()` is set, it locks the plan row (`for update`) when
  the plan is generated and not `done`, and, if no item on the plan is open
  (`not is_checked and not is_skipped`), inserts `('list_finished', auth.uid())`
  on conflict do nothing.
- `record_list_made()`: `after update of generated_at on plans for each row
  when (old.generated_at is null and new.generated_at is not null)`, security
  definer. If `auth.uid()` is set and the plan's week contains today (UTC),
  insert `('list_made', auth.uid())` on conflict do nothing.
- `list_pending_list_additions()` replaced with the same signature and grants,
  its `jsonb` gaining `events`: `id, plan_id, week_start, household_id, kind,
  actor, actor_name, plan_status, created_at` for unsent events, and its
  `subscriptions` covering households with pending items **or** events.
- Ends with `select public.record_schema_version(39);`.

**Server**

- `listNotifications.ts`: `eventTitle(kind, name)` and
  `planListEvents(events, subscriptions, now, { expireMs })` returning
  `{ send: EventGroup[], markOnly: { expired, noRecipients } }`, where an
  `EventGroup` is `{ eventId, title, url, subscriptions }`. No quiet window.
  A `list_made` event on a `done` plan goes to `expired`.
- `notify-list-additions.mts`: sends event groups alongside item groups (same
  `sendGroup`, same pruning), marks delivered, expired and recipient-less
  events with `PATCH list_events?id=in.(…)`.

**Release:** a `new` line, minor bump.

**Test checklist**

- [ ] `listNotifications.test.ts`: both titles, "Someone" fallback; actor's
      devices excluded; no recipients → mark; over 2 h → expired; `list_made`
      on a `done` plan → expired; `list_finished` on a `done` plan → sent;
      URL has no store.
- [ ] `notify-list-additions.test.ts`: an event is sent once per device and
      patched on `list_events`; events and items in one run; the log line
      keys.
- [ ] `0039_…test.sql`: last check records `list_finished` with the actor;
      skip counts; open items on another store → nothing; uncheck and
      re-check → still one row; a list never generated, or a `done` week →
      nothing; service-role update → nothing; first
      generation this week → `list_made`; regenerate → nothing; another week
      → nothing; clients cannot read or insert `list_events`; the RPC returns
      events with the actor's name and the households' devices.

**Rollback notes**

- Dropping the triggers stops new events; the notifier then simply finds none.
- The table is inert without the notifier. Dropping it is a new migration.

## Implementation notes

- Keep one RPC and one function run: events ride on
  `list_pending_list_additions()`, so the notifier still makes one read per run.
- The 0037 guard trigger on `plan_items` is unaffected: this migration adds an
  `after` trigger and never writes `plan_items`.
- `generate_plan_items` is not touched; the trigger watches `generated_at`.

## Open questions

Answered by the owner on #130 (2026-10-15), the issue's proposed defaults:

- ~~Last item~~: the whole week's list, across all stores.
- ~~Skipped~~: counts as done.
- ~~Wording~~: "Wil finished the shopping list!", "Wil made this week's shopping list."
- ~~Which generation~~: the first for the week, and only for the current week.
- ~~The actor's own devices~~: never notified.
- **Assumption — `done` plans.** The issue drafted "a `done` plan's events
  are never sent". For "finished" that would drop the celebration in the
  normal flow (tick the last item, then finish the week), so only "made" is
  dropped for `done` plans.
- **Assumption — "this week" in UTC**, as in Edge Cases. The household's own
  week-start setting is not consulted; `plans.week_start` already reflects it.
