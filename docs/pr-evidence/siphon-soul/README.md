# Siphon Soul target-death evidence

- Before gameplay source: `4033ae4b847c050777ebb86294d929f1e756f4ce` (`main`).
- After gameplay source: `f589fc966c11c2c258e9b5fad352e16e386f11cb` (rebased PR implementation).
- Profile: Playwright iPhone 13 Pro landscape, 844 × 390 CSS pixels, DPR 3,
  touch input, Chromium 149. Same settings and seeded RNG (`12345`) for both.
- Settings: god mode, combat start, muted sound. Dismiss the install banner.

Start a new Occultist game. Stop the spawn director and remove unrelated enemies.
Pause player resource/health regeneration, lower player health by 200, then spawn
one baby ghoul 110 pixels to the right with 10,000 health and its AI disabled.
Select the enemy through `enemy.select()` and request Siphon Soul through the real
casting controller. Trigger the target's normal `enemy:dead` lifecycle after two
seconds of scene time. Capture at three seconds, while a full channel would still
be running. Clips show the same flow from game startup through this capture.

A temporary Vite transform exposed the live game instance for scenario setup;
no game logic was replaced. This instrumentation is absent from the PR and the
production build. `before.json` and `after.json` record live resource values,
timer progress, target life state, and controller/cast-bar state.

Before: mana 500 → 400 on cast, then remains 400; channel and cast bar persist.
After: mana 500 → 400 on cast → 460 after target death; channel and cast bar stop.
About 60% of the five-second channel remains at death, so 60 mana is refunded
using the normal integer resource rounding. Existing healing particles finish
their travel in both versions.

The final evidence commit only adds these files; the pictured gameplay source
remains the after source SHA above.
