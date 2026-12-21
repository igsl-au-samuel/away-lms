"use client";

import { useRouter } from "next/navigation";

export type SwitcherTeam = { id: string; name: string };

/** The team view is a filter on the same month, so switching keeps `month` in the URL. */
export function TeamSwitcher({
  month,
  teams,
  selected,
}: {
  month: string;
  teams: SwitcherTeam[];
  selected: string | null;
}) {
  const router = useRouter();
  if (teams.length <= 1) return null;
  return (
    <label className="field" style={{ maxWidth: 280 }}>
      Team
      <select
        className="input"
        // The wrapping label's text content includes every option, so the accessible name
        // would read "Team All teams …"; aria-label keeps it just "Team".
        aria-label="Team"
        value={selected ?? ""}
        onChange={(e) => {
          const team = e.target.value;
          router.push(`/calendar?month=${month}${team ? `&team=${team}` : ""}`);
        }}
      >
        <option value="">All teams</option>
        {teams.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
    </label>
  );
}