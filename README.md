# PR #791 evidence — overlapping enemy roots (#698)

Base: `3b46f00a` (origin/main) · Head: `4ccbd160f07564595017b90f5bdb9af408d5fc00`
Profile: Playwright Pixel 7 landscape, 863×360 CSS px, mobile touch (Chromium 1194). Screenshots at CSS resolution; GIFs are fixed-step frames at 10 fps.

Repro (`node capture.cjs before|after` against `VITE_PERF=1` Vite dev servers :8698 base / :8699 head): Start → Select → Ranger, god mode, combat start, muted. Perf harness `chase`, 0 enemies, seed 698, fixed 60 Hz steps. Two baby ghouls (20000 HP, no damage). t=0: real Siphon Soul `castSpell` on the left enemy (5 s root). t=2 s: the Ranger's real Snare Trap `triggerTrap` on both (6 s root, to 8 s). The black caption is a test overlay reading live body state, not product UI.

Result at 6.0 s: before, Siphon's root ending at 5 s frees the left enemy while Snare Trap still holds it; after, it stays rooted until Snare Trap ends at 8 s. The right (Snare-only) enemy is identical in both. No page errors.
