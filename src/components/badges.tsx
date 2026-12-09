import { Ban, Check, Clock, FlaskConical, Undo2, X } from "lucide-react";
import type { ReactNode } from "react";
import type { Database } from "../lib/database.types";

type Tone = "pending" | "approved" | "declined" | "cancelled";

function Badge({ tone, icon, children }: { tone: Tone; icon: ReactNode; children: ReactNode }) {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "var(--space-1)",
        padding: "2px var(--space-2)",
        borderRadius: "var(--radius-control)",
        fontSize: 12,
        fontWeight: 500,
        background: `var(--${tone}-bg)`,
        color: `var(--${tone}-text)`,
      }}
    >
      {icon}
      {children}
    </span>
  );
}

const icon = { size: 14, strokeWidth: 1.5, "aria-hidden": true } as const;

/**
 * Every member of `public.request_status`, taken from the generated types instead of re-typed here.
 * #468: this map knew three of the five, `StatusBadge` read `s.icon` with no fallback, and a row in
 * either of the states the 2026-11-26 migration added threw on `/requests`. `Record<RequestStatus, …>`
 * is what makes that unrepeatable — a sixth enum member is now a compile error in this file, which is
 * the only place a new status can be noticed before a reader meets it.
 */
export type RequestStatus = Database["public"]["Enums"]["request_status"];

const STATUS: Record<RequestStatus, { label: string; tone: Tone; icon: ReactNode }> = {
  pending: { label: "Pending", tone: "pending", icon: <Clock {...icon} /> },
  approved: { label: "Approved", tone: "approved", icon: <Check {...icon} /> },
  declined: { label: "Declined", tone: "declined", icon: <X {...icon} /> },
  // Neither of these is somebody saying no to the ask: the requester took it back, or approved leave
  // was called off. Both take the neutral tone `DemoBadge` and `InactiveBadge` already use, so #468
  // adds no colour token and no new meaning to red.
  withdrawn: { label: "Withdrawn", tone: "cancelled", icon: <Undo2 {...icon} /> },
  cancelled: { label: "Cancelled", tone: "cancelled", icon: <Ban {...icon} /> },
};

/**
 * The same five states in the order a reader should meet them, for a page that filters by them. Derived
 * from `STATUS` so a tab's word and the badge's word cannot drift apart — `/requests` used to keep its
 * own list and had quietly fallen behind the enum in exactly the way this file is now checked for.
 */
export const REQUEST_STATUSES: readonly { value: RequestStatus; label: string }[] = (
  Object.keys(STATUS) as RequestStatus[]
).map((value) => ({ value, label: STATUS[value].label }));

export function StatusBadge({ status }: { status: RequestStatus }) {
  const s = STATUS[status];
  return (
    <Badge tone={s.tone} icon={s.icon}>
      {s.label}
    </Badge>
  );
}

export function DemoBadge() {
  return (
    <Badge tone="cancelled" icon={<FlaskConical {...icon} />}>
      Demo
    </Badge>
  );
}

export function InactiveBadge() {
  return (
    <Badge tone="cancelled" icon={<Ban {...icon} />}>
      Inactive
    </Badge>
  );
}
