// @vitest-environment node
import { describe, it, expect } from "vitest";
import {
    gameReducer,
    advancePassivePity,
    loadGame,
    migratePassives,
    selectCharacter,
} from "./gameReducer";
import type { GameState } from "./gameReducer";
import { PASSIVE_DEFS } from "@/types/game";
import type { PassiveType } from "@/types/game";

// Legendary bad-luck protection (#900): the saved `passivePity` count, advanced
// by each rolled passive drop and reset by a legendary.

const init = () => gameReducer(undefined, { type: "@@INIT" });

const mage = (overrides: Partial<GameState> = {}): GameState => ({
    ...gameReducer(init(), selectCharacter("Mage")),
    ...overrides,
});

type SaveArg = Parameters<typeof loadGame>[0];

describe("passivePity state", () => {
    it("is 0 for a new game", () => {
        expect(init().passivePity).toBe(0);
        expect(mage().passivePity).toBe(0);
    });

    it("resets when a different character starts a new game", () => {
        const next = gameReducer(mage({ passivePity: 9 }), selectCharacter("Warrior"));
        expect(next.passivePity).toBe(0);
    });

    it("is kept when the save's own character is selected after loading", () => {
        const loaded = gameReducer(init(), loadGame({ ...mage(), passivePity: 9 } as SaveArg));
        expect(gameReducer(loaded, selectCharacter("Mage")).passivePity).toBe(9);
    });
});

describe("advancePassivePity", () => {
    it("adds one for each drop that isn't legendary", () => {
        expect(PASSIVE_DEFS.Brawn.tier).toBe("common");
        expect(PASSIVE_DEFS.Truestrike.tier).toBe("legendary");
        let state = mage();
        state = gameReducer(state, advancePassivePity("Brawn"));
        expect(state.passivePity).toBe(1);
        state = gameReducer(state, advancePassivePity("Brawn"));
        expect(state.passivePity).toBe(2);
    });

    it("counts every non-legendary tier", () => {
        const byTier = (["common", "fine", "rare", "epic"] as const).map(
            (tier) =>
                (Object.keys(PASSIVE_DEFS) as PassiveType[]).find(
                    (id) => PASSIVE_DEFS[id].tier === tier
                )!
        );
        const state = byTier.reduce((s, id) => gameReducer(s, advancePassivePity(id)), mage());
        expect(state.passivePity).toBe(4);
    });

    it("resets to 0 on a legendary", () => {
        const state = gameReducer(mage({ passivePity: 12 }), advancePassivePity("Truestrike"));
        expect(state.passivePity).toBe(0);
    });

    it("ignores an unknown passive", () => {
        const before = mage({ passivePity: 3 });
        const after = gameReducer(before, advancePassivePity("Ghost" as PassiveType));
        expect(after).toEqual(before);
    });

    it("leaves the rest of the state alone", () => {
        const before = mage({ passivePity: 3 });
        const after = gameReducer(before, advancePassivePity("Brawn"));
        expect({ ...after, passivePity: 3 }).toEqual(before);
    });
});

describe("passivePity save migration", () => {
    it("an old save without the field loads 0", () => {
        const save = { ...mage() } as Record<string, unknown>;
        delete save.passivePity;
        expect(gameReducer(init(), loadGame(save as SaveArg)).passivePity).toBe(0);
    });

    it("keeps a saved count", () => {
        expect(gameReducer(init(), loadGame({ passivePity: 17 })).passivePity).toBe(17);
    });

    it.each([
        ["NaN", NaN],
        ["Infinity", Infinity],
        ["-Infinity", -Infinity],
        ["a negative count", -3],
        ["a string", "5"],
        ["null", null],
        ["an object", { n: 2 }],
    ])("sanitises %s to 0", (_label, value) => {
        expect(migratePassives({ passivePity: value }).passivePity).toBe(0);
    });

    it("floors a fractional count", () => {
        expect(migratePassives({ passivePity: 2.7 }).passivePity).toBe(2);
    });

    it("round-trips through the persisted JSON shape", () => {
        const saved = JSON.parse(JSON.stringify({ ...mage(), passivePity: 5 })) as SaveArg;
        expect(gameReducer(init(), loadGame(saved)).passivePity).toBe(5);
    });
});
