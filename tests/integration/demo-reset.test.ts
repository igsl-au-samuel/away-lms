// D4, SC-007: loading (and reloading) the demo never changes a real row.
// D7 adds the audit log to that promise: real entries stay byte-identical and demo entries survive.
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { loadDemo, removeDemo } from "../../src/server/demo/loader";
import { DEMO_EMPLOYEES, DEMO_REQUESTS } from "../../src/server/demo/roster";
import { cleanupUsers, createTestUser, secretClient, signedInClient, type Db } from "./helpers";

const DEMO_PASSWORD = `Demo-${randomUUID()}`;

afterAll(async () => {
  await removeDemo(secretClient());
  await cleanupUsers();
});

async function demoIds(admin: Db): Promise<Set<string>> {
  const { data, error } = await admin.from("profiles").select("id").eq("is_demo", true);
  if (error) throw error;
  return new Set(data.map((r) => r.id));
}

/**
 * Every real row of the three tables, sorted, plus this employee's own audit entries.
 *
 * The fourth table in here used to be `allowance_changes`. A039 redirected an allowance change
 * into `audit_log` and A046 dropped the table, so D4's promise about *the record of a change* is
 * now a promise about entries — which is why the snapshot reads the log rather than losing a
 * fourth of what it covers. Two details travel with that: the read goes through the admin session
 * and not the secret key, because the log grants select to nothing the key holds (the D7 block
 * below proves it with a 42501), and it is scoped to one subject rather than "every real entry",
 * so a test running in another file cannot move the snapshot between the two calls.
 */
async function realRows(admin: Db, session: Db, subjectId: string): Promise<string> {
  const demo = await demoIds(admin);
  const isReal = (userId: string | null) => userId === null || !demo.has(userId);

  const profiles = await admin.from("profiles").select("*").order("id");
  const requests = await admin.from("leave_requests").select("*").order("id");
  const overrides = await admin.from("allowance_overrides").select("*").order("user_id").order("leave_type_id").order("year");
  const audit = await session.from("audit_log").select("*").eq("subject_id", subjectId).order("id");
  for (const r of [profiles, requests, overrides, audit]) if (r.error) throw r.error;

  return JSON.stringify({
    profiles: profiles.data!.filter((r) => !r.is_demo),
    leave_requests: requests.data!.filter((r) => isReal(r.user_id)),
    allowance_overrides: overrides.data!.filter((r) => isReal(r.user_id)),
    audit_log: audit.data,
  });
}

describe("demo reset (D4)", () => {
  it("loads the demo twice and leaves every real row byte-identical", async () => {
    const admin = secretClient();
    const adminUser = await createTestUser("admin");
    const decider = await signedInClient(adminUser.email, adminUser.password);

    // Real rows of every kind, so there is something to protect.
    const real = await createTestUser("employee");
    const realClient = await signedInClient(real.email, real.password);
    const { data: types } = await admin.from("leave_types").select("id, name, is_capped").eq("is_active", true);
    const annual = types!.find((t) => t.is_capped)!;
    const submitted = await realClient.rpc("submit_leave_request", {
      p_leave_type_id: annual.id,
      p_start: "2026-08-03",
      p_end: "2026-08-04",
      p_approver_id: adminUser.id,
    });
    expect(submitted.error).toBeNull();
    const override = await decider.rpc("admin_set_allowance", {
      p_user_id: real.id,
      p_leave_type_id: annual.id,
      p_year: 2026,
      p_days: 22,
      p_reason: "Integration test",
    });
    expect(override.error).toBeNull();

    const before = await realRows(admin, decider, real.id);

    const first = await loadDemo({ admin, decider, deciderId: adminUser.id, password: DEMO_PASSWORD });
    expect(first).toEqual({ users: DEMO_EMPLOYEES.length, requests: DEMO_REQUESTS.length });
    const firstIds = await demoIds(admin);
    expect(firstIds.size).toBe(DEMO_EMPLOYEES.length);

    const second = await loadDemo({ admin, decider, deciderId: adminUser.id, password: DEMO_PASSWORD });
    expect(second).toEqual(first);
    const secondIds = await demoIds(admin);
    expect(secondIds.size).toBe(DEMO_EMPLOYEES.length);
    // A reset replaces the demo users rather than piling up new ones.
    expect([...secondIds].some((id) => firstIds.has(id))).toBe(false);

    expect(await realRows(admin, decider, real.id)).toBe(before);
  });

  it("creates demo requests in every status, decided by the decider", async () => {
    const admin = secretClient();
    const demo = [...(await demoIds(admin))];
    const { data, error } = await admin
      .from("leave_requests")
      .select("status, decided_by, working_days")
      .in("user_id", demo);
    expect(error).toBeNull();
    expect(data).toHaveLength(DEMO_REQUESTS.length);
    expect(new Set(data!.map((r) => r.status))).toEqual(new Set(["pending", "approved", "declined"]));
    for (const r of data!) {
      expect(Number(r.working_days)).toBeGreaterThan(0);
      if (r.status !== "pending") expect(r.decided_by).not.toBeNull();
    }
  });

  it("lets a demo employee sign in with the supplied password", async () => {
    const email = DEMO_EMPLOYEES[0].email;
    await expect(signedInClient(email, DEMO_PASSWORD)).resolves.toBeDefined();
  });

  it("refuses a password shorter than 10 characters", async () => {
    const adminUser = await createTestUser("admin");
    const decider = await signedInClient(adminUser.email, adminUser.password);
    await expect(loadDemo({ admin: secretClient(), decider, deciderId: adminUser.id, password: "short" })).rejects.toThrow();
  });
});

