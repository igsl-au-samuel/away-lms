import { DemoBadge, InactiveBadge } from "../../../../components/badges";
import { Forbidden } from "../../../../components/forbidden";
import { ReadFailure } from "../../../../components/read-failure";
import { createClient } from "../../../../lib/supabase/server";
import { getAdminViewer } from "../../../../server/auth";
import {
  AddMemberForm,
  CreateTeamForm,
  DeleteTeamButton,
  MemberControls,
  RenameTeamForm,
} from "./team-controls";

export default async function AdminTeamsPage() {
  if (!(await getAdminViewer())) return <Forbidden />;
  const supabase = await createClient();
  const [teams, members, people] = await Promise.all([
    supabase.from("teams").select("id, name, is_demo").order("name"),
    supabase.from("team_members").select("team_id, user_id, is_manager"),
    supabase.from("profiles").select("id, full_name, is_active, is_demo").order("full_name"),
  ]);

  return (
    <div className="stack">
      <h1 style={{ margin: 0, fontSize: 24 }}>Teams</h1>
      <p className="muted" style={{ margin: 0 }}>
        Teams decide who sees whose leave on the calendar: people see their own team(s), admins see everyone.
        Every change here is logged.
      </p>

      <section className="card stack" aria-labelledby="new-team-heading">
        <h2 id="new-team-heading" style={{ margin: 0, fontSize: 20 }}>
          Add a team
        </h2>
        <CreateTeamForm />
      </section>

      {/* Every write below needs all three reads: the roster, the picker and the team list itself,
          so one failure hides the lot rather than offering a form that would blank a roster (#471). */}
      {teams.error || members.error || people.error ? (
        <ReadFailure what="load the teams and their members" href="/admin/teams" />
      ) : (
        (teams.data ?? []).map((t) => {
          const roster = (members.data ?? []).filter((m) => m.team_id === t.id);
          const inTeam = new Set(roster.map((m) => m.user_id));
          const byId = new Map((people.data ?? []).map((p) => [p.id, p]));
          const candidates = (people.data ?? []).filter((p) => !inTeam.has(p.id));
          return (
            <section key={t.id} className="card stack" aria-labelledby={`team-${t.id}`}>
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "var(--space-3)" }}>
                <h2 id={`team-${t.id}`} style={{ margin: 0, fontSize: 20 }}>
                  {t.name}
                </h2>
                {t.is_demo && <DemoBadge />}
                <span className="muted">
                  {roster.length} {roster.length === 1 ? "member" : "members"}
                </span>
              </div>

              {roster.length === 0 ? (
                <p className="muted" style={{ margin: 0 }}>
                  No members yet. Nobody sees this team on their calendar until they are in it.
                </p>
              ) : (
                <ul className="stack" style={{ margin: 0, padding: 0, listStyle: "none" }}>
                  {roster.map((m) => {
                    const p = byId.get(m.user_id);
                    if (!p) return null;
                    return (
                      <li
                        key={m.user_id}
                        style={{ borderBottom: "1px solid var(--border)", paddingBottom: "var(--space-3)" }}
                      >
                        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "var(--space-2)" }}>
                          <span style={{ fontWeight: 500 }}>{p.full_name}</span>
                          {p.is_demo && <DemoBadge />} {!p.is_active && <InactiveBadge />}
                        </div>
                        <MemberControls teamId={t.id} member={{ ...p, is_manager: m.is_manager }} />
                      </li>
                    );
                  })}
                </ul>
              )}

              <AddMemberForm teamId={t.id} candidates={candidates} />

              <details>
                <summary className="muted" style={{ cursor: "pointer" }}>
                  Rename or delete <span className="sr-only">{t.name}</span>
                </summary>
                <div className="stack" style={{ paddingTop: "var(--space-3)" }}>
                  <RenameTeamForm id={t.id} name={t.name} />
                  <DeleteTeamButton id={t.id} name={t.name} />
                </div>
              </details>
            </section>
          );
        })
      )}
    </div>
  );
}