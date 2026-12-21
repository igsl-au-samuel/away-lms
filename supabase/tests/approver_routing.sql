-- #486: approver routing, end to end.
--   my_routing / approver_candidates answer what the submit form needs;
--   submit routes to the default, validates a pick, and refuses a missing one
--   while anyone is eligible; the stranded submit is allowed when nobody is.
--   decide honours the routed approver, the team-manager branch and the net;
--   admin_set_approver and admin_approver_gaps are admin-only, and a routing
--   change writes approver_changed.
begin;
select plan(44);

select tests.create_user('employee', 'QLD') as emp \gset
select tests.create_user('employee', 'QLD') as loner \gset
select tests.create_user('manager', 'QLD') as mt1 \gset
select tests.create_user('manager', 'NSW') as mt2 \gset
select tests.create_user('manager', 'QLD') as plain \gset
select tests.create_user('admin', 'HK') as adm \gset
select tests.create_user('admin', 'HK') as adm2 \gset

select tests.create_team('alpha') as t1 \gset
select tests.create_team('beta') as t2 \gset
select tests.add_member(:'t1', :'emp');
select tests.add_member(:'t1', :'mt1', true);
select tests.add_member(:'t2', :'mt2', true);

insert into public.leave_types (name, is_capped, default_allowance)
values ('Routing annual', true, 20) returning id as lt \gset

-- 1-2: a fresh employee is in default mode with no default, so a pick is required.
select tests.as_authenticated(:'emp');
select is(
  (select mode::text from public.my_routing()),
  'default',
  'my_routing: a new profile is in default mode'
);
select is(
  (select pick_required::text from public.my_routing()),
  'true',
  'my_routing: no default means a pick is required'
);

-- 3-5: a reachable default removes the pick.
select tests.reset_role();
update public.profiles set default_approver_id = :'mt1' where id = :'emp';
select tests.as_authenticated(:'emp');
select is(
  (select default_approver_id from public.my_routing()),
  :'mt1'::uuid,
  'my_routing: the default is named'
);
select is(
  (select default_available::text from public.my_routing()),
  'true',
  'my_routing: a reachable default is available'
);
select is(
  (select pick_required::text from public.my_routing()),
  'false',
  'my_routing: a reachable default means no pick'
);

-- 6: show_all always picks, default or not.
select tests.reset_role();
update public.profiles set approver_mode = 'show_all' where id = :'emp';
select tests.as_authenticated(:'emp');
select is(
  (select pick_required::text from public.my_routing()),
  'true',
  'my_routing: show_all picks even with a default set'
);

-- 7-10: the candidate list follows the mode.
select is(
  (select count(*)::int from public.approver_candidates()),
  5,
  'candidates: show_all offers every reachable manager and admin'
);
select tests.reset_role();
update public.profiles set approver_mode = 'choose' where id = :'emp';
select tests.as_authenticated(:'emp');
select is(
  (select count(*)::int from public.approver_candidates()),
  3,
  'candidates: choose narrows to the team manager plus admins'
);
select is(
  (select id from public.approver_candidates() limit 1),
  :'mt1'::uuid,
  'candidates: the team manager sorts first'
);
select is(
  (select bool_and(email is not null) from public.approver_candidates()),
  true,
  'candidates: every row carries an email, so two people sharing a name stay distinguishable'
);

-- 11-13: submit refuses a missing pick while anyone is eligible, and validates picks.
select tests.reset_role();
update public.profiles set approver_mode = 'default', default_approver_id = null where id = :'emp';
select tests.as_authenticated(:'emp');
select throws_ok(
  format('select public.submit_leave_request(%L, %L, %L)', :'lt', '2027-03-01', '2027-03-02'),
  'P0001', 'approver_needed', 'submit: no pick while approvers exist is refused'
);
select throws_ok(
  format('select public.submit_leave_request(%L, %L, %L, null, %L)', :'lt', '2027-03-01', '2027-03-02', :'emp'),
  'P0001', 'invalid_approver', 'submit: picking yourself is refused'
);
select throws_ok(
  format('select public.submit_leave_request(%L, %L, %L, null, %L)', :'lt', '2027-03-01', '2027-03-02', :'loner'),
  'P0001', 'invalid_approver', 'submit: picking an employee is refused'
);

