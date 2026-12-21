-- #483: the team-scoped visibility matrix, end to end.
--   employee = own team(s) on the calendar, own rows only on the table;
--   manager  = union of their memberships (managed teams are memberships);
--   admin    = everything; a person in two teams sees both; no team = only self.
-- Plus the p_team view guard, my_teams, the table grants and the admin RPCs'
-- refusals and audit entries.
begin;
select plan(28);

select tests.create_user('employee', 'QLD') as a \gset
select tests.create_user('employee', 'QLD') as b \gset
select tests.create_user('employee', 'NSW') as c \gset
select tests.create_user('manager', 'NSW') as mgr \gset
select tests.create_user('admin', 'HK') as adm \gset
select tests.create_user('employee', 'QLD') as loner \gset
select tests.create_user('employee', 'QLD', true, true) as demo \gset

select tests.create_team('alpha') as t1 \gset
select tests.create_team('beta') as t2 \gset
select tests.add_member(:'t1', :'a');
select tests.add_member(:'t1', :'b');
select tests.add_member(:'t1', :'mgr');
select tests.add_member(:'t2', :'c');
select tests.add_member(:'t2', :'mgr', true);

select tests.create_request(:'a', '2026-09-07', '2026-09-08') as ra \gset
select tests.create_request(:'b', '2026-09-09', '2026-09-09') as rb \gset
select tests.create_request(:'c', '2026-09-10', '2026-09-10') as rc \gset
select tests.create_request(:'mgr', '2026-09-11', '2026-09-11') as rm \gset
select tests.create_request(:'loner', '2026-09-12', '2026-09-12') as rl \gset

-- 1-3: an employee sees teammates on the calendar, but never their rows.
select tests.as_authenticated(:'a');
select is(
  (select count(*)::int from public.team_calendar('2026-09-01', '2026-09-30')
   where request_id in (:'ra', :'rb', :'rc', :'rm', :'rl')),
  3,
  'employee calendar: own team only, including the manager who shares it'
);
select is(
  (select count(*)::int from public.leave_requests),
  1,
  'employee table select: own rows only, even for teammates'
);
select is(
  (select count(*)::int from public.team_calendar('2026-09-01', '2026-09-30')
   where request_id = :'rb' and leave_type_name is null),
  1,
  'employee calendar: teammate''s leave type stays hidden'
);

-- 4-6: a manager sees the union of the teams they belong to, manages one of them.
select tests.as_authenticated(:'mgr');
select is(
  (select count(*)::int from public.team_calendar('2026-09-01', '2026-09-30')
   where request_id in (:'ra', :'rb', :'rc', :'rm')),
  4,
  'manager calendar: managed team plus own team'
);
select is(
  (select count(*)::int from public.leave_requests
   where id in (:'ra', :'rb', :'rc', :'rm')),
  4,
  'manager table select: the same union'
);
select is(
  (select count(*)::int from public.team_calendar('2026-09-01', '2026-09-30')
   where request_id = :'rl'),
  0,
  'manager calendar: a person in no team is invisible'
);

-- 7-9: admin sees all; a person with no team sees only themselves.
select tests.as_authenticated(:'adm');
select is(
  (select count(*)::int from public.team_calendar('2026-09-01', '2026-09-30')
   where request_id in (:'ra', :'rb', :'rc', :'rm', :'rl')),
  5,
  'admin calendar: every row'
);
select tests.as_authenticated(:'loner');
select is(
  (select count(*)::int from public.team_calendar('2026-09-01', '2026-09-30')),
  1,
  'no-team calendar: only their own row'
);
select is(
  (select count(*)::int from public.leave_requests),
  1,
  'no-team table select: only their own row'
);

-- 10-12: the p_team view is a filter, not a permission.
select tests.as_authenticated(:'a');
select is(
  (select count(*)::int from public.team_calendar('2026-09-01', '2026-09-30', :'t1')),
  3,
  'p_team: a member sees exactly that team'
);
select throws_ok(
  $$select * from public.team_calendar('2026-09-01', '2026-09-30', '$$ || :'t2' || $$')$$,
  'P0001', 'not_allowed', 'p_team: a non-member is refused'
);
select tests.as_authenticated(:'adm');
select is(
  (select count(*)::int from public.team_calendar('2026-09-01', '2026-09-30', :'t2')),
  2,
  'p_team: an admin may view any team'
);

