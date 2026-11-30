import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

// #216: getViewer verifies the token locally against a per-isolate JWKS cache instead of
// asking Auth for the user again. These tests hold the client's two calls apart so the
// "one subrequest for identity" property is measured, not assumed.
const getClaims = vi.fn();
const whoami = vi.fn();
const client = { auth: { getClaims }, rpc: whoami };

const VIEWER = {
  id: "u1",
  full_name: "Eden Employee",
  email: "eden@away.test",
  role: "employee",
  region_code: "QLD",
  timezone: "Australia/Brisbane",
  is_active: true,
  is_demo: false,
};

const KEYS = [{ kty: "EC", kid: "k1", crv: "P-256", x: "x", y: "y" }];
const URL = "https://project.supabase.co/auth/v1/.well-known/jwks.json";

function jwksResponse() {
  return new Response(JSON.stringify({ keys: KEYS }), { status: 200 });
}

let getViewer: typeof import("../../src/server/auth").getViewer;

beforeEach(async () => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://project.supabase.co";
  // The JWKS cache is module state; a fresh module is a fresh isolate.
  vi.resetModules();
  getViewer = (await import("../../src/server/auth")).getViewer;
  getClaims.mockResolvedValue({ data: { claims: { sub: "u1" } }, error: null });
  whoami.mockResolvedValue({ data: VIEWER, error: null });
});

describe("getViewer", () => {
  it("verifies the token locally, then asks the database once for the profile", async () => {
    const fetchMock = vi.fn(async () => jwksResponse());
    vi.stubGlobal("fetch", fetchMock);

    await expect(getViewer(client as unknown as Parameters<typeof getViewer>[0])).resolves.toEqual(VIEWER);
    expect(fetchMock).toHaveBeenCalledWith(URL);
    expect(getClaims).toHaveBeenCalledWith(undefined, { jwks: { keys: KEYS } });
    expect(whoami).toHaveBeenCalledTimes(1);
  });

  it("returns null without a database call when the token does not verify", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jwksResponse()));
    getClaims.mockResolvedValue({ data: null, error: null });

    await expect(getViewer(client as unknown as Parameters<typeof getViewer>[0])).resolves.toBeNull();
    expect(whoami).not.toHaveBeenCalled();
  });

  it("returns null when the key set cannot be fetched", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("unavailable", { status: 503 })));

    await expect(getViewer(client as unknown as Parameters<typeof getViewer>[0])).resolves.toBeNull();
    expect(getClaims).not.toHaveBeenCalled();
  });

  it("fetches the key set once per isolate, not once per request", async () => {
    const fetchMock = vi.fn(async () => jwksResponse());
    vi.stubGlobal("fetch", fetchMock);

    await getViewer(client as unknown as Parameters<typeof getViewer>[0]);
    await getViewer(client as unknown as Parameters<typeof getViewer>[0]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
