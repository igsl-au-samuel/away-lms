-- #483 (manager ask P1): teams, and leave visibility scoped to them.
--
-- Decided matrix (Sam, 2026-12-10, issue #483 comment): employee = own team(s);
-- manager = managed teams plus own team, which is the union of their memberships
-- because managing a team is a membership with is_manager; admin = all; a person
-- in two teams sees both. Own rows stay readable everywhere. People with no team
-- see only themselves.
--
-- Before this file, team_calendar returned every pending/approved request to any
-- active caller and leave_requests_select gave every approver all rows. The
-- calendar now goes through private.can_see_leave_of for everyone. The table
-- policy keeps employees on their own rows only -- a teammate's note is not
-- theirs to read -- and narrows approvers to the people they may see. The
-- approval queue is deliberately NOT scoped here: who may DECIDE is P2, who may
-- SEE is this file.

-- --------------------------------------------------------------------- 1. tables

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  -- Same flag as profiles and leave_requests: the demo loader owns its team and
  -- removes it by this flag, never by name or by "teams with no members left".
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  constraint teams_name_length check (char_length(name) between 1 and 80),
  constraint teams_name_unique unique (name)
);

create table public.team_members (
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  is_manager boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (team_id, user_id)
);

create index team_members_user_idx on public.team_members (user_id);

alter table public.teams enable row level security;
alter table public.team_members enable row level security;

-- Names and rosters are not secret: the calendar switcher and the admin screen
-- both read them, and an employee knowing who is in their team is the point.
-- Writes go through the admin RPCs below, never through the table.
create policy teams_select on public.teams
  for select to authenticated
  using ((select private.current_role()) is not null);

create policy team_members_select on public.team_members
  for select to authenticated
  using ((select private.current_role()) is not null);

revoke insert, update, delete on public.teams from authenticated;
revoke insert, update, delete on public.team_members from authenticated;
revoke select on public.teams from anon;
revoke select on public.team_members from anon;

-- ------------------------------------------------------------------ 2. the predicate

-- One rule for every read of somebody else's leave. security definer so the
-- membership lookup is not itself filtered by RLS on team_members.
create function private.can_see_leave_of(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select private.current_role()) is not null
    and (
      (select private.current_role()) = 'admin'
      or p_user_id = (select auth.uid())
      or exists (
        select 1
        from public.team_members mine
        join public.team_members theirs on theirs.team_id = mine.team_id
        where mine.user_id = (select auth.uid())
          and theirs.user_id = p_user_id
      )
    );
$$;

revoke all on function private.can_see_leave_of(uuid) from public, anon;
grant execute on function private.can_see_leave_of(uuid) to authenticated;

-- ------------------------------------------------------- 3. scoped reads replace wide ones

drop policy leave_requests_select on public.leave_requests;

create policy leave_requests_select on public.leave_requests
  for select to authenticated
  using (
    (select private.current_role()) is not null
    and (
      user_id = (select auth.uid())
      or (private.is_approver() and private.can_see_leave_of(user_id))
    )
  );

-- The two-argument form is dropped, not replaced in place: adding a parameter
-- would otherwise leave the old wide-open signature callable beside the new one.
drop function public.team_calendar(date, date);

