import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import AppError from "../../src/app/(app)/error";
import AppLoading from "../../src/app/(app)/loading";
import RootError from "../../src/app/error";

// #469: the two things the issue asks of these boundaries are visible in the markup, so markup is what
// is asserted. That `reset` is handed the click is the "one action that works" criterion; that a
// message never reaches the page is the "no stack trace in front of an HR admin" criterion, and it is
// the assertion that fails first if someone adds `{error.message}` to make the screen more useful.
describe("route states", () => {
  afterEach(() => vi.restoreAllMocks());

  it("the loading fallback marks the content area busy in a live region", () => {
    const html = renderToStaticMarkup(<AppLoading />);
    expect(html).toContain('role="status"');
    expect(html).toContain("Loading");
  });

  it.each([
    ["the signed-in shell", AppError],
    ["outside the shell", RootError],
  ] as const)("%s: retry is the action on screen", (_label, Boundary) => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const html = renderToStaticMarkup(
      <Boundary error={Object.assign(new Error("connect ETIMEDOUT 52.x:5432"), { digest: "abc123" })} reset={() => {}} />,
    );
    expect(html).toContain("<button");
    expect(html).toContain("Try again");
    expect(html).toContain('role="alert"');
    expect(spy).toHaveBeenCalledOnce();
  });

  it.each([
    ["the signed-in shell", AppError],
    ["outside the shell", RootError],
  ] as const)("%s: nothing from the error reaches the page", (_label, Boundary) => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const html = renderToStaticMarkup(
      <Boundary error={Object.assign(new Error("relation \"leave_requests\" does not exist"), { digest: "abc123" })} reset={() => {}} />,
    );
    expect(html).not.toContain("leave_requests");
    expect(html).not.toContain("relation");
    expect(html).not.toContain("abc123");
    expect(html).not.toContain("at AppError");
    expect(spy).toHaveBeenCalledOnce();
  });
});
