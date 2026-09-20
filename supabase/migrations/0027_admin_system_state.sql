-- P7-06: the read-only panel that answers "is anything wrong" (spec 14 item 4).
--
-- A paused Supabase project and a broken keep-alive look identical from the
-- outside, and the keep-alive's last run was readable only from the Netlify
-- function log, which SQL cannot read. One row fixes that.
create table public.system_heartbeat (
  name text primary key,
  last_run_at timestamptz not null,
  detail jsonb not null default '{}'::jsonb
);
alter table public.system_heartbeat enable row level security;
-- No client policy at all. netlify/functions/keepalive.mts writes it with the
-- service-role key, which bypasses RLS; admin_system_state reads it as a
-- definer function. Nobody in a browser touches this table.

-- One call for the whole panel, not five queries.
--
-- Counts only, never rows: this is the one function in P7 that reads across
-- every household without an action to justify it, so a count of recipes is
-- fine and a list of them is not. It is a read, so it writes no audit row
-- (P7-01's decision).
--
-- imports_this_week counts successful imports - a recipe that arrived with a
-- source_url. Failures are deliberately not tracked: nothing durable records
-- one today, and the spec moved that to a later task rather than paying for a
-- new table written on every failed import.
create or replace function public.admin_system_state()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'households', (select count(*) from public.households),
    'members', (select count(*) from public.household_members),
    'recipes', (select count(*) from public.recipes),
    'imports_this_week', (
      select count(*) from public.recipes r
      where r.source_url is not null
        and coalesce(r.imported_at, r.created_at) >= now() - interval '7 days'
    ),
    -- null when it has never run, so the panel can say so rather than render
    -- an empty timestamp.
    'keepalive_last_run', (
      select h.last_run_at from public.system_heartbeat h where h.name = 'keepalive'
    )
  );
end;
$$;
revoke execute on function public.admin_system_state() from public, anon;
grant execute on function public.admin_system_state() to authenticated;
