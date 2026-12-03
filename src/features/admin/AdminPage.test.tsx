import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { AdminPage } from './AdminPage';
import { adminErrorMessage } from './adminApi';

const state = vi.hoisted(() => ({
  isAdmin: true as boolean | undefined,
  pending: [] as { user_id: string; email: string; created_at: string }[],
  members: [] as Record<string, string | null>[],
  audit: [] as Record<string, unknown>[],
  curated: [] as string[],
  library: [] as { id: string; title: string; global: boolean }[],
  /** Every `enabled` any admin read was asked for, in order. */
  enabledBy: [] as boolean[],
  /** The bounded page the audit log asked for. */
  auditLimits: [] as number[],
  calls: {} as Record<string, unknown[]>,
  systemState: null as Record<string, unknown> | null,
  /** How many times the panel asked for its one RPC. */
  stateCalls: 0,
}));

vi.mock('./adminApi', async (importOriginal) => {
  const real = await importOriginal<typeof import('./adminApi')>();
  // Defined in here rather than at the top of the file: vi.mock is hoisted
  // above every top-level const.
  const refuse = { code: '42501', message: 'not permitted' };
  // A mutation the page can drive: mutate(vars, { onError, onSuccess })
  // records the vars and then takes whichever callback the scenario asked for.
  const mutation = (name: string, fails?: typeof refuse) => () => ({
    isPending: false,
    mutate: (vars: unknown, opts?: { onError?: (e: unknown) => void; onSuccess?: () => void }) => {
      (state.calls[name] ??= []).push(vars);
      if (fails) opts?.onError?.(fails);
      else opts?.onSuccess?.();
    },
  });
  const read =
    <T,>(pick: () => T) =>
    (enabled: boolean) => {
      state.enabledBy.push(enabled);
      if (!enabled) return { data: undefined, isPending: true };
      return { data: pick(), isPending: false, isFetching: false };
    };
  return {
    adminErrorMessage: real.adminErrorMessage,
    adminErrorCode: real.adminErrorCode,
    usePlatformAdmin: () => ({
      data: state.isAdmin,
      isPending: state.isAdmin === undefined,
    }),
    HEARTBEAT_STALE_MS: real.HEARTBEAT_STALE_MS,
    useSystemState: (enabled: boolean) => {
      state.enabledBy.push(enabled);
      state.stateCalls += 1;
      if (!enabled) return { data: undefined, isPending: true };
      return { data: state.systemState, isPending: false };
    },
    usePendingAccounts: read(() => state.pending),
    useAdminMembers: read(() => state.members),
    useCuratedSources: read(() => state.curated),
    useAuditLog: (enabled: boolean, limit: number) => {
      state.enabledBy.push(enabled);
      state.auditLimits.push(limit);
      if (!enabled) return { data: undefined, isPending: true };
      return { data: state.audit, isPending: false, isFetching: false };
    },
    useApproveAccount: mutation('approve'),
    useRevokeAccount: mutation('revoke'),
    useRejectAccount: mutation('reject'),
    useAddMember: mutation('addMember'),
    useCreateHouseholdFor: mutation('createHousehold'),
    useSetRole: mutation('setRole'),
    useHouseholdPlans: read(
      () =>
        new Map(state.members.flatMap((m) => (m.household_id ? [[m.household_id, 'free']] : []))),
    ),
    useSetPlan: mutation('setPlan'),
    useRemoveMember: mutation('removeMember'),
    useCopyRecipe: mutation('copyRecipe', refuse),
    usePromoteRecipe: mutation('promote'),
    useDemoteRecipe: mutation('demote'),
  };
});
vi.mock('@/features/recipes/libraryApi', () => ({
  useLibrary: () => ({ data: state.library, isPending: false }),
}));

const show = () =>
  render(
    <MemoryRouter initialEntries={['/admin']}>
      <AdminPage />
    </MemoryRouter>,
  );

