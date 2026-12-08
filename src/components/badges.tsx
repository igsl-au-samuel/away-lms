import { Check, Clock, Ban, FlaskConical, Undo2, X } from "lucide-react";
import type { ReactNode } from "react";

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
 * Every member of `public.request_status`, including the two #175 added. A status missing from here is
 * not an unstyled row: `STATUS[status]` is undefined and the render throws, with no error boundary in
 * `src/app` to turn that into a message.
 */
const STATUS = {
  pending: { label: "Pending", icon: <Clock {...icon} />, tone: "pending" },
  approved: { label: "Approved", icon: <Check {...icon} />, tone: "approved" },
  declined: { label: "Declined", icon: <X {...icon} />, tone: "declined" },
  // Both are settled and neither is anybody's fault, so both take the neutral tone. The enum's spelling
  // is `cancelled`; a person's own withdrawal is not a rejection, so it does not borrow declined's red.
  withdrawn: { label: "Withdrawn", icon: <Undo2 {...icon} />, tone: "cancelled" },
  cancelled: { label: "Cancelled", icon: <Ban {...icon} />, tone: "cancelled" },
} as const;

export function StatusBadge({ status }: { status: keyof typeof STATUS }) {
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
