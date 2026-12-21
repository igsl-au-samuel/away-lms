import { createClient } from "@supabase/supabase-js";
import type { Database } from "../../src/lib/database.types";
import { e2ePassword, expect, loginAs, SEEDED, test } from "./fixtures";

// Holidays are seeded for 2026 in all three regions; 25 Dec is a holiday in each.
const MONTH = "2026-12";

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY are required.");
  return createClient<Database>(url, secret, { auth: { persistSession: false } });
}

test("the calendar shows leave and regional holidays, and hides the leave type from employees (SC-003)", async ({
  browser,
  page,
}) => {
  const admin = adminClient();
  const stamp = Date.now();
  const pendingName = `Pia Pending ${stamp}`;
  const approvedName = `Hugo Approved ${stamp}`;
  const outsiderName = `Oscar Outside ${stamp}`;
  const userIds: string[] = [];
  let teamId: string | null = null;
  const managerContext = await browser.newContext();

  try {
    const manager = await admin.from("profiles").select("id").eq("email", SEEDED.manager.email).single();
    if (manager.error) throw manager.error;
    const viewer = await admin.from("profiles").select("id").eq("email", SEEDED.employee1.email).single();
    if (viewer.error) throw viewer.error;
    const annual = await admin.from("leave_types").select("id").eq("name", "Annual").single();
    if (annual.error) throw annual.error;

    // #483: the calendar is team-scoped, so the people this test shows must share a team with
    // the viewer and the manager. The outsider below deliberately gets no membership.
    const team = await admin.from("teams").insert({ name: `Calendar ${stamp}` }).select("id").single();
    if (team.error) throw team.error;
    teamId = team.data.id;
    const members = await admin.from("team_members").insert([
      // PostgREST pads keys missing from a batch with explicit nulls, which
      // overrides the column default -- every row must carry is_manager.
      { team_id: teamId, user_id: viewer.data.id, is_manager: false },
      { team_id: teamId, user_id: manager.data.id, is_manager: true },
    ]);
    if (members.error) throw members.error;

    const people = [
      { name: pendingName, region: "QLD", timezone: "Australia/Brisbane", start: `${MONTH}-07`, end: `${MONTH}-08`, status: "pending", inTeam: true },
      { name: approvedName, region: "HK", timezone: "Asia/Hong_Kong", start: `${MONTH}-09`, end: `${MONTH}-09`, status: "approved", inTeam: true },
      { name: outsiderName, region: "QLD", timezone: "Australia/Brisbane", start: `${MONTH}-10`, end: `${MONTH}-10`, status: "pending", inTeam: false },
    ] as const;

    for (const [i, p] of people.entries()) {
      const email = `calendar-${i}-${stamp}@away.test`;
      const created = await admin.auth.admin.createUser({ email, password: e2ePassword(), email_confirm: true });
      if (created.error) throw created.error;
      const id = created.data.user.id;
      userIds.push(id);

      const profile = await admin.from("profiles").insert({
        id,
        email,
        full_name: p.name,
        role: "employee",
        region_code: p.region,
        timezone: p.timezone,
      });
      if (profile.error) throw profile.error;

      if (p.inTeam) {
        const member = await admin.from("team_members").insert({ team_id: teamId, user_id: id });
        if (member.error) throw member.error;
      }

      const approved = p.status === "approved";
      const request = await admin.from("leave_requests").insert({
        user_id: id,
        leave_type_id: annual.data.id,
        start_date: p.start,
        end_date: p.end,
        region_code: p.region,
        working_days: p.start === p.end ? 1 : 2,
        status: p.status,
        decided_by: approved ? manager.data.id : null,
        decided_at: approved ? new Date().toISOString() : null,
      });
      if (request.error) throw request.error;
    }

    // An employee sees their teammates, labelled by status, and the regions' holidays.
    await loginAs(page, SEEDED.employee1);
    await page.goto(`/calendar?month=${MONTH}`);
    await expect(page.getByRole("heading", { name: "December 2026" })).toBeVisible();

    const pendingRow = page.getByRole("row").filter({ hasText: pendingName });
    await expect(pendingRow.getByText("Pending leave")).toHaveCount(2);
    const approvedRow = page.getByRole("row").filter({ hasText: approvedName });
    await expect(approvedRow.getByText("Approved leave")).toHaveCount(1);
    // #483: a person in no shared team is invisible, even with a pending request in the month.
    await expect(page.getByRole("row").filter({ hasText: outsiderName })).toHaveCount(0);

    for (const region of ["QLD", "NSW", "HK"]) {
      await expect(page.getByText(`${region} public holiday: Christmas Day`).first()).toBeAttached();
    }
    // FR-024a: no leave type for someone else's leave.
    await expect(pendingRow.getByText("Annual")).toHaveCount(0);
    await expect(pendingRow.locator("[title*='Annual']")).toHaveCount(0);

    // Month navigation.
    await page.getByRole("link", { name: /Next/ }).click();
    await expect(page).toHaveURL(/month=2027-01/);
    await expect(page.getByRole("heading", { name: "January 2027" })).toBeVisible();
    await page.getByRole("link", { name: /Previous/ }).click();
    await expect(page.getByRole("heading", { name: "December 2026" })).toBeVisible();

    // A manager sees the leave type.
    const managerPage = await managerContext.newPage();
    await loginAs(managerPage, SEEDED.manager);
    await managerPage.goto(`/calendar?month=${MONTH}`);
    await expect(
      managerPage.getByRole("row").filter({ hasText: pendingName }).locator("[title='Pending: Annual']"),
    ).toHaveCount(2);
  } finally {
    await managerContext.close();
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
    // Memberships cascaded with the users; the team itself is this test's to remove.
    if (teamId) await admin.from("teams").delete().eq("id", teamId);
  }
});

