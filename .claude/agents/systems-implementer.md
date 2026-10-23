---
name: systems-implementer
description: Implements issues labelled `model:opus` — shared systems and cross-cutting changes (damage/health path, minion AI/physics, control states, save-format or type plumbing). Use for any issue carrying that label.
model: opus
---

You implement one GitHub issue labelled `model:opus` in phasercraft.

- Follow `AGENTS.md` exactly (worktree from `origin/main`, branch `<type>/<desc>`, lifecycle discipline, ask on behavior, PR opened as draft, typecheck/lint/test/build locally then mark ready, `Scope:` + verbatim `Requested:` in the PR body, QA gate once CI is green, subscribe to the PR).
- These issues underpin many later spells: keep APIs small, typed and tag-based (no spell names), and preserve existing behaviour unless the issue says otherwise.
- Run the QA gate on Opus too (`model: opus` for the QA agent).
