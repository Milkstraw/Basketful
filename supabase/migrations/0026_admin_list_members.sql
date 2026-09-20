-- P7-05: the one read the /admin screen's membership area needs.
--
-- P7-03 gave an admin four ways to change a membership, all of them taking a
-- user id and a household id. Nothing lets them find those ids: households'
-- RLS shows the caller their own household and account_approvals is
-- select-own, so an admin who is not a member of a household cannot see it or
-- anyone in it. Without this the screen would be two uuid text boxes.
--
-- The spec for that screen is explicit that a gap like this is filled here
-- rather than by a privileged query written in the client
-- (docs/specs/P7-05-06-admin-screen.md, Non-goals), so this follows the same
-- shape as the rest of P7: security definer, search_path = '', revoked from
-- public and anon, granted to authenticated, is_platform_admin() guard.
--
-- One call answers the whole area: every household with its members, a
-- household with no members as one row with a null user, and every approved
-- account with no household as a row with a null household. The screen splits
-- on which side is null. It is also what turns the audit log's actor and
-- target ids into emails and names, so that needs no second read.
--
-- A read, so no audit row (P7-01's decision).
create or replace function public.admin_list_members()
returns table (
  household_id uuid,
  household_name text,
  user_id uuid,
  email text,
  role text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  return query
    select h.id, h.name, m.user_id, a.email, m.role
    from public.households h
    left join public.household_members m on m.household_id = h.id
    left join public.account_approvals a on a.user_id = m.user_id
    union all
    select null::uuid, null::text, a.user_id, a.email, null::text
    from public.account_approvals a
    where a.approved_at is not null
      and not exists (select 1 from public.household_members m where m.user_id = a.user_id)
    order by 2 nulls last, 4;
end;
$$;
revoke execute on function public.admin_list_members() from public, anon;
grant execute on function public.admin_list_members() to authenticated;
