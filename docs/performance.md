# Performance harness

Read before performance work or running the perf harness. For worktree port
isolation, also read [agent workflow](agent-workflow.md).

- `npm run perf` — perf harness: `VITE_PERF=1` build + Playwright frame-time matrix → `perf-results/`;
  `npm run perf:compare -- base.json head.json` (#526). Report only; CI runs it on the `perf` PR label + nightly
- `npm run perf:equivalence` — seeded fixed-step replays vs goldens recorded from the base (#527). Not
  committed: CI (`ci.yml` `smoke` job, every PR; advisory `equivalence` status) records them on the PR base; locally run
  `PERF_EQUIVALENCE=update` on the base ref first.
  Perf stories must pass unchanged; keep gameplay changes out of perf PRs

Performance benchmarks cover general game workloads (chase and combat), not individual abilities.