create function public.team_calendar(p_from date, p_to date, p_team uuid default null)
returns table (
  request_id uuid,
  user_id uuid,
  full_name text,
  region_code text,
  is_demo boolean,
  is_active boolean,
  start_date date,
  end_date date,
  status public.request_status,
  leave_type_name text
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
  if caller_role is null then
    raise exception using errcode = 'P0001', message = 'not_allowed',
      detail = 'Only active users can see the team calendar.';
  end if;

  if p_from is null or p_to is null or p_to < p_from or p_to - p_from + 1 > 62 then
    raise exception using errcode = 'P0001', message = 'invalid_range',
      detail = 'The calendar range must be between 1 and 62 days.';
  end if;

  -- A named team is a view, not a permission: you may only look at a team you
  -- belong to, or any team if you are an admin.
  if p_team is not null and caller_role <> 'admin'
     and not exists (
       select 1 from public.team_members
       where team_id = p_team and user_id = caller
     ) then
    raise exception using errcode = 'P0001', message = 'not_allowed',
      detail = 'You can only view teams you belong to.';
  end if;

  return query
  select
    r.id,
    r.user_id,
    p.full_name,
    p.region_code,
    p.is_demo,
    p.is_active,
    r.start_date,
    r.end_date,
    r.status,
    case when r.user_id = caller or caller_role in ('manager', 'admin') then lt.name end
  from public.leave_requests r
  join public.profiles p on p.id = r.user_id
  join public.leave_types lt on lt.id = r.leave_type_id
  where r.status in ('pending', 'approved')
    and r.start_date <= p_to
    and r.end_date >= p_from
    and private.can_see_leave_of(r.user_id)
    and (
      p_team is null
      or exists (
        select 1 from public.team_members m
        where m.team_id = p_team and m.user_id = r.user_id
      )
    )
  order by p.full_name, r.start_date, r.id;
end;
$$;

revoke all on function public.team_calendar(date, date, uuid) from public, anon;
grant execute on function public.team_calendar(date, date, uuid) to authenticated;

-- The switcher's list: the caller's own teams, plus every team for an admin who
-- is not already a member of it. is_manager is false on the admin-only rows.
create function public.my_teams()
returns table (id uuid, name text, is_manager boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id, t.name, m.is_manager
  from public.team_members m
  join public.teams t on t.id = m.team_id
  where m.user_id = (select auth.uid())
    and (select private.current_role()) is not null
  union all
  select t.id, t.name, false
  from public.teams t
  where (select private.current_role()) = 'admin'
    and not exists (
      select 1 from public.team_members m
      where m.team_id = t.id and m.user_id = (select auth.uid())
    )
  order by 2;
$$;

revoke all on function public.my_teams() from public, anon;
grant execute on function public.my_teams() to authenticated;

-- ------------------------------------------------------------------ 4. admin RPCs

create function public.admin_create_team(p_name text)
returns public.teams
language plpgsql
security definer
set search_path = ''
as $$
declare
  result public.teams;
begin
  if not private.is_admin() then
    raise exception using errcode = 'P0001', message = 'not_allowed',
      detail = 'Only an active admin can create teams.';
  end if;
  if exists (select 1 from public.teams where name = btrim(p_name)) then
    raise exception using errcode = 'P0001', message = 'team_exists',
      detail = 'A team with that name already exists.';
  end if;

  insert into public.teams (name) values (btrim(p_name))
  returning * into result;
  return result;
end;
$$;

create function public.admin_rename_team(p_team_id uuid, p_name text)
returns public.teams
language plpgsql
security definer
set search_path = ''
as $$
declare
  result public.teams;
begin
  if not private.is_admin() then
    raise exception using errcode = 'P0001', message = 'not_allowed',
      detail = 'Only an active admin can rename teams.';
  end if;
  if exists (
    select 1 from public.teams where name = btrim(p_name) and id <> p_team_id
  ) then
    raise exception using errcode = 'P0001', message = 'team_exists',
      detail = 'A team with that name already exists.';
  end if;

  update public.teams set name = btrim(p_name)
  where id = p_team_id
  returning * into result;
  if not found then
    raise exception using errcode = 'P0001', message = 'not_found',
      detail = 'There is no team with that id.';
  end if;
  return result;
end;
$$;

create function public.admin_delete_team(p_team_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception using errcode = 'P0001', message = 'not_allowed',
      detail = 'Only an active admin can delete teams.';
  end if;

  delete from public.teams where id = p_team_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'not_found',
      detail = 'There is no team with that id.';
  end if;
end;
$$;

-- Upsert: adding a member and flipping is_manager are the same operation, so the
-- audit trigger below sees an insert or an update of is_manager, never both.
create function public.admin_set_team_member(
  p_team_id uuid,
  p_user_id uuid,
  p_is_manager boolean
)
returns public.team_members
language plpgsql
security definer
set search_path = ''
as $$
declare
  result public.team_members;
  target public.profiles;
begin
  if not private.is_admin() then
    raise exception using errcode = 'P0001', message = 'not_allowed',
      detail = 'Only an active admin can change team membership.';
  end if;
  if not exists (select 1 from public.teams where id = p_team_id) then
    raise exception using errcode = 'P0001', message = 'not_found',
      detail = 'There is no team with that id.';
  end if;

  select * into target from public.profiles where id = p_user_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'not_found',
      detail = 'There is no profile with that id.';
  end if;
  if target.is_demo and p_is_manager then
    raise exception using errcode = 'P0001', message = 'demo_cannot_manage',
      detail = 'Demo users cannot manage a team.';
  end if;

  insert into public.team_members (team_id, user_id, is_manager)
  values (p_team_id, p_user_id, p_is_manager)
  on conflict (team_id, user_id) do update set is_manager = excluded.is_manager
  returning * into result;
  return result;
end;
$$;

create function public.admin_remove_team_member(p_team_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception using errcode = 'P0001', message = 'not_allowed',
      detail = 'Only an active admin can change team membership.';
  end if;

  delete from public.team_members
  where team_id = p_team_id and user_id = p_user_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'not_found',
      detail = 'That person is not in that team.';
  end if;
end;
$$;

revoke all on function
  public.admin_create_team(text),
  public.admin_rename_team(uuid, text),
  public.admin_delete_team(uuid),
  public.admin_set_team_member(uuid, uuid, boolean),
  public.admin_remove_team_member(uuid, uuid)
  from public, anon;
grant execute on function
  public.admin_create_team(text),
  public.admin_rename_team(uuid, text),
  public.admin_delete_team(uuid),
  public.admin_set_team_member(uuid, uuid, boolean),
  public.admin_remove_team_member(uuid, uuid)
  to authenticated;

-- ------------------------------------------------------------------ 5. audit

-- Membership changes change who can read whose leave, so they are audit events
-- like every other admin write. One entity, 'team'; the member is the subject so
-- the change appears in that person's history too.
alter table public.audit_log drop constraint audit_log_action_known;

alter table public.audit_log add constraint audit_log_action_known check (action in (
  'request_submitted', 'request_approved', 'request_declined', 'request_withdrawn',
  'cancellation_requested', 'cancellation_approved', 'cancellation_declined',
  'allowance_set', 'allowance_removed',
  'user_created', 'user_role_changed', 'user_region_changed', 'user_active_changed',
  'leave_type_default_changed', 'leave_type_changed',
  'team_created', 'team_changed', 'team_deleted',
  'team_member_added', 'team_member_removed', 'team_manager_changed'
));

alter table public.audit_log drop constraint audit_log_entity_known;

alter table public.audit_log add constraint audit_log_entity_known check (entity in (
  'leave_request', 'allowance', 'user', 'leave_type', 'team'
));

create function private.audit_teams()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- A demo team is a fixture, not history. Without this guard its lifecycle would
  -- land in the real audit trail unflagged: audit_write's is_demo fallback reads
  -- the actor, and the loader writes as the service role. Membership rows are
  -- still audited -- their subject is the demo user, whose own flag carries.
  if coalesce(new.is_demo, old.is_demo) then
    return null;
  end if;

  if tg_op = 'INSERT' then
    perform private.audit_write(
      'team_created', 'team', new.id, null,
      null,
      jsonb_build_object('name', new.name),
      jsonb_build_object('team_id', new.id, 'team_name', new.name),
      null, new.created_at
    );
    return null;
  end if;

  if tg_op = 'UPDATE' then
    perform private.audit_write(
      'team_changed', 'team', new.id, null,
      jsonb_build_object('name', old.name),
      jsonb_build_object('name', new.name),
      jsonb_build_object('team_id', new.id, 'team_name', new.name)
    );
    return null;
  end if;

  perform private.audit_write(
    'team_deleted', 'team', old.id, null,
    jsonb_build_object('name', old.name),
    null,
    jsonb_build_object('team_id', old.id, 'team_name', old.name)
  );
  return null;
end;
$$;

create trigger audit_insert
  after insert on public.teams
  for each row execute function private.audit_teams();

create trigger audit_change
  after update of name on public.teams
  for each row
  when (new.name is distinct from old.name)
  execute function private.audit_teams();

create trigger audit_delete
  after delete on public.teams
  for each row execute function private.audit_teams();

create function private.audit_team_members()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_team_id uuid := coalesce(new.team_id, old.team_id);
  v_user_id uuid := coalesce(new.user_id, old.user_id);
  v_name text;
  v_context jsonb;
begin
  -- A cascade is not a second event. From admin_delete_team the team_deleted
  -- entry already says the roster went with it; from a user delete the member's
  -- profile is already gone, and audit_write would fall back to the actor's flag
  -- -- writing a demo reset's cascades into the real trail unflagged. Same two
  -- guards as audit_allowances (R3), one per parent.
  if tg_op = 'DELETE' and (
    not exists (select 1 from public.teams where id = v_team_id)
    or not exists (select 1 from public.profiles where id = v_user_id)
  ) then
    return null;
  end if;

  select name into v_name from public.teams where id = v_team_id;
  v_context := jsonb_build_object('team_id', v_team_id, 'team_name', v_name);

  if tg_op = 'INSERT' then
    perform private.audit_write(
      'team_member_added', 'team', v_team_id, v_user_id,
      null,
      jsonb_build_object('is_manager', new.is_manager),
      v_context, null, new.created_at
    );
    return null;
  end if;

  if tg_op = 'UPDATE' then
    perform private.audit_write(
      'team_manager_changed', 'team', v_team_id, v_user_id,
      jsonb_build_object('is_manager', old.is_manager),
      jsonb_build_object('is_manager', new.is_manager),
      v_context
    );
    return null;
  end if;

  perform private.audit_write(
    'team_member_removed', 'team', v_team_id, v_user_id,
    jsonb_build_object('is_manager', old.is_manager),
    null,
    v_context
  );
  return null;
end;
$$;

create trigger audit_insert
  after insert on public.team_members
  for each row execute function private.audit_team_members();

create trigger audit_change
  after update of is_manager on public.team_members
  for each row
  when (new.is_manager is distinct from old.is_manager)
  execute function private.audit_team_members();

create trigger audit_delete
  after delete on public.team_members
  for each row execute function private.audit_team_members();

revoke all on function private.audit_teams() from public, anon, authenticated, service_role;
revoke all on function private.audit_team_members() from public, anon, authenticated, service_role;