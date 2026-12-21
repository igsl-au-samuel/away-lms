import { createClient } from "@supabase/supabase-js";
import type { Page } from "@playwright/test";
import type { Database } from "../../src/lib/database.types";
import { todayIn } from "../../src/lib/dates";
import { ERROR_COPY } from "../../src/lib/errors";
import { e2ePassword, expect, loginAs, SEEDED, test } from "./fixtures";

const YEAR = Number(todayIn("Australia/Brisbane").slice(0, 4));

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY are required.");
  return createClient<Database>(url, secret, { auth: { persistSession: false } });
}

/** ISO date `days` after `iso` (UTC arithmetic, no time zone drift). */
function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function fillRequest(page: Page, start: string, end: string) {
  await page.getByLabel("Leave type").selectOption({ label: "Annual" });
  await page.getByLabel("Start date").fill(start);
  await page.getByLabel("End date").fill(end);
}

/** #486: a fresh employee has no default approver, so the form asks for one. */
async function pickApprover(page: Page, admin: ReturnType<typeof adminClient>) {
  const manager = await admin.from("profiles").select("id").eq("email", SEEDED.manager.email).single();
  if (manager.error) throw manager.error;
  await page.getByLabel("Approver", { exact: true }).selectOption(manager.data.id);
}

test("a QLD employee requests the Ekka week and sees it pending with the balance reduced", async ({ page, login }) => {
  const admin = adminClient();

  // The Ekka (a QLD-only Wednesday holiday) for this year, from the seeded holidays.
  const ekka = await admin
    .from("public_holidays")
    .select("holiday_date")
    .eq("region_code", "QLD")
    .ilike("name", "%Ekka%")
    .gte("holiday_date", `${YEAR}-01-01`)
    .lte("holiday_date", `${YEAR}-12-31`)
    .single();
  if (ekka.error) throw ekka.error;
  const monday = addDays(ekka.data.holiday_date, 1 - new Date(`${ekka.data.holiday_date}T00:00:00Z`).getUTCDay());
  const friday = addDays(monday, 4);

  const email = `requests-${Date.now()}@away.test`;
  const name = "Quinn Queensland";
  const created = await admin.auth.admin.createUser({ email, password: e2ePassword(), email_confirm: true });
  if (created.error) throw created.error;
  const userId = created.data.user.id;

  try {
    const profile = await admin.from("profiles").insert({
      id: userId,
      email,
      full_name: name,
      role: "employee",
      region_code: "QLD",
      timezone: "Australia/Brisbane",
    });
    if (profile.error) throw profile.error;

    await login({ email, name, role: "employee" });
    const submit = page.getByRole("button", { name: "Submit request" });

    // A weekend-only range is blocked.
    await page.goto("/requests/new");
    await fillRequest(page, addDays(monday, 5), addDays(monday, 6));
    await expect(page.getByRole("alert").filter({ hasText: ERROR_COPY.no_working_days })).toBeVisible();
    await expect(submit).toBeDisabled();

    // The Ekka week counts 4 working days (Mon-Fri minus the Wednesday holiday).
    await fillRequest(page, monday, friday);
    await expect(page.getByRole("status").filter({ hasText: "4 working days" })).toBeVisible();
    // The pick is required: without it submit stays disabled.
    await expect(submit).toBeDisabled();
    await pickApprover(page, admin);
    await expect(submit).toBeEnabled();
    await submit.click();

    await page.waitForURL((url) => url.pathname === "/requests");
    const row = page.getByRole("row").filter({ hasText: "Pending" });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("Annual");
    await expect(row).toContainText("4");

    // Annual: 20 − 4 pending = 16 available.
    await page.goto("/");
    await expect(page.getByRole("row", { name: /^Annual/ })).toContainText("16 days");

    // The same week again overlaps the pending request.
    await page.goto("/requests/new");
    await fillRequest(page, monday, friday);
    await expect(page.getByRole("alert").filter({ hasText: ERROR_COPY.overlap })).toBeVisible();
    await expect(submit).toBeDisabled();

    // Four weeks from three weeks later: 20 working days against 16 available.
    // The shortfall is shown as a warning, and the request can still be submitted.
    await fillRequest(page, addDays(monday, 21), addDays(monday, 46));
    await expect(page.getByText(/over balance by \d+(\.\d)? days?/i)).toBeVisible();
    await pickApprover(page, admin);
    await expect(submit).toBeEnabled();
    await submit.click();
    await page.waitForURL((url) => url.pathname === "/requests");
    await expect(page.getByRole("row").filter({ hasText: "Pending" })).toHaveCount(2);
  } finally {
    await admin.from("leave_requests").delete().eq("user_id", userId);
    await admin.from("profiles").delete().eq("id", userId);
    await admin.auth.admin.deleteUser(userId);
  }
});

