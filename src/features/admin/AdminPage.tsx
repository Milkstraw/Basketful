// P7-05: the one screen that calls P7's admin RPCs (spec 14, "Where it
// lives", and spec 12 for the tokens).
//
// Not a fifth nav tab: the nav is four tabs by spec 12 and this is not a daily
// screen. It is a pushed page, reached from a Settings row that only an admin
// sees. That row and the gate below are cosmetic - every action is an RPC that
// raises 42501 for a non-admin, so the screen would be safe without them. What
// they buy is that a non-admin fires no admin query.
import { useState } from 'react';
import { Navigate } from 'react-router';
import { AlertTriangle, Check, Inbox, ScrollText, Trash2, UserPlus, X } from 'lucide-react';
import { TopBar } from '@/app/AppShell';
import { EmptyState } from '@/components/EmptyState';
import { ErrorCode } from '@/components/ErrorCode';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { FORM_TEXT } from '@/components/formText';
import { useLibrary } from '@/features/recipes/libraryApi';
import type { ErrorCode as Code } from '@/lib/errorCodes';
import {
  adminErrorCode,
  adminErrorMessage,
  useAddMember,
  useAdminMembers,
  useApproveAccount,
  useAuditLog,
  useCopyRecipe,
  useCreateHouseholdFor,
  useCuratedSources,
  useDemoteRecipe,
  usePendingAccounts,
  usePlatformAdmin,
  usePromoteRecipe,
  useRejectAccount,
  useRemoveMember,
  useRevokeAccount,
  useHouseholdPlans,
  useSetPlan,
  useSetRole,
  useSystemState,
  HEARTBEAT_STALE_MS,
  type AuditRow,
  type MemberRow,
} from './adminApi';

const AUDIT_PAGE = 50;

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * A paused project and a broken refresh look identical from the outside, so a
 * heartbeat that has not run in three days is marked rather than just printed.
 */
function heartbeat(lastRun: string | null) {
  if (!lastRun) return <Note>The keep-alive has never run.</Note>;
  const stale = Date.now() - new Date(lastRun).getTime() > HEARTBEAT_STALE_MS;
  if (!stale) return <Note>Keep-alive last ran {when(lastRun)}.</Note>;
  return (
    <p className="flex items-center gap-2 text-row text-danger">
      <AlertTriangle className="size-5 shrink-0" />
      Keep-alive last ran {when(lastRun)} — that is stale.
    </p>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-card bg-surface p-5">
      <h2 className="text-card-title">{title}</h2>
      {children}
    </section>
  );
}