beforeEach(() => {
  state.isAdmin = true;
  state.enabledBy = [];
  state.auditLimits = [];
  state.calls = {};
  state.stateCalls = 0;
  state.systemState = {
    households: 3,
    members: 5,
    recipes: 142,
    imports_this_week: 1,
    keepalive_last_run: new Date().toISOString(),
  };
  state.curated = ['r2'];
  state.library = [
    { id: 'r1', title: 'Pancakes', global: false },
    { id: 'r2', title: 'Soup', global: false },
  ];
  // Oldest first is what admin_list_pending returns; the screen must not resort it.
  state.pending = [
    { user_id: 'u1', email: 'older@example.com', created_at: '2026-01-01T00:00:00Z' },
    { user_id: 'u2', email: 'newer@example.com', created_at: '2026-02-01T00:00:00Z' },
  ];
  state.members = [
    {
      household_id: 'h1',
      household_name: 'House A',
      user_id: 'm1',
      email: 'm1@example.com',
      role: 'member',
    },
    { household_id: 'h2', household_name: 'Empty House', user_id: null, email: null, role: null },
    {
      household_id: null,
      household_name: null,
      user_id: 'n1',
      email: 'n1@example.com',
      role: null,
    },
  ];
  state.audit = [
    {
      id: 'a1',
      actor_user_id: 'm1',
      action: 'approve_account',
      target_household_id: null,
      target_user_id: 'n1',
      detail: {},
      created_at: '2026-03-02T00:00:00Z',
    },
    {
      id: 'a2',
      actor_user_id: 'm1',
      action: 'add_member',
      target_household_id: 'h1',
      target_user_id: 'n1',
      detail: {},
      created_at: '2026-03-01T00:00:00Z',
    },
  ];
});
afterEach(() => vi.clearAllMocks());

test('the queue renders pending accounts oldest first', () => {
  show();
  const emails = screen
    .getAllByText(/@example\.com$/)
    .map((el) => el.textContent)
    .filter((t) => t === 'older@example.com' || t === 'newer@example.com');
  expect(emails).toEqual(['older@example.com', 'newer@example.com']);
});

test('Approve calls its mutation once with the account', () => {
  show();
  fireEvent.click(screen.getAllByRole('button', { name: /Approve/ })[0]!);
  expect(state.calls.approve).toEqual(['u1']);
});

test('Revoke calls its mutation', () => {
  show();
  fireEvent.click(screen.getByRole('button', { name: 'Revoke' }));
  expect(state.calls.revoke).toEqual(['m1']);
});

