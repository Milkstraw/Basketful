# #71 — Push notification when someone adds to a store's list

|                |                                                                        |
| -------------- | ---------------------------------------------------------------------- |
| **Issue**      | [#71](https://github.com/Milkstraw/Grocery-List/issues/71) |
| **Spec**       | This file. `PLAN.md` has no section for it; see #70's Open questions.  |
| **Depends on** | [#70](https://github.com/Milkstraw/Grocery-List/issues/70), `70-household-display-names.md` (the name in the message) |
| **Blocks**     | nothing                                                                |
| **Migration**  | `0037` (the spec first claimed `0029`, since taken by #61)             |
| **Status**     | Done                                                                   |

## Context

When one person quick-adds items to a store's list, the other gets a push
notification on their phone: **"Sarah has added items to the Winco list!"**
Tapping it opens that store's tab of the shopping list. The design was settled
with the owner in a grilling session; every decision and its rejected
alternatives are in Open questions.

- **Push works without the app open.** iOS 16.4+ supports Web Push for a PWA
  added to the Home Screen. The browser subscribes with Apple's push service
  and gets back an unguessable endpoint URL; a server POSTs an encrypted,
  VAPID-signed payload to it; iOS wakes the service worker with a `push`
  event, which must show a notification. No tab, no running app. In a Safari
  tab, not installed, none of this is available.
- **Nothing to reinstall.** Push needs no manifest change. The new `sw.js` is
  picked up on the next real launch, and `sw.js` already calls
  `skipWaiting()` on install and `clients.claim()` on activate
  (`public/sw.js:22-39`), so it takes over on that same launch.
- **Who added what is unknowable today.** `plan_items`
  (`0003_plans.sql:43-62`) has no author column. And `is_manual` does **not**
  mean "a person typed this": three paths write fresh rows with
  `is_manual = true` —
  - `0016_finish_plan.sql:52`, rolling unchecked items into next week;
  - `0012_plan_screen.sql:141`, copying last week's manual items;
  - `0018_import_household.sql:293`, a restore (`security definer`, so
    `auth.uid()` still stamps whoever ran it).

  A person typing a name into a list happens in exactly one place:
  `useQuickAddItem` (`src/features/plans/shopApi.ts`), which since #79 calls
  the `quick_add_item` RPC (`0033_quick_add_item.sql`, security invoker). So
  authorship is a new column that **only** that function writes, as
  `auth.uid()`.
- **The deep link already works.** `ShoppingPage.tsx:483-489` reads
  `?store=<id>` and selects that tab. `/plan/{weekStart}/shop?store={storeId}`
  needs no routing change.
- **The live list is already live.** `usePlanItemsRealtime`
  (`shopApi.ts:92`) updates an open shopping screen. A notification only buys
  the case where the app is closed, which for groceries is the case that
  matters.
- **Scheduled functions:** `netlify/functions/keepalive.mts` is the shape to
  copy (env check, 8 s timeouts, one `logEvent` line, `reportError`), and
  `netlify/tests/keepalive.test.ts` is the test shape (`Netlify.env` and
  `fetch` stubbed).
- **Settings and install state:** `InstallSection.tsx` already has
  `isStandalone()` and hides itself once installed. Notifications need the
  inverse. Settings order is in `src/app/pages.tsx:43-54`; after #70 it
  opens with `DisplayNameSection`.
- **Files touched:**
  - `supabase/migrations/0037_list_notifications.sql` — **new.**
  - `supabase/tests/0037_list_notifications.test.sql` — **new.**
  - `src/types/database.ts` — regenerated.
  - `public/sw.js` — `push` and `notificationclick` handlers.
  - `src/lib/push.ts`, `src/lib/push.test.ts` — **new.** Pure helpers.
  - `src/features/notifications/pushApi.ts` — **new.** Subscribe, unsubscribe,
    the launch-time sync hook.
  - `src/features/notifications/NotificationsSection.tsx` (+ test) — **new.**
  - `src/features/notifications/NotificationsCard.tsx` (+ test) — **new.**
  - `src/app/AppShell.tsx` — runs the sync hook once per launch.
  - `src/app/pages.tsx` — `NotificationsSection` second in Settings.
  - `src/features/recipes/LibraryPage.tsx` — hosts the card.
  - `netlify/functions/lib/listNotifications.ts` (+ test) — **new.** Pure.
  - `netlify/functions/notify-list-additions.mts` — **new.**
  - `netlify/tests/notify-list-additions.test.ts` — **new.**
  - `package.json` — `web-push` (part 3).
  - `README.md`, `.env.example` — three environment variables.
  - `PLAN.md` §2 — the `web-push` row in "the one dependency list".
  - `docs/native-ios.md:42` — the amendment in Output.

## Goal

- Quick-adding items to a store's list sends one notification to every other
  household member who has turned notifications on, on every device they
  turned them on for.
- Several adds in a row arrive as one notification, not one per item.
- Nothing but a person's quick-add ever triggers one: no rollover, plan copy,
  list generation or restore.
- Turning it on is one tap, offered once after login and always available in
  Settings, and it never fires the permission prompt unasked.

## Non-goals

- Email. Rejected in favour of push; see Open questions.
- Notifications for anything else: checking items off, editing, deleting,
  moving an item to another store, a new week, a finished plan.
- Suppressing the notification when the recipient has the list open. That
  needs presence tracking; the banner is redundant then, not wrong.
- Per-store or per-person preferences. On or off, per device.
- Badge counts, notification actions, a notification history screen.
- P7-07's owner sign-up notification. It stays deferred and stays email;
  nothing here is shared with it.

## Acceptance Criteria

**Part 1 — authorship**

- [ ] Given a quick-add, when the row is inserted, then `added_by` is the
      caller's user id.
- [ ] Given `finish_plan` rollover, a plan copy, `generate_plan_items`, or
      `import_household`, when they insert rows, then `added_by` is null.
- [ ] Given an authenticated client, when it inserts a row with `added_by`
      set to anyone but itself, or sets `notified_at` on insert, then the
      insert is refused with `42501`.
- [ ] Given an authenticated client, when it updates `added_by` or
      `notified_at` on an existing row, then the update is refused; the
      service role may set `notified_at`.
- [ ] Given an authenticated client, when it calls
      `list_pending_list_additions()`, then it is refused; only the service
      role may call it.

**Part 2 — subscribing**

- [ ] Given an installed app with permission not yet decided, when the person
      taps "Turn on notifications" in Settings, then the browser prompt
      appears, and on allow a `push_subscriptions` row is saved for this
      device.
- [ ] Given permission already granted, when the app launches, then it
      re-subscribes and upserts the row by `endpoint`, refreshing
      `last_seen_at`; a rotated endpoint gets its own row, and the old one
      is pruned the first time it returns 410.
- [ ] Given the Settings toggle turned off, when saved, then this device's
      subscription is unsubscribed and its row deleted; the other devices keep
      theirs.
- [ ] Given `NotificationsSection` on an iOS phone in a Safari tab, then it
      explains that notifications need the Home Screen app and offers no
      button; given permission `denied`, then it explains the recovery and
      warns that removing and re-adding the app signs you out.
- [ ] Given a push arrives, when the service worker handles it, then it shows
      a notification with the payload's title, and tapping it focuses an open
      window and navigates it, or opens one, at the payload's URL.

**Part 3 — sending**

- [ ] Given Sarah quick-adds three items to Winco within a minute, when the
      notifier runs 5 or more minutes after the last one (10 until #129), then each of Will's
      subscribed devices receives exactly one notification titled "Sarah has
      added items to the Winco list!", and the three rows get `notified_at`.
- [ ] Given a single item, then the title reads "Sarah has added an item to
      the Winco list!"
- [ ] Given Sarah is still adding (her newest add in that group is under 5
      minutes old), when the notifier runs, then nothing is sent for that
      group and nothing is marked.
- [ ] Given Sarah adds two more items after the first notification went out,
      then they form a new group and get their own notification.
- [ ] Given Sarah adds to Winco and to Costco in the same window, then Will
      gets two notifications, one per store.
- [ ] Given Sarah and Will both add to Winco in the same window, then Will is
      told about Sarah's and Sarah about Will's. Nobody is told about their
      own adds.
- [ ] Given the plan's status is `done`, then its additions are never sent.
- [ ] Given no other member has a subscription, then the group is marked
      without sending, so it is not reselected forever and cannot arrive
      stale when somebody subscribes next week.
- [ ] Given a device's endpoint returns 404 or 410, then that subscription row
      is deleted and the group still counts as delivered if any other device
      accepted it.
- [ ] Given every send fails with anything else (5xx, timeout), then nothing is
      marked, one `reportError` is emitted, and the next run retries.
- [ ] Given a group whose newest add is more than 2 hours old and still
      unsent, then it is marked without sending (`outcome: 'expired'`).
- [ ] Given any required environment variable is missing, then the run reports
      `outcome: 'misconfigured'` and returns without throwing.
- [ ] Given any run, then there is exactly one `logEvent` line carrying
      `outcome`, `groups`, `sent`, `pruned`, `expired`, `duration_ms`, and no
      endpoint, key or name in it.

**Part 4 — offering it**

- [ ] Given a signed-in person whose permission is undecided, when they reach
      the library, then a card offers notifications with "Turn on" and a
      dismiss button; on an iOS Safari tab it shows the Home Screen steps
      instead of "Turn on".
- [ ] Given the card was dismissed on this device, or permission is granted
      or denied, then the card never shows again on this device.
- [ ] The card never appears on the shopping screen.
- [ ] Verified on both owners' real iPhones from the production deploy: a
      quick-add on one phone reaches the other's lock screen with the app
      closed, and tapping it opens the right store tab.
- [ ] `npm run lint && npm run typecheck && npm test`, `supabase test db` and
      `npm run test:e2e` pass.

## Edge Cases

- **null/empty:** `added_by` null is the state of every existing row and every
  bulk-inserted row, and means "never notify". A missing adder profile (should
  not happen after #70) renders as "Someone". A store deleted after the add
  (`plan_items.store_id` is `on delete set null`) renders as "the list":
  "Sarah has added items to the list!"
- **duplicates/idempotency:** `notified_at`, set **after** a successful send.
  Two overlapping runs (a manual invoke during a scheduled one) can both send
  the same group; mark-after accepts that duplicate rather than risk a
  silently lost notification, same reasoning as P7-07. Say so in a comment.
  Marking is by the item ids the planner put in the group that was sent,
  never by re-selecting.
- **concurrency/race:** an item added between the RPC read and the mark is not
  in the group and is not marked; it simply starts the next group.
- **permissions/visibility:** the RPC is `security definer`, revoked from
  `public`, `anon` and `authenticated`, granted to `service_role` only. It
  returns only what a message needs: item ids, store names, adder names, week
  starts, and subscription keys for members of the households involved. No
  item names, no emails. `push_subscriptions` is own-rows-only, so a member
  cannot read or delete the other's devices.
- **lock screen:** the title names a person and a store and nothing else, so
  a locked phone shows no item names. The payload crosses Apple's servers
  encrypted.
- **multiple devices:** one row per `endpoint`, never per user. A laptop and a
  phone are two rows; the owner of both gets both.
- **denied permission:** effectively permanent on iOS. Recovering means
  removing and re-adding the app, which wipes its storage and signs you out.
  That is why nothing fires the prompt without a tap, and why the denied state
  says so plainly.

## Output / Deliverables

**DB** — `supabase/migrations/0037_list_notifications.sql`:

- `plan_items.added_by uuid references auth.users (id) on delete set null` —
  **no default**, so the three bulk RPCs stay untouched and null.
- `plan_items.notified_at timestamptz`.
- A partial index on `plan_items (created_at) where added_by is not null and
  notified_at is null`: the notifier's only query stays small forever.
- `guard_plan_item_notify_columns()`, a `before insert or update` trigger on
  `plan_items`, **security invoker**. For any role except `service_role`
  (`current_user`): on insert, `added_by` must be null or `auth.uid()` and
  `notified_at` must be null; on update, neither may change. Violations raise
  `42501`. Without it `added_by` is a client-supplied claim anyone in the
  household could forge.
- `push_subscriptions (id uuid pk, user_id uuid not null references
  auth.users on delete cascade, endpoint text not null unique, p256dh text
  not null, auth text not null, created_at, last_seen_at timestamptz not null
  default now())`, RLS enabled, one policy `for all to authenticated using
  (user_id = auth.uid()) with check (user_id = auth.uid())`.
- `list_pending_list_additions()` returning `jsonb`
  `{ items: [...], subscriptions: [...] }`:
  - `items`: `id, plan_id, week_start, household_id, store_id, store_name,
    added_by, adder_name, created_at` for rows with `added_by is not null`,
    `notified_at is null`, and the plan's `status in ('planning','shopping')`.
  - `subscriptions`: `user_id, household_id, endpoint, p256dh, auth` for
    members of the households those items belong to.
  - Read-only; the grouping is not done here (see Implementation notes).
- `quick_add_item(...)` replaced with the same signature, body and grants,
  its insert setting `added_by = auth.uid()`.
- Ends with `select public.record_schema_version(37);`.

Regenerate `database.ts`.

**Client**

- No change to `useQuickAddItem`: the migration replaces `quick_add_item`
  (same signature and grants) so its insert sets `added_by = auth.uid()`. The
  guard trigger still applies, because `plan_items` accepts direct inserts
  under RLS and a forged `added_by` must be refused there.
- `public/sw.js` — two new listeners, below the existing ones. The hard rule
  at the top of the file (never intercept Supabase or functions) is about the
  `fetch` handler and is untouched.

  ```js
  self.addEventListener('push', (event) => {
    const { title, url } = event.data.json();
    event.waitUntil(
      self.registration.showNotification(title, { icon: '/icons/icon-192.png', data: { url } }),
    );
  });

  self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const url = event.notification.data.url;
    event.waitUntil(
      self.clients.matchAll({ type: 'window' }).then((windows) => {
        const open = windows.find((w) => 'focus' in w);
        return open ? open.focus().then((w) => w.navigate(url)) : self.clients.openWindow(url);
      }),
    );
  });
  ```

  Every `push` shows a notification. iOS revokes permission from an app that
  receives pushes without showing them; there is no silent push.
- `src/lib/push.ts`: `urlBase64ToUint8Array(key)` for the VAPID public key,
  and `notificationSupport()` returning `'unsupported' | 'needs-install' |
  'ask' | 'granted' | 'denied'` from plain inputs (has `PushManager`, has
  `Notification`, `Notification.permission`, is iOS, is standalone), so every
  state is unit-testable without a browser. iOS is detected the way
  `InstallSection.tsx` already does: `'standalone' in navigator`.
- `pushApi.ts`: `subscribeThisDevice()` (request permission from the tap,
  `pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })`,
  upsert on `endpoint`), `unsubscribeThisDevice()`, and `usePushSync()`, which
  runs once per launch from `AppShell` and re-subscribes and upserts only when
  permission is already `granted`. Never calls `requestPermission()`.
- `NotificationsSection`: heading "Notifications", the five states of
  `notificationSupport()`, a 48 px switch in the `granted` state. Second in
  `pages.tsx`, after `DisplayNameSection`.
- `NotificationsCard`: top of `LibraryPage`, shown only in the `ask` and
  `needs-install` states and only while
  `localStorage['basketful:notify-card-dismissed']` is unset. Reads and writes
  wrapped in `try`, like the other `basketful:` keys. Dismissal is per device,
  on purpose: so are permission and subscriptions.

**Server**

- `netlify/functions/lib/listNotifications.ts`, pure:
  - `notificationTitle(name: string | null, store: string | null, count: number)`.
  - `planNotifications(input, now, { quietMs: 300_000, expireMs: 7_200_000 })`
    returning `{ send: Group[], markOnly: { expired: string[], noRecipients: string[] } }`,
    where a `Group` is `{ itemIds, title, url, subscriptions }`. Groups by
    `(plan_id, store_id, added_by)`. A group is ready when its **newest**
    `created_at` is at least `quietMs` old, and expired when at least
    `expireMs` old. Recipients are the household's subscriptions minus the
    adder's; a ready group with none goes to `noRecipients`. Both `markOnly`
    lists are marked without sending. URL is
    `/plan/{week_start}/shop?store={store_id}`.
- `netlify/functions/notify-list-additions.mts`, copied from `keepalive.mts`:
  env check → RPC → `planNotifications` → `webpush.sendNotification` per
  subscription with `{ TTL: 3600 }` and a timeout → delete 404/410 endpoints →
  `PATCH plan_items?id=in.(…)` with `notified_at` for delivered, expired and
  recipient-less groups → one `logEvent`.
  `export const config: Config = { schedule: '*/5 * * * *' }`.
- `package.json`: `web-push` in `dependencies`. Commit message reason: it
  signs the VAPID JWT and does the RFC 8291 payload encryption (ECDH, HKDF,
  AES-128-GCM), which this app should not hand-roll; it is imported only by
  the function, so it never reaches the browser bundle. Add the row to
  `PLAN.md` §2's table in the same commit.

**Environment** (owner task, P0-00 style) — generate once with
`npx web-push generate-vapid-keys`:

| Variable                | Scope                     |
| ----------------------- | ------------------------- |
| `VITE_VAPID_PUBLIC_KEY` | Builds and Functions      |
| `VAPID_PRIVATE_KEY`     | Functions, secret         |
| `VAPID_SUBJECT`         | Functions (`mailto:` the owner) |

Add all three to the README table and `.env.example`. If any is missing the
function reports `misconfigured`, and the client hides the Notifications UI
when `VITE_VAPID_PUBLIC_KEY` is empty. Rotating the key pair invalidates every
subscription; both devices re-subscribe on their next launch.

**Docs** — `docs/native-ios.md:42` lists push notifications as a weak reason
to go native because "nothing currently needs them". Amend it to say the
installed PWA has had Web Push since #71, so push is no longer a reason at all.

**Test checklist**

- [ ] `push.test.ts`: `urlBase64ToUint8Array` on a known key;
      `notificationSupport` for every state, including iOS-in-Safari →
      `needs-install` and desktop Chrome not installed → `ask`.
- [ ] `listNotifications.test.ts`, with a fixed `now`: one group of three
      ready; a group whose newest add is just under 5 minutes old not ready even though
      its oldest is 20; two stores → two groups; two adders → two groups and
      neither told about their own; no recipients → mark without sending;
      2 h old → expire; singular and plural titles; null name → "Someone";
      null store → "the list".
- [ ] `notify-list-additions.test.ts`: zero rows logs `groups: 0` and sends
      nothing; one ready group sends once per subscription and patches exactly
      its ids; a 410 deletes that endpoint and still patches when another
      device accepted; all sends failing patches nothing and reports once;
      missing env → `misconfigured`; one log line per run with no endpoint
      in it. `web-push` mocked with `vi.mock`.
- [ ] `0037_list_notifications.test.sql`: `quick_add_item` stamps the
      caller as `added_by`; forged `added_by` refused; own
      `added_by` accepted; `notified_at` on insert refused; updating either
      column refused for `authenticated`; `finish_plan` and the plan copy
      produce null `added_by`; `push_subscriptions` own-rows-only; the RPC
      refused for `authenticated` and `anon`, and returns no `done`-plan items
      and no item names for `service_role`.
- [ ] `NotificationsSection.test.tsx` and `NotificationsCard.test.tsx`: each
      state renders its copy; the card hides after dismissal and in the
      `granted`/`denied` states; neither calls `requestPermission` without a
      click.
- [ ] The device check in part 4's acceptance criteria, recorded as a
      comment on #71 (`docs/TASKS.md` is frozen).

**Rollback notes**

- Disabling the function (remove the schedule, or delete the file) stops all
  notifications; nothing else changes. Subscriptions sit unused.
- The columns and table are inert without the function. Dropping them is a
  new migration.
- Reverting `sw.js` while pushes still arrive would show nothing and cost the
  permission on iOS, so stop the function **before** reverting the worker.

## Implementation notes

- **Why grouping is in TypeScript, not SQL:** the quiet window, expiry and
  recipient rules are the logic most likely to be wrong, and `CLAUDE.md` wants
  that as plain data in and out with Vitest and a fixed clock. The RPC returns
  flat rows; `planNotifications` decides.
- **Latency is 5–10 minutes** after the last add: a 5-minute quiet window
  checked every 5. It started at 10 minutes and was halved in #129, after
  10–15 minutes felt broken in use.
- **`current_user` inside the guard trigger** is the PostgREST role
  (`authenticated` or `service_role`) because the trigger is security
  invoker. Making it security definer would silently turn every caller into
  the owner and let everything through.
- **`import_household`** inserts with an explicit column list that will not
  include the two new columns, so a restore is null and never notifies. Export
  will now carry `added_by` and `notified_at` in its `plan_items`; import
  ignores them. Nothing to change, but check the export test does not
  snapshot the column list.
- **Testing push locally:** `registerServiceWorker` does nothing in dev
  (`src/lib/registerServiceWorker.ts:5`), deliberately. Use
  `npm run build && npm run preview`; desktop Chrome supports push on
  localhost. iOS can only be checked from a deployed site.
- **Netlify scheduled functions** run only on published deploys, time out at
  30 s, and can be invoked by hand with `netlify functions:invoke`.
- One branch for the issue, built in the four parts above in order, each
  its own commit or commits starting `#71:`. Each part leaves the app
  working: authorship alone changes nothing visible, and subscribing works
  before anything sends.

## Open questions

Decided with the owner; recorded so a future reader knows why.

- ~~**Channel.**~~ **Web push only.** Rejected: email, which needs a verified
  domain to reach a second person (Resend sends unverified mail only to the
  account owner's own address), and `basketful.netlify.app` has none. Push
  also lands on the lock screen, which is where it matters in a store.
- ~~**What counts as an add.**~~ **The quick-add path only**, recorded by
  `added_by` rather than inferred from `is_manual`, for the reasons in
  Context. Rejected: any new row, a `source` enum.
- ~~**Which plans.**~~ **`planning` and `shopping`**, not `done`.
- ~~**Batching.**~~ **5-minute quiet window** (10 until #129), 5-minute schedule; a later
  add starts a new group and gets its own notification.
- ~~**Recipients.**~~ **The household minus the adder**, no presence check.
- ~~**When to ask.**~~ **A dismissible card, once, after login**, plus the
  permanent Settings section. Rejected: Settings only (nobody finds it), a
  full-screen step (a wall between someone and their list), asking during
  sign-up (a new user is in Safari, where the API does not exist yet).
- ~~**Message.**~~ **The owner's wording**: "{name} has added items to the
  {store} list!" as the title, no body. Rejected: listing item names (the
  lock-screen trade-off above), a count.
- ~~**Crypto.**~~ **`web-push`**, reason above. Rejected: hand-rolled RFC 8291,
  a hosted push service holding the household's subscriptions.
- ~~**Integration.**~~ Settled in the design session as a long-lived `P9`
  branch, then **superseded by #67**, which moved all work to one branch per
  issue from `main`. The owner then asked for #71 to be built on #70's branch
  and shipped in the same PR (#119), as a batch of two issues.
- **Assumption — 2-hour expiry.** A notification about a list change from
  more than two hours ago is noise; retries stop there. The web-push `TTL` of
  one hour covers the phone-offline half of the same idea.
- **Assumption — card placement.** The library, because `start_url` is
  `/recipes` and it is where a fresh login lands. Not the shopping screen,
  which is opened mid-shop.
- **Assumption — the singular wording** ("has added an item") and the
  "Someone" / "the list" fallbacks, none of which the owner specified.
