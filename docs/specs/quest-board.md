# Quest board (#1165)

Part of goals epic #1150. Epic spec: https://claude.ai/artifact/8GTZXXZPgrnTD3YcKv8VM5.
Executable spec: `e2e/acceptance/quest-board.spec.ts`.

## What it is

A notice board beside the town gate lists a fixed ladder of 14 milestones that teach the game's
systems and chapter goals. Three are on show at a time. Each pays its reward once, on
the next visit to the board. Bounties are a later epic.

## Ladder

Rewards are placeholders until playtest tuning.

| #   | Milestone                                            | Teaches           | Reward                       |
| --- | ---------------------------------------------------- | ----------------- | ---------------------------- |
| 1   | Kill 10 enemies in the Forest                        | Combat            | 50 coins                     |
| 2   | Equip an item from a drop                            | Equipment         | Common chest piece           |
| 3   | Sell something to the Merchant                       | Merchant          | 100 coins                    |
| 4   | Reach the Standing Stones                            | Exploration       | Sealed scroll of your school |
| 5   | Unseal a scroll at the Arcanum                       | Scroll discovery  | 1 extra unseal pick          |
| 6   | Find 3 Forest points of interest                     | Exploration, POIs | Small chest key              |
| 7   | Craft at the Blacksmith from a schematic             | Crafting          | Fine materials bundle        |
| 8   | Kill a miniboss                                      | Minibosses        | Passive                      |
| 9   | Attune a passive                                     | Passives          | 300 coins                    |
| 10  | Defeat the Forest boss                               | Chapter goal      | Rare weapon                  |
| 11  | Collect 10 Forest monster parts after opening Desert | Material runs     | Desert-tier schematic        |
| 12  | Defeat the Desert boss                               | Chapter goal      | Epic weapon                  |
| 13  | Merge a spell to level 3                             | Spell levels      | Sealed scroll × 3            |
| 14  | Defeat the Tundra boss                               | Chapter goal      | Soul Prism                   |

## Rules

- Each milestone is open, done or paid. It becomes done the moment the player meets
  it, wherever they are.
- The board shows the first three milestones that are not paid, in ladder order, with
  their reward and, for counted ones, progress ("4/10").
- Opening the board pays every shown milestone that is done. A paid one leaves the
  list and the next comes up; if that one is done too, it pays in the same visit.
- A milestone done early waits, unpaid, until it comes up.
- Once all 14 are paid the board says "All milestones complete".
- Quest state is saved: `quests` (state per milestone) plus counters for the counted
  ones. `nextMilestone(state)` is the first unpaid milestone; the goal line (#1160)
  reads it.
- Saves from before the board start with every milestone they already meet marked
  done, unpaid: Forest kills, minibosses killed (bestiary), an equipped item, a
  learned passive and a spell at level 3 can be read from the save. Milestones a save
  can't show (3–7, 11) count done when the save meets a later milestone.

## Playtest

God mode Progression group: a row per milestone (Not done / Done / Paid). Presets
(#1152) set quest progress through the same state.

## Picked by Claude, easy to change

- Milestone 8's passive: a random passive the player hasn't learned.
- Kills count for milestone 1 only in the Forest; an old save counts bestiary kills of
  Forest species.
- Milestone 11 counts parts picked up in the Forest after Desert is unlocked.
- Board action button reads "Open".
- Milestone 4 is "Reach the Standing Stones" (was "Reach Area Lv 8 in the Forest"; area level stays hidden).
