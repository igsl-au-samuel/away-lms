-- #486 (P2): approver routing. P1 (#483) decided who may SEE leave; this file
-- decides who may DECIDE it. Sam's answers 2026-12-21 ("all recommendations",
-- issue #486): mode per person; unavailable = deactivated or on approved leave
-- covering the day; choose list = team managers with admins as last resort;
-- admins' leave decided by another admin (single admin falls to the net);
-- requester-only routing; orphan net = gap screen + submit warning + show-all
-- fallback. Self-decision stays refused; a decision stays final.

-- --------------------------------------------------------------------- 1. columns

create type public.approver_mode as enum ('default', 'choose', 'show_all');

alter table public.profiles
  add column approver_mode public.approver_mode not null default 'default',
  add column default_approver_id uuid references public.profiles (id) on delete set null,
  add constraint profiles_no_self_approver
    check (default_approver_id is null or default_approver_id <> id);

-- The person routed to at submit time, fixed like the day counts. Null means
-- nobody was eligible when the request was submitted (the stranded case the
-- gap screen surfaces and the net in may_decide covers).
alter table public.leave_requests
  add column approver_id uuid references public.profiles (id) on delete set null;

-- --------------------------------------------------------------------- 2. helpers

-- Reachable = active manager/admin who is not on approved leave covering p_day.
-- A default approver demoted to employee since being set stops being reachable,
-- which is what turns their requests over to the fallback.
create function private.approver_reachable(p_user_id uuid, p_day date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = p_user_id
      and p.is_active
      and p.role in ('manager', 'admin')
      and not exists (
        select 1 from public.leave_requests r
        where r.user_id = p_user_id
          and r.status = 'approved'
          and r.start_date <= p_day and r.end_date >= p_day
      )
  );
$$;

