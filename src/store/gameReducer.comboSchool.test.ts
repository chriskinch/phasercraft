// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import {
    gameReducer,
    ascend,
    equipAbility,
    readScroll,
    respecAscension,
    selectCharacter,
} from "./gameReducer";
import type { GameState } from "./gameReducer";
import { scrollStatus } from "@/lib/scrollStatus";
import type { PlayerStats } from "@/types/game";

// Combo-school spells (#694) through the reducer: a test-only combo-school def
// (Fireball's def retagged to flare = fire × fire) follows the ascended
// schools for reading, slotting and dormancy on respec.
vi.mock("@/types/game", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/types/game")>();
    return {
        ...actual,
        SPELL_DEFS: {
            ...actual.SPELL_DEFS,
            Fireball: { ...actual.SPELL_DEFS.Fireball, school: "flare" },
        },
    };
});

const init = () => gameReducer(undefined, { type: "@@INIT" });

// A level-50 Warrior in town holding a flare scroll and the respec price.
const warrior = (overrides: Partial<GameState> = {}): GameState => ({
    ...gameReducer(init(), selectCharacter("Warrior")),
    currentArea: "town",
    level: { xpRemaining: 0, toNextLevel: 0, currentLevel: 50 },
    base_stats: { attack_power: 50, resource_type: "Rage" } as PlayerStats,
    stats: { attack_power: 50, resource_type: "Rage" } as PlayerStats,
    scrolls: { Fireball: { 1: 1 } },
    coins: 3000,
    specials: { "soul-prism": 2 },
    ...overrides,
});

// Paladin (Warrior × Cleric) has flare; it reads the scroll and slots it.
const paladinWithFlare = (): GameState => {
    const read = gameReducer(gameReducer(warrior(), ascend("Cleric")), readScroll("Fireball", 1));
    return gameReducer(
        { ...read, abilityLoadout: [null, null, null, null, null] },
        equipAbility(0, "Fireball")
    );
};

describe("combo-school spell", () => {
    it("can't be read by a base class, even with both base schools", () => {
        // Warrior has fire, but not flare.
        const state = gameReducer(warrior(), readScroll("Fireball", 1));
        expect(state.learnedSpells.Fireball).toBeUndefined();
        expect(scrollStatus(state, "Fireball", 1)).toMatchObject({
            state: "offClass",
            hint: "Needs the Flare school. Sell it or use it at the Arcanum.",
        });
    });

    it("is read and slotted by an ascended class with the school", () => {
        const state = paladinWithFlare();
        expect(state.learnedSpells.Fireball).toBe(1);
        expect(state.abilityLoadout[0]).toBe("Fireball");
    });

    it("can't be read by an ascended class without the school", () => {
        // Warden (Warrior × Ranger): lightning, fortify, beam, lava; no flare.
        const state = gameReducer(
            gameReducer(warrior(), ascend("Ranger")),
            readScroll("Fireball", 1)
        );
        expect(state.ascension?.class).toBe("warden");
        expect(state.learnedSpells.Fireball).toBeUndefined();
    });

    it("goes dormant on respec to a class without the school, kept learned", () => {
        const state = gameReducer(paladinWithFlare(), respecAscension("Ranger"));
        expect(state.ascension?.class).toBe("warden");
        expect(state.abilityLoadout[0]).toBeNull();
        expect(state.learnedSpells.Fireball).toBe(1);
        expect(gameReducer(state, equipAbility(0, "Fireball")).abilityLoadout[0]).toBeNull();
    });

    it("stays slotted on respec to another class with the school", () => {
        // Enchanter (Warrior × Mage) also pairs fire × fire.
        const state = gameReducer(paladinWithFlare(), respecAscension("Mage"));
        expect(state.ascension?.class).toBe("enchanter");
        expect(state.abilityLoadout[0]).toBe("Fireball");
    });
});
