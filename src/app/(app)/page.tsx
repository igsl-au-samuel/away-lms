import Link from "next/link";
import { AllowanceLog, type AllowanceLogEntry } from "../../components/allowance-log";
import { StatusBadge } from "../../components/badges";
import { Balances } from "../../components/balances";
import { ReadFailure } from "../../components/read-failure";
import { daysUntilLabel, formatPlainDate, greeting, leaveYear, todayIn } from "../../lib/dates";
import { createClient } from "../../lib/supabase/server";
import { getRequestViewer } from "../../server/auth";
import { readAllowanceLog } from "../../server/allowance-log";

export default async function DashboardPage() {
  const viewer = await getRequestViewer();
  if (!viewer) return null; // the (app) layout redirects signed-out users

  const supabase = await createClient();
  const year = leaveYear(viewer.timezone);
  const today = todayIn(viewer.timezone);
  const isApprover = viewer.role === "manager" || viewer.role === "admin";
  const [balances, log, upcoming, queue] = await Promise.all([
    supabase.rpc("get_balances", { p_user_id: viewer.id, p_year: year }),
    readAllowanceLog(supabase, { subjectIds: [viewer.id], includeDefaults: true, limit: 20 }),
    supabase
      .from("leave_requests")
      .select("id, start_date, end_date, working_days, status, leave_types(name)")
      .eq("user_id", viewer.id)
      .in("status", ["pending", "approved"])
      .gte("end_date", today)
      .order("start_date")
      .limit(10),
    isApprover ? supabase.rpc("approval_queue") : null,
  ]);

  const entries: AllowanceLogEntry[] = log.entries;

  return (
    <div className="stack">
      <h1 style={{ margin: 0, fontSize: 24 }}>Dashboard</h1>
      <p style={{ margin: 0, fontSize: 18 }}>{greeting(new Date(), viewer.timezone, viewer.full_name)}</p>
      <p className="muted" style={{ margin: 0 }}>
        Today is {formatPlainDate(today)}
      </p>

      {queue && !queue.error && (
        <section className="card" aria-labelledby="approvals-heading">
          <h2 id="approvals-heading" style={{ margin: 0, fontSize: 20 }}>
            Approvals
          </h2>
          <p style={{ margin: "var(--space-2) 0 0" }}>
            {queue.data.length === 0 ? (
              <span className="muted">No requests are waiting for you.</span>
            ) : (
              <Link href="/approvals">
                {queue.data.length} {queue.data.length === 1 ? "request" : "requests"} waiting for a decision
              </Link>
            )}
          </p>
          {/* #180's entry point, and deliberately here rather than in the bottom bar: #423 is open, an
              admin's bar already clips its sixth link at 360 px, and a seventh one is a layout decision
              under docs/design/DIRECTION.md. /history reaches its page the same way. This card only
              renders for a manager or an admin, which is exactly the audience /reports answers for. */}
          <p style={{ margin: "var(--space-2) 0 0" }}>
            <Link href="/reports">Reports</Link> is everyone&apos;s leave use for one year, with a CSV
            download.
          </p>
        </section>
      )}

      <section className="card stack" aria-labelledby="balances-heading">
        <h2 id="balances-heading" style={{ margin: 0, fontSize: 20 }}>
          Balances for {year}
        </h2>
        {balances.error ? (
          <ReadFailure what="load your balances" href="/" />
        ) : (
          <Balances rows={balances.data ?? []} year={year} />
        )}
      </section>

      <section className="card stack" aria-labelledby="upcoming-heading">
        <h2 id="upcoming-heading" style={{ margin: 0, fontSize: 20 }}>
          Upcoming leave
        </h2>
        {upcoming.error ? (
          <ReadFailure what="load your upcoming leave" href="/" />
        ) : (upcoming.data ?? []).length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            No upcoming leave.
          </p>
        ) : (
          <ul className="stack" style={{ margin: 0, padding: 0, listStyle: "none", gap: "var(--space-2)" }}>
            {(upcoming.data ?? []).map((r) => {
              const countdown = daysUntilLabel(r.start_date, r.end_date, today);
              return (
                <li key={r.id} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "var(--space-3)" }}>
                  <span style={{ fontWeight: 500 }}>{r.leave_types?.name ?? "Unknown"}</span>
                  <span>
                    {r.start_date === r.end_date
                      ? formatPlainDate(r.start_date)
                      : `${formatPlainDate(r.start_date)} – ${formatPlainDate(r.end_date)}`}
                  </span>
                  {countdown !== null && <span className="muted">{countdown}</span>}
                  {/* The query above already narrows to pending and approved, so the old cast here was a
                      second copy of that promise and the reason a fifth status could not be blamed on
                      this page. The badge now takes the enum, and the filter stays the filter (#468). */}
                  <StatusBadge status={r.status} />
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="card stack" aria-labelledby="log-heading">
        <h2 id="log-heading" style={{ margin: 0, fontSize: 20 }}>
          Allowance changes
        </h2>
        {log.error ? (
          <ReadFailure what="load your allowance changes" href="/" />
        ) : (
          <AllowanceLog entries={entries} timeZone={viewer.timezone} />
        )}
        <p style={{ margin: 0 }}>
          <Link href="/history">My history</Link> lists every change, not only the ones to an allowance.
        </p>
      </section>
    </div>
  );
}