-- 14-15: an explicit pick routes; a default routes without a pick.
select is(
  (select approver_id from public.submit_leave_request(:'lt', '2027-03-01', '2027-03-02', null, :'mt1')),
  :'mt1'::uuid,
  'submit: an explicit pick becomes the routed approver'
);
select tests.reset_role();
update public.profiles set default_approver_id = :'mt1' where id = :'emp';
select tests.as_authenticated(:'emp');
select is(
  (select approver_id from public.submit_leave_request(:'lt', '2027-03-08', '2027-03-09')),
  :'mt1'::uuid,
  'submit: a reachable default routes without a pick'
);

-- 16-18: an admin requester routes to another admin while one is reachable.
select tests.as_authenticated(:'adm');
select throws_ok(
  format('select public.submit_leave_request(%L, %L, %L, null, %L)', :'lt', '2027-03-01', '2027-03-02', :'mt1'),
  'P0001', 'invalid_approver', 'submit: an admin cannot route to a manager while another admin exists'
);
select is(
  (select approver_id from public.submit_leave_request(:'lt', '2027-03-01', '2027-03-02', null, :'adm2')),
  :'adm2'::uuid,
  'submit: an admin routes to another admin'
);
select throws_ok(
  format('select public.submit_leave_request(%L, %L, %L)', :'lt', '2027-03-08', '2027-03-09'),
  'P0001', 'approver_needed', 'submit: an admin with no default still needs a pick'
);

-- 19-23: decide honours routing; the queue matches.
select tests.reset_role();
select id from public.leave_requests where user_id = :'emp' and start_date = '2027-03-01' \gset r1_
select id from public.leave_requests where user_id = :'emp' and start_date = '2027-03-08' \gset r2_
select tests.as_authenticated(:'mt1');
select is(
  (select status::text || '/' || decided_by::text from public.decide_leave_request(:'r1_id', 'approved', null)),
  'approved/' || :'mt1',
  'decide: the routed approver decides'
);
select tests.as_authenticated(:'plain');
select throws_ok(
  format('select public.decide_leave_request(%L, %L, %L)', :'r2_id', 'approved', null),
  'P0001', 'not_allowed', 'decide: an unrelated manager cannot take a routed request'
);
select tests.as_authenticated(:'mt1');
select is(
  (select requester_email from public.approval_queue() where id = :'r2_id'),
  (select email from public.profiles where id = :'emp'),
  'queue: the routed approver sees the request, with the requester''s email'
);
select tests.as_authenticated(:'plain');
select is(
  (select count(*)::int from public.approval_queue() where id = :'r2_id'),
  0,
  'queue: an unrelated manager does not see a routed request'
);
select tests.as_authenticated(:'adm');
select is(
  (select status::text from public.decide_leave_request(:'r2_id', 'approved', null)),
  'approved',
  'decide: an admin may still decide any request'
);

-- 24-25: the routed approver reads the row even outside their teams.
select tests.as_authenticated(:'emp');
select id from public.submit_leave_request(:'lt', '2027-03-15', '2027-03-16', null, :'mt2') \gset r3_
select tests.as_authenticated(:'mt2');
select is(
  (select count(*)::int from public.leave_requests where id = :'r3_id'),
  1,
  'rls: the routed approver reads the request across teams'
);
select tests.as_authenticated(:'plain');
select is(
  (select count(*)::int from public.leave_requests where id = :'r3_id'),
  0,
  'rls: an unrelated manager still cannot read it'
);

-- 26-27: a team manager may decide a teammate's request routed elsewhere; own is own.
select tests.as_authenticated(:'emp');
select id from public.submit_leave_request(:'lt', '2027-03-22', '2027-03-23', null, :'adm2') \gset r4_
select tests.as_authenticated(:'mt1');
select is(
  (select decided_by::text from public.decide_leave_request(:'r4_id', 'approved', null)),
  :'mt1',
  'decide: a team manager decides a teammate''s request routed elsewhere'
);
-- An employee hits the role guard before own_request; the own-request rule is
-- for approvers, so the admin decides their own pending request from test 17.
select tests.reset_role();
select id from public.leave_requests where user_id = :'adm' and start_date = '2027-03-01' \gset own_
select tests.as_authenticated(:'adm');
select throws_ok(
  format('select public.decide_leave_request(%L, %L, %L)', :'own_id', 'approved', null),
  'P0001', 'own_request', 'decide: own request is still refused'
);