-- 13-15: my_teams is the switcher's list.
select tests.as_authenticated(:'mgr');
select is(
  (select count(*)::int from public.my_teams()),
  2,
  'my_teams: both memberships'
);
select is(
  (select array_agg(is_manager order by name) from public.my_teams()),
  array[false, true],
  'my_teams: is_manager only on the managed team'
);
select tests.as_authenticated(:'adm');
select is(
  (select count(*)::int from public.my_teams()),
  2,
  'my_teams: an admin gets teams they are not a member of'
);

-- 16-18: the new tables are read-only through the API.
select tests.as_anon();
select throws_ok(
  'select count(*) from public.teams',
  '42501', null, 'anon cannot read teams'
);
select tests.as_authenticated(:'a');
select throws_ok(
  $$insert into public.teams (name) values ('smuggled')$$,
  '42501', null, 'authenticated cannot insert teams'
);
select throws_ok(
  $$update public.team_members set is_manager = true where user_id = '$$ || :'a' || $$'$$,
  '42501', null, 'authenticated cannot update team_members'
);

-- 19-24: the admin RPCs refuse non-admins, guard demos, and write audit entries.
select throws_ok(
  $$select public.admin_create_team('nope')$$,
  'P0001', 'not_allowed', 'admin_create_team refuses a non-admin'
);
select tests.as_authenticated(:'adm');
select lives_ok(
  $$select public.admin_create_team('gamma')$$,
  'admin_create_team succeeds for an admin'
);
select ok(
  exists (select 1 from tests.audit_entries('team_created') where after->>'name' = 'gamma'),
  'team_created is audited'
);
select throws_ok(
  format($$select public.admin_set_team_member(%L, %L, true)$$, :'t1', :'demo'),
  'P0001', 'demo_cannot_manage', 'a demo user cannot manage a team'
);
select lives_ok(
  format($$select public.admin_remove_team_member(%L, %L)$$, :'t1', :'b'),
  'admin_remove_team_member succeeds'
);
select ok(
  exists (
    select 1 from tests.audit_entries('team_member_removed')
    where context->>'team_id' = :'t1' and subject_id = :'b'::uuid
  ),
  'team_member_removed is audited with the member as subject'
);
select tests.reset_role();
select tests.create_team('doomed') as t3 \gset
select tests.add_member(:'t3', :'c');
select tests.as_authenticated(:'adm');
select lives_ok(
  format($$select public.admin_delete_team(%L)$$, :'t3'),
  'admin_delete_team succeeds'
);
select ok(
  exists (select 1 from tests.audit_entries('team_deleted') where entity_id = :'t3')
  and not exists (
    select 1 from tests.audit_entries('team_member_removed') where context->>'team_id' = :'t3'
  ),
  'a deleted team is one audit entry, not one per cascaded member'
);

-- 27: a demo team is a fixture, not history. The loader writes as the service role,
-- so without the trigger's is_demo guard these rows would sit in the real trail
-- unflagged. Membership rows still audit: their subject carries the demo flag.
select tests.reset_role();
insert into public.teams (name, is_demo) values ('demo fixture', true) returning id as tdemo \gset
select tests.add_member(:'tdemo', :'demo');
delete from public.teams where id = :'tdemo';
select ok(
  not exists (select 1 from tests.audit_entries('team_created') where entity_id = :'tdemo')
  and not exists (select 1 from tests.audit_entries('team_deleted') where entity_id = :'tdemo'),
  'a demo team''s lifecycle writes no team-level audit entries'
);

-- 28: deleting a user cascades their memberships while the team survives. The
-- profile is already gone when the trigger fires, so audit_write would fall back
-- to the actor's flag -- a demo reset would leak unflagged entries. R3: skip.
delete from public.profiles where id = :'a';
select ok(
  not exists (
    select 1 from tests.audit_entries('team_member_removed')
    where subject_id = :'a'::uuid and context->>'team_id' = :'t1'
  ),
  'a user delete''s membership cascade writes no audit entry'
);

select * from finish();
rollback;