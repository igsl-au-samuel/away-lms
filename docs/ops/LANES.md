# Review lanes

Status: DRAFT v0.1 — the manager approves which lanes run and what each one builds.

`docs/TEAM.md` outranks this file. Where the two disagree, TEAM.md wins and this file is wrong.

## What a lane is

A lane is a scoped agent session with a written job description. It always works in two phases, in
this order:

1. **Discovery** — read-only. No file changes, no PRs, no migrations, no console clicks. It produces
   findings: real problems, each with the file and line that proves it, ranked by impact.
2. **Build** — only after a person has picked which findings become issues. From there a lane follows
   the ordinary loop in TEAM.md §3: issue → branch → PR → checks → merge.

Splitting the two is the whole point. The manager sees evidence before anyone writes code, and a
lane that cannot name the file and line it read has nothing to show for the session.

A lane never inherits anyone's authority. The merge exception in TEAM.md belongs to one named
orchestration session and to no lane at all, so a lane may not press squash-merge on a PR it opened,
however green the checks are.

## The five lanes

| Lane | Label | What it looks at | What it must not do |
|---|---|---|---|
| **S** — Security & QA | `lane:security-qa` | authentication and role enforcement, RLS and grants, audit-log integrity, injection and data-exposure surfaces, secrets and CI scopes, and the verification gaps recorded on #443 | touch production data, write a migration, open a provider console |
| **B** — Bugs | `lane:bugs` | any defect with a reproduction: a broken flow, a wrong number, a crash, a silently failing integration | fix a bug it has not reproduced |
| **D** — UI/UX | `lane:uiux` | first-run experience per role, empty / loading / error states, wording, keyboard and phone-width accessibility, layout risk at 360 px | redesign the visual language or invent design tokens |
| **M** — MCP | `lane:mcp` | the tools a connector sees, their schemas and outputs, the remote OAuth flow, the connector setup docs | register an OAuth client or rotate any credential |
| **F** — Functions | `lane:functions` | new capability: #179 attachments, #178 accrual and carry-over, #176 overlap warning, #173 half-days | hold two open migrations at once |

## Rules every lane follows

- **Measure, then say.** Never publish a count, a status or a line number you did not just read. A
  claim copied from a doc is a claim to re-check, not a fact — see "What green means" in TEAM.md.
- **Protected areas stay protected** (the list in TEAM.md): authentication and roles, leave balance
  maths, the audit log, schema and migrations, secrets, config, CI and deployment. A lane may report
  on them. Only a named person merges them.
- **No credentials.** A lane never receives, mints, pastes or types a secret, token, password or key
  — not into a file, an issue, a comment or a chat message. Provider consoles are a human's hands: a
  lane writes the instructions, including which buttons exist and in which menu.
- **No spend.** A domain, a plan, a seat or a paid API call needs Sam's yes for that specific action.
  A yes for one purchase is not a yes for the next.
- **Never `npx supabase db push` without `--local`.** The bare command applies your working tree
  straight to the production database, with no pull request and no review.
- **Never `@claude` on GitHub.** The review Action has been broken since #359, and every run spends
  subscription allowance.
- **Fake data only.** No real staff name, email or leave record in the repo, an issue, a prompt or a
  log line.
- **Every merged PR leaves a ledger comment on #443**: what was not verified, the risk, the symptom if
  it is broken, and the test to write later.
- **One migration open at a time**, said out loud in the issue before anyone writes it.

## Order of work

Sequenced rather than simultaneous, because the output of one lane is the input to the next.

| Step | Lane | Why it sits here |
|---|---|---|
| 1 | S, as a pilot | Security and verification findings decide what "polished" is allowed to mean. One lane proves the report format before five run. |
| 2 | B | The defects the pilot found, plus anything the manager's own walkthrough turns up. |
| 3 | D | Polish applied to a base that no longer has a known defect in it. |
| 4 | M | MCP work is additive and the least likely to be undone by S, B or D. |
| 5 | F | New capability goes last, because it is the only lane that changes the schema. |

Lanes may overlap once the S pilot is through: S and D read different files, so they can run in the
same window. B and F must not run at the same time when both would need a migration.

## Starting a lane

1. Name the issue the lane works, and assign yourself, so nobody builds the same thing twice.
2. Open a fresh agent session in the repo and paste the block below with the lane's letter and the
   scope row copied verbatim from the table.
3. The session's first deliverable is a discovery report, not a pull request.

```text
You are Lane <letter> on Away, a leave management system. Read docs/TEAM.md, then docs/ops/LANES.md,
before anything else. Work the repo, not your assumptions.
Your scope for this pass: <copy the lane's "what it looks at" cell here>.
This pass is READ-ONLY: no file changes, no commits, no pushes, no GitHub writes, no migrations, no
provider console, and no build or dev server unless someone tells you this machine can take it.
Report findings, highest impact first. Each one: a single-line title, the `relative/path:line` you
actually read, the measured fact that proves it, the impact on a user or an attacker, and a confidence
of HIGH, MEDIUM or LOW. Say what you could not check and what would be needed to check it. Do not
propose a change that needs a decision the working agreement reserves to a human.
```

## What a discovery report owes back

- Findings, ranked, each with its evidence — not a tour of the codebase.
- Anything already handled named and dropped, not reported as a win.
- Every suspicion labelled LOW confidence, with the test that would settle it.
- Three closing lines: the items worth turning into issues, and the honest cost of each.

## Who decides

The manager chooses which findings become issues and in what order. Sam keeps the decisions TEAM.md
reserves to him: anything destructive, anything with a cost, anything touching real staff data, and
who holds which account.
