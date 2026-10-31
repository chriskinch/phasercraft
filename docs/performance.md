# Performance harness

Read before performance work or running the perf harness. For worktree port
isolation, also read [agent workflow](agent-workflow.md).

- `npm run perf` — perf harness: `VITE_PERF=1` build + Playwright frame-time matrix → `perf-results/`;
  `npm run perf:compare -- base.json head.json` (#526). Report only; CI runs it on the `perf` PR label + nightly
- `PERF_SCENARIOS=beam PERF_ENEMIES=50 npm run perf` — shared beam probe (#708):
  keeps 50 enemies alive by replacing kills, rotates a stretched beam and runs
  its body hit-test every 250 ms. It has no damage payload and stays active for
  the measurement; casting/interruption policy is covered by unit tests. On a
  phone, open the perf build with `?perf=beam&enemies=50`. Its visual values are
  test fixtures, not spell balance.
- `npm run perf:equivalence` — seeded fixed-step replays vs goldens recorded from the base (#527). Not
  committed: CI (`ci.yml` `smoke` job, every PR; advisory `equivalence` status) records them on the PR base; locally run
  `PERF_EQUIVALENCE=update` on the base ref first.
  Perf stories must pass unchanged; keep gameplay changes out of perf PRs