test("the team switcher narrows the calendar to one team and survives month navigation", async ({ page }) => {
  const admin = adminClient();
  const stamp = Date.now();
  const teamA = `Switch A ${stamp}`;
  const teamB = `Switch B ${stamp}`;
  const nameA = `Ada Alpha ${stamp}`;
  const nameB = `Ben Beta ${stamp}`;
  const userIds: string[] = [];
  const teamIds: string[] = [];

  try {
    const viewer = await admin.from("profiles").select("id").eq("email", SEEDED.employee1.email).single();
    if (viewer.error) throw viewer.error;
    const annual = await admin.from("leave_types").select("id").eq("name", "Annual").single();
    if (annual.error) throw annual.error;

    for (const name of [teamA, teamB]) {
      const team = await admin.from("teams").insert({ name }).select("id").single();
      if (team.error) throw team.error;
      teamIds.push(team.data.id);
      const member = await admin
        .from("team_members")
        .insert({ team_id: team.data.id, user_id: viewer.data.id, is_manager: false });
      if (member.error) throw member.error;
    }

    for (const [i, p] of [{ name: nameA, team: teamIds[0] }, { name: nameB, team: teamIds[1] }].entries()) {
      const email = `switcher-${i}-${stamp}@away.test`;
      const created = await admin.auth.admin.createUser({ email, password: e2ePassword(), email_confirm: true });
      if (created.error) throw created.error;
      const id = created.data.user.id;
      userIds.push(id);
      const profile = await admin.from("profiles").insert({
        id,
        email,
        full_name: p.name,
        role: "employee",
        region_code: "QLD",
        timezone: "Australia/Brisbane",
      });
      if (profile.error) throw profile.error;
      const member = await admin.from("team_members").insert({ team_id: p.team, user_id: id, is_manager: false });
      if (member.error) throw member.error;
      const request = await admin.from("leave_requests").insert({
        user_id: id,
        leave_type_id: annual.data.id,
        start_date: `${MONTH}-07`,
        end_date: `${MONTH}-08`,
        region_code: "QLD",
        working_days: 2,
        status: "pending",
      });
      if (request.error) throw request.error;
    }

    await loginAs(page, SEEDED.employee1);
    await page.goto(`/calendar?month=${MONTH}`);
    await expect(page.getByRole("row").filter({ hasText: nameA })).toHaveCount(1);
    await expect(page.getByRole("row").filter({ hasText: nameB })).toHaveCount(1);

    // exact: the grid's scroller is aria-labelled "Team calendar, scrolls sideways".
    await page.getByLabel("Team", { exact: true }).selectOption({ label: teamA });
    await expect(page).toHaveURL(/team=/);
    await expect(page.getByRole("row").filter({ hasText: nameA })).toHaveCount(1);
    await expect(page.getByRole("row").filter({ hasText: nameB })).toHaveCount(0);

    // Month navigation keeps the chosen team.
    await page.getByRole("link", { name: /Next/ }).click();
    await expect(page).toHaveURL(/month=2027-01&team=/);
    await page.getByRole("link", { name: /Previous/ }).click();
    await expect(page.getByRole("row").filter({ hasText: nameA })).toHaveCount(1);
    await expect(page.getByRole("row").filter({ hasText: nameB })).toHaveCount(0);

    // Back to the union of the viewer's teams.
    await page.getByLabel("Team", { exact: true }).selectOption({ label: "All teams" });
    await expect(page.getByRole("row").filter({ hasText: nameB })).toHaveCount(1);
  } finally {
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
    for (const id of teamIds) await admin.from("teams").delete().eq("id", id);
  }
});
