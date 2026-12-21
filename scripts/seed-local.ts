/**
 * Seeds a local admin, manager and two employees, in one shared team (#483: visibility is
 * team-scoped, so without it the manager sees nobody). Local stack only.
 * Creates what is missing and leaves what is already there alone: a `profiles` row this script did not
 * write is somebody's test state, not a row to correct (#369).
 * Usage: npm run seed:local -- --password <pw>   (or omit the flag to be prompted)
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY (from `supabase status`).
 */
import { createClient } from "@supabase/supabase-js";
import { createInterface } from "node:readline/promises";
import type { Database } from "../src/lib/database.types";
import { isLocalSupabaseUrl } from "./lib/local-guard";
import { planProfileWrite } from "./lib/seed-profile";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;

if (!isLocalSupabaseUrl(url)) {
  console.error(`Refusing to seed: ${url ?? "(no URL)"} is not a local Supabase URL.`);
  process.exit(1);
}
if (!secret) {
  console.error("SUPABASE_SECRET_KEY is not set.");
  process.exit(1);
}

async function getPassword(): Promise<string> {
  const i = process.argv.indexOf("--password");
  if (i !== -1 && process.argv[i + 1]) return process.argv[i + 1];
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const pw = await rl.question("Password for seeded users: ");
  rl.close();
  return pw;
}

const USERS = [
  { email: "admin@away.test", full_name: "Alex Admin", role: "admin" },
  { email: "manager@away.test", full_name: "Morgan Manager", role: "manager" },
  { email: "employee1@away.test", full_name: "Eden Employee", role: "employee" },
  { email: "employee2@away.test", full_name: "Emery Employee", role: "employee" },
] as const;

async function main() {
  const password = await getPassword();
  if (password.length < 8) {
    console.error("Password must be at least 8 characters.");
    process.exit(1);
  }
  const supabase = createClient<Database>(url!, secret!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const ids: { id: string; role: string }[] = [];
  for (const u of USERS) {
    let id: string | undefined;
    const created = await supabase.auth.admin.createUser({
      email: u.email,
      password,
      email_confirm: true,
    });
    if (created.error) {
      const list = await supabase.auth.admin.listUsers({ perPage: 1000 });
      id = list.data.users.find((x) => x.email === u.email)?.id;
      if (!id) throw created.error;
    } else {
      id = created.data.user.id;
    }
    ids.push({ id, role: u.role });
    const payload = {
      id,
      email: u.email,
      full_name: u.full_name,
      role: u.role,
      region_code: "QLD",
      timezone: "Australia/Brisbane",
    };
    // Read the row first, and read only the columns the decision is about. `maybeSingle` rather than
    // `single` because an auth account with no profile is the case this script exists to fix — `/sign-in`
    // sends it to `?error=no_profile` — and it is not an error.
    const existing = await supabase
      .from("profiles")
      .select("email, full_name, role, region_code, timezone")
      .eq("id", id)
      .maybeSingle();
    if (existing.error) throw existing.error;

    const plan = planProfileWrite(payload, existing.data);
    if (plan.row) {
      const { error } = await supabase.from("profiles").insert(plan.row);
      if (error) throw error;
    }
    console.log(plan.line);
  }

  // #483 scoped the calendar and approvers' table reads to shared teams, so the four seeded
  // accounts need one team or the manager sees nobody. Same #369 rule as the profiles: create
  // what is missing, leave an existing team's roster exactly as somebody left it.
  const teamName = "Seeded team";
  const existingTeam = await supabase.from("teams").select("id").eq("name", teamName).maybeSingle();
  if (existingTeam.error) throw existingTeam.error;
  if (existingTeam.data) {
    console.log(`left team as is: ${teamName}`);
  } else {
    const team = await supabase.from("teams").insert({ name: teamName }).select("id").single();
    if (team.error) throw team.error;
    const { error } = await supabase.from("team_members").insert(
      ids.map((u) => ({ team_id: team.data.id, user_id: u.id, is_manager: u.role === "manager" })),
    );
    if (error) throw error;
    console.log(`created team: ${teamName} — ${ids.length} members`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
