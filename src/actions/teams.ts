"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "../lib/errors";
import { toActionResult } from "../lib/errors";
import {
  deleteTeamSchema,
  removeTeamMemberSchema,
  renameTeamSchema,
  setTeamMemberSchema,
  teamNameSchema,
} from "../lib/schemas";
import { adminClients, invalid, notAllowed } from "../server/admin-action";

/** Membership changes change who sees whose leave, so the calendar re-renders too. */
function revalidateTeams() {
  revalidatePath("/admin/teams");
  revalidatePath("/calendar");
}

export async function createTeam(input: unknown): Promise<ActionResult<{ id: string }>> {
  const c = await adminClients();
  if (!c) return notAllowed();
  const parsed = teamNameSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues[0]?.message);
  const res = await c.user.rpc("admin_create_team", { p_name: parsed.data.name });
  const result = toActionResult(res);
  if (result.ok) revalidateTeams();
  return result;
}

export async function renameTeam(input: unknown): Promise<ActionResult<{ id: string }>> {
  const c = await adminClients();
  if (!c) return notAllowed();
  const parsed = renameTeamSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues[0]?.message);
  const res = await c.user.rpc("admin_rename_team", { p_team_id: parsed.data.id, p_name: parsed.data.name });
  const result = toActionResult(res);
  if (result.ok) revalidateTeams();
  return result;
}

export async function deleteTeam(input: unknown): Promise<ActionResult<null>> {
  const c = await adminClients();
  if (!c) return notAllowed();
  const parsed = deleteTeamSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues[0]?.message);
  const res = await c.user.rpc("admin_delete_team", { p_team_id: parsed.data.id });
  const result = toActionResult(res);
  if (!result.ok) return result;
  revalidateTeams();
  return { ok: true, data: null };
}

/** Adds a member, or flips their team-manager flag when they are already in the team. */
export async function setTeamMember(input: unknown): Promise<ActionResult<null>> {
  const c = await adminClients();
  if (!c) return notAllowed();
  const parsed = setTeamMemberSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues[0]?.message);
  const res = await c.user.rpc("admin_set_team_member", {
    p_team_id: parsed.data.team_id,
    p_user_id: parsed.data.user_id,
    p_is_manager: parsed.data.is_manager,
  });
  const result = toActionResult(res);
  if (!result.ok) return result;
  revalidateTeams();
  return { ok: true, data: null };
}

export async function removeTeamMember(input: unknown): Promise<ActionResult<null>> {
  const c = await adminClients();
  if (!c) return notAllowed();
  const parsed = removeTeamMemberSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues[0]?.message);
  const res = await c.user.rpc("admin_remove_team_member", {
    p_team_id: parsed.data.team_id,
    p_user_id: parsed.data.user_id,
  });
  const result = toActionResult(res);
  if (!result.ok) return result;
  revalidateTeams();
  return { ok: true, data: null };
}