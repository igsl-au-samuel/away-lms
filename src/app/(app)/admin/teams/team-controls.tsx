"use client";

import { createTeam, deleteTeam, removeTeamMember, renameTeam, setTeamMember } from "../../../../actions/teams";
import { ResultMessage, useAction } from "../../../../components/action-result";

export function CreateTeamForm() {
  const { result, pending, run } = useAction();
  return (
    <form
      className="stack"
      action={(data) => run(() => createTeam({ name: data.get("name") }), "Team added.")}
    >
      <div className="inline-form">
        <label className="field">
          Name
          <input className="input" name="name" required maxLength={80} />
        </label>
        <button className="btn" type="submit" disabled={pending}>
          Add team
        </button>
      </div>
      <ResultMessage result={result} />
    </form>
  );
}

export function RenameTeamForm({ id, name }: { id: string; name: string }) {
  const { result, pending, run } = useAction();
  return (
    <form
      className="stack"
      action={(data) => run(() => renameTeam({ id, name: data.get("name") }), "Saved.")}
    >
      <div className="inline-form">
        <label className="field">
          Name
          <input className="input" name="name" required maxLength={80} defaultValue={name} />
        </label>
        <button className="btn" type="submit" disabled={pending}>
          Save
        </button>
      </div>
      <ResultMessage result={result} />
    </form>
  );
}

export function DeleteTeamButton({ id, name }: { id: string; name: string }) {
  const { result, pending, run } = useAction();
  return (
    <>
      <button
        type="button"
        className="btn btn-secondary"
        disabled={pending}
        aria-label={`Delete the team ${name}`}
        onClick={() => {
          if (window.confirm(`Delete ${name}? Its members keep their leave; only the team goes.`)) {
            run(() => deleteTeam({ id }), "Team deleted.");
          }
        }}
      >
        Delete team
      </button>
      {/* Same shape as RemoveHolidayButton: on success the card unmounts, taking any success
          message with it — the disappearance is the confirmation, so only failures render. */}
      {result && !result.ok && <ResultMessage result={result} />}
    </>
  );
}

export type TeamPerson = { id: string; full_name: string; is_active: boolean; is_demo: boolean };

export function AddMemberForm({ teamId, candidates }: { teamId: string; candidates: TeamPerson[] }) {
  const { result, pending, run } = useAction();
  if (candidates.length === 0) {
    return <p className="muted" style={{ margin: 0 }}>Everyone is already in this team.</p>;
  }
  return (
    <form
      className="stack"
      action={(data) =>
        run(
          () => setTeamMember({ team_id: teamId, user_id: data.get("user_id"), is_manager: false }),
          "Member added.",
        )
      }
    >
      <div className="inline-form">
        <label className="field">
          Add a member
          <select className="input" name="user_id" required defaultValue="">
            <option value="" disabled>
              Choose a person
            </option>
            {candidates.map((p) => (
              <option key={p.id} value={p.id}>
                {p.full_name}
                {p.is_demo ? " (demo)" : ""}
                {!p.is_active ? " (inactive)" : ""}
              </option>
            ))}
          </select>
        </label>
        <button className="btn" type="submit" disabled={pending}>
          Add
        </button>
      </div>
      <ResultMessage result={result} />
    </form>
  );
}

export function MemberControls({
  teamId,
  member,
}: {
  teamId: string;
  member: TeamPerson & { is_manager: boolean };
}) {
  const toggle = useAction();
  const remove = useAction();
  return (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "var(--space-3)" }}>
      <label
        style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}
        title={member.is_demo ? "Demo accounts can't manage a team." : undefined}
      >
        <input
          type="checkbox"
          checked={member.is_manager}
          disabled={toggle.pending || member.is_demo}
          aria-label={`Team manager: ${member.full_name}`}
          onChange={(e) =>
            toggle.run(
              () => setTeamMember({ team_id: teamId, user_id: member.id, is_manager: e.target.checked }),
              e.target.checked ? "Manager added." : "Manager removed.",
            )
          }
        />
        Team manager
      </label>
      <button
        type="button"
        className="btn btn-secondary"
        disabled={remove.pending}
        aria-label={`Remove ${member.full_name} from the team`}
        onClick={() =>
          remove.run(() => removeTeamMember({ team_id: teamId, user_id: member.id }), "Member removed.")
        }
      >
        Remove
      </button>
      <ResultMessage result={toggle.result} />
      {/* The member's row unmounts on a successful removal, so only failures render here. */}
      {remove.result && !remove.result.ok && <ResultMessage result={remove.result} />}
    </div>
  );
}