-- 28-32: admin_set_approver.
select tests.as_authenticated(:'adm');
select is(
  (select approver_mode::text from public.admin_set_approver(:'loner', 'choose', :'mt1')),
  'choose',
  'admin_set_approver: sets the mode and the default'
);
select is(
  (select count(*)::int from public.audit_log
   where action = 'approver_changed' and subject_id = :'loner'),
  1,
  'admin_set_approver: the change writes approver_changed about the person'
);
select throws_ok(
  format('select public.admin_set_approver(%L, %L, %L)', :'adm', 'default', :'adm'),
  'P0001', 'invalid_approver', 'admin_set_approver: self is refused'
);
select throws_ok(
  format('select public.admin_set_approver(%L, %L, %L)', :'adm', 'default', :'plain'),
  'P0001', 'invalid_approver', 'admin_set_approver: a manager for an admin is refused while another admin exists'
);
select tests.as_authenticated(:'emp');
select throws_ok(
  format('select public.admin_set_approver(%L, %L, %L)', :'loner', 'default', :'mt1'),
  'P0001', 'not_allowed', 'admin_set_approver: employee refused'
);

-- 33: the gap screen names a choose/default person with no default.
select tests.reset_role();
update public.profiles set default_approver_id = null where id = :'loner';
select tests.as_authenticated(:'adm');
select is(
  (select reason from public.admin_approver_gaps() where id = :'loner'),
  'no_default',
  'gaps: a default-mode person with no default is no_default'
);

-- 34-35: anon has no execute grant.
select tests.as_anon();
select throws_ok('select * from public.my_routing()', '42501', null, 'anon: my_routing not executable');
select throws_ok('select * from public.admin_approver_gaps()', '42501', null, 'anon: admin_approver_gaps not executable');

-- 36-39: the default goes on approved leave covering today.
select tests.reset_role();
select tests.create_request(:'mt1', current_date - 1, current_date + 1, 'approved', :'adm') as onleave \gset
select tests.as_authenticated(:'emp');
select is(
  (select default_available::text from public.my_routing()),
  'false',
  'my_routing: a default on leave today is unavailable'
);
select throws_ok(
  format('select public.submit_leave_request(%L, %L, %L, null, %L)', :'lt', '2027-04-05', '2027-04-06', :'mt1'),
  'P0001', 'invalid_approver', 'submit: an approver on leave today cannot be picked'
);
select id from public.submit_leave_request(:'lt', '2027-04-05', '2027-04-06', null, :'mt2') \gset r6_
select tests.reset_role();
update public.leave_requests set approver_id = :'mt1' where id = :'r6_id';
select tests.as_authenticated(:'plain');
select is(
  (select decided_by::text from public.decide_leave_request(:'r6_id', 'approved', null)),
  :'plain',
  'net: an unreachable routed approver falls to any eligible approver'
);
select tests.as_authenticated(:'adm');
select is(
  (select reason from public.admin_approver_gaps() where id = :'emp'),
  'default_unavailable',
  'gaps: a default on leave today is default_unavailable'
);

-- 40: the single admin falls to managers.
select tests.reset_role();
update public.profiles set is_active = false where id = :'adm2';
select tests.as_authenticated(:'adm');
select is(
  (select approver_id from public.submit_leave_request(:'lt', '2027-04-12', '2027-04-13', null, :'plain')),
  :'plain'::uuid,
  'submit: with no other admin reachable, an admin may route to a manager'
);

-- 41-44: nobody eligible: the stranded submit is allowed and the gap screen says so.
select tests.reset_role();
update public.profiles set is_active = false where id in (:'mt1', :'mt2', :'plain');
select tests.as_authenticated(:'adm');
select is(
  (select approver_id is null from public.submit_leave_request(:'lt', '2027-04-19', '2027-04-20')),
  true,
  'submit: with nobody eligible the request strands instead of refusing'
);
select is(
  (select reason from public.admin_approver_gaps() where id = :'adm'),
  'no_approver',
  'gaps: the last admin has no approver'
);
select is(
  (select reason from public.admin_approver_gaps() where id = :'loner'),
  'no_default',
  'gaps: with only admins left, a choose-mode person with no default is still listed'
);
select is(
  (select count(*)::int from public.admin_approver_gaps() where id = :'emp'),
  1,
  'gaps: the employee whose default went inactive is still listed'
);

select * from finish();
rollback;