// D7, FR-021/SC-007: the demo shares the audit log with the real entries, and neither a reset
// nor a removal may rewrite or delete one. Read through an admin session, because the secret
// key holds no select grant on the log.
describe("demo audit rows (D7)", () => {
  it("loads, resets and removes the demo without rewriting or losing an entry", async () => {
    const admin = secretClient();
    const adminUser = await createTestUser("admin");
    const decider = await signedInClient(adminUser.email, adminUser.password);

    // One real request, so a non-demo entry exists before the demo is touched.
    const real = await createTestUser("employee");
    const realClient = await signedInClient(real.email, real.password);
    const { data: types } = await admin.from("leave_types").select("id, is_capped").eq("is_active", true);
    const annual = types!.find((t) => t.is_capped)!;
    const submitted = await realClient.rpc("submit_leave_request", {
      p_leave_type_id: annual.id,
      p_start: "2026-08-10",
      p_end: "2026-08-11",
      p_approver_id: adminUser.id,
    });
    expect(submitted.error).toBeNull();

    async function entries(demo: boolean) {
      const { data, error } = await decider
        .from("audit_log")
        .select("*")
        .eq("is_demo", demo)
        .order("id");
      if (error) throw error;
      return data!;
    }
    const keptEntries = (before: { id: number }[], after: { id: number }[]) =>
      before.filter((entry) => !after.some((row) => row.id === entry.id));

    const blocked = await admin.from("audit_log").select("*");
    expect(blocked.error?.code).toBe("42501");

    const realBefore = JSON.stringify(await entries(false));
    expect(JSON.parse(realBefore)).not.toHaveLength(0);

    const first = await loadDemo({ admin, decider, deciderId: adminUser.id, password: DEMO_PASSWORD });
    const demoLoaded = await entries(true);
    expect(demoLoaded.length).toBeGreaterThan(0);
    // Every entry the demo produced is flagged, so the Audit page can hide them as one set.
    expect(new Set(demoLoaded.map((entry) => entry.is_demo))).toEqual(new Set([true]));
    // D6: the loader creates the demo people with the secret key, so no name appears as author.
    expect(demoLoaded.some((entry) => entry.action === "user_created" && entry.actor_name === "System")).toBe(true);
    expect(demoLoaded.some((entry) => entry.action === "request_submitted")).toBe(true);

    // A reset drops the demo people and their requests, then writes them again.
    expect(await loadDemo({ admin, decider, deciderId: adminUser.id, password: DEMO_PASSWORD })).toEqual(first);
    const demoReset = await entries(true);
    expect(keptEntries(demoLoaded, demoReset)).toHaveLength(0);
    expect(demoReset.length).toBeGreaterThan(demoLoaded.length);
    expect(JSON.stringify(await entries(false))).toBe(realBefore);

    expect(await removeDemo(admin)).toBe(DEMO_EMPLOYEES.length);
    const demoAfterRemove = await entries(true);
    expect(keptEntries(demoReset, demoAfterRemove)).toHaveLength(0);
    // The people are gone; what they did in the log stays, still flagged as demo.
    expect(new Set(demoAfterRemove.map((entry) => entry.is_demo))).toEqual(new Set([true]));
    expect(JSON.stringify(await entries(false))).toBe(realBefore);
  });
});