test("My requests narrows to the status named in the URL", async ({ page, login, browser }) => {
  const admin = adminClient();

  const email = `requests-filter-${Date.now()}@away.test`;
  const name = "Fiona Filtered";
  const created = await admin.auth.admin.createUser({ email, password: e2ePassword(), email_confirm: true });
  if (created.error) throw created.error;
  const userId = created.data.user.id;
  let colleagueId: string | null = null;

  try {
    const profile = await admin.from("profiles").insert({
      id: userId,
      email,
      full_name: name,
      role: "employee",
      region_code: "QLD",
      timezone: "Australia/Brisbane",
    });
    if (profile.error) throw profile.error;

    // A row is decided by somebody else, so the manager's own id is the only legal `decided_by`, and
    // the schema refuses a decided row that has lost its decision. Approved through the queue is
    // `approvals.spec.ts`'s job; this list only ever reads, so the two rows are placed as they end up.
    const decider = await admin.from("profiles").select("id").eq("email", SEEDED.manager.email).single();
    if (decider.error) throw decider.error;
    const types = await admin.from("leave_types").select("id, name").in("name", ["Annual", "Personal/Sick"]);
    if (types.error) throw types.error;
    const annual = types.data.find((t) => t.name === "Annual")?.id;
    const sick = types.data.find((t) => t.name === "Personal/Sick")?.id;
    if (!annual || !sick) throw new Error("The seeded leave types are missing.");

    // Both rows name every key, because a multi-row insert does not leave a missing one to its
    // column default: PostgREST takes the union of the keys and sends an explicit NULL for whatever
    // an object omitted. The first run of this test measured exactly that — `23502`, "null value in
    // column \"status\" … Failing row contains (…, Pending trip, null, null, null, null, …)", on the
    // row that had left `status` out. Naming it also states the schema's rule in the data: pending
    // means no decider and no decision time.
    const inserted = await admin.from("leave_requests").insert([
      {
        user_id: userId,
        leave_type_id: annual,
        start_date: `${YEAR}-03-02`,
        end_date: `${YEAR}-03-06`,
        region_code: "QLD",
        working_days: 5,
        note: "Pending trip",
        status: "pending",
        decided_by: null,
        decided_at: null,
        decision_comment: null,
      },
      {
        user_id: userId,
        leave_type_id: sick,
        start_date: `${YEAR}-05-04`,
        end_date: `${YEAR}-05-08`,
        region_code: "QLD",
        working_days: 3,
        note: "Approved course",
        status: "approved",
        decided_by: decider.data.id,
        decided_at: new Date().toISOString(),
        decision_comment: "Enjoy the course",
      },
    ]);
    if (inserted.error) throw inserted.error;

    // A colleague, created only to be absent from every page below: an absence assertion with nothing
    // that could be absent is the vacuous kind, and this row is what gives the three `toHaveCount(0)`
    // cases something to say. It cannot show that the query's own `user_id` predicate is doing the
    // work — from an employee's seat RLS hides this row whatever the query asks for, which is #441.
    // `approvals.spec.ts`'s approved row is not the control either — that employee is the one looking.
    const colleagueEmail = `requests-filter-colleague-${Date.now()}@away.test`;
    const colleagueCreated = await admin.auth.admin.createUser({
      email: colleagueEmail,
      password: e2ePassword(),
      email_confirm: true,
    });
    if (colleagueCreated.error) throw colleagueCreated.error;
    colleagueId = colleagueCreated.data.user.id;

    const colleagueProfile = await admin.from("profiles").insert({
      id: colleagueId,
      email: colleagueEmail,
      full_name: "Colleague Cover",
      role: "employee",
      region_code: "QLD",
      timezone: "Australia/Brisbane",
    });
    if (colleagueProfile.error) throw colleagueProfile.error;

    const colleagueRequest = await admin.from("leave_requests").insert({
      user_id: colleagueId,
      leave_type_id: annual,
      start_date: `${YEAR}-05-04`,
      end_date: `${YEAR}-05-08`,
      region_code: "QLD",
      working_days: 4,
      note: "Colleague approved",
      status: "approved",
      decided_by: decider.data.id,
      decided_at: new Date().toISOString(),
      decision_comment: "Cover is arranged",
    });
    if (colleagueRequest.error) throw colleagueRequest.error;

    await login({ email, name, role: "employee" });

    // Addressed by what the table actually renders — Type, Dates, Working days, Status, Decided by,
    // Comment — and not by the `note`, which this page has no column for. Each handle is a cell only
    // its own row has: the only 5-day row, the only Personal/Sick row, the colleague's own decision
    // comment. So every case below has a different answer to give, and a filter that kept the wrong
    // rows could not pass by counting the right number of them. Dates are out as well: the viewer's
    // approved row and the colleague's were seeded on the same 4–8 May, so only the working-day count
    // and the decision comment tell them apart. The status words are avoided on
    // purpose: `hasText` is a case-insensitive substring, so "Pending" matches the empty state's
    // "You have no pending requests." too.
    const pendingRow = page.getByRole("row").filter({ hasText: "5 days" });
    const approvedRow = page.getByRole("row").filter({ hasText: "Personal/Sick" });
    const colleagueRow = page.getByRole("row").filter({ hasText: "Cover is arranged" });
    const tab = (label: string) => page.getByRole("link", { name: label, exact: true });

    // The control that turns the three colleague absences below from tautologies into detectors: the
    // same locator, on the same route, does resolve to exactly one row once the session is the one
    // allowed to see it. So a zero in the viewer's session is an outcome rather than an address that
    // matches nothing — the #432 bug pattern, in locator form. It proves the locator and not the
    // query: RLS (`20261017002100_policies_leave_requests.sql:7`) keeps this row from an employee seat
    // whatever `.eq()` asks for, and the seat where the predicate is the only guard is #441.
    const colleagueContext = await browser.newContext();
    try {
      const colleaguePage = await colleagueContext.newPage();
      await loginAs(colleaguePage, { email: colleagueEmail, name: "Colleague Cover", role: "employee" });
      await colleaguePage.goto("/requests");
      await expect(
        colleaguePage.getByRole("row").filter({ hasText: "Cover is arranged" }),
        "the colleague sees their own approved row, so this locator can match",
      ).toHaveCount(1);
    } finally {
      await colleagueContext.close();
    }

    await page.goto("/requests");
    await expect(pendingRow).toHaveCount(1);
    await expect(approvedRow).toHaveCount(1);
    await expect(colleagueRow, "unfiltered list shows a colleague's request").toHaveCount(0);
    await expect(tab("All")).toHaveAttribute("aria-current", "page");

    await page.goto("/requests?status=pending");
    await expect(pendingRow).toHaveCount(1);
    await expect(approvedRow, "?status=pending still shows the approved row").toHaveCount(0);
    await expect(tab("Pending")).toHaveAttribute("aria-current", "page");
    await expect(tab("All")).not.toHaveAttribute("aria-current", "page");

    await page.goto("/requests?status=approved");
    await expect(approvedRow).toHaveCount(1);
    await expect(pendingRow, "?status=approved still shows the pending row").toHaveCount(0);
    // Non-disclosure, end to end — and not a test of the query line. `leave_requests_select` in
    // 20261017002100_policies_leave_requests.sql:7 gives a non-approver `user_id = auth.uid()`, so RLS
    // keeps this row away from the session whatever the builder asks for; deleting
    // `.eq("user_id", viewer.id)` would not redden anything here. The predicate is load-bearing for a
    // role whose policy already allows every row, and no spec opens /requests from that seat — #441.
    await expect(colleagueRow, "?status=approved shows a colleague's approved request").toHaveCount(0);
    await expect(tab("Approved")).toHaveAttribute("aria-current", "page");
    // Narrowing the list must not narrow the row: who decided and what they said are the reason the
    // approved tab is worth clicking.
    await expect(approvedRow).toContainText(SEEDED.manager.name);
    await expect(approvedRow).toContainText("Enjoy the course");

    // Nothing for this filter, but the reader has requests — so say which filter came back empty
    // instead of claiming they have never asked for leave.
    await page.goto("/requests?status=declined");
    await expect(page.getByText("You have no declined requests.")).toBeVisible();
    await expect(page.getByText("You haven’t requested any leave yet.")).toHaveCount(0);

    // A value outside the three statuses is not a missing thing, so it is not an error: it is All —
    // the same rows `/requests` with nothing on it already shows the reader, and no more. That
    // equality is why the fallback widens over one person's own list rather than disclosing: the
    // parameter can only ever narrow inside `.eq("user_id", viewer.id)`.
    await page.goto("/requests?status=approved-ish");
    await expect(pendingRow).toHaveCount(1);
    await expect(approvedRow).toHaveCount(1);
    await expect(colleagueRow, "?status=approved-ish shows a colleague's request").toHaveCount(0);
    await expect(tab("All")).toHaveAttribute("aria-current", "page");

    // The tabs are links, which is what makes them keyboard-reachable and the filter a URL worth
    // pasting. `focus()` only fails if a tab stops being a real anchor — the point of the check.
    await tab("Pending").focus();
    await expect(tab("Pending")).toBeFocused();
    await tab("Pending").click();
    await page.waitForURL((url) => url.searchParams.get("status") === "pending");
    await expect(pendingRow).toHaveCount(1);
    await expect(approvedRow).toHaveCount(0);
  } finally {
    for (const id of colleagueId ? [userId, colleagueId] : [userId]) {
      await admin.from("leave_requests").delete().eq("user_id", id);
      await admin.from("profiles").delete().eq("id", id);
      await admin.auth.admin.deleteUser(id);
    }
  }
});

