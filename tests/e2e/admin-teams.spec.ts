import { SEEDED, expect, test } from "./fixtures";

// #483 PR B: the admin teams screen drives the five team RPCs end to end. The role refusals live in
// access.spec.ts (/admin/teams is in ADMIN_PAGES); this file is the allowed half, through the UI.
test("an admin creates a team, staffs it, renames it and deletes it", async ({ page, login }) => {
  const stamp = Date.now();
  const name = `Crew ${stamp}`;
  const renamed = `Crew ${stamp} north`;
  const member = SEEDED.employee1.name;

  await login(SEEDED.admin);
  await page.goto("/admin/teams");
  await expect(page.getByRole("heading", { name: "Teams", level: 1 })).toBeVisible();

  await page.getByRole("region", { name: "Add a team" }).getByLabel("Name").fill(name);
  await page.getByRole("button", { name: "Add team" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Team added." })).toBeVisible();

  const team = page.getByRole("region", { name });
  await expect(team).toBeVisible();
  await team.getByLabel("Add a member").selectOption({ label: member });
  await team.getByRole("button", { name: "Add", exact: true }).click();
  await expect(team.getByRole("status").filter({ hasText: "Member added." })).toBeVisible();
  await expect(team.getByText(member)).toBeVisible();

  // The checkbox is controlled by the server's row: it only flips once the action round trip
  // revalidates the page, so `.check()` (which asserts state immediately) cannot work here.
  const managerToggle = team.getByRole("checkbox", { name: `Team manager: ${member}` });
  await managerToggle.click();
  await expect(managerToggle).toBeChecked();
  await expect(team.getByRole("status").filter({ hasText: "Manager added." })).toBeVisible();

  await team.getByText("Rename or delete").click();
  await team.getByLabel("Name").fill(renamed);
  await team.getByRole("button", { name: "Save", exact: true }).click();
  await expect(team.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  await expect(page.getByRole("heading", { name: renamed })).toBeVisible();

  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: `Delete the team ${renamed}` }).click();
  // The card's disappearance is the confirmation: a success message inside it would unmount too.
  await expect(page.getByRole("region", { name: renamed })).toHaveCount(0);
});

test("a duplicate team name is refused with the RPC's copy", async ({ page, login }) => {
  const stamp = Date.now();
  const name = `Crew ${stamp}`;
  await login(SEEDED.admin);
  await page.goto("/admin/teams");

  const create = page.getByRole("region", { name: "Add a team" });
  await create.getByLabel("Name").fill(name);
  await create.getByRole("button", { name: "Add team" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Team added." })).toBeVisible();

  try {
    await create.getByLabel("Name").fill(name);
    await create.getByRole("button", { name: "Add team" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "A team with that name already exists." })).toBeVisible();
  } finally {
    const team = page.getByRole("region", { name });
    await team.getByText("Rename or delete").click();
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: `Delete the team ${name}` }).click();
    await expect(page.getByRole("region", { name })).toHaveCount(0);
  }
});