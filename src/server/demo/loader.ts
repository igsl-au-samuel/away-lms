import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../lib/database.types";
import { DEMO_EMAIL_DOMAIN, DEMO_EMPLOYEES, DEMO_REQUESTS, type DemoRequest } from "./roster";

type Db = SupabaseClient<Database>;

export type LoadDemoOptions = {
  /** Secret-key client: auth admin API and the demo `profiles` inserts. */
  admin: Db;
  /** A signed-in admin's client. Records the approve and decline decisions. */
  decider: Db;
  /** The decider's user id: demo requests route to them as their approver (#486). */
  deciderId: string;
  /** Sign-in password for every demo user. Used, never stored or logged. */
  password: string;
  /** The day the demo is loaded (YYYY-MM-DD). Defaults to today (UTC). */
  today?: string;
  /** A fresh, signed-out client for each demo user. Defaults to the publishable key. */
  newUserClient?: () => Db;
};

export const DEMO_PASSWORD_MIN = 10;

/** Every step a load can break at, in the order it can break at it. */
export const DEMO_LOAD_STAGES = [
  "password too short",
  "profile lookup",
  "user lookup",
  "user delete",
  "team delete",
  "leave type lookup",
  "no active leave type",
  "user create",
  "profile insert",
  "team insert",
  "team membership",
  "sign-in",
  "request submit",
  "decision",
] as const;

export type DemoLoadStage = (typeof DEMO_LOAD_STAGES)[number];

/**
 * A demo load that got as far as step `stage` and no further. The message is for whoever is
 * reading a stack trace; `stage` is the part that is safe to log, because the provider text can
 * echo a row value (`duplicate key … DETAIL: Key (email)=(…)`).
 */
export class DemoLoadError extends Error {
  constructor(
    readonly stage: DemoLoadStage,
    message: string,
  ) {
    super(message);
    this.name = "DemoLoadError";
  }
}

/** What a failed load may say out loud: the step, or `unexpected` when it isn't one of ours. */
export function demoLoadStage(error: unknown): DemoLoadStage | "unexpected" {
  return error instanceof DemoLoadError ? error.stage : "unexpected";
}

/**
 * The first stage that can only be reached once `removeDemo` has started deleting the previous
 * roster. Before it the old demo is intact and a retry is optional; at or after it the demo is
 * absent or half-built and loading again is the only fix.
 */
const FIRST_DESTRUCTIVE: DemoLoadStage = "user delete";

/**
 * Whether a failure at `stage` can have taken the previous demo with it. An `unexpected` error
 * counts as destructive: it could have been thrown anywhere, including mid-delete, so the safer
 * thing to tell an admin is that the demo may be incomplete rather than that nothing changed.
 */
export function demoLoadTookOldRoster(stage: DemoLoadStage | "unexpected"): boolean {
  return stage === "unexpected" || DEMO_LOAD_STAGES.indexOf(stage) >= DEMO_LOAD_STAGES.indexOf(FIRST_DESTRUCTIVE);
}

const isDemoEmail = (email: string | undefined) => !!email && email.toLowerCase().endsWith(`@${DEMO_EMAIL_DOMAIN}`);

function defaultUserClient(): Db {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

function check<T>(res: { data: T | null; error: { message: string } | null }, what: DemoLoadStage): T {
  if (res.error) throw new DemoLoadError(what, `Demo ${what} failed: ${res.error.message}`);
  return res.data as T;
}

/**
 * Ids of every demo account: profiles flagged `is_demo`, plus demo-domain auth users
 * left without a profile by an interrupted load. A demo-domain account with a real
 * profile is not touched.
 */
async function demoUserIds(admin: Db): Promise<string[]> {
  const flagged = check(await admin.from("profiles").select("id").eq("is_demo", true), "profile lookup");
  const ids = new Set(flagged.map((p) => p.id));

  const domainUsers: string[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new DemoLoadError("user lookup", `Demo user lookup failed: ${error.message}`);
    for (const u of data.users) if (isDemoEmail(u.email) && !ids.has(u.id)) domainUsers.push(u.id);
    if (data.users.length < 1000) break;
  }
  if (domainUsers.length) {
    // Only ids that have no profile at all: never a real profile.
    const withProfile = check(await admin.from("profiles").select("id").in("id", domainUsers), "profile lookup");
    const taken = new Set(withProfile.map((p) => p.id));
    for (const id of domainUsers) if (!taken.has(id)) ids.add(id);
  }
  return [...ids];
}

/** Deletes every demo account. Their profiles, requests and allowances cascade. */
export async function removeDemo(admin: Db): Promise<number> {
  const ids = await demoUserIds(admin);
  for (const id of ids) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) throw new DemoLoadError("user delete", `Demo user delete failed: ${error.message}`);
  }
  // The demo team goes by its flag, after its people: memberships cascade from the
  // user deletes above, and this removes the team itself. A real person an admin
  // had added to the demo team loses that membership with it — the team is demo
  // data, and mixing real people into it is the admin's mistake to undo.
  const { error } = await admin.from("teams").delete().eq("is_demo", true);
  if (error) throw new DemoLoadError("team delete", `Demo team delete failed: ${error.message}`);
  return ids.length;
}

