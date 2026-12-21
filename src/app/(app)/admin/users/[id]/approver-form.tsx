"use client";

import { setApprover } from "../../../../../actions/admin-users";
import { ResultMessage, useAction } from "../../../../../components/action-result";

type Props = {
  userId: string;
  mode: "default" | "choose" | "show_all";
  defaultApproverId: string | null;
  candidates: { id: string; full_name: string; email: string; is_active: boolean }[];
};

/** Approver mode and default approver (#486). The server refuses a pick that can't approve. */
export function ApproverForm({ userId, mode, defaultApproverId, candidates }: Props) {
  const { result, pending, run } = useAction();

  return (
    <form
      className="stack"
      action={(data) =>
        run(
          () =>
            setApprover({
              id: userId,
              mode: data.get("mode"),
              approver_id: String(data.get("approver_id") ?? "") || null,
            }),
          "Routing saved.",
        )
      }
    >
      <div className="inline-form">
        <label className="field">
          Approver mode
          {/* aria-label because a wrapping label's text includes the option text, so an exact
              getByLabel on the visible words alone never matches (the request-form precedent). */}
          <select className="input" name="mode" aria-label="Approver mode" defaultValue={mode}>
            <option value="default">Use their default approver</option>
            <option value="choose">Pick from their team managers and admins</option>
            <option value="show_all">Pick from every manager and admin</option>
          </select>
        </label>
        <label className="field">
          Default approver
          <select className="input" name="approver_id" aria-label="Default approver" defaultValue={defaultApproverId ?? ""}>
            <option value="">None</option>
            {candidates.map((c) => (
              <option key={c.id} value={c.id}>
                {c.full_name} ({c.email}){c.is_active ? "" : " — inactive"}
              </option>
            ))}
          </select>
        </label>
        <button className="btn" type="submit" disabled={pending}>
          Save routing
        </button>
      </div>
      <p className="muted" style={{ margin: 0 }}>
        The default is used when it can approve today; otherwise the person picks. Every change is logged.
      </p>
      <ResultMessage result={result} />
    </form>
  );
}