/** One line per area rather than one spinner for the page: each loads alone. */
function Loading({ label }: { label: string }) {
  return (
    <div className="flex flex-col gap-2" aria-label={label}>
      <Skeleton className="h-12 rounded-pill" />
      <Skeleton className="h-12 rounded-pill" />
    </div>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return <p className="text-row text-muted">{children}</p>;
}

const selectClass = `h-12 rounded-pill bg-bg-top px-4 ${FORM_TEXT} text-ink`;

export function AdminPage() {
  const admin = usePlatformAdmin();
  const isAdmin = admin.data === true;

  const [feedback, setFeedback] = useState<
    { tone: 'ok'; text: string } | { tone: 'error'; text: string; code: Code } | null
  >(null);
  const [confirming, setConfirming] = useState<{
    title: string;
    body: string;
    run: () => void;
  } | null>(null);

  const fail = (error: unknown) =>
    setFeedback({ tone: 'error', text: adminErrorMessage(error), code: adminErrorCode(error) });
  const done = (text: string) => setFeedback({ tone: 'ok', text });

  const pending = usePendingAccounts(isAdmin);
  const members = useAdminMembers(isAdmin);
  const curated = useCuratedSources(isAdmin);
  const [auditLimit, setAuditLimit] = useState(AUDIT_PAGE);
  const audit = useAuditLog(isAdmin, auditLimit);
  const state = useSystemState(isAdmin);
  const library = useLibrary();

  const approve = useApproveAccount();
  const revoke = useRevokeAccount();
  const reject = useRejectAccount();
  const addMember = useAddMember();
  const createHousehold = useCreateHouseholdFor();
  const setRole = useSetRole();
  const plans = useHouseholdPlans(isAdmin);
  const setPlan = useSetPlan();
  const removeMember = useRemoveMember();
  const copyRecipe = useCopyRecipe();
  const promote = usePromoteRecipe();
  const demote = useDemoteRecipe();

  const [placing, setPlacing] = useState<Record<string, string>>({});
  const [newNames, setNewNames] = useState<Record<string, string>>({});
  const [recipeQuery, setRecipeQuery] = useState('');
  const [copyTarget, setCopyTarget] = useState('');

  // AuthGate's precedent: nothing until the check resolves, then out.
  if (admin.isPending) return null;
  if (!isAdmin) return <Navigate to="/recipes" replace />;

  const rows = members.data ?? [];
  const households = [
    ...new Map(
      rows
        .filter((r): r is MemberRow & { household_id: string } => !!r.household_id)
        .map((r) => [r.household_id, r.household_name ?? 'Household']),
    ),
  ];
  const unplaced = rows.filter((r) => !r.household_id && r.user_id);
  const emailOf = new Map(rows.filter((r) => r.user_id).map((r) => [r.user_id!, r.email]));
  const nameOf = new Map(households);
  const curatedFrom = new Set(curated.data ?? []);

  const confirm = (title: string, body: string, run: () => void) =>
    setConfirming({ title, body, run });

  const recipes = (library.data ?? [])
    .filter((r) => !r.global)
    .filter((r) => r.title.toLowerCase().includes(recipeQuery.trim().toLowerCase()))
    .slice(0, 20);

  const auditTarget = (row: AuditRow) =>
    [
      row.target_user_id && (emailOf.get(row.target_user_id) ?? row.target_user_id.slice(0, 8)),
      row.target_household_id &&
        (nameOf.get(row.target_household_id) ?? row.target_household_id.slice(0, 8)),
    ]
      .filter(Boolean)
      .join(' · ');

  return (
    <>
      <TopBar back />
      <div className="my-5">
        <p className="text-eyebrow text-muted">Basketful</p>
        <h1 className="text-heading">
          <b className="font-bold">Admin</b>
        </h1>
      </div>

      {feedback && (
        <div
          role="alert"
          className={`mb-5 rounded-card p-4 text-row ${
            feedback.tone === 'error' ? 'bg-danger/10 text-danger' : 'bg-surface text-ink'
          }`}
        >
          {feedback.text}
          {feedback.tone === 'error' && (
            <div>
              <ErrorCode code={feedback.code} />
            </div>
          )}
        </div>
      )}

      <div className="flex flex-col gap-5" data-motion-group>
        <Section title="System state">
          {state.isPending ? (
            <Loading label="Loading system state" />
          ) : state.data ? (
            <>
              <p className="text-row">
                {count(state.data.households, 'household')} · {count(state.data.members, 'member')}{' '}
                · {count(state.data.recipes, 'recipe')} ·{' '}
                {count(state.data.imports_this_week, 'import')} this week
              </p>
              {heartbeat(state.data.keepalive_last_run)}
            </>
          ) : (
            <Note>
              Could not read the system state. <ErrorCode code="E1805" />
            </Note>
          )}
        </Section>

        <Section title="Waiting for approval">
          {pending.isPending ? (
            <Loading label="Loading the queue" />
          ) : pending.data?.length ? (
            pending.data.map((account) => (
              <div key={account.user_id} className="flex flex-col gap-2 rounded-card bg-bg-top p-4">
                <div>
                  <p className="text-row">{account.email}</p>
                  <Note>Signed up {when(account.created_at)}</Note>
                </div>
                <div className="flex gap-2">
                  <Button
                    className="h-12 flex-1"
                    disabled={approve.isPending}
                    onClick={() =>
                      approve.mutate(account.user_id, {
                        onError: fail,
                        onSuccess: () => done(`Approved ${account.email}`),
                      })
                    }
                  >
                    <Check /> Approve
                  </Button>
                  <Button
                    variant="destructive"
                    className="h-12 flex-1"
                    disabled={reject.isPending}
                    onClick={() =>
                      confirm(
                        'Reject this account?',
                        `${account.email} is deleted, not just refused. Their sign-in stops working and the account is gone.`,
                        () =>
                          reject.mutate(account.user_id, {
                            onError: fail,
                            onSuccess: () => done(`Rejected ${account.email}`),
                          }),
                      )
                    }
                  >
                    <X /> Reject
                  </Button>
                </div>
              </div>
            ))
          ) : (
            <Note>Nobody is waiting.</Note>
          )}
        </Section>

        <Section title="Households">
          {members.isPending ? (
            <Loading label="Loading households" />
          ) : households.length === 0 ? (
            <Note>No households yet.</Note>
          ) : (
            households.map(([id, name]) => {
              const people = rows.filter((r) => r.household_id === id && r.user_id);
              return (
                <div key={id} className="flex flex-col gap-2 rounded-card bg-bg-top p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="min-w-[10ch] flex-1 text-row">{name}</p>
                    <select
                      className={selectClass}
                      aria-label={`Plan for ${name}`}
                      value={plans.data?.get(id) ?? ''}
                      disabled={!plans.data || setPlan.isPending}
                      onChange={(e) =>
                        setPlan.mutate(
                          { householdId: id, plan: e.target.value },
                          {
                            onError: fail,
                            onSuccess: () => done(`${name} is now ${e.target.value}`),
                          },
                        )
                      }
                    >
                      {!plans.data && <option value="">plan</option>}
                      <option value="free">free</option>
                      <option value="premium">premium</option>
                    </select>
                  </div>
                  {people.length === 0 && <Note>No members.</Note>}
                  {people.map((person) => (
                    <div key={person.user_id} className="flex flex-wrap items-center gap-2">
                      <span className="min-w-[10ch] flex-1 text-row">{person.email}</span>
                      <select
                        className={selectClass}
                        aria-label={`Role for ${person.email}`}
                        value={person.role ?? 'member'}
                        disabled={setRole.isPending}
                        onChange={(e) =>
                          setRole.mutate(
                            {
                              userId: person.user_id!,
                              householdId: id,
                              role: e.target.value,
                            },
                            { onError: fail, onSuccess: () => done(`Updated ${person.email}`) },
                          )
                        }
                      >
                        <option value="owner">owner</option>
                        <option value="member">member</option>
                      </select>
                      <Button
                        variant="surface"
                        className="h-12"
                        disabled={revoke.isPending}
                        onClick={() =>
                          revoke.mutate(person.user_id!, {
                            onError: fail,
                            onSuccess: () => done(`${person.email} is waiting for approval again`),
                          })
                        }
                      >
                        Revoke
                      </Button>
                      <Button
                        variant="destructive"
                        size="circle"
                        aria-label={`Remove ${person.email}`}
                        className="size-12"
                        disabled={removeMember.isPending}
                        onClick={() =>
                          confirm(
                            'Remove this member?',
                            `${person.email} loses access to ${name}. Nothing in the household is deleted, and they can be added back.`,
                            () =>
                              removeMember.mutate(
                                { userId: person.user_id!, householdId: id },
                                { onError: fail, onSuccess: () => done(`Removed ${person.email}`) },
                              ),
                          )
                        }
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  ))}
                </div>
              );
            })
          )}
        </Section>

        <Section title="Nobody's household yet">
          {members.isPending ? (
            <Loading label="Loading accounts" />
          ) : unplaced.length === 0 ? (
            <Note>Every approved account is in a household.</Note>
          ) : (
            unplaced.map((account) => (
              <div key={account.user_id} className="flex flex-col gap-2 rounded-card bg-bg-top p-4">
                <p className="text-row">{account.email}</p>
                <div className="flex flex-wrap gap-2">
                  <select
                    className={`${selectClass} flex-1`}
                    aria-label={`Household for ${account.email}`}
                    value={placing[account.user_id!] ?? ''}
                    onChange={(e) =>
                      setPlacing((p) => ({ ...p, [account.user_id!]: e.target.value }))
                    }
                  >
                    <option value="">Pick a household</option>
                    {households.map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </select>
                  <Button
                    className="h-12"
                    disabled={!placing[account.user_id!] || addMember.isPending}
                    onClick={() =>
                      addMember.mutate(
                        {
                          userId: account.user_id!,
                          householdId: placing[account.user_id!] ?? '',
                          role: 'member',
                        },
                        {
                          onError: fail,
                          onSuccess: () =>
                            done(
                              `Added ${account.email} to ${nameOf.get(placing[account.user_id!] ?? '') ?? 'the household'}`,
                            ),
                        },
                      )
                    }
                  >
                    <UserPlus /> Add
                  </Button>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Input
                    className="flex-1"
                    aria-label={`New household name for ${account.email}`}
                    placeholder="Home"
                    value={newNames[account.user_id!] ?? ''}
                    onChange={(e) =>
                      setNewNames((n) => ({ ...n, [account.user_id!]: e.target.value }))
                    }
                  />
                  <Button
                    variant="surface"
                    className="h-12"
                    disabled={createHousehold.isPending}
                    onClick={() =>
                      createHousehold.mutate(
                        { userId: account.user_id!, name: newNames[account.user_id!] ?? '' },
                        {
                          onError: fail,
                          onSuccess: () => done(`Made a household for ${account.email}`),
                        },
                      )
                    }
                  >
                    Create a household for this person
                  </Button>
                </div>
              </div>
            ))
          )}
        </Section>

        <Section title="Recipes">
          <Input
            aria-label="Search recipes"
            placeholder="Search recipes"
            value={recipeQuery}
            onChange={(e) => setRecipeQuery(e.target.value)}
          />
          <select
            className={selectClass}
            aria-label="Copy into"
            value={copyTarget}
            onChange={(e) => setCopyTarget(e.target.value)}
          >
            <option value="">Copy into…</option>
            {households.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          {library.isPending ? (
            <Loading label="Loading recipes" />
          ) : recipes.length === 0 ? (
            <Note>No recipes match.</Note>
          ) : (
            recipes.map((recipe) => (
              <div key={recipe.id} className="flex flex-wrap items-center gap-2">
                <span className="min-w-[10ch] flex-1 text-row">{recipe.title}</span>
                <Button
                  variant="surface"
                  className="h-12"
                  disabled={!copyTarget || copyRecipe.isPending}
                  onClick={() =>
                    copyRecipe.mutate(
                      { recipeId: recipe.id, householdId: copyTarget },
                      {
                        onError: fail,
                        onSuccess: () =>
                          done(
                            `Copied ${recipe.title} into ${nameOf.get(copyTarget) ?? 'the household'}`,
                          ),
                      },
                    )
                  }
                >
                  Copy
                </Button>
                {curatedFrom.has(recipe.id) ? (
                  <Button
                    variant="surface"
                    className="h-12"
                    disabled={demote.isPending}
                    onClick={() =>
                      demote.mutate(recipe.id, {
                        onError: fail,
                        onSuccess: () => done(`Removed ${recipe.title} from Basketful`),
                      })
                    }
                  >
                    Demote
                  </Button>
                ) : (
                  <Button
                    variant="surface"
                    className="h-12"
                    disabled={promote.isPending}
                    onClick={() =>
                      promote.mutate(recipe.id, {
                        onError: fail,
                        onSuccess: () => done(`Promoted ${recipe.title} to Basketful`),
                      })
                    }
                  >
                    Promote
                  </Button>
                )}
              </div>
            ))
          )}
        </Section>

        <Section title="What has been done">
          {audit.isPending ? (
            <Loading label="Loading the audit log" />
          ) : audit.data?.length ? (
            <>
              {audit.data.map((row) => (
                <div key={row.id} className="flex flex-col rounded-card bg-bg-top p-4">
                  <p className="text-row">
                    {row.action.replaceAll('_', ' ')}
                    {auditTarget(row) && ` · ${auditTarget(row)}`}
                  </p>
                  <Note>
                    {emailOf.get(row.actor_user_id) ?? row.actor_user_id.slice(0, 8)} ·{' '}
                    {when(row.created_at)}
                  </Note>
                </div>
              ))}
              {audit.data.length === auditLimit && (
                <Button
                  variant="surface"
                  onClick={() => setAuditLimit((n) => n + AUDIT_PAGE)}
                  disabled={audit.isFetching}
                >
                  <ScrollText /> Load more
                </Button>
              )}
            </>
          ) : (
            <EmptyState icon={<Inbox />}>Nothing has been done yet.</EmptyState>
          )}
        </Section>
      </div>

      {confirming && (
        <Dialog open onOpenChange={(open) => !open && setConfirming(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{confirming.title}</DialogTitle>
              <DialogDescription>{confirming.body}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="surface" onClick={() => setConfirming(null)}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={() => {
                  confirming.run();
                  setConfirming(null);
                }}
              >
                Yes, do it
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
