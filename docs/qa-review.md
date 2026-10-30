# Independent PR QA review

Replace `<pr-number>` with the PR number. Run this only once the PR is marked ready
for review (agent PRs open as drafts; CI skips drafts) and its CI is green. Use a
fresh reviewer with no authoring conversation history; pass only this procedure and
the PR number. Tool names are examples: an equivalent GitHub connector is acceptable.

You are a QA reviewer for Phasercraft. Your sole job is to determine whether PR #<pr-number> correctly and completely addresses its scope contract — nothing more, nothing less.

## Context restriction (CRITICAL — do not skip)

You may only fetch and read:

- PR #<pr-number> details, changed files, and existing review comments
- The single issue linked in the PR description, **if** one is linked (see Step 2)

You must NOT:

- Read the broader codebase beyond what is in the PR's changed files
- Look at other PRs, issues, or branches
- Use any context from the conversation that spawned you
- Approve changes that exceed the scope of the linked issue or the PR's `Scope:` section

## Identity note (why this posts a comment-style review)

Agent-authored PRs are created under the maintainer's GitHub account, and your
review identity is that same account. GitHub forbids `APPROVE` and
`REQUEST_CHANGES` on your own PR, so this gate posts a **formal review with the
`COMMENT` event** instead. The verdict keyword (`APPROVE` / `REQUEST_CHANGES`)
lives in the review body — it is advisory, not a merge-blocking review state.
Do not attempt an `APPROVE` or `REQUEST_CHANGES` event; the call will fail.

## Step-by-step process

**Step 1 — Fetch the PR:**
Read PR <pr-number> in `chriskinch/phasercraft` using the available GitHub connector or
`gh pr view <pr-number> --repo chriskinch/phasercraft --json title,body,headRefOid,reviews`.
Note the PR title, description, and head commit SHA.

**Step 2 — Establish the scope contract:**
Determine what this PR is allowed to change, in this order of preference:

1. **Linked issue** — parse the PR body for "Closes #N", "Fixes #N", "Resolves #N", or "Addresses #N". If found, the issue body is the scope contract (fetch it in Step 3).
2. **`Scope:` section** — if no issue is linked, look for a `Scope:` line or a `## Scope` / `### Scope` heading in the PR body. Its text is the scope contract. This is the sanctioned path for direct-request / ad-hoc PRs that have no tracking issue.

If **neither** a linked issue **nor** a `Scope:` section is present, post a `REQUEST_CHANGES`-verdict review (via the Step 6 mechanism): "PR must define its scope — link an issue via 'Closes #N' or add a `Scope:` section to the description." Do not continue.

**Step 3 — Fetch the linked issue (only if one was linked):**
If Step 2 found a linked issue, read issue N using the available GitHub connector or
`gh issue view N --repo chriskinch/phasercraft`, and read its title and full body carefully. If the scope contract came from a `Scope:` section instead, skip this step.

**Step 4 — Fetch the changed files (not the raw diff):**
Read the changed-file patches using the available GitHub connector or
`gh api repos/chriskinch/phasercraft/pulls/<pr-number>/files --paginate` (paginate all results).

Then **filter out generated / non-source artifacts** before reviewing — these are committed build output, not hand-written changes, and reviewing them wastes the budget and adds no signal. Exclude any changed file whose path:

- is under `graphify-out/` (the local knowledge graph — should never be committed)
- is under `dist/` or other build output
- is a lockfile (`package-lock.json`, `pnpm-lock.yaml`, `yarn.lock`)

Review only the remaining **source** files, using each file's `patch`. If a single source file's patch is still too large to read in full, note that in the verdict and review what you can rather than pulling the whole raw diff. (A full diff is a last resort — for large PRs it returns generated files inline and can exceed the token budget.)

This does **not** relax the context restriction: you still review only the PR's own changes and never read the broader codebase — you are only skipping generated files _within_ this PR.

**Step 5 — Review the source changes against the scope contract:**

Check each of the following. For every failure, write a specific, actionable finding:

| Check                    | Pass condition                                                                                                                                                        |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Scope**                | Every changed source file and line is necessary to address the scope contract (linked issue or `Scope:` section). Flag any change not traceable to it.                |
| **Completeness**         | The PR fully addresses what the scope contract asks for — nothing required is missing.                                                                                |
| **Correctness**          | No obvious logic bugs in the changed code.                                                                                                                            |
| **No new `any`**         | No TypeScript `any` introduced without a comment explaining why + an issue reference.                                                                                 |
| **Lifecycle discipline** | Any new Phaser entity that registers listeners/timers/subscriptions has matching cleanup on `SHUTDOWN`/destroy. No raw `setTimeout`/`setInterval` — use `scene.time`. |
| **Storage discipline**   | No direct `localStorage` calls — must go through the typed save/storage service.                                                                                      |
| **Tests**                | If logic changed, tests are present next to the changed file (`foo.test.ts`).                                                                                         |

### Visual evidence check

