-- Local stack only. `supabase db reset` runs this after the migrations;
-- `supabase db push` never does, so none of it reaches the hosted project.
--
-- Anonymous users (the dev-only "Sign in as local test user" button) join the
-- seeded household as members the moment they are created, so every screen
-- can be exercised locally without a Google account.
create or replace function public.dev_join_seed_household()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.is_anonymous then
    insert into public.household_members (household_id, user_id, role)
    values ('11111111-1111-1111-1111-111111111111', new.id, 'member')
    on conflict do nothing;
  end if;
  return new;
end;
$$;

create trigger dev_join_seed_household
  after insert on auth.users
  for each row execute function public.dev_join_seed_household();
