-- Access matrix D3 (ADR 0004), rescoped by #483: a demo employee calling
-- team_calendar sees their own demo team's rows, with leave_type_name null for
-- other people, and never a real colleague outside that team.
begin;
select plan(4);

select tests.create_user('employee', 'QLD', true, true) as demo \gset
select tests.create_user('employee', 'HK', true, true) as demo2 \gset
select tests.create_user('employee', 'NSW') as real \gset

select tests.create_team('d3 demo') as demo_team \gset
select tests.add_member(:'demo_team', :'demo');
select tests.add_member(:'demo_team', :'demo2');
select tests.create_team('d3 real') as real_team \gset
select tests.add_member(:'real_team', :'real');

select tests.create_request(:'demo', '2026-09-07', '2026-09-08') as r_demo \gset
select tests.create_request(:'demo2', '2026-09-09', '2026-09-09') as r_demo2 \gset
select tests.create_request(:'real', '2026-09-10', '2026-09-10') as r_real \gset

select tests.as_authenticated(:'demo');
select is(
  (select count(*)::int from public.team_calendar('2026-09-01', '2026-09-30')
   where request_id in (:'r_demo', :'r_demo2')),
  2,
  'a demo employee gets their own and their demo teammate''s rows'
);
select is(
  (select count(*)::int from public.team_calendar('2026-09-01', '2026-09-30')
   where request_id = :'r_real'),
  0,
  'a demo employee does not see a real colleague outside their team'
);
select is(
  (select count(*)::int from public.team_calendar('2026-09-01', '2026-09-30')
   where request_id = :'r_demo2' and leave_type_name is null),
  1,
  'leave_type_name is null for the teammate''s leave'
);
select isnt(
  (select leave_type_name from public.team_calendar('2026-09-01', '2026-09-30')
   where request_id = :'r_demo'),
  null,
  'leave_type_name is filled for the demo employee''s own leave'
);

select * from finish();
rollback;
