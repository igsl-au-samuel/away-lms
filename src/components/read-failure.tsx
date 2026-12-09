// #471: eleven server pages said "We couldn't load X. Try again shortly." That sentence hands the work
// to the app and leaves the reader waiting, when the one thing that helps is asking again *now*. The
// app already had the right shape — `AuditRetry` in `src/components/audit/audit-states.tsx` renders a
// failure with a Try again link — but it lives in the audit folder with audit wording, so the shared
// copy of it goes here and the two pages keep their own nouns.
//
// A plain `<a>` and not `next/link`, for the same reason `AuditRetry` gives: a client-side navigation
// can be answered from the router cache, and a retry that re-shows the cached failure is worse than no
// retry at all. This has to re-ask the server, so it is a document navigation.
//
// `href` is the *current view* of the page — the month, the status tab, the year — because the reader
// who asked for December's calendar and got nothing should retry December, not the default month. A
// page builds it from the params it already parsed for its own tabs.
//
// `what` is the noun phrase after "We couldn't": "load the approval queue". Kept as one string so the
// sentence reads as one sentence and every page's failure matches the next.
export function ReadFailure({ what, href }: { what: string; href: string }) {
  return (
    <p className="alert" role="alert">
      We couldn’t {what}. <a href={href}>Try again</a>
    </p>
  );
}
