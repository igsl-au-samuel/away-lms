import Link from "next/link";
import { notFound } from "next/navigation";
import { AllowanceLog, type AllowanceLogEntry } from "../../../../../components/allowance-log";
import { Balances } from "../../../../../components/balances";
import { DemoBadge, InactiveBadge } from "../../../../../components/badges";
import { leaveYear } from "../../../../../lib/dates";
import { createClient } from "../../../../../lib/supabase/server";
import { Forbidden } from "../../../../../components/forbidden";
import { ReadFailure } from "../../../../../components/read-failure";
import { getAdminViewer } from "../../../../../server/auth";
import { readAllowanceLog } from "../../../../../server/allowance-log";
import { AllowanceForm } from "./allowance-form";
import { ApproverForm } from "./approver-form";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ year?: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AdminUserPage({ params, searchParams }: Props) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const viewer = await getAdminViewer();
  if (!viewer) return <Forbidden />;

  const current = leaveYear(viewer.timezone);
  const asked = Number((await searchParams).year);
  const year = Number.isInteger(asked) && asked >= current - 5 && asked <= current + 5 ? asked : current;

  const supabase = await createClient();
  const [person, balances, types, log, approvers] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, full_name, email, role, region_code, is_active, is_demo, approver_mode, default_approver_id")
      .eq("id", id)
      .maybeSingle(),
    supabase.rpc("get_balances", { p_user_id: id, p_year: year }),
    supabase.from("leave_types").select("id, name, default_allowance").eq("is_capped", true).eq("is_active", true).order("sort_order"),
    readAllowanceLog(supabase, { subjectIds: [id], includeDefaults: true, limit: 50 }),
    // Inactive approvers stay listed so a stale default still shows as itself; the RPC refuses
    // saving one, and the option says why it is there.
    supabase
      .from("profiles")
      .select("id, full_name, email, is_active")
      .in("role", ["manager", "admin"])
      .neq("id", id)
      .order("full_name"),
  ]);
  if (!person.data) notFound();
  const p = person.data;

  const entries: AllowanceLogEntry[] = log.entries;

  return (
    <div className="stack">
      <p style={{ margin: 0 }}>
        <Link href="/admin/users">← Users</Link>
      </p>
      <h1 style={{ margin: 0, fontSize: 24 }}>
        {p.full_name} {p.is_demo && <DemoBadge />} {!p.is_active && <InactiveBadge />}
      </h1>
      <p className="muted" style={{ margin: 0, textTransform: "capitalize" }}>
        {p.email} · {p.role} · {p.region_code}
      </p>

      <section className="card stack" aria-labelledby="allowances-heading">
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: "var(--space-3)" }}>
          <h2 id="allowances-heading" style={{ margin: 0, fontSize: 20 }}>
            Allowances for {year}
          </h2>
          <nav aria-label="Year" style={{ display: "flex", gap: "var(--space-3)" }}>
            <Link href={`/admin/users/${id}?year=${year - 1}`}>{year - 1}</Link>
            <Link href={`/admin/users/${id}?year=${year + 1}`}>{year + 1}</Link>
          </nav>
        </div>
        {balances.error ? (
          <ReadFailure what="load the balances" href={`/admin/users/${id}?year=${year}`} />
        ) : (
          <Balances rows={balances.data ?? []} year={year} />
        )}
      </section>

      <section className="card stack" aria-labelledby="override-heading">
        <h2 id="override-heading" style={{ margin: 0, fontSize: 20 }}>
          Change an allowance
        </h2>
        <AllowanceForm userId={id} year={year} types={types.data ?? []} />
      </section>

      <section className="card stack" aria-labelledby="routing-heading">
        <h2 id="routing-heading" style={{ margin: 0, fontSize: 20 }}>
          Approval routing
        </h2>
        {approvers.error ? (
          <ReadFailure what="load the approvers, so routing can't be changed" href={`/admin/users/${id}?year=${year}`} />
        ) : (
          <ApproverForm
            userId={id}
            mode={p.approver_mode}
            defaultApproverId={p.default_approver_id}
            candidates={approvers.data ?? []}
          />
        )}
      </section>

      <section className="card stack" aria-labelledby="log-heading">
        <h2 id="log-heading" style={{ margin: 0, fontSize: 20 }}>
          Allowance changes
        </h2>
        {log.error ? (
          <ReadFailure what="load the allowance changes" href={`/admin/users/${id}?year=${year}`} />
        ) : (
          <AllowanceLog entries={entries} timeZone={viewer.timezone} />
        )}
      </section>
    </div>
  );
}
