# Boss CC resistance #108

Base: `01667cf1f61ad10bea20dcb9d9bddf2c907a1e28`
Head: `2e99129e395f9fd1eba4d173dee5fc72f0190492`
Profile: Playwright Pixel 7 landscape, 863×360 CSS pixels, mobile touch, device scale factor2.625. Screenshots at CSS resolution. Clips are fixed-step game frames encoded at10fps.

Fixture: fresh Ranger, god mode, combat start, muted audio, existing performance harness chase scenario with zero enemies and seed108. Capture obtains the active Phaser Game from React's ref and uses existing scene/spell APIs; no test hooks ship. A normal baby ghoul is on the left; a promoted miniboss is on the right. Both have20000HP for timing observations; attack range/damage zeroed to avoid damage while observing movement/CC. Extra real spell instances are created through Player.createSpell for the sources not in Ranger's kit.

The black caption is an external test overlay reporting live game state and elapsed fixed-step time, not product UI. Each revision uses identical fixture/input steps; the reported cutoff states come from the live speed, stun and body-velocity fields.

Run capture.cjs before/after against VITE_PERF=1 Vite servers8108/8109. Mobile taps New Game→Select→Ranger. Then:

- Frostbolt: real effect on each target with independent spell instances. Both speed multipliers start0.5. At3.6s baseline still slows/tints the miniboss; head restores its speed/tint while the normal target remains slowed. Durations normal7s, boss3.5s.
- Battle Stomp: one real shared spell instance applied to both enemies through the existing Banes seam. At1.0s baseline still stuns both; head has released the miniboss. Durations normal1.5s, boss0.75s. Shared spell duration is unchanged.
- Snare Trap: real Ranger spell triggerTrap on both. At3.2s baseline roots both; head releases the miniboss while the normal enemy remains rooted. Durations normal6s, boss3s.
- Siphon Soul: real castSpell on the miniboss. At2.7s head has released its root, baseline has not. Both still lock the player, emit/drain, and have a5000ms channel timer. Damage continues after2.7s; the channel and player lock finish at5s on both. Boss root head2.5s instead of5s.

Results JSON includes every0.1s sample and before/checkpoint/final states, speed strengths, tint, health and channel timing. No page errors. Frozen metadata, Charge, non-CC effects, AscensionBoss and lifecycle/refresh cases are covered by source regression tests rather than invented production spells.

QA movement follow-up: refresh Siphon with `node capture.cjs before siphon` and `node capture.cjs after siphon` (fresh seed108 runs; other case captures remain unchanged). At2.6s the identical fixture displaces a released miniboss40px left and15px down, independently of map pathfinding. Baseline is still rooted, so stays in place; head moves. At2.7s the head's particle emission source follows the boss, gravity-well destination remains the player's body centre, the player is still locked and the5000ms channel still emits/drains. The emitter transform stays fixed so particles already in flight are not dragged. JSON records live emission-source/destination coordinates and the follow target.
