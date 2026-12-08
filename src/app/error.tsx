"use client";

import Link from "next/link";

// #469: the boundary for everything outside the signed-in shell — the (auth) screens, and a throw in
// (app)/layout.tsx itself, which (app)/error.tsx cannot catch because a boundary only sees segments
// below it. Same rule as that one: no `error` text on the page. Different copy, because there is no
// nav here and the reader is not logged in to a dashboard to go back to.
export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  console.error(error);

  return (
    <div className="stack" style={{ padding: "var(--space-6)" }}>
      <h1 style={{ margin: 0, fontSize: 24 }}>This page didn’t load</h1>
      <p className="alert" role="alert" style={{ margin: 0 }}>
        We couldn’t finish loading this page. Try again, or come back to sign in.
      </p>
      <div>
        <button className="btn" type="button" onClick={reset}>
          Try again
        </button>
      </div>
      <Link href="/sign-in">Go to sign in</Link>
    </div>
  );
}
