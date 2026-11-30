import "server-only";
import type { JWK, SupabaseClient } from "@supabase/supabase-js";
import { cache } from "react";
import { createClient } from "../lib/supabase/server";
import type { Database } from "../lib/database.types";

export type Viewer = {
  id: string;
  full_name: string;
  email: string;
  role: Database["public"]["Enums"]["app_role"];
  region_code: string;
  timezone: string;
  is_active: boolean;
  is_demo: boolean;
};

/**
 * The project's public signing keys, cached per isolate. `getClaims()` verifies the token
 * against them locally; without them each request's freshly built client fetches the JWKS
 * itself, which is the round trip this cache exists to remove (auth-js caches the set on the
 * client, and a server client lives for one request). Ten minutes matches auth-js's own TTL;
 * a rotated key still verifies, because a `kid` missing from the supplied set makes
 * `getClaims()` fetch the live JWKS on its own.
 */
export const JWKS_TTL_MS = 10 * 60 * 1000;
let jwks: { keys: JWK[] } | null = null;
let jwksFetchedAt = 0;

async function projectJwks(): Promise<{ keys: JWK[] }> {
  if (jwks && Date.now() - jwksFetchedAt < JWKS_TTL_MS) return jwks;
  const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/.well-known/jwks.json`);
  if (!res.ok) throw new Error(`jwks fetch failed with ${res.status}`);
  jwks = (await res.json()) as { keys: JWK[] };
  jwksFetchedAt = Date.now();
  return jwks;
}

/**
 * Current user's profile via whoami(), or null (signed out, no profile, inactive).
 * The token is verified locally — the proxy has already refreshed it against Auth — and the
 * profile query is the only Supabase call a signed-in page still makes for identity (#216).
 */
export async function getViewer(client?: SupabaseClient<Database>): Promise<Viewer | null> {
  const supabase = client ?? (await createClient());
  try {
    const { data } = await supabase.auth.getClaims(undefined, { jwks: await projectJwks() });
    if (!data?.claims) return null;
  } catch {
    return null;
  }
  const { data } = await supabase.rpc("whoami");
  return (data as Viewer | null) ?? null;
}

/** Returns the viewer if they are an admin, otherwise throws `not_allowed`. */
export async function assertAdmin(client: SupabaseClient<Database>): Promise<Viewer> {
  const viewer = await getViewer(client);
  if (!viewer || viewer.role !== "admin") throw new Error("not_allowed");
  return viewer;
}

/** For Server Actions. */
export async function requireAdmin(): Promise<Viewer> {
  return assertAdmin(await createClient());
}

/** One whoami() per request for layouts and pages. */
export const getRequestViewer = cache(() => getViewer());

/** For admin pages: the viewer if they are an admin, else null. A layout alone is not a security boundary. */
export async function getAdminViewer(): Promise<Viewer | null> {
  const viewer = await getRequestViewer();
  return viewer?.role === "admin" ? viewer : null;
}

/**
 * For approver pages (`/approvals`, `/reports`): the viewer if they are an active manager or admin, else
 * null. This is the TypeScript spelling of `private.is_approver()`, and keeping it here rather than
 * re-writing the role test per page is what stops the app's definition of "approver" drifting from the
 * database's. `getViewer` already returns null for an inactive profile, so only the role is left to ask.
 */
export async function getApproverViewer(): Promise<Viewer | null> {
  const viewer = await getRequestViewer();
  return viewer && (viewer.role === "manager" || viewer.role === "admin") ? viewer : null;
}