// #441: the control in the test above cannot see `.eq("user_id", viewer.id)` — an employee's policy
// is `user_id = auth.uid()`, so RLS hides a colleague's row whatever the query asks for. A manager's
// policy answers true for every row (20261017002100_policies_leave_requests.sql:7), which makes this
// seat the one where deleting the predicate discloses: without it, "My requests" lists the whole
// database. The row is read back with the service role first, so the absence below excludes a row
// that is proven to exist rather than one that might never have been inserted.
test("a manager's My requests shows their own list, not every request in the database", async ({ page }) => {
  const admin = adminClient();

  const email = `requests-manager-seat-${Date.now()}@away.test`;
  const name = "Morgan Control";
  const marker = `Manager seat control ${Date.now()}`;
  const created = await admin.auth.admin.createUser({ email, password: e2ePassword(), email_confirm: true });
  if (created.error) throw created.error;
  const userId = created.data.user.id;

  try {
    const profile = await admin.from("profiles").insert({
      id: userId,
      email,
      full_name: name,
      role: "employee",
      region_code: "QLD",
      timezone: "Australia/Brisbane",
    });
    if (profile.error) throw profile.error;

    const decider = await admin.from("profiles").select("id").eq("email", SEEDED.manager.email).single();
    if (decider.error) throw decider.error;
    const annual = await admin.from("leave_types").select("id").eq("name", "Annual").single();
    if (annual.error) throw annual.error;

    const inserted = await admin.from("leave_requests").insert({
      user_id: userId,
      leave_type_id: annual.data.id,
      start_date: `${YEAR}-08-03`,
      end_date: `${YEAR}-08-07`,
      region_code: "QLD",
      working_days: 5,
      note: "Not the manager's business",
      status: "approved",
      decided_by: decider.data.id,
      decided_at: new Date().toISOString(),
      decision_comment: marker,
    });
    if (inserted.error) throw inserted.error;

    // The existence proof. The manager's policy would return this row if the query stopped asking
    // for the viewer's own — so its absence from the rendered list is the predicate's doing.
    const proof = await admin.from("leave_requests").select("id, decision_comment").eq("user_id", userId);
    if (proof.error) throw proof.error;
    expect(proof.data).toEqual([{ id: expect.any(String), decision_comment: marker }]);

    await loginAs(page, SEEDED.manager);
    await page.goto("/requests");
    await expect(page.getByRole("heading", { name: "My requests" })).toBeVisible();
    await expect(
      page.getByRole("row").filter({ hasText: marker }),
      "a manager's own list shows a colleague's request — the user_id predicate is gone",
    ).toHaveCount(0);
  } finally {
    await admin.from("leave_requests").delete().eq("user_id", userId);
    await admin.from("profiles").delete().eq("id", userId);
    await admin.auth.admin.deleteUser(userId);
  }
});

