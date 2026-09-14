-- P0-10: the two owners, added after each signed in once with Google (spec 5).
-- Selecting from auth.users keeps this a no-op on a local database where
-- these accounts do not exist, instead of failing the foreign key.
insert into public.household_members (household_id, user_id, role)
select '11111111-1111-1111-1111-111111111111', u.id, m.role
from (values
  ('6f399218-bba5-49b2-a8b0-328fbbaba1e4'::uuid, 'owner'),
  ('d610c41f-d57d-494f-bdde-f6a760986e5b'::uuid, 'member')
) as m (user_id, role)
join auth.users u on u.id = m.user_id
on conflict (household_id, user_id) do nothing;