-- Everyone who may decide for this requester today: active reachable
-- managers/admins, never the requester. An admin requester gets other admins
-- when any exist, else managers -- the single-admin net, deliberate four-eyes
-- bend at the very top.
create function private.eligible_approver_ids(p_requester uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
  from public.profiles p
  where p.id <> p_requester
    and private.approver_reachable(p.id, current_date)
    and (
      coalesce((select role from public.profiles where id = p_requester), 'employee') <> 'admin'
      or p.role = 'admin'
      or not exists (
        select 1 from public.profiles a
        where a.id <> p_requester and a.role = 'admin'
          and private.approver_reachable(a.id, current_date)
      )
    );
$$;

-- Choose-mode list: the requester's team managers, plus admins as the last
-- resort so a team with no manager never dead-ends.
create function private.choose_approver_ids(p_requester uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
  from public.profiles p
  where p.id <> p_requester
    and private.approver_reachable(p.id, current_date)
    and (
      p.role = 'admin'
      or exists (
        select 1
        from public.team_members tm
        join public.team_members mine on mine.team_id = tm.team_id
        where tm.user_id = p.id and tm.is_manager and mine.user_id = p_requester
      )
    );
$$;

-- The one who-may-decide predicate, shared by decide_leave_request and
-- approval_queue so the queue cannot offer what the RPC refuses.
create function private.may_decide(
  p_caller uuid,
  p_caller_role public.app_role,
  p_requester uuid,
  p_approver uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  -- coalesce: with a null approver the equality is null, and null OR false is
  -- null -- which IF NOT would let through. The queue's WHERE already treats
  -- null as false; this keeps decide and the queue answering the same thing.
  select coalesce(
    p_caller_role in ('manager', 'admin')
    and p_requester <> p_caller
    and (
      -- The routed approver decides, wherever they sit.
      p_approver = p_caller
      -- Admin keeps broad rights, now including other admins (never self:
      -- the requester <> caller guard above already refused that).
      or p_caller_role = 'admin'
      -- A team manager decides their teams' requests (P1 membership flag).
      or exists (
        select 1
        from public.team_members tm
        join public.team_members mine on mine.team_id = tm.team_id
        where tm.user_id = p_requester and mine.user_id = p_caller and mine.is_manager
      )
      -- The net: a stranded request (nobody routed, or the routed person no
      -- longer reachable) is decidable by anyone eligible for the requester.
      or (
        (p_approver is null or not private.approver_reachable(p_approver, current_date))
        and p_caller in (select private.eligible_approver_ids(p_requester))
      )
    ),
    false
  );
$$;

-- --------------------------------------------------------------------- 3. routing reads

-- What the submit form needs: the caller's mode, their default approver, and
-- whether a pick is required (show_all always; default/choose when the default
-- is unset or no longer eligible -- on leave, deactivated, or outranked by the
-- admins-first rule for an admin requester).
create function public.my_routing()
returns table (
  mode public.approver_mode,
  default_approver_id uuid,
  default_name text,
  default_email text,
  default_available boolean,
  pick_required boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  caller uuid := (select auth.uid());
  m public.approver_mode;
  d uuid;
  available boolean;
begin
  if private.current_role() is null then
    raise exception using errcode = 'P0001', message = 'not_allowed',
      detail = 'Only active users can request leave.';
  end if;

  select p.approver_mode, p.default_approver_id into m, d
  from public.profiles p where p.id = caller;

  available := d is not null and d in (select private.eligible_approver_ids(caller));

  return query select
    m, d, p.full_name, p.email, available,
    m = 'show_all' or not available
  from public.profiles p
  where p.id = d;

  -- No default row: still return the mode and the pick requirement.
  if not found then
    return query select m, null::uuid, null::text, null::text, false, true;
  end if;
end;
$$;

-- The picker's list for the caller: choose-mode narrows to team managers +
-- admins; every other mode uses the full eligible list (the show-all fallback
-- included). Team managers sort first, then name.
create function public.approver_candidates()
returns table (
  id uuid,
  full_name text,
  email text,
  role public.app_role,
  is_team_manager boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  caller uuid := (select auth.uid());
  m public.approver_mode;
begin
  if private.current_role() is null then
    raise exception using errcode = 'P0001', message = 'not_allowed',
      detail = 'Only active users can request leave.';
  end if;

  select p.approver_mode into m from public.profiles p where p.id = caller;

  return query
  select
    p.id, p.full_name, p.email, p.role,
    exists (
      select 1
      from public.team_members tm
      join public.team_members mine on mine.team_id = tm.team_id
      where tm.user_id = p.id and tm.is_manager and mine.user_id = caller
    ) as is_team_manager
  from public.profiles p
  where p.id in (
    select c.aid from private.choose_approver_ids(caller) as c(aid) where m = 'choose'
    union all
    select e.aid from private.eligible_approver_ids(caller) as e(aid) where m <> 'choose'
  )
  order by is_team_manager desc, p.full_name, p.id;
end;
$$;

-- --------------------------------------------------------------------- 4. submit routes

-- The four-argument form is dropped, not replaced in place: a default parameter
-- would otherwise leave the old unrouted signature callable beside the new one.
drop function public.submit_leave_request(uuid, date, date, text);

create function public.submit_leave_request(
  p_leave_type_id uuid,
  p_start date,
  p_end date,
  p_note text default null,
  p_approver_id uuid default null
)
returns public.leave_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  user_region text;
  m public.approver_mode;
  d uuid;
  approver uuid;
  errs text[];
  days numeric;
  available numeric;
  result public.leave_requests;
begin
  if private.current_role() is null then
    raise exception using errcode = 'P0001', message = 'not_allowed',
      detail = 'Only active users can request leave.';
  end if;

  -- One submit at a time per user, so a second one sees the first's days.
  select region_code, approver_mode, default_approver_id
    into user_region, m, d
  from public.profiles where id = caller for update;

  errs := private.validate_request(caller, p_leave_type_id, p_start, p_end, p_note);
  if cardinality(errs) > 0 then
    raise exception using errcode = 'P0001', message = errs[1],
      detail = case errs[1]
        when 'invalid_range' then 'The end date is before the start date.'
        when 'spans_years' then 'A request cannot span two leave years.'
        when 'type_inactive' then 'That leave type is not available.'
        when 'no_working_days' then 'Those dates have no working days.'
        when 'overlap' then 'Those dates overlap one of your pending or approved requests.'
        when 'note_too_long' then 'The note is longer than 500 characters.'
      end;
  end if;

  -- Routing: an explicit pick wins (the requester named someone); otherwise
  -- default/choose go to the default approver while they are still eligible
  -- today; show_all always picks.
  if p_approver_id is not null then
    if p_approver_id = caller
       or not private.approver_reachable(p_approver_id, current_date)
       or p_approver_id not in (
         select c.aid from private.choose_approver_ids(caller) as c(aid) where m = 'choose'
         union all
         select e.aid from private.eligible_approver_ids(caller) as e(aid) where m <> 'choose'
       )
    then
      raise exception using errcode = 'P0001', message = 'invalid_approver',
        detail = 'That person cannot approve this request.';
    end if;
    approver := p_approver_id;
  elsif m in ('default', 'choose') and d is not null
     and d in (select private.eligible_approver_ids(caller)) then
    approver := d;
  else
    -- No pick and no usable default: refuse while anyone is eligible (the
    -- form shows the picker); allow the stranded submit when nobody is --
    -- the gap screen owns it.
    if exists (select 1 from private.eligible_approver_ids(caller)) then
      raise exception using errcode = 'P0001', message = 'approver_needed',
        detail = 'Choose who should approve this request.';
    end if;
  end if;

  days := private.count_working_days(user_region, p_start, p_end);
  available := private.available_balance(caller, p_leave_type_id, extract(year from p_start)::smallint);

  begin
    insert into public.leave_requests
      (user_id, leave_type_id, start_date, end_date, region_code, working_days, over_balance_days, note, approver_id)
    values
      (caller, p_leave_type_id, p_start, p_end, user_region, days,
       nullif(least(days, greatest(days - available, 0)), 0), p_note, approver)
    returning * into result;
  exception when exclusion_violation then
    raise exception using errcode = 'P0001', message = 'overlap',
      detail = 'Those dates overlap one of your pending or approved requests.';
  end;

  return result;
end;
$$;

-- --------------------------------------------------------------------- 5. decide + queue

create or replace function public.decide_leave_request(
  p_request_id uuid,
  p_outcome public.request_status,
  p_comment text default null
)
returns public.leave_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  caller_role public.app_role := private.current_role();
  requester uuid;
  routed uuid;
  result public.leave_requests;
begin
  if caller_role is null or caller_role = 'employee' then
    raise exception using errcode = 'P0001', message = 'not_allowed',
      detail = 'Only managers and admins can decide leave requests.';
  end if;

  if p_outcome is null or p_outcome not in ('approved', 'declined') then
    raise exception using errcode = 'P0001', message = 'invalid_outcome',
      detail = 'A request can only be approved or declined.';
  end if;

  select r.user_id, r.approver_id into requester, routed
  from public.leave_requests r
  where r.id = p_request_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'not_found',
      detail = 'That request does not exist.';
  end if;

  if requester = caller then
    raise exception using errcode = 'P0001', message = 'own_request',
      detail = 'You cannot decide your own request.';
  end if;

  if not private.may_decide(caller, caller_role, requester, routed) then
    raise exception using errcode = 'P0001', message = 'not_allowed',
      detail = 'You cannot decide this person''s requests.';
  end if;

  -- The status guard makes a race safe: the second decision waits for the first
  -- one's row lock, sees the request is no longer pending, and updates nothing.
  update public.leave_requests
  set status = p_outcome,
      decided_by = caller,
      decided_at = now(),
      decision_comment = nullif(btrim(p_comment), '')
  where id = p_request_id and status = 'pending'
  returning * into result;

  if not found then
    raise exception using errcode = 'P0001', message = 'already_decided',
      detail = 'That request has already been decided.';
  end if;

  return result;
end;
$$;

-- Same predicate as decide_leave_request, so the queue cannot offer what the
-- RPC refuses. requester_email joins the name: two people sharing a name must
-- be distinguishable to a reviewer (the two-Tommys case, #486).
-- The return type grows a column, so replace is not enough.
drop function public.approval_queue();
create function public.approval_queue()
returns table (
  id uuid,
  user_id uuid,
  requester_name text,
  requester_email text,
  requester_is_demo boolean,
  leave_type_id uuid,
  leave_type_name text,
  is_capped boolean,
  start_date date,
  end_date date,
  working_days numeric,
  note text,
  over_balance_days numeric,
  available_now numeric,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  caller uuid := (select auth.uid());
  caller_role public.app_role := private.current_role();
begin
  if caller_role is null or caller_role = 'employee' then
    raise exception using errcode = 'P0001', message = 'not_allowed',
      detail = 'Only managers and admins can see the approval queue.';
  end if;

  return query
  select
    r.id,
    r.user_id,
    p.full_name,
    p.email,
    p.is_demo,
    r.leave_type_id,
    lt.name,
    lt.is_capped,
    r.start_date,
    r.end_date,
    r.working_days,
    r.note,
    r.over_balance_days,
    private.available_balance(r.user_id, r.leave_type_id, extract(year from r.start_date)::smallint),
    r.created_at
  from public.leave_requests r
  join public.profiles p on p.id = r.user_id
  join public.leave_types lt on lt.id = r.leave_type_id
  where r.status = 'pending'
    and private.may_decide(caller, caller_role, r.user_id, r.approver_id)
  order by r.created_at, r.id;
end;
$$;

-- --------------------------------------------------------------------- 6. admin RPCs

create function public.admin_set_approver(
  p_user_id uuid,
  p_mode public.approver_mode,
  p_approver_id uuid default null
)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  result public.profiles;
begin
  if not private.is_admin() then
    raise exception using errcode = 'P0001', message = 'not_allowed',
      detail = 'Only an active admin can set approvers.';
  end if;

  if p_approver_id is not null then
    if p_approver_id = p_user_id then
      raise exception using errcode = 'P0001', message = 'invalid_approver',
        detail = 'A person cannot approve their own leave.';
    end if;
    if not private.approver_reachable(p_approver_id, current_date) then
      raise exception using errcode = 'P0001', message = 'invalid_approver',
        detail = 'Choose an active manager or admin who is not on leave today.';
    end if;
    if p_approver_id not in (select private.eligible_approver_ids(p_user_id)) then
      raise exception using errcode = 'P0001', message = 'invalid_approver',
        detail = 'That person cannot approve this user''s requests.';
    end if;
  end if;

  update public.profiles
  set approver_mode = p_mode, default_approver_id = p_approver_id
  where id = p_user_id
  returning * into result;
  if not found then
    raise exception using errcode = 'P0001', message = 'not_found',
      detail = 'There is no profile with that id.';
  end if;
  return result;
end;
$$;

-- The orphan net's admin screen: everyone active with no reachable approver
-- today, or a default-mode person whose default is unset or unreachable.
create function public.admin_approver_gaps()
returns table (
  id uuid,
  full_name text,
  email text,
  role public.app_role,
  reason text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not private.is_admin() then
    raise exception using errcode = 'P0001', message = 'not_allowed',
      detail = 'Only an active admin can see approver gaps.';
  end if;

  return query
  select
    p.id, p.full_name, p.email, p.role,
    case
      when not exists (select 1 from private.eligible_approver_ids(p.id)) then 'no_approver'
      when p.approver_mode in ('default', 'choose') and p.default_approver_id is null then 'no_default'
      else 'default_unavailable'
    end as reason
  from public.profiles p
  where p.is_active
    and (
      not exists (select 1 from private.eligible_approver_ids(p.id))
      or (p.approver_mode in ('default', 'choose') and p.default_approver_id is null)
      or (p.approver_mode in ('default', 'choose')
          and p.default_approver_id is not null
          and p.default_approver_id not in (select private.eligible_approver_ids(p.id)))
    )
  order by p.full_name, p.id;
end;
$$;

-- --------------------------------------------------------------------- 7. audit

alter table public.audit_log drop constraint audit_log_action_known;

alter table public.audit_log add constraint audit_log_action_known check (action in (
  'request_submitted', 'request_approved', 'request_declined', 'request_withdrawn',
  'cancellation_requested', 'cancellation_approved', 'cancellation_declined',
  'allowance_set', 'allowance_removed',
  'user_created', 'user_role_changed', 'user_region_changed', 'user_active_changed',
  'approver_changed',
  'leave_type_default_changed', 'leave_type_changed',
  'team_created', 'team_changed', 'team_deleted',
  'team_member_added', 'team_member_removed', 'team_manager_changed'
));

-- The approver branch lives in audit_profiles beside the other person changes.
-- The subject is the person themselves, so a demo user's entry carries their own
-- is_demo flag through audit_write -- no fixture guard needed here (unlike the
-- team triggers, whose subject was null).
create or replace function private.audit_profiles()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform private.audit_write(
      'user_created', 'user', new.id, new.id,
      null,
      jsonb_build_object('role', new.role, 'region_code', new.region_code, 'is_active', new.is_active),
      null, null, new.created_at
    );
    return null;
  end if;

  if new.role is distinct from old.role then
    perform private.audit_write('user_role_changed', 'user', new.id, new.id,
      jsonb_build_object('role', old.role), jsonb_build_object('role', new.role));
  end if;

  if new.region_code is distinct from old.region_code then
    perform private.audit_write('user_region_changed', 'user', new.id, new.id,
      jsonb_build_object('region_code', old.region_code),
      jsonb_build_object('region_code', new.region_code));
  end if;

  if new.is_active is distinct from old.is_active then
    perform private.audit_write('user_active_changed', 'user', new.id, new.id,
      jsonb_build_object('is_active', old.is_active),
      jsonb_build_object('is_active', new.is_active));
  end if;

  if new.approver_mode is distinct from old.approver_mode
     or new.default_approver_id is distinct from old.default_approver_id then
    perform private.audit_write('approver_changed', 'user', new.id, new.id,
      jsonb_build_object('approver_mode', old.approver_mode, 'default_approver_id', old.default_approver_id),
      jsonb_build_object('approver_mode', new.approver_mode, 'default_approver_id', new.default_approver_id));
  end if;

  return null;
end;
$$;

drop trigger audit_change on public.profiles;

create trigger audit_change
  after update of role, region_code, is_active, approver_mode, default_approver_id on public.profiles
  for each row
  when (new.role is distinct from old.role
     or new.region_code is distinct from old.region_code
     or new.is_active is distinct from old.is_active
     or new.approver_mode is distinct from old.approver_mode
     or new.default_approver_id is distinct from old.default_approver_id)
  execute function private.audit_profiles();

-- --------------------------------------------------------------------- 8. reads

-- The routed approver reads the request they must decide, even outside their
-- own teams; everything else keeps P1's scoping.
drop policy leave_requests_select on public.leave_requests;

create policy leave_requests_select on public.leave_requests
  for select to authenticated
  using (
    (select private.current_role()) is not null
    and (
      user_id = (select auth.uid())
      or approver_id = (select auth.uid())
      or (private.is_approver() and private.can_see_leave_of(user_id))
    )
  );

-- --------------------------------------------------------------------- 9. grants

revoke all on function
  private.approver_reachable(uuid, date),
  private.eligible_approver_ids(uuid),
  private.choose_approver_ids(uuid),
  private.may_decide(uuid, public.app_role, uuid, uuid)
  from public, anon, authenticated, service_role;

revoke all on function
  public.my_routing(),
  public.approver_candidates(),
  public.submit_leave_request(uuid, date, date, text, uuid),
  public.approval_queue(),
  public.admin_set_approver(uuid, public.approver_mode, uuid),
  public.admin_approver_gaps()
  from public, anon;

grant execute on function
  public.my_routing(),
  public.approver_candidates(),
  public.submit_leave_request(uuid, date, date, text, uuid),
  public.approval_queue(),
  public.admin_set_approver(uuid, public.approver_mode, uuid),
  public.admin_approver_gaps()
  to authenticated;