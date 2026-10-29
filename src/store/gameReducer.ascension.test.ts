import { describe, it, expect } from "vitest";
import {
    gameReducer,
    ascend,
    clearTrialRequest,
    equipAbility,
    godModeAscend,
    loadGame,
    migrateAscension,
    readScroll,
    requestTrial,
    respecAscension,
    selectCharacter,
} from "./gameReducer";
import type { GameState } from "./gameReducer";
import type { PlayerStats } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";

// Ascension state (docs/specs/ascension.md, build step 5): the `ascension` save
// field, the ascend reducer's guards, derived schools/resource and dormancy.

const init = () => gameReducer(undefined, { type: "@@INIT" });

const atLevel = (currentLevel: number) => ({ xpRemaining: 0, toNextLevel: 0, currentLevel });

// A level-50 Warrior in town whose Player has seeded its stats.
const warrior = (overrides: Partial<GameState> = {}): GameState => ({
    ...gameReducer(init(), selectCharacter("Warrior")),
    currentArea: "town",
    level: atLevel(50),
    base_stats: { attack_power: 50, resource_type: "Rage", range: 40 } as PlayerStats,
    stats: { attack_power: 50, resource_type: "Rage", range: 40 } as PlayerStats,
    ...overrides,
});

describe("ascend", () => {
    it("starts not ascended", () => {
        expect(init().ascension).toBeNull();
        expect(warrior().ascension).toBeNull();
    });

    it("locks in the second class and its ascended class at level 50", () => {
        const state = gameReducer(warrior(), ascend("Cleric"));
        expect(state.ascension).toEqual({ class: "paladin", second: "Cleric" });
        // `character` stays the base class.
        expect(state.character).toBe("Warrior");
    });

    it("allows the character's own class as the second (pure path)", () => {
        expect(gameReducer(warrior(), ascend("Warrior")).ascension).toEqual({
            class: "knight",
            second: "Warrior",
        });
    });

    it("refuses below level 50", () => {
        expect(gameReducer(warrior({ level: atLevel(49) }), ascend("Cleric")).ascension).toBeNull();
    });

    it("refuses when already ascended", () => {
        const once = gameReducer(warrior(), ascend("Cleric"));
        expect(gameReducer(once, ascend("Mage")).ascension).toEqual({
            class: "paladin",
            second: "Cleric",
        });
    });

    it("refuses without a character", () => {
        expect(
            gameReducer({ ...init(), level: atLevel(50) }, ascend("Cleric")).ascension
        ).toBeNull();
    });

    it("refuses an unknown second class", () => {
        const bad = "Bard" as Parameters<typeof ascend>[0];
        expect(gameReducer(warrior(), ascend(bad)).ascension).toBeNull();
    });

    it("preserves other stats and fixes the ascended resource and range", () => {
        // Warrior × Mage = Enchanter, a Mana class.
        const state = gameReducer(warrior(), ascend("Mage"));
        expect(state.base_stats).toEqual({ attack_power: 50, resource_type: "Mana", range: 80 });
        expect(state.stats).toEqual({ attack_power: 50, resource_type: "Mana", range: 80 });
    });

    it.each([
        ["Warrior", "Ranger", 40, 120],
        ["Ranger", "Warrior", 120, 120],
        ["Occultist", "Ranger", 80, 40],
        ["Ranger", "Occultist", 120, 40],
        ["Cleric", "Cleric", 40, 80],
        ["Mage", "Warrior", 80, 80],
        ["Warrior", "Mage", 40, 80],
    ] as const)(
        "%s + %s replaces inherited %i with %i px",
        (character, second, range, expected) => {
            const before = warrior({
                character,
                base_stats: { attack_power: 50, range },
                stats: { attack_power: 70, range },
            });
            const state = gameReducer(before, ascend(second));
            expect(state.base_stats.range).toBe(expected);
            expect(state.stats.range).toBe(expected);
            expect(state.base_stats.attack_power).toBe(50);
            expect(state.stats.attack_power).toBe(70);
        }
    );

    it("leaves unseeded stats empty (the Player seeds the ascended resource)", () => {
        const state = gameReducer(
            warrior({ base_stats: {} as PlayerStats, stats: {} as PlayerStats }),
            ascend("Mage")
        );
        expect(state.base_stats).toEqual({});
        expect(state.stats).toEqual({});
    });

    it("unslots dormant spells but keeps them learned", () => {
        // An Occultist with Fireball (fire) slotted — not an Occultist school.
        // Necromancer (occultist × occultist) has no fire either.
        const occultist: GameState = {
            ...gameReducer(init(), selectCharacter("Occultist")),
            level: atLevel(50),
            learnedSpells: { Fireball: 2, SiphonSoul: 1 },
            abilityLoadout: ["Fireball", "SiphonSoul", null, null, null],
        };
        const state = gameReducer(occultist, ascend("Occultist"));
        expect(state.ascension?.class).toBe("necromancer");
        expect(state.abilityLoadout).toEqual([null, "SiphonSoul", null, null, null]);
        expect(state.learnedSpells).toEqual({ Fireball: 2, SiphonSoul: 1 });
    });

    it("a new character starts not ascended", () => {
        const ascended = gameReducer(warrior(), ascend("Cleric"));
        expect(gameReducer(ascended, selectCharacter("Mage")).ascension).toBeNull();
        // Re-selecting the same character (loading a save) keeps it.
        expect(gameReducer(ascended, selectCharacter("Warrior")).ascension).not.toBeNull();
    });
});