// Reject deletes the account, so a mis-tap must not be enough.
test('Reject asks for confirmation first, then calls its mutation', () => {
  show();
  fireEvent.click(screen.getAllByRole('button', { name: /Reject/ })[0]!);
  expect(state.calls.reject).toBeUndefined();
  expect(screen.getByText('Reject this account?')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Yes, do it' }));
  expect(state.calls.reject).toEqual(['u1']);
});

test('Remove asks for confirmation first, then calls its mutation', () => {
  show();
  fireEvent.click(screen.getByRole('button', { name: 'Remove m1@example.com' }));
  expect(state.calls.removeMember).toBeUndefined();
  fireEvent.click(screen.getByRole('button', { name: 'Yes, do it' }));
  expect(state.calls.removeMember).toEqual([{ userId: 'm1', householdId: 'h1' }]);
});

test('adding a member sends the picked user, household and role', () => {
  show();
  fireEvent.change(screen.getByLabelText('Household for n1@example.com'), {
    target: { value: 'h1' },
  });
  fireEvent.click(screen.getByRole('button', { name: /Add/ }));
  expect(state.calls.addMember).toEqual([{ userId: 'n1', householdId: 'h1', role: 'member' }]);
});

test('#146: the plan picker sends the household and the new plan', () => {
  show();
  const picker = screen.getAllByLabelText(/^Plan for /)[0]!;
  expect((picker as HTMLSelectElement).value).toBe('free');
  fireEvent.change(picker, { target: { value: 'premium' } });
  expect(state.calls.setPlan).toEqual([{ householdId: 'h1', plan: 'premium' }]);
});

test('copying a recipe sends the picked recipe and target', () => {
  show();
  fireEvent.change(screen.getByLabelText('Copy into'), { target: { value: 'h1' } });
  fireEvent.click(screen.getAllByRole('button', { name: 'Copy' })[0]!);
  expect(state.calls.copyRecipe).toEqual([{ recipeId: 'r1', householdId: 'h1' }]);
});

// A recipe already promoted offers the way back, not a second promote.
test('a promoted recipe offers Demote and an unpromoted one offers Promote', () => {
  show();
  expect(screen.getByRole('button', { name: 'Promote' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Demote' }));
  expect(state.calls.demote).toEqual(['r2']);
});

test('a 42501 renders as not permitted, not as a generic retry', () => {
  show();
  fireEvent.change(screen.getByLabelText('Copy into'), { target: { value: 'h1' } });
  fireEvent.click(screen.getAllByRole('button', { name: 'Copy' })[0]!);
  const alert = screen.getByRole('alert');
  expect(alert.textContent).toBe('Not permitted.Error code E1801');
  expect(alert.textContent).not.toMatch(/try again/i);
});

test('a refusal with a reason keeps the reason', () => {
  expect(adminErrorMessage({ code: '42501', message: 'account is not approved' })).toBe(
    'Not permitted — account is not approved.',
  );
  expect(adminErrorMessage({ code: 'BF409', message: 'already in a household' })).toBe(
    'Already in a household.',
  );
});

test('a non-admin is redirected and fires no admin query', () => {
  state.isAdmin = false;
  show();
  expect(screen.queryByText('Waiting for approval')).toBeNull();
  expect(state.enabledBy.every((enabled) => !enabled)).toBe(true);
});

test('nothing renders while the admin check is still resolving', () => {
  state.isAdmin = undefined;
  const { container } = show();
  expect(container.textContent).toBe('');
  expect(state.enabledBy.every((enabled) => !enabled)).toBe(true);
});

test('the audit log renders newest first and asks for a bounded page', () => {
  show();
  expect(state.auditLimits.at(-1)).toBe(50);
  const actions = screen.getAllByText(/^(approve account|add member)/).map((el) => el.textContent);
  expect(actions[0]).toContain('approve account');
  expect(actions[1]).toContain('add member');
  // Ids are shown as the email and household name the members read supplies.
  expect(actions[1]).toContain('House A');
});

test('a household with no members renders without crashing', () => {
  show();
  // Also an <option> in both household pickers, so the card's own line is what matters.
  expect(screen.getAllByText('Empty House').some((el) => el.tagName === 'P')).toBe(true);
  expect(screen.getByText('No members.')).toBeTruthy();
});

test('each area has its own empty state', () => {
  state.pending = [];
  state.audit = [];
  state.members = [];
  show();
  expect(screen.getByText('Nobody is waiting.')).toBeTruthy();
  expect(screen.getByText('No households yet.')).toBeTruthy();
  expect(screen.getByText('Every approved account is in a household.')).toBeTruthy();
  expect(screen.getByText('Nothing has been done yet.')).toBeTruthy();
});

test('the panel renders its counts from one RPC result', () => {
  show();
  expect(
    screen.getByText(/3 households · 5 members · 142 recipes · 1 import this week/),
  ).toBeTruthy();
  // One call, not five queries.
  expect(state.stateCalls).toBe(1);
});

test('a keep-alive that has never run says so rather than showing an empty time', () => {
  state.systemState = { ...state.systemState!, keepalive_last_run: null };
  show();
  expect(screen.getByText('The keep-alive has never run.')).toBeTruthy();
});

// A paused project and a broken refresh look identical from the outside.
test('a keep-alive older than three days is marked stale', () => {
  const fresh = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
  state.systemState = { ...state.systemState!, keepalive_last_run: fresh };
  const { unmount } = show();
  expect(screen.queryByText(/stale/)).toBeNull();
  unmount();

  const old = new Date(Date.now() - 4 * 24 * 60 * 60 * 1000).toISOString();
  state.systemState = { ...state.systemState!, keepalive_last_run: old };
  show();
  expect(screen.getByText(/that is stale/)).toBeTruthy();
});
