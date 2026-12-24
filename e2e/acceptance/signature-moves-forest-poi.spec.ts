import { test } from "@playwright/test";
import { enterCombatLab } from "./support/combat";
import { moveScenarios, type MoveRow } from "./support/signatureMoves";

// Forest POI signature moves (#1172, epic #1167), on the telegraph framework
// (#1170). Values are the combat spec's starting points; Chris retunes them
// with the windup sliders and updates this table.

const FOREST_POI: MoveRow[] = [
    {
        species: "thief",
        move: "Smoke and backstab",
        shape: "circle",
        windup: 0.6,
        effect: "steal",
        at: 60,
    },
    {
        species: "golem",
        move: "Ground slam",
        shape: "cone",
        windup: 1.0,
        effect: "stun",
        effectSeconds: 0.75,
        at: 80,
    },
    {
        species: "ogre",
        move: "Club sweep",
        shape: "halfCircle",
        windup: 0.9,
        effect: "knockback",
        at: 60,
    },
    {
        species: "fairy-queen",
        move: "Thorn ring",
        shape: "ring",
        windup: 1.0,
        effect: "root",
        at: 130,
    },
    {
        species: "troll",
        move: "Boulder throw",
        shape: "circle",
        windup: 1.1,
        effect: "stun",
        effectSeconds: 0.5,
        at: 140,
    },
    {
        species: "bandit",
        move: "Net",
        shape: "line",
        windup: 0.7,
        effect: "root",
        effectSeconds: 1.5,
        at: 100,
    },
];

test.describe("Forest POI signature moves", () => {
    for (const row of FOREST_POI) moveScenarios(test, 1172, row, enterCombatLab);
});