describe("godModeAscend", () => {
    it("skips the level gate", () => {
        const state = gameReducer(warrior({ level: atLevel(1) }), godModeAscend("Ranger"));
        expect(state.ascension).toEqual({ class: "warden", second: "Ranger" });
    });

    it("still refuses without a character or when already ascended", () => {
        expect(gameReducer(init(), godModeAscend("Ranger")).ascension).toBeNull();
        const once = gameReducer(warrior(), godModeAscend("Ranger"));
        expect(gameReducer(once, godModeAscend("Mage")).ascension?.class).toBe("warden");
    });
});

describe("schools follow ascension", () => {
    it("a Warrior ascended to Paladin can read Heal and slot it", () => {
        const base = warrior({ scrolls: { Heal: { 1: 1 } } });
        // Not before ascending: light isn't a Warrior school.
        expect(gameReducer(base, readScroll("Heal", 1)).learnedSpells.Heal).toBeUndefined();

        const paladin = gameReducer(base, ascend("Cleric"));
        const read = gameReducer(paladin, readScroll("Heal", 1));
        expect(read.learnedSpells.Heal).toBe(1);
        const slotted = gameReducer(
            { ...read, abilityLoadout: [null, null, null, null, null] },
            equipAbility(0, "Heal")
        );
        expect(slotted.abilityLoadout[0]).toBe("Heal");
    });
});

describe("ascension save migration", () => {
    it("an old save without the field loads not ascended", () => {
        const { ascension: _omitted, ...legacy } = warrior();
        expect(gameReducer(init(), loadGame(legacy)).ascension).toBeNull();
    });

    it("round-trips a valid ascension and keeps its resource", () => {
        const saved = gameReducer(warrior(), ascend("Cleric"));
        const loaded = gameReducer(init(), loadGame(JSON.parse(JSON.stringify(saved))));
        expect(loaded.ascension).toEqual({ class: "paladin", second: "Cleric" });
        expect(loaded.stats.resource_type).toBe("Mana");
    });

    it("loads slotted spells of ascended schools", () => {
        const saved = {
            ...warrior(),
            ascension: { class: "paladin" as const, second: "Cleric" as const },
            learnedSpells: { Heal: 1 as const },
            abilityLoadout: ["Heal" as const, null, null, null, null],
        };
        expect(gameReducer(init(), loadGame(saved)).abilityLoadout[0]).toBe("Heal");
    });

    it("unslots dormant spells of a lost school on load", () => {
        const saved = {
            ...warrior(),
            learnedSpells: { Heal: 1 as const },
            abilityLoadout: ["Heal" as const, null, null, null, null],
        };
        const loaded = gameReducer(init(), loadGame(saved));
        expect(loaded.abilityLoadout[0]).toBeNull();
        expect(loaded.learnedSpells.Heal).toBe(1);
    });

    it.each([
        ["warden", "Ranger", "Energy", 120],
        ["paladin", "Cleric", "Mana", 40],
    ] as const)(
        "re-applies %s's resource and range to a save's stats",
        (className, second, resource, range) => {
            const saved = {
                ...warrior(),
                ascension: { class: className, second },
            };
            const loaded = gameReducer(init(), loadGame(saved));
            expect(loaded.base_stats.resource_type).toBe(resource);
            expect(loaded.stats.resource_type).toBe(resource);
            expect(loaded.base_stats.range).toBe(range);
            expect(loaded.stats.range).toBe(range);
            expect(saved.base_stats.range).toBe(40);
            // The save's own objects are not mutated.
            expect(saved.base_stats.resource_type).toBe("Rage");
        }
    );

    it.each([
        ["missing", undefined],
        ["null", null],
        ["a string", "paladin"],
        ["an unknown class", { class: "dragoon", second: "Cleric" }],
        ["a kebab-case class", { class: "death-knight", second: "Occultist" }],
        ["an unknown second", { class: "paladin", second: "Bard" }],
        ["a class that isn't base × second", { class: "wizard", second: "Mage" }],
    ])("%s loads as null", (_label, field) => {
        expect(migrateAscension("Warrior", field)).toBeNull();
        const loaded = gameReducer(
            init(),
            loadGame({ ...warrior(), ascension: field } as unknown as Partial<GameState>)
        );
        expect(loaded.ascension).toBeNull();
    });

    it("needs a known character", () => {
        expect(migrateAscension(null, { class: "paladin", second: "Cleric" })).toBeNull();
    });
});

