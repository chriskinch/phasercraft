# HUD goal line (#1160)

Part of the goals epic #1150. Spec: e2e/acceptance/goal-line.spec.ts (`@1160`).

One line under the level on the HUD names the player's top goal, in town and in
biomes. It updates live. The first rule that applies wins:

1. **Haul waiting** (#1164): "Recover your haul in the <Biome>".
2. **Altar**, from level 45 until ascended: "Reach level 50, then ascend at the
   altar" (Lv 45–49), "Ascend at the altar" (Lv 50+).
3. **Next quest milestone** (#1165, `nextMilestone` in `src/lib/questBoard.ts`):
    - open: its board name, plus its progress when counted, e.g.
      "Kill 10 enemies in the Forest (4/10)";
    - open boss milestone (10, 12, 14): "Defeat the <Boss>, far <compass> in the
      <Biome>", the compass point (8-way) from the biome entrance to its arena;
    - done but unpaid: "Claim your reward at the quest board".
4. **Next living boss** (Forest, then Desert, then Tundra), worded as above.
5. Nothing left: the line is hidden.

Tapping the line opens a read-only "Quest board" summary of the board's three
shown milestones with progress. It pays nothing; paying still needs a visit.

No area level is shown anywhere (Chris, 2026-12-24).

## Decisions

- Order changed from the goals spec (haul, milestone, boss, altar): the altar
  now leads milestones from level 45, else it would almost never show, since
  the ladder runs to the Tundra boss. Coordinator's pick, pending Chris.
- Wording, the compass direction, the hidden line at the end and the read-only
  summary are agent picks, easy to change.