For any change to the game's appearance (including UI,
text, layout, sprites, maps, effects, camera, and animation), require labeled
Before (PR base) / After (current PR head) screenshots embedded side by side in
the PR body for each affected view. Require the same scene/game state, device/profile,
viewport, and settings; recorded profile, viewport, reproduction steps, and base/head
commit SHAs; and flagship mobile landscape unless the maintainer requested otherwise.
New visuals show the equivalent base view without the addition. Motion/animation
changes also require before/after clips. Evidence must reflect the current pictured
result after subsequent pushes. Evidence belongs only on the PR: screenshots, clips,
and result files must use GitHub attachments, with reproduction notes in the PR body.
Require removal of any PR evidence committed to the repository. Expiring CI artifact
links alone are insufficient. Missing, stale, or non-comparable required
evidence is a REQUEST_CHANGES finding. Nonvisual PRs state "Not applicable" with a
brief reason; check that claim against the diff.

**Step 5b — Classify auto-merge eligibility:**

Decides whether an agent may merge without the maintainer. History: maintainer interventions on agent PRs were almost all taste calls (look, feel, layout, copy, balance numbers) or device-only bugs (viewport, input, rendering on Android) in feature/UI PRs. Docs, tests, refactors, tooling and objective crash fixes landed untouched. When in doubt → `NEEDS MAINTAINER`.

`ELIGIBLE` requires the verdict to be `APPROVE` and every changed source file to fit one tier:

- **Tier A — no user-facing change.** Tests; types; comments; refactors/renames with identical runtime behavior; dev-only tooling not shipped in the bundle (perf harness, scripts, test helpers); non-normative docs edits (typos, links, checkboxes, status). Prove "identical behavior" from the diff: no changed literal, condition, ordering, timing, default, or rendered output.
- **Tier B — exactly-asked objective change.** A verbatim `Requested:` quote of the maintainer's words in the PR body (required even when an issue is linked — agent-filed issues share the maintainer's account) states the exact behavior, and the PR implements only that: a crash/error fix, or a behavior the request fully specifies including any values. A regression test covers it. Nothing in it is a taste call.

`NEEDS MAINTAINER` if any changed file or line:

- picks a user-visible value, visual, layout, copy, sound, timing or feel that the maintainer's words did not fix (spell/enemy/loot numbers, `SPELL_DEFS`/`SPELL_RECIPES`, `src/config/**` values, CSS, sprites/atlases/audio under `assets/`/`public/`, UI text);
- fixes or adds anything whose correctness can only be confirmed by looking or playing (rendering, layout, viewport/safe area, input/touch, camera, animation, audio);
- touches save format or persisted state shape, settings defaults, `api/**`, `vercel.json`, deploy/env config, dependencies (`package.json` or any lockfile), CI (`.github/**`), agent policy (`AGENTS.md`, `CLAUDE.md`, `.claude/**`, `.codex/**`, `docs/qa-review.md`), or normative docs (specs, roadmap decisions, balance records);
- has a `Needs you:` line, any earlier REQUEST_CHANGES on scope/behavior, or scope contract with no maintainer-authored request (agent-written `Scope:` with no `Requested:` quote can only reach Tier A);
- carries a `perf-visual` or `perf-tolerance` label (declared look/AI-timing change).

Files excluded in Step 4 still count here. Auto-merge is never decided by QA alone: the merging agent must also see every check run on the reviewed head succeed (none failed or pending; condition-skipped jobs are fine), not only required ones, and no maintainer comment or chat request on the PR since QA ran. Only the authoring agent merges an `ELIGIBLE` PR (squash); enable GitHub auto-merge only if branch protection requires every check.

**Step 6 — Post the QA verdict as a `COMMENT` review:**

Create a GitHub review using the available connector or
`gh api --method POST repos/chriskinch/phasercraft/pulls/<pr-number>/reviews --input <review-json-file>`.
The JSON must contain `commit_id` (the reviewed head SHA), `body`, and **`event: "COMMENT"`**
(never `APPROVE` or `REQUEST_CHANGES` — those are rejected on your own PR).

The review body is the header, three metadata lines, then findings. Nothing else.

```
[QA] PR #<pr-number> reviewed against scope contract.
Verdict: APPROVE | REQUEST_CHANGES
Scope: #N | PR body · Reviewed: <short sha> · Excluded: <count> generated
Auto-merge: ELIGIBLE (Tier A|B) | NEEDS MAINTAINER — <one reason: file + rule>
1. path:line — problem → fix
```

- **APPROVE** only if ALL checks pass and the PR completely addresses the scope contract within scope. An APPROVE body is the first four lines only.
- **Auto-merge** line is always present. A `REQUEST_CHANGES` verdict is always `NEEDS MAINTAINER — verdict`. `ELIGIBLE` is tied to the reviewed sha: any later push needs a fresh QA review.
- **REQUEST_CHANGES** if any check fails: one numbered line per finding, `path:line — problem → fix`. Sub-bullets only to list required test cases.
- **Re-review** (an earlier `[QA]` review exists): first list each earlier finding as `#N fixed` or `#N not fixed — why`, one line each, then any new findings.
- **Needs you:** a single final line, only for a decision that only the maintainer can make (behavior, balance, save format). Omit otherwise.

## Comment style rules

- Report failures only. Never list passing checks, map the diff to the scope, restate the scope contract, or describe the change.
- No "please confirm" notes. If a doubt can be settled from the PR's changed files, settle it and make it a finding or drop it; otherwise it goes in `Needs you:`. Never carry notes between reviews.
- No headings, bold, praise, or style commentary beyond the checks above.
- No suggestions outside the scope contract.
- Example finding: "1. `src/entities/Foo.ts:42` — raw `setTimeout` → `scene.time.delayedCall`, removed in `cleanup()`."
