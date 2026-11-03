---
name: implementation-loop
description: Iteratively implement and compare work against a visual or other observable brief. Use when matching a reference, refining a result, or repeatedly improving an implementation. Run three iterations per batch by default, then present evidence and wait for user acceptance or another batch.
---

# Implementation loop

Use for interfaces, graphics, animation, documents, generated artifacts, or other
implementations with observable acceptance criteria. Follow the repository's
instructions and the user's authorized scope.

## Establish the brief

- Recover the user's brief, references, prior feedback, and approvals. Preserve
  them across batches; do not ask the user to repeat settled decisions.
- Define the desired result as observable criteria. For visual work, describe
  composition, scale, proportions, palette, edge sharpness, spacing, typography,
  motion, timing, and readability where relevant. For other work, use expected
  outputs, behaviors, examples, or measurements.
- Record which properties matter in each reference, and which are incidental.
  Keep the selected reference available throughout implementation.
- Set `batch_size` to **3 complete loops** unless the user specifies another
  positive integer. An adjustment applies to subsequent batches until changed.
  This is a maximum before review, never a reason to make unnecessary edits.
- Record constraints, the starting state, and how the result will be reproduced.
  Resolve material ambiguity before dependent work; otherwise state reasonable
  assumptions and proceed. A reference is evidence, not authority to expand scope.

## Run a batch

For each loop, numbered `1/batch_size` through `batch_size/batch_size`:

1. **Implement.** Make a focused change addressing the largest remaining gap
   against the brief. In the first loop, create the initial implementation if
   none exists. Preserve approved behavior and unrelated work.
2. **Observe.** Run or render the actual result and inspect it. Capture evidence
   appropriate to the criteria: screenshots, recordings, rendered artifacts,
   example outputs, or measurements. A mockup or source inspection alone does
   not prove that the implementation matches.
3. **Compare.** Evaluate the result against the same brief and selected reference.
   Note what improved, what regressed, and the most important remaining gap.
   Verify affected behavior with checks appropriate to the change.
4. **Record.** Retain the implementation revision, evidence locations, criteria
   status, and next correction. Use that correction to guide the next loop
   within this batch.

A loop means one implement-observe-compare cycle, not a tool call or screenshot.
Keep a cumulative loop count as well as the batch-local count. Never reset the
counter to continue autonomously beyond the batch limit.

If a change regresses the result, revise or revert that change while preserving
unrelated work. Do not abandon a closer result merely to use all iterations.
If the criteria appear satisfied early, present the result early for user review.
If observation is blocked, report the blocker and available evidence; do not
count an unobserved change as a completed loop or claim convergence.

## Make comparisons reliable

- Use the same inputs, environment, scene/state, settings, viewport, and scale
  between captures. Label any unavoidable differences.
- For visual work, show the reference and actual implementation at comparable
  scale, including normal viewing size. Add enlarged views when useful; use
  nearest-neighbor enlargement for pixel art.
- Capture motion for animation or timing requirements. Inspect relevant phases,
  such as start, peak, transition, and end, rather than a favorable still alone.
- Exercise the real user flow when feasible. Label isolated harnesses, mocked
  data, or bypassed behavior so their evidence is not mistaken for end-to-end
  verification.
- Refresh evidence after changes affecting the pictured or measured result.
  Keep review evidence where the repository requires it; do not commit it by
  default. Distinguish local captures from published attachments.

## Pause for user review

After at most `batch_size` loops, **stop implementation and present the result**.
This is a hard review checkpoint even when you believe further changes would
help. Do not silently start another batch, treat silence as approval, or declare
the user's acceptance on their behalf.

Present:

- The brief and current batch/cumulative loop counts.
- Reference versus current result, with accessible evidence.
- The meaningful changes across the batch.
- Remaining gaps, regressions, and verification limitations.
- A concise choice: accept the result, or continue with feedback and optionally
  a different batch size.

Wait for the user's response before further implementation. Explicit acceptance
ends the loop; it does not authorize unrelated publishing, deployment, or merging.
If the user requests another pass or gives corrective feedback, update the brief
and run the next batch using the retained implementation, references, and history.
Do not restart from scratch or re-request approvals already given.

## Minimal working record

Keep this record in session context or a task note; use repository files only
when appropriate to the task:

```text
Brief and selected references:
Observable acceptance criteria:
Approved constraints and decisions:
Batch size: 3 (or user override)
Batch number / completed loops in batch / cumulative loops:
Current implementation revision:
Evidence and reproduction:
Comparison: improved / regressed / remaining gaps:
Next correction:
User checkpoint: pending / accepted / continue with feedback
```

## Example invocation

> Use implementation-loop to match this reference. Run three loops, show the
> implemented result and comparison, then wait for my feedback.

> Continue for two more loops. Keep the approved layout; make the edges crisper
> and match the reference proportions.
