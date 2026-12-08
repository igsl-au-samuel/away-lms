// #469: every app page awaits several database reads, so on a slow connection the content area was
// simply empty until the reads landed — indistinguishable from a dead tab. This fallback sits inside
// (app)/layout.tsx, so the sidebar and the mobile top/bottom bars stay painted and only the content
// changes, which is the part that has to look alive.
//
// role="status" is an implicit polite live region: a screen reader announces the words once when the
// fallback appears instead of re-reading the page. The text is visible rather than .sr-only because
// the sighted problem is the same one, and a placeholder bar would be decoration — nothing in this
// repo shimmers, and an animation needs a prefers-reduced-motion answer for no extra information.
export default function AppLoading() {
  return (
    <div className="stack" role="status">
      <p className="muted" style={{ margin: 0 }}>
        Loading…
      </p>
    </div>
  );
}
