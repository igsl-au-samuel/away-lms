import { createClient } from "@supabase/supabase-js";
import type { Database } from "../../src/lib/database.types";
import { e2ePassword, expect, loginAs, SEEDED, test } from "./fixtures";

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY are required.");
  return createClient<Database>(url, secret, { auth: { persistSession: false } });
}

test("an admin closes an approver gap and the employee's requests go to the default (#486)", async ({ browser, page }) => {
  const admin = adminClient();
  const email = `gap-${Date.now()}@away.test`;
  const name = `Gwen Gap ${Date.now()}`;

  const created = await admin.auth.admin.createUser({ email, password: e2ePassword(), email_confirm: true });
  if (created.error) throw created.error;
  const userId = created.data.user.id;
  const employeeContext = await browser.newContext();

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

    // A fresh employee is in default mode with no default, so the gap screen names them.
    await loginAs(page, SEEDED.admin);
    await page.goto("/admin/approvers");
    const gapRow = page.getByRole("row").filter({ hasText: name });
    await expect(gapRow).toHaveCount(1);
    await expect(gapRow).toContainText("No default approver set");

    // The gap row links to the person; the routing card sets the default.
    await gapRow.getByRole("link", { name }).click();
    await expect(page.getByRole("heading", { name: "Approval routing" })).toBeVisible();
    await expect(page.getByLabel("Approver mode", { exact: true })).toHaveValue("default");
    await page
      .getByLabel("Default approver", { exact: true })
      .selectOption({ label: `${SEEDED.manager.name} (${SEEDED.manager.email})` });
    await page.getByRole("button", { name: "Save routing" }).click();
    await expect(page.getByText("Routing saved.")).toBeVisible();

    // The gap is closed, and the change is in the audit log.
    await page.goto("/admin/approvers");
    await expect(page.getByRole("row").filter({ hasText: name })).toHaveCount(0);
    await page.goto(`/admin/audit?person=${userId}`);
    await expect(page.getByText(`${SEEDED.admin.name} changed ${name}'s approval routing.`).first()).toBeVisible();

    // The employee's submit form now names the default instead of asking for a pick.
    const employeePage = await employeeContext.newPage();
    await loginAs(employeePage, { email, name, role: "employee" });
    await employeePage.goto("/requests/new");
    await expect(
      employeePage.getByText(`Goes to ${SEEDED.manager.name} (${SEEDED.manager.email}) for approval.`),
    ).toBeVisible();

    // show_all brings the pick back even with a default set.
    await page.goto(`/admin/users/${userId}`);
    await page.getByLabel("Approver mode", { exact: true }).selectOption("show_all");
    await page.getByRole("button", { name: "Save routing" }).click();
    await expect(page.getByText("Routing saved.")).toBeVisible();
    await employeePage.goto("/requests/new");
    await expect(employeePage.getByLabel("Approver", { exact: true })).toBeVisible();
  } finally {
    await employeeContext.close();
    await admin.from("profiles").delete().eq("id", userId);
    await admin.auth.admin.deleteUser(userId);
  }
});