// #468: `withdrawn` and `cancelled` joined `public.request_status` on 2026-11-26 and `StatusBadge` never
// learned them, so the All tab threw as soon as such a row existed. Nothing could put a row into either
// state from the app — the withdraw and cancel RPCs have no UI and no MCP tool — which is exactly why these
// two are written through the service role rather than clicked into place. When #175's UI half lands this
// test stays valid: it is the badge and the list, not the route that produced the row.
test("a withdrawn or cancelled request gets its own badge and the list still renders", async ({ page, login }) => {
  const admin = adminClient();
  const email = `statuses-${Date.now()}@away.test`;
  const name = "Wendy Withdrew";
  const created = await admin.auth.admin.createUser({ email, password: e2ePassword(), email_confirm: true });
  if (created.error) throw created.error;
  const userId = created.data.user.id;

  try {
    const profile = await admin.from("profiles").insert({
      id: userId,
      email,
      full_name: name,
      role: "employee",
      region_code: "QLD",
      timezone: "Australia/Brisbane",
    });
    if (profile.error) throw profile.error;
    const annual = await admin.from("leave_types").select("id").eq("name", "Annual").single();
    if (annual.error) throw annual.error;
    const decider = await admin.from("profiles").select("id").eq("email", SEEDED.manager.email).single();
    if (decider.error) throw decider.error;

    const inserted = await admin.from("leave_requests").insert([
      // `leave_requests_decision_shape_check` (20261126100100:72) refuses a withdrawn row that names a
      // decider, and requires a cancelled one to carry at least half of the decision.
      {
        user_id: userId,
        leave_type_id: annual.data.id,
        start_date: `${YEAR}-09-01`,
        end_date: `${YEAR}-09-02`,
        region_code: "QLD",
        working_days: 2,
        status: "withdrawn",
      },
      {
        user_id: userId,
        leave_type_id: annual.data.id,
        start_date: `${YEAR}-09-08`,
        end_date: `${YEAR}-09-09`,
        region_code: "QLD",
        working_days: 2,
        status: "cancelled",
        decided_by: decider.data.id,
        decided_at: new Date().toISOString(),
      },
    ]);
    if (inserted.error) throw inserted.error;

    await login({ email, name, role: "employee" });
    // `login` stops at the dashboard, so without this the assertions below would run against "/" — which is
    // how the first CI run of this test failed: no "My requests" heading, and no badge rendered at all.
    await page.goto("/requests");
    await expect(page.getByRole("heading", { name: "My requests" })).toBeVisible();
    // The assertion that carries the ticket. #469's boundary is what a throw would have shown instead, so
    // "no error page" and "both rows present" together are the difference between a white screen and a list.
    await expect(page.getByText(/this page didn/i)).toHaveCount(0);
    await expect(page.getByRole("row").filter({ hasText: "Withdrawn" })).toHaveCount(1);
    await expect(page.getByRole("row").filter({ hasText: "Cancelled" })).toHaveCount(1);

    const tabs = page.getByRole("navigation", { name: "Filter by status" });
    for (const label of ["Pending", "Approved", "Declined", "Withdrawn", "Cancelled"])
      await expect(tabs.getByRole("link", { name: label })).toBeVisible();

    // Narrowing to the state that used to crash the page now narrows to the row in it.
    await tabs.getByRole("link", { name: "Withdrawn" }).click();
    await expect(page).toHaveURL(/status=withdrawn/);
    await expect(page.getByRole("row").filter({ hasText: "Withdrawn" })).toHaveCount(1);
    await expect(page.getByRole("row").filter({ hasText: "Cancelled" })).toHaveCount(0);
  } finally {
    await admin.from("leave_requests").delete().eq("user_id", userId);
    await admin.from("profiles").delete().eq("id", userId);
    await admin.auth.admin.deleteUser(userId);
  }
});
