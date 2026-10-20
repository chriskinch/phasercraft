# Shatter #711 implementation notes

Approved values (user replied “Go” to proposal): instant enemy homing projectile, range 250 px, speed 400 px/s, 1 s cooldown; 45 mana / 25 rage / 35 energy; base 40 magic damage (40 + 0.5 magic power before level/crit), power factors 1 / 1.35 / 1.8. Control bonus additive 0.5 / 0.6 / 0.7 (aspect factors 1 / 1.2 / 1.4). Recipe cloth 6, ichor 4, ice-shuriken 2, coins 60, frost-shard 1.

Mechanics: impact-time generic slow (`cc === "slow" || kind === "slow"`) and existing Banes.stunned query. Bonus once for either/both; consumes every actual slow and its Banes expiry timer, preserves stuns and untagged stat modifiers. Rooted/frozen reactions explicitly deferred to #698. Gameplay never identifies another spell by name. Shatter animation explicitly reuses frostbolt-effect art under shatter-animation; uses inherited Spell projectile/lifecycle, no external resources added.

Minimal slow visual cleanup seam: optional typed StatusEffect.onSlowConsumed(enemy), invoked after consumed slows removed and stats rebuilt. Frostbolt opts in with target→Set tint timer tracking to cancel every refresh timer for that enemy. Timer refs are removed on completion, consumption, cleanup. Clear tint only if all sprite corners still equal its blue, preserving replacement tints and other targets.

Known preexisting Frostbolt issue preserved: ordinary expiry clearEffect uses mutable this.target, so recasting on other targets can leave earlier tint or clear a later target's tint. This PR preserves normal expiry behavior, adds only early-consumption cleanup and timer ownership needed for this interaction. Global tint ownership/normal-expiry bug fixing intentionally out of scope.

Registrations include SpellType/defs/aspects/values/recipes, AssignSpell, known-spell guard, scroll drop weight and Shatter glyph. Existing class-school, ascended drop/trade/craft policies gate eligibility. Regenerated scroll atlas has 75 frames (3 new); deterministic glyph checksum updated; no legacy icon edits.

Official Phaser docs consulted before engine edits:
- https://docs.phaser.io/api-documentation/class/time-timerevent (remove defaults dispatchCallback=false; schedules removal next frame).
- https://docs.phaser.io/api-documentation/class/gameobjects-sprite (existing Sprite animation API/lifecycle reuse).
- https://docs.phaser.io/api-documentation/namespace/gameobjects-components-tint (per-corner tint ownership check and clearTint).
