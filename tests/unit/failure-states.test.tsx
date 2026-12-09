import { readdirSync, readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ReadFailure } from "../../src/components/read-failure";

// #471 is mostly copy, and the copy is decided in server components that need a live Supabase read to
// render. So half of this file asserts the one component's markup, and the other half reads the pages as
// text to hold the *shape* the issue asks for: a retry instead of a wait, and a failed read that cannot be
// quietly re-drawn as an empty list. Those scans fail on regression the same way a render test would; they
// cannot prove a page renders correctly, and the `db` and `e2e` checks remain the ones that do that.
const source = (rel: string) => readFileSync(new URL(`../../src/${rel}`, import.meta.url), "utf8");

type Found = { rel: string; text: string };

function tsxUnder(dir: URL, prefix: string): Found[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? tsxUnder(new URL(`${entry.name}/`, dir), `${prefix}/${entry.name}`)
      : [{ rel: `${prefix}/${entry.name}`, text: source(`app${prefix}/${entry.name}`) }],
  );
}

describe("the shared read failure", () => {
  const html = renderToStaticMarkup(<ReadFailure what="load the approval queue" href="/approvals?status=pending" />);

  it("looks and is announced like a failure", () => {
    expect(html).toContain('class="alert"');
    expect(html).toContain('role="alert"');
  });

  it("puts a link to the view that failed on the page", () => {
    expect(html).toContain('href="/approvals?status=pending"');
    expect(html).toContain(">Try again<");
  });

  it("names what failed and never asks the reader to wait", () => {
    expect(html).toContain("load the approval queue");
    expect(html).not.toMatch(/shortly|later/i);
  });
});

describe("no page under src/app tells the reader to wait", () => {
  const pages = tsxUnder(new URL("../../src/app/", import.meta.url), "");

  it("walked the whole route tree", () => {
    expect(pages.length).toBeGreaterThan(20);
  });

  it.each(pages.map((p) => [p.rel, p.text]))("%s carries no dead-end copy", (_rel, text) => {
    expect(text).not.toContain("Try again shortly");
  });
});

describe("the three states stay three states", () => {
  it("/admin/users guards both reads it makes", () => {
    const page = source("app/(app)/admin/users/page.tsx");
    expect(page).toContain("people.error");
    expect(page).toContain("regions.error");
    // An unguarded render of the failed read is exactly the empty table the issue is about.
    expect(page).toContain("{people.error ? (");
  });

  it("/requests/new splits a failed read from an empty catalogue", () => {
    const page = source("app/(app)/requests/new/page.tsx");
    expect(page).not.toContain("error || !data?.length");
    expect(page).toContain("ReadFailure");
    expect(page).toMatch(/no leave type to pick/i);
  });

  it("an expired link names the two people who can fix it", () => {
    const page = source("app/(auth)/sign-in/page.tsx");
    // Asserted on the new sentence rather than on the absence of the old one, because the old one is
    // quoted in the file's own comment.
    expect(page).toMatch(/use the Forgot password/i);
    expect(page).toMatch(/ask an admin to send you a new one/i);
  });

  it("a refused deactivation is not a footnote", () => {
    expect(source("app/(app)/admin/users/active-toggle.tsx")).toContain('<p role="alert" className="alert">');
  });
});
