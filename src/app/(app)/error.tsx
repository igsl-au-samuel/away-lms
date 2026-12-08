"use client";

import Link from "next/link";

// #469: without a boundary in this segment, a throw during render landed on Next's default dialog,
// which prints a stack trace and a digest in front of an HR admin and offers them nothing. Nothing
// from `error` reaches the page — the message is the half that can name an internal table, and the
// stack is the half nobody can act on. `console.error` is where it goes instead, so the person with
// the browser's dev tools open can still see what broke.
//
// Retry is the action that works from here: `reset()` re-renders the segment, which asks the server
// again, so a read that failed because the network blinked is fixed by pressing it. The dashboard link
// is not a second option competing with retry — it is the way out when the throw does not go away, and
// without it a permanent defect traps the reader on a page that cannot paint.
export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  console.error(error);

  return (
    <div className="stack">
      <h1 style={{ margin: 0, fontSize: 24 }}>This page didn’t load</h1>
      <p className="alert" role="alert" style={{ margin: 0 }}>
        We couldn’t finish loading this page. Try again, and if it keeps happening the rest of Away is
        still working.
      </p>
      <div>
        <button className="btn" type="button" onClick={reset}>
          Try again
        </button>
      </div>
      <Link href="/">Back to the dashboard</Link>
    </div>
  );
}
