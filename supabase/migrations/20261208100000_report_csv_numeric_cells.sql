-- #475: the CSV's formula guard was applied to the day-count columns, so a legitimate negative
-- available_days arrived in the file as text.
--
-- 20261126090000_leave_report.sql:170 neutralises any cell whose first character is one of
-- `= + - @ TAB CR` by prefixing an apostrophe, and it is applied to every cell in the array at :176-184
-- — including `s.available::text` at :182. A negative balance starts with '-', so the row for someone
-- eight days over books exports as '-8.0 with a leading apostrophe. A spreadsheet honours that
-- apostrophe as "this is a string", so SUM() skips the person, an ascending sort drops them to the
-- bottom, and the file looks normal while doing neither of the things the column is there for.
--
-- The guard is for text a person can type: `person` comes from profiles.full_name and `leave_type` from
-- leave_types.name, both editable. Positions 3 to 6 come from Postgres `numeric` — their first character
-- is a digit, a minus or nothing (an uncapped type's allowance and available are empty cells) — so
-- there is no formula to neutralise and the apostrophe only damages the value. They now export raw.
--
-- Positions are used rather than a flag per column because the array literal is seven lines below the
-- predicate that reads `ord`, in the same subquery, so the two cannot be mistaken for unrelated. If a
-- column a person can type is ever added after position 7, its ordinal has to join this list.
--
-- Everything else is unchanged, deliberately: the approver gate, the order, the unquoted header, the
-- LF between lines, the empty-not-"null" cells for uncapped types, and the guard's own behaviour on
-- text (row43 pins a leave type named =HYPERLINK(x) still comes out neutralised).

create or replace function public.leave_report_csv(p_year smallint)
returns table (csv text, row_count int)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_approver() then
    raise exception using errcode = 'P0001', message = 'not_allowed',
      detail = 'Only active managers and admins can export the utilisation report.';
  end if;

  return query
  with sorted as (
    select r.person_name, r.leave_type_name, r.is_capped, r.allowance, r.taken, r.pending,
           r.available, r.is_demo,
           row_number() over (order by r.person_name, r.leave_type_name) as rn
    from private.report_rows(p_year) as r
  ), lines as (
    select
      s.rn,
      (
        select string_agg(
                 '"' || replace(
                          case
                            when ord in (1, 2, 7)
                              and left(cell, 1) in ('=', '+', '-', '@', chr(9), chr(13))
                            then '''' || cell
                            else cell
                          end,
                          '"', '""') || '"',
                 ',' order by ord)
        from unnest(array[
          coalesce(s.person_name, ''),
          coalesce(s.leave_type_name, ''),
          case when s.is_capped then coalesce(s.allowance::text, '') else '' end,
          s.taken::text,
          s.pending::text,
          case when s.is_capped then coalesce(s.available::text, '') else '' end,
          coalesce(s.is_demo::text, 'false')
        ]) with ordinality as c(cell, ord)
      ) as line
    from sorted s
  )
  select
    concat(
      'person,leave_type,allowance_days,taken_days,pending_days,available_days,demo',
      coalesce(E'\n' || string_agg(l.line, E'\n' order by l.rn), '')
    ),
    count(l.rn)::int
  from lines l;
end;
$$;

revoke all on function public.leave_report_csv(smallint) from public, anon;
grant execute on function public.leave_report_csv(smallint) to authenticated;
