-- #213: admin_set_allowance never checked that p_user_id exists. On the set path an
-- unknown id reached the insert and surfaced as a raw FK violation (23503), which
-- toActionResult maps to the generic error instead of not_found; on the clear path the
-- delete matched no row, returned null and reported success.
--
-- The no-op-log half of #213 is already gone and is not repeated here: the update trigger
-- carries `when (new.days is distinct from old.days)` (20261116062030_audit_triggers.sql:245),
-- a delete of a missing override fires no row trigger at all, and
-- supabase/tests/audit_events_allowances.sql:75 pins the unchanged-value case.
--
-- The check comes before the leave-type lookups so an unknown target and an unknown type
-- both answer with the thing the caller can fix first, and it uses `not_found` with the
-- same detail as admin_update_user (20261017001300_admin_people_rpcs.sql:60).
create or replace function public.admin_set_allowance(
  p_user_id uuid,
  p_leave_type_id uuid,
  p_year smallint,
  p_days numeric,
  p_reason text default null
)
returns public.allowance_overrides
language plpgsql
security definer
set search_path = ''
as $$
declare
  capped boolean;
  result public.allowance_overrides;
begin
  if not private.is_admin() then
    raise exception using errcode = 'P0001', message = 'not_allowed',
      detail = 'Only an active admin can change allowances.';
  end if;

  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception using errcode = 'P0001', message = 'not_found',
      detail = 'There is no profile with that id.';
  end if;

  select is_capped into capped
  from public.leave_types where id = p_leave_type_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'not_found';
  end if;
  if not capped then
    raise exception using errcode = 'P0001', message = 'type_uncapped',
      detail = 'Allowances apply to capped leave types only.';
  end if;

  -- Set before the write, so the trigger that fires on it reads this reason and nobody else's.
  perform pg_catalog.set_config('away.audit_reason', coalesce(p_reason, ''), true);

  if p_days is null then
    delete from public.allowance_overrides
    where user_id = p_user_id and leave_type_id = p_leave_type_id and year = p_year;
  else
    insert into public.allowance_overrides (user_id, leave_type_id, year, days)
    values (p_user_id, p_leave_type_id, p_year, p_days)
    on conflict (user_id, leave_type_id, year) do update set days = excluded.days
    returning * into result;
  end if;

  return result;
end;
$$;

revoke all on function public.admin_set_allowance(uuid, uuid, smallint, numeric, text)
  from public, anon;
grant execute on function public.admin_set_allowance(uuid, uuid, smallint, numeric, text)
  to authenticated;
