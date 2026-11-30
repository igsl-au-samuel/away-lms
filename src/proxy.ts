import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "./lib/database.types";

/** Names and shapes only — never values; the value is a session credential. */
function describeAuthCookies(request: NextRequest): string {
  const parts = request.cookies
    .getAll()
    .filter((cookie) => cookie.name.includes("-auth-token") && !cookie.name.includes("-code-verifier"));
  if (parts.length === 0) return "none";
  return parts
    .map(({ name, value }) => {
      let shape = value.length === 0 ? "empty" : "raw";
      let json = "-";
      let keys = "-";
      let exp = "-";
      let payload = value;
      if (value.startsWith("base64-")) {
        shape = "b64";
        try {
          const b64 = value.slice(7).replace(/-/g, "+").replace(/_/g, "/");
          payload = new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
        } catch {
          payload = "";
          json = "bad-b64";
        }
      }
      if (payload) {
        try {
          const parsed = JSON.parse(payload) as Record<string, unknown>;
          json = "ok";
          keys = Object.keys(parsed).join("|");
          if (typeof parsed.expires_at === "number") exp = String(parsed.expires_at);
        } catch {
          json = "bad-json";
        }
      }
      return `${name} len=${value.length} shape=${shape} json=${json} keys=${keys} exp=${exp}`;
    })
    .join("; ");
}

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(list) {
          console.error(
            `[diag] setcookies ${request.nextUrl.pathname}: ${list.map(({ name, value }) => `${name}#${value.length}`).join(",")}`,
          );
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );
  const before = describeAuthCookies(request);
  if (before !== "none") {
    console.error(`[diag] cookie ${request.nextUrl.pathname} now=${Math.floor(Date.now() / 1000)} ${before}`);
  }
  // getUser() validates the token with Auth and refreshes cookies (research R3).
  const { error } = await supabase.auth.getUser();
  if (error) {
    console.error(
      `[diag] proxy ${request.nextUrl.pathname}: ${error.name} code=${(error as { code?: string }).code ?? "-"} status=${(error as { status?: number }).status ?? "-"} msg=${error.message}`,
    );
  }
  return response;
}

export const config = {
  // /mcp and /.well-known authenticate with bearer tokens (or not at all), so skip the cookie round trip.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|mcp(?:/|$)|\\.well-known(?:/|$)).*)"],
};
