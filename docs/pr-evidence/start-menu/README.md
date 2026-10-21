# Start menu evidence

Profile: Playwright iPhone 13 landscape, Chromium, 844 × 390 CSS pixels,
3× device scale, mobile and touch enabled. Install banner dismissed in both views.

Base: `704a7da3d64267b5d21e6066ae824a8e136e5606`.
Source head: `4558668` (evidence-only commit follows; same rendered source).

Reproduce: seed `slot_b` with a Mage, level 7, 1234 gold; leave slots A/C empty.
Open the title screen, dismiss the install banner, then choose New Game (base)
or Start (head). The shared picker retains the populated slot's original position.

| View          | Before                               | After                              |
| ------------- | ------------------------------------ | ---------------------------------- |
| Main menu     | ![Before main menu](before-menu.png) | ![After main menu](after-menu.png) |
| Shared picker | ![Before picker](before-picker.png)  | ![After picker](after-picker.png)  |

Mobile verification covers startup, creating a Warrior, loading with all three
slots full, component save persistence, and offline startup. The pre-existing
install banner overlaps slot actions until dismissed; this change preserves that
behavior, and the load tests dismiss it before selecting a saved game.
