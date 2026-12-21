"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { previewLeaveRequest, submitLeaveRequest, type RequestPreview } from "../actions/requests";
import { formatDays } from "./balances";

type LeaveTypeOption = { id: string; name: string };

export type Routing = {
  default_name: string | null;
  default_email: string | null;
  pick_required: boolean;
};

export type ApproverCandidate = {
  id: string;
  full_name: string;
  email: string;
  role: string;
  is_team_manager: boolean;
};

export function RequestForm({
  leaveTypes,
  routing,
  candidates,
}: {
  leaveTypes: LeaveTypeOption[];
  routing: Routing;
  candidates: ApproverCandidate[];
}) {
  const router = useRouter();
  const [leaveTypeId, setLeaveTypeId] = useState(leaveTypes[0]?.id ?? "");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [note, setNote] = useState("");
  const [approverId, setApproverId] = useState("");
  const [preview, setPreview] = useState<RequestPreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // Debounced live preview: working days, balance and blocking problems.
  useEffect(() => {
    if (!leaveTypeId || !start || !end) return;
    let stale = false;
    const timer = setTimeout(async () => {
      const res = await previewLeaveRequest({ leave_type_id: leaveTypeId, start_date: start, end_date: end });
      if (stale) return;
      if (res.ok) {
        setPreview(res.data);
        setPreviewError(null);
      } else {
        setPreview(null);
        setPreviewError(res.message);
      }
    }, 300);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [leaveTypeId, start, end]);

  const ready = Boolean(leaveTypeId && start && end);
  const current = ready ? preview : null;
  const errors = current?.errors ?? [];
  // A pick is required when routing says so and there is someone to pick; with
  // nobody eligible the request still submits and the admin gap screen owns it.
  const needsPick = routing.pick_required && candidates.length > 0;
  const canSubmit = ready && current !== null && errors.length === 0 && (!needsPick || approverId !== "") && !pending;

  function onSubmit() {
    startTransition(async () => {
      setSubmitError(null);
      const res = await submitLeaveRequest({
        leave_type_id: leaveTypeId,
        start_date: start,
        end_date: end,
        note,
        approver_id: needsPick ? approverId : undefined,
      });
      if (res.ok) router.push("/requests");
      else setSubmitError(res.message);
    });
  }

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (canSubmit) onSubmit();
      }}
    >
      <label className="field">
        Leave type
        <select className="input" value={leaveTypeId} onChange={(e) => setLeaveTypeId(e.target.value)} required>
          {leaveTypes.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Start date
        <input
          className="input"
          type="date"
          value={start}
          onChange={(e) => {
            setStart(e.target.value);
            if (!end || end < e.target.value) setEnd(e.target.value);
          }}
          required
        />
      </label>
      <label className="field">
        End date
        <input className="input" type="date" value={end} min={start || undefined} onChange={(e) => setEnd(e.target.value)} required />
      </label>
      <label className="field">
        Note
        <textarea
          className="input"
          rows={3}
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          style={{ padding: "var(--space-2) var(--space-3)", resize: "vertical" }}
        />
      </label>

      {!routing.pick_required && routing.default_name ? (
        <p className="muted" style={{ margin: 0 }}>
          Goes to {routing.default_name}
          {routing.default_email ? ` (${routing.default_email})` : ""} for approval.
        </p>
      ) : needsPick ? (
        <label className="field">
          Approver
          <select className="input" aria-label="Approver" value={approverId} onChange={(e) => setApproverId(e.target.value)} required>
            <option value="">Choose an approver…</option>
            {candidates.map((c) => (
              <option key={c.id} value={c.id}>
                {c.full_name} — {c.email}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p role="status" className="notice" style={{ margin: 0 }}>
          No approver is available right now. You can still submit — an admin will see it and arrange a
          decision.
        </p>
      )}

      {current && current.working_days !== null && errors.length === 0 && (
        <div role="status" className="notice stack" style={{ gap: "var(--space-1)" }}>
          <span>
            {current.working_days} working {current.working_days === 1 ? "day" : "days"}
          </span>
          {current.available_before !== null && <span>Available balance: {formatDays(current.available_before)}</span>}
          {current.over_balance_days ? (
            <span>
              This is over balance by {formatDays(current.over_balance_days)}. You can still submit it for approval.
            </span>
          ) : null}
        </div>
      )}
      {errors.map((e) => (
        <p key={e.code} role="alert" className="alert">
          {e.message}
        </p>
      ))}
      {previewError && (
        <p role="alert" className="alert">
          {previewError}
        </p>
      )}
      {submitError && (
        <p role="alert" className="alert">
          {submitError}
        </p>
      )}

      <div>
        <button className="btn" type="submit" disabled={!canSubmit}>
          Submit request
        </button>
      </div>
    </form>
  );
}