const DAY_MS = 86_400_000;
const toIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** The request's dates for a load on `today`, pushed `shiftWeeks` later. */
export function demoRequestDates(r: DemoRequest, today: string, shiftWeeks = 0): { start: string; end: string } {
  const t = Date.parse(`${today}T00:00:00Z`);
  const monday = t - ((new Date(t).getUTCDay() + 6) % 7) * DAY_MS;
  const start = monday + ((r.weekOffset + shiftWeeks) * 7 + r.weekday - 1) * DAY_MS;
  let end = start + (r.workdays - 1) * DAY_MS;
  // A request can't span two leave years: stop it on 31 December.
  const startYear = new Date(start).getUTCFullYear();
  if (new Date(end).getUTCFullYear() !== startYear) end = Date.UTC(startYear, 11, 31);
  return { start: toIso(start), end: toIso(end) };
}

/** A week of public holidays (late December) can leave no working days: try later weeks. */
const RETRYABLE = new Set(["no_working_days"]);
const MAX_SHIFTS = 3;

/**
 * Deletes the existing demo users, then creates the roster: auth users with the given
 * password, `is_demo` profiles, requests submitted by each demo user through
 * `submit_leave_request`, and decisions recorded by `decider` through
 * `decide_leave_request`. Never reads or writes a non-demo row (SC-007).
 *
 * Every failure it raises is a `DemoLoadError`, so the caller can say which step broke without
 * repeating the provider's text. #214: a load that dies part way has already deleted the previous
 * demo, and until the stage existed all anyone saw was "Something went wrong".
 */
export async function loadDemo(opts: LoadDemoOptions): Promise<{ users: number; requests: number }> {
  const { admin, decider, password } = opts;
  if (password.length < DEMO_PASSWORD_MIN) {
    throw new DemoLoadError(
      "password too short",
      `The demo password must be at least ${DEMO_PASSWORD_MIN} characters.`,
    );
  }
  const today = opts.today ?? new Date().toISOString().slice(0, 10);
  const newUserClient = opts.newUserClient ?? defaultUserClient;

  await removeDemo(admin);

  const types = check(await admin.from("leave_types").select("id, name, is_active, sort_order").order("sort_order"), "leave type lookup");
  const active = types.filter((t) => t.is_active);
  if (active.length === 0) throw new DemoLoadError("no active leave type", "There is no active leave type to request.");
  const typeId = (name: string) => (active.find((t) => t.name === name) ?? active[0]).id;

  // Calls are kept few on purpose: a Worker on the free plan gets 50 subrequests per invocation.
  // A reset makes 45 (39 on a first load, then one per demo user it deletes) and the admin guard
  // in front of it makes 2 more: 47. A no_working_days retry adds one call per retry and the loop
  // allows three per request: 83 on a reset (77 on a first load), neither of which can fit — so
  // the roster's dates are held to a calendar that
  // never forces a retry (tests/unit/demo-roster-calendar.test.ts) and the arithmetic is pinned in
  // tests/unit/demo-load.test.ts, which goes red if the roster grows. One profile insert for all,
  // one team insert and one membership insert beside it.
  const ids: string[] = [];
  for (const employee of DEMO_EMPLOYEES) {
    const created = await admin.auth.admin.createUser({ email: employee.email, password, email_confirm: true });
    if (created.error || !created.data.user) throw new DemoLoadError("user create", `Demo user create failed: ${created.error?.message}`);
    ids.push(created.data.user.id);
  }
  check(
    await admin.from("profiles").insert(
      DEMO_EMPLOYEES.map((e, i) => ({
        id: ids[i],
        email: e.email,
        full_name: e.full_name,
        role: "employee" as const,
        region_code: e.region_code,
        timezone: e.timezone,
        is_demo: true,
        approver_mode: "show_all" as const,
      })),
    ),
    "profile insert",
  );

  // One team for the whole roster, so the demo calendar shows colleagues the way it
  // did before #483 scoped it. The id is minted here rather than read back from the
  // insert: a returning select would be one more subrequest the budget cannot spare.
  const teamId = crypto.randomUUID();
  check(
    await admin.from("teams").insert({ id: teamId, name: "Demo team", is_demo: true }),
    "team insert",
  );
  check(
    await admin.from("team_members").insert(ids.map((id) => ({ team_id: teamId, user_id: id }))),
    "team membership",
  );

  let requests = 0;
  for (const employee of DEMO_EMPLOYEES) {
    // In-memory session, dropped with the client: no sign-out call needed.
    const client = newUserClient();
    const signIn = await client.auth.signInWithPassword({ email: employee.email, password });
    if (signIn.error) throw new DemoLoadError("sign-in", `Demo sign-in failed: ${signIn.error.message}`);

    for (const r of DEMO_REQUESTS.filter((x) => x.email === employee.email)) {
      let submitted: Database["public"]["Tables"]["leave_requests"]["Row"] | null = null;
      for (let shift = 0; !submitted; shift++) {
        const { start, end } = demoRequestDates(r, today, shift);
        const res = await client.rpc("submit_leave_request", {
          p_leave_type_id: typeId(r.leaveType),
          p_start: start,
          p_end: end,
          p_note: r.note,
          p_approver_id: opts.deciderId,
        });
        if (!res.error) submitted = res.data;
        else if (!RETRYABLE.has(res.error.message) || shift >= MAX_SHIFTS) {
          throw new DemoLoadError("request submit", `Demo request failed: ${res.error.message}`);
        }
      }
      requests++;

      if (r.status !== "pending") {
        check(
          await decider.rpc("decide_leave_request", {
            p_request_id: submitted.id,
            p_outcome: r.status,
            p_comment: r.comment,
          }),
          "decision",
        );
      }
    }
  }

  return { users: DEMO_EMPLOYEES.length, requests };
}
