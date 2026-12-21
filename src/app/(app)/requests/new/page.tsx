import { RequestForm, type ApproverCandidate, type Routing } from "../../../../components/request-form";
import { ReadFailure } from "../../../../components/read-failure";
import { createClient } from "../../../../lib/supabase/server";

export default async function NewRequestPage() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leave_types")
    .select("id, name")
    .eq("is_active", true)
    .order("sort_order");

  const routingRes = await supabase.rpc("my_routing").single();
  let routing: Routing | null = null;
  let candidates: ApproverCandidate[] = [];
  let routingFailed = false;
  if (routingRes.error || !routingRes.data) {
    routingFailed = true;
  } else {
    const r = routingRes.data;
    routing = { default_name: r.default_name, default_email: r.default_email, pick_required: r.pick_required };
    if (r.pick_required) {
      const candidatesRes = await supabase.rpc("approver_candidates");
      if (candidatesRes.error) routingFailed = true;
      else candidates = candidatesRes.data ?? [];
    }
  }

  return (
    <div className="stack" style={{ maxWidth: 560 }}>
      <h1 style={{ margin: 0, fontSize: 24 }}>Request leave</h1>
      <section className="card stack">
        {error ? (
          <ReadFailure what="load the leave types" href="/requests/new" />
        ) : routingFailed ? (
          <ReadFailure what="load who can approve your request" href="/requests/new" />
        ) : !data?.length ? (
          /* A read that worked and found nothing is not a failure. The old line said "we couldn't
             load" for both, which sends an admin to retry a page that is telling the truth (#471). */
          <p className="muted">
            There is no leave type to pick, so a request can’t be started yet. An admin has to add one, or
            re-activate a retired one.
          </p>
        ) : (
          <RequestForm leaveTypes={data} routing={routing!} candidates={candidates} />
        )}
      </section>
    </div>
  );
}