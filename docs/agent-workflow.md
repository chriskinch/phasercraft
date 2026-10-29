# Agent workflow

Read before preparing a branch or PR. The universal safeguards remain in
[`AGENTS.md`](../AGENTS.md); this guide owns the worktree and PR procedures.

## Branches and worktrees

- **Branch names** follow Conventional Commits types in kebab-case:
  `<type>/<short-description>` — e.g. `feat/player-shield`, `fix/loot-cleanup`,
  `chore/update-deps`, `docs/roadmap-phase-3`. Keep the description to 2–4 words.
  Valid types: `feat`, `fix`, `refactor`, `test`, `chore`, `docs`, `perf`, `ci`.

- **Worktrees:** use an isolated Git worktree branched from `origin/main`. Keep
  temporary checkouts outside the repository or in a gitignored directory:
    - Make required local environment files available in the worktree and run
      `graphify update .` before querying. If `node_modules` is shared with the main
      checkout, a branch that changes `package.json`/lockfile must replace that
      symlink with its own `npm ci` installation to avoid rewriting shared deps.
    - Rename the auto `worktree-<name>` branch to `<type>/<desc>` before pushing
      (`git branch -m`).
    - Ports collide across worktrees: Vite dev falls back from :8080 to the next free
      port (read its log); e2e/perf reuse any server already on :3000/:3100 locally and
      would test another worktree's build — set a unique `PLAYWRIGHT_PORT` / `PERF_PORT`.

## PR lifecycle

- Open PRs without asking when you're confident nothing needs the maintainer's
  input: routine mechanical work may go straight to a PR. Behavior, balance,
  save-format and public-API changes still require asking first.
- Open agent-authored PRs as drafts. CI skips drafts: push, run local `typecheck`,
  `lint`, `test` and `build`, then mark ready only when they pass. Fix-up pushes
  after that still run CI; all four must pass locally before every such push.
- Agent PR bodies must include `Requested:` quoting the maintainer's own words
  verbatim from chat or issue, plus a linked scope issue or a `Scope:` section
  when there is no issue. QA treats only the quote as asked-for; values, visuals
  or behavior outside it are agent choices and block auto-merge.
- Keep PR descriptions to what changed, risk and test evidence, one line each
  where possible. No narrative or diff recap. PR comments and replies: one or two
  lines. Document mechanical choices in the PR description; link the relevant
  phase issue for phased work.
- Once the agent PR is ready and CI is green, run the independent review procedure
  in [`docs/qa-review.md`](qa-review.md), via `/qa-review` where supported. That
  procedure owns reviewer context limits, generated-file exclusions, comment-style
  verdicts and auto-merge classification. Give the fresh reviewer only the procedure
  and PR number, without authoring history or broader codebase context.
- Address every `REQUEST_CHANGES` finding, push fixes and rerun QA. Only request
  maintainer review after the QA verdict is `APPROVE`.
- The maintainer reviews and merges every PR except agent PRs whose latest `[QA]`
  review says `Auto-merge: ELIGIBLE`. Only the authoring agent may squash-merge
  those, after every check run on the reviewed head succeeds, not just required
  checks. Enable auto-merge only if branch protection requires them all. Any push
  after QA, or any maintainer comment/chat request on the PR, cancels eligibility
  until QA runs again. Never merge on red or pending checks. Follow Step 5b of
  [`docs/qa-review.md`](qa-review.md) for eligibility rules.

## Activity and waiting

- **Watch every PR you open (agent-authored PRs only):** the moment you open a PR,
  subscribe to its activity (`subscribe_pr_activity`) and keep monitoring it for review
  comments and CI status until it is merged or closed. Address actionable review/CI
  events as they arrive (fix when confident and small; ask the maintainer when
  ambiguous or architecturally significant). This is an action only the agent can take,
  so it cannot be a settings hook.
- **Never use time-based polling.** No `while true` + `sleep` loops, no repeating
  timers, no scheduled wake-ups to re-check state — not for PR activity, CI, deploys,
  background jobs, or anything else. Wait only on event-driven subscriptions
  (`subscribe_pr_activity`) or on a single command that blocks until its condition is
  true and then exits. If neither is available, do not improvise a poll loop: report the
  current state once, hand it back, and say what you would need to watch it properly.

## graphify (codebase knowledge graph)

Agents use a local knowledge graph at `graphify-out/graph.json` (+
`GRAPH_REPORT.md`) built by [Graphify](https://github.com/safishamsi/graphify) —
community structure, hub nodes, and cross-file relationships for the whole codebase.
The shared graph commands below apply to every agent. Additional instructions live
in [`.claude/skills/graphify/SKILL.md`](../.claude/skills/graphify/SKILL.md); any agent can read that file even without
skill auto-discovery. Install the CLI with `uv tool install graphifyy` if missing.

Rules:

- For orientation questions (architecture, "what calls X", "how do A and B relate"),
  query the graph before grepping or reading whole files: `graphify query "<question>"`,
  `graphify path "<A>" "<B>"`, `graphify explain "<concept>"`. These return a scoped
  subgraph, usually far smaller than raw grep/read output. Grepping for exact strings
  you already intend to edit is fine.
- Read `graphify-out/GRAPH_REPORT.md` only for broad architecture review or when
  query/path/explain don't surface enough context.
- `graphify-out/` is gitignored and **never committed** (Graphify's default; committing
  it put thousands of generated lines in every PR diff). If `graph.json` is missing or
  stale, run `graphify update .` (AST-only, fast, no API cost) before querying.
- Optional: `graphify hook install` once per clone rebuilds the graph on commit and
  branch switch; run `graphify update .` after `git pull`.
