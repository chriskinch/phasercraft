# HUD goal line (#1160)

Part of the goals epic #1150. Spec: e2e/acceptance/goal-line.spec.ts (`@1160`).

One line under the level on the HUD names the player's top goal, in town and in
biomes. It updates live. The first rule that applies wins:

1. **Altar**, from level 45 until ascended: "Reach level 50, then ascend at the
   altar" (Lv 45–49), "Ascend at the altar" (Lv 50+).
2. **Next quest milestone** (#1165, `nextMilestone` in `src/lib/questBoard.ts`):
    - open: its board name, plus its progress when counted, e.g.
      "Kill 10 enemies in the Forest (4/10)";
    - open boss milestone (10, 12, 14): "Defeat the <Boss>, far <compass> in the
      <Biome>", the compass point (8-way) from the biome entrance to its arena;
    - done but unpaid: "Claim your reward at the quest board".
3. **Next living boss** (Forest, then Desert, then Tundra), worded as above.
4. Nothing left: the line is hidden.

A dropped haul (#1164) is never mentioned here: only the minimap shows where it is
(Chris, 2027-01-01).

Tapping the line minimises it to a small tab; tapping the tab opens it again. It
stays minimised between town and biomes until tapped, and starts open when the
game loads. If a different goal comes up while minimised (a count going up is not
one), the tab turns solid gold (label "Show new goal") until opened.

Look: gold text on a see-through dark strip, minimised to a gold "!" on a small dark
tab (Chris, 2027-01-01).

No area level is shown anywhere (Chris, 2026-12-24).

## Decisions

- Order changed from the goals spec (haul, milestone, boss, altar): the altar
  now leads milestones from level 45, else it would almost never show, since
  the ladder runs to the Tundra boss. Coordinator's pick, pending Chris.
- No haul goal (Chris, 2027-01-01: no text hints of where the haul is, minimap skull
  only). It was first in the goals spec's order.
- Tap minimises (Chris, 2027-01-01). It replaces the goals spec's tap-to-open
  quest summary; the milestone list is read at the board in town.
- Wording, the compass direction, the hidden line at the end and the gold tab on
  a changed goal are agent picks, easy to change.
