import Link from "next/link";
import { Forbidden } from "../../../../components/forbidden";
import { ReadFailure } from "../../../../components/read-failure";
import { createClient } from "../../../../lib/supabase/server";
import { getAdminViewer } from "../../../../server/auth";

const REASONS: Record<string, string> = {
  no_approver: "Nobody can approve their leave",
  no_default: "No default approver set",
  default_unavailable: "Their default approver is away or inactive",
};

/** The orphan net's admin screen (#486): everyone whose leave has nobody to go to today. */
export default async function AdminApproversPage() {
  const viewer = await getAdminViewer();
  if (!viewer) return <Forbidden />;

  const supabase = await createClient();
  const gaps = await supabase.rpc("admin_approver_gaps");
  const rows = gaps.data ?? [];

  return (
    <div className="stack">
      <h1 style={{ margin: 0, fontSize: 24 }}>Approvers</h1>
      <p className="muted" style={{ margin: 0 }}>
        People whose requests have no reachable approver today, or whose default approver is unset or unavailable.
        Open a person to set their routing.
      </p>

      <section className="card stack" aria-label="People with an approver gap">
        {gaps.error ? (
          <ReadFailure what="load the approver gaps" href="/admin/approvers" />
        ) : (
          <div
            style={{ overflowX: "auto" }}
            tabIndex={0}
            role="region"
            aria-label="Approver gaps, scrolls sideways"
          >
            <table className="table">
              <caption className="sr-only">People with an approver gap, by name</caption>
              <thead>
                <tr>
                  <th scope="col">Person</th>
                  <th scope="col">Role</th>
                  <th scope="col">Gap</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link href={`/admin/users/${r.id}`}>{r.full_name}</Link>{" "}
                      <span className="muted">{r.email}</span>
                    </td>
                    <td style={{ textTransform: "capitalize" }}>{r.role}</td>
                    <td>{REASONS[r.reason] ?? r.reason}</td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={3} className="muted">
                      Everyone has someone who can approve their leave.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}