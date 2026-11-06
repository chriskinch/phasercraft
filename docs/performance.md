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

## Paired beam acceptance (#708 / #693)

Build once with `npm run build:perf`, then run
`PERF_PORT=3111 npx playwright test -c playwright.perf.config.ts --project=beam-pair`.
The three pairs alternate baseline/beam order, use the same seed and fixed-step
sample lengths, and both replace kills to retain 50 enemies. Each run gets a
fresh browser context. `perf-results/beam-pairs.json` records raw distributions,
end/max counts, individual p95 deltas, commit, viewport and CPU throttle. Timing
stays report-only; a population mismatch fails workload validation.

Set `PERF_BEAM_PAIRS`, `PERF_SAMPLE_FRAMES`, `PERF_WARMUP_FRAMES` and
`PERF_CPU_THROTTLE` explicitly when reproducing a report. Headless SwiftShader
numbers establish neither phone rendering performance nor a 60 fps pass.

For physical-device acceptance, serve the same perf build over HTTPS and use
`?perf=beam-baseline&enemies=50` and `?perf=beam&enemies=50` in alternating order,
with the same `frames`, `warmup` and `seed` query values. Hold the flagship phone
in landscape. Record device/OS/browser, viewport, thermal conditions and commit;
copy JSON after every run and capture a browser trace. Compare both frame and
work distributions and verify 50 live enemies on each side. Attach results and
trace evidence to the PR, outside git. If the beam misses the 16.7 ms budget,
record the baseline and overhead and keep #708 performance acceptance open.

Status: the earlier #842 cloud run missed the target; no physical-device pass
is established by adding this paired probe.
