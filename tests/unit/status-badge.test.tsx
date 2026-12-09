import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { REQUEST_STATUSES, StatusBadge, type RequestStatus } from "../../src/components/badges";

// #468: `StatusBadge` knew three of the five `public.request_status` members and read its icon map with no
// fallback, so a withdrawn row threw. These assertions are the two halves of the answer — every member
// renders, and the list a page filters by is the same list the badge is built from.
//
// **Why a unit test reads `supabase/migrations/**`.** Same reasoning #448 accepted for the demo roster: the
// enum is defined by the migrations, not by this repo's TypeScript, and a copy of it written here would
// drift from the migrations and prove nothing. `src/lib/database.types.ts` is generated, so nothing in this
// file is the authority on the member list — the SQL is.
const MIGRATIONS = join(process.cwd(), "supabase", "migrations");

function enumMembers(): string[] {
  const found = new Set<string>();
  for (const file of readdirSync(MIGRATIONS)) {
    const sql = readFileSync(join(MIGRATIONS, file), "utf8");
    for (const created of sql.matchAll(/create type public\.request_status as enum \(([^)]*)\)/g))
      for (const value of created[1].split(",")) found.add(value.trim().replace(/'/g, ""));
    for (const added of sql.matchAll(/alter type public\.request_status add value '([a-z_]+)'/g))
      found.add(added[1]);
  }
  return [...found].sort();
}

const ALL = ["pending", "approved", "declined", "withdrawn", "cancelled"] as const;

describe("StatusBadge covers the whole enum", () => {
  it("the migrations do hold five members, so the scan below is not passing on an empty list", () => {
    expect(enumMembers()).toEqual([...ALL].sort());
  });

  it.each(ALL)("%s renders its own word instead of throwing", (status) => {
    const html = renderToStaticMarkup(<StatusBadge status={status as RequestStatus} />);
    const tab = REQUEST_STATUSES.find((s) => s.value === status);
    expect(tab).toBeDefined();
    expect(html).toContain(tab?.label);
    expect(html).not.toContain("undefined");
    expect(html).toContain("<svg");
  });

  it("the badge map has an arm for every member the migrations have added", () => {
    expect([...REQUEST_STATUSES.map((s) => s.value)].sort()).toEqual(enumMembers());
  });

  it.each(["withdrawn", "cancelled"])("%s is neutral, not the colour that means refused", (status) => {
    const html = renderToStaticMarkup(<StatusBadge status={status as RequestStatus} />);
    expect(html).toContain("var(--cancelled-bg)");
    expect(html).toContain("var(--cancelled-text)");
    expect(html).not.toContain("var(--declined-");
    // A tone the tokens file never defines would render an unstyled badge, silently.
    expect(html).not.toMatch(/var\(--(withdrawn|cancelled-status)-/);
  });

  it("the tabs a reader filters by are the five, in the order the badge declares them", () => {
    expect(REQUEST_STATUSES.map((s) => s.value)).toEqual([...ALL]);
    expect(REQUEST_STATUSES.map((s) => s.label)).toEqual(["Pending", "Approved", "Declined", "Withdrawn", "Cancelled"]);
  });

  it("no page casts a status into the badge any more", () => {
    for (const rel of [join("src", "app", "(app)", "page.tsx"), join("src", "app", "(app)", "requests", "page.tsx")]) {
      expect(readFileSync(join(process.cwd(), rel), "utf8"), rel).not.toMatch(/status as "/);
    }
  });
});
