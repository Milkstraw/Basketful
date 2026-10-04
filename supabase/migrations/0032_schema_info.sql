-- #87: the database says which migrations it has.
--
-- Migrations reach the hosted project by hand, through the dashboard's SQL
-- editor, which keeps no record of what ran. The app cannot tell when it is
-- running against a database that is behind its code. From here on every
-- migration ends by calling record_schema_version() with its own number, and
-- the app compares the highest recorded number with the highest migration
-- file it was built with. Spec: docs/specs/87-schema-version-check.md.
--
-- One number, the highest recorded: a gap in the middle is not visible. That
-- is the cost of one row, and migrations are applied in order.
create table public.schema_info (
  id boolean primary key default true check (id),
  schema_version int not null,
  updated_at timestamptz not null default now()
);
alter table public.schema_info enable row level security;
-- Read by every signed-in user; written by migrations only. No write policy,
-- and no write grant either, so there are two reasons a client cannot.
create policy schema_info_read on public.schema_info for select to authenticated using (true);
revoke all on public.schema_info from public, anon, authenticated;
grant select on public.schema_info to authenticated;

-- The last line of every migration. An upsert that keeps the larger number, so
-- applying one twice, or applying a lower-numbered one late, never lowers it.
create or replace function public.record_schema_version(p_version int)
returns void
language sql
set search_path = ''
as $$
  insert into public.schema_info (id, schema_version)
  values (true, p_version)
  on conflict (id) do update
    set schema_version = greatest(public.schema_info.schema_version, excluded.schema_version),
        updated_at = now();
$$;
revoke execute on function public.record_schema_version(int) from public, anon, authenticated;

-- 0001-0031 predate the recording; they are trusted, so the table starts at 32.
select public.record_schema_version(32);