// The altar's pick (step 6): a transient request, not an ascension.
describe("trial request", () => {
    it("records the pick without ascending, and clears", () => {
        const requested = gameReducer(warrior(), requestTrial("Mage"));
        expect(requested.trialRequest).toBe("Mage");
        expect(requested.ascension).toBeNull();
        expect(gameReducer(requested, clearTrialRequest()).trialRequest).toBeNull();
    });

    it("ignores an unknown class", () => {
        const bad = "Bard" as Parameters<typeof requestTrial>[0];
        expect(gameReducer(warrior(), requestTrial(bad)).trialRequest).toBeNull();
    });

    it("is not restored from a save", () => {
        const saved = { ...warrior(), trialRequest: "Mage" } as GameState;
        expect(gameReducer(init(), loadGame(saved)).trialRequest).toBeNull();
    });
});

describe("loadout in the trial", () => {
    it("cannot change outside town (currentArea 'trial')", () => {
        const state = warrior({ currentArea: "trial" });
        const next = gameReducer(state, equipAbility(0, null));
        expect(next.abilityLoadout).toEqual(state.abilityLoadout);
    });
});

// Respec (step 7b; maintainer change 2026-10-15): 1000 coins + 1 Soul Prism at
// the altar, applied instantly, no trial.
describe("respecAscension", () => {
    // An ascended Warrior (Paladin) in town who can pay for one respec.
    const paladin = (overrides: Partial<GameState> = {}): GameState => ({
        ...gameReducer(warrior(), ascend("Cleric")),
        coins: 1500,
        specials: { "soul-prism": 2, "ember-core": 1 },
        ...overrides,
    });

    it("deducts the coins and a Soul Prism and applies the new class at once", () => {
        const state = gameReducer(paladin(), respecAscension("Mage"));
        expect(state.ascension).toEqual({ class: "enchanter", second: "Mage" });
        expect(state.coins).toBe(500);
        expect(state.specials).toEqual({ "soul-prism": 1, "ember-core": 1 });
        expect(state.character).toBe("Warrior");
    });

    it("drops the Soul Prism entry when the last one is spent", () => {
        const state = gameReducer(
            paladin({ coins: 1000, specials: { "soul-prism": 1 } }),
            respecAscension("Ranger")
        );
        expect(state.ascension?.class).toBe("warden");
        expect(state.coins).toBe(0);
        expect(state.specials).toEqual({});
    });

    it("re-syncs the ascended resource and range like ascend", () => {
        // Paladin (Mana) -> Warden (Energy).
        const state = gameReducer(paladin(), respecAscension("Ranger"));
        expect(state.base_stats.resource_type).toBe("Energy");
        expect(state.stats.resource_type).toBe("Energy");
        expect(state.base_stats.range).toBe(120);
        expect(state.stats.range).toBe(120);
    });

    it("unslots spells dormant under the new schools but keeps them learned", () => {
        // Heal (light) is a Paladin school; Knight (warrior × warrior) has no light.
        const state = gameReducer(
            paladin({
                learnedSpells: { Heal: 2, Whirlwind: 1 },
                abilityLoadout: ["Heal", "Whirlwind", null, null, null],
            }),
            respecAscension("Warrior")
        );
        expect(state.ascension?.class).toBe("knight");
        expect(state.abilityLoadout).toEqual([null, "Whirlwind", null, null, null]);
        expect(state.learnedSpells).toEqual({ Heal: 2, Whirlwind: 1 });
    });

    const refused: Array<[string, () => GameState, Parameters<typeof respecAscension>[0]]> = [
        ["not ascended", () => warrior({ coins: 1500, specials: { "soul-prism": 1 } }), "Mage"],
        ["the same second class", () => paladin(), "Cleric"],
        ["short on coins", () => paladin({ coins: 999 }), "Mage"],
        ["without a Soul Prism", () => paladin({ specials: { "ember-core": 5 } }), "Mage"],
        ["outside town", () => paladin({ currentArea: "forest" }), "Mage"],
        ["in the trial arena", () => paladin({ currentArea: "trial" }), "Mage"],
        ["an unknown second class", () => paladin(), "Bard" as PlayerName],
    ];

    it.each(refused)("is refused %s, leaving state untouched", (_label, make, second) => {
        const before = make();
        const after = gameReducer(before, respecAscension(second));
        expect(after.ascension).toEqual(before.ascension);
        expect(after.coins).toBe(before.coins);
        expect(after.specials).toEqual(before.specials);
        expect(after.abilityLoadout).toEqual(before.abilityLoadout);
    });
});
