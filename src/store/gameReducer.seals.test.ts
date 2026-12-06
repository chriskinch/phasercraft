// @vitest-environment node
import { describe, it, expect } from "vitest";
import {
    gameReducer,
    addSealedScroll,
    loadGame,
    openSeal,
    rollSealOffer,
    selectCharacter,
    sellSealedScroll,
    unseal,
} from "./gameReducer";
import type { GameState } from "./gameReducer";
import { SCROLL_SELL_VALUE } from "@/types/game";
import { SEAL_OFFER_SIZE, migrateSeals } from "@/lib/sealedScrolls";

// Sealed scrolls (#1060): the `sealedScrolls`, `sealOffers` and `sealPity` save
// slices and their actions (docs/specs/scroll-discovery.md).

const init = () => gameReducer(undefined, { type: "@@INIT" });

const warrior = (overrides: Partial<GameState> = {}): GameState => ({
    ...gameReducer(init(), selectCharacter("Warrior")),
    currentArea: "town",
    ...overrides,
});

const away = (state: GameState): GameState => ({
    ...state,
    currentArea: "forest" as GameState["currentArea"],
});

type SaveArg = Parameters<typeof loadGame>[0];

const FIRE_OFFER = ["Fireball", "Enrage", "Retaliation"] as const;

// A warrior in town holding one fire seal with a saved offer.
const opened = (overrides: Partial<GameState> = {}): GameState =>
    warrior({
        sealedScrolls: { fire: 1 },
        sealOffers: { fire: [...FIRE_OFFER] },
        ...overrides,
    });

describe("seal state", () => {
    it("is empty for a new game", () => {
        for (const state of [init(), warrior()]) {
            expect(state.sealedScrolls).toEqual({});
            expect(state.sealOffers).toEqual({});
            expect(state.sealPity).toBe(0);
        }
    });

    it("resets when a different character starts a new game", () => {
        const next = gameReducer(opened({ sealPity: 3 }), selectCharacter("Mage"));
        expect(next.sealedScrolls).toEqual({});
        expect(next.sealOffers).toEqual({});
        expect(next.sealPity).toBe(0);
    });

    it("round-trips through a save", () => {
        const save = opened({ sealPity: 2 });
        const loaded = gameReducer(init(), loadGame(save as SaveArg));
        expect(loaded.sealedScrolls).toEqual(save.sealedScrolls);
        expect(loaded.sealOffers).toEqual(save.sealOffers);
        expect(loaded.sealPity).toBe(2);
    });

    it("loads empty from a save written before sealed scrolls", () => {
        const old: Partial<GameState> = { ...warrior() };
        delete old.sealedScrolls;
        delete old.sealOffers;
        delete old.sealPity;
        const loaded = gameReducer(init(), loadGame(old as SaveArg));
        expect(loaded.sealedScrolls).toEqual({});
        expect(loaded.sealOffers).toEqual({});
        expect(loaded.sealPity).toBe(0);
    });
});

describe("migrateSeals", () => {
    it("drops unknown schools and non-positive or fractional counts", () => {
        const { sealedScrolls } = migrateSeals({
            sealedScrolls: { fire: 2, lava: 1, dark: 1.5, frost: 0, light: "x" },
        });
        expect(sealedScrolls).toEqual({ fire: 2 });
    });

    it("keeps only valid offers for held seals", () => {
        const { sealOffers } = migrateSeals({
            sealedScrolls: { fire: 1, dark: 1 },
            sealOffers: {
                fire: [...FIRE_OFFER],
                // Not held.
                light: ["Heal", "Smite", "Faith"],
                // Not dark spells.
                dark: [...FIRE_OFFER],
            },
        });
        expect(sealOffers).toEqual({ fire: [...FIRE_OFFER] });
    });

    it("floors pity and loads a bad one as 0", () => {
        expect(migrateSeals({ sealPity: 3.7 }).sealPity).toBe(3);
        for (const bad of [-1, NaN, Infinity, "2", null]) {
            expect(migrateSeals({ sealPity: bad }).sealPity).toBe(0);
        }
    });
});

describe("saved offers across an ascension", () => {
    it("keeps an offer whose pool grew after it was saved (no rerolls)", () => {
        // An occultist's frost pool is Frostbolt alone, so the saved offer is one
        // spell; a necromancer's frost pool adds Shatter and RaiseThrall.
        const occultist: GameState = {
            ...gameReducer(init(), selectCharacter("Occultist")),
            currentArea: "town",
            sealedScrolls: { frost: 1 },
            sealOffers: { frost: ["Frostbolt"] },
        };
        const ascended = {
            ...occultist,
            ascension: { class: "necromancer", second: "Occultist" },
        } as GameState;
        const loaded = gameReducer(init(), loadGame(ascended as SaveArg));
        expect(loaded.sealOffers).toEqual({ frost: ["Frostbolt"] });
        const next = gameReducer(loaded, unseal("frost", "Frostbolt"));
        expect(next.scrolls.Frostbolt).toEqual({ 1: 1 });
    });

    it("drops a saved offer with too many spells or a spell of another school", () => {
        const { sealOffers } = migrateSeals({
            sealedScrolls: { fire: 1, frost: 1 },
            sealOffers: {
                fire: ["Fireball", "Enrage", "Retaliation", "Consecration"],
                frost: ["Frostbolt", "Fireball"],
            },
        });
        expect(sealOffers).toEqual({});
    });
});

describe("addSealedScroll", () => {
    it("adds a seal of a school", () => {
        let state = warrior();
        state = gameReducer(state, addSealedScroll("fire"));
        state = gameReducer(state, addSealedScroll("fire"));
        state = gameReducer(state, addSealedScroll("dark"));
        expect(state.sealedScrolls).toEqual({ fire: 2, dark: 1 });
    });

    it("ignores unknown schools", () => {
        const state = warrior({ sealPity: 2 });
        expect(gameReducer(state, addSealedScroll("lava" as never))).toEqual(state);
    });

    it("adds one to pity for a school the player can't learn and resets on their own", () => {
        let state = warrior();
        state = gameReducer(state, addSealedScroll("dark"));
        state = gameReducer(state, addSealedScroll("light"));
        expect(state.sealPity).toBe(2);
        state = gameReducer(state, addSealedScroll("fire"));
        expect(state.sealPity).toBe(0);
    });
});

describe("openSeal", () => {
    const held = () => warrior({ sealedScrolls: { fire: 1 } });

    it("saves a rolled offer for a held seal", () => {
        const state = held();
        const offer = rollSealOffer(state, "fire", () => 0.5);
        expect(offer).toHaveLength(SEAL_OFFER_SIZE);
        const next = gameReducer(state, openSeal("fire", offer));
        expect(next.sealOffers.fire).toEqual(offer);
    });

    it("never rerolls a saved offer", () => {
        const state = opened();
        expect(
            gameReducer(state, openSeal("fire", ["Consecration", "Enrage", "Fireball"]))
        ).toEqual(state);
    });

    it("ignores a seal that isn't held or an offer sealOffer couldn't roll", () => {
        const state = held();
        expect(gameReducer(state, openSeal("dark", ["SiphonSoul"]))).toEqual(state);
        // Too few, duplicated, or from another school.
        expect(gameReducer(state, openSeal("fire", ["Fireball"]))).toEqual(state);
        expect(gameReducer(state, openSeal("fire", ["Fireball", "Fireball", "Enrage"]))).toEqual(
            state
        );
        expect(gameReducer(state, openSeal("fire", ["Fireball", "Enrage", "Heal"]))).toEqual(state);
    });
});

describe("unseal", () => {
    it("uses the seal, clears its offer and adds an L1 scroll", () => {
        const next = gameReducer(opened(), unseal("fire", "Enrage"));
        expect(next.sealedScrolls).toEqual({});
        expect(next.sealOffers).toEqual({});
        expect(next.scrolls.Enrage).toEqual({ 1: 1 });
    });

    it("clears the offer even when more seals of the school are held", () => {
        const next = gameReducer(
            opened({ sealedScrolls: { fire: 2 } }),
            unseal("fire", "Fireball")
        );
        expect(next.sealedScrolls).toEqual({ fire: 1 });
        expect(next.sealOffers).toEqual({});
    });

    it("is refused for a spell outside the offer, an unopened seal, or outside town", () => {
        const state = opened({ sealedScrolls: { fire: 1, dark: 1 } });
        expect(gameReducer(state, unseal("fire", "Consecration"))).toEqual(state);
        expect(gameReducer(state, unseal("dark", "SiphonSoul"))).toEqual(state);
        expect(gameReducer(away(state), unseal("fire", "Fireball"))).toEqual(away(state));
    });
});

describe("sellSealedScroll", () => {
    it("sells for an L1 scroll's value each, clamped to what is held", () => {
        const state = warrior({ sealedScrolls: { dark: 2 }, coins: 0 });
        const next = gameReducer(state, sellSealedScroll("dark", 5));
        expect(next.sealedScrolls).toEqual({});
        expect(next.coins).toBe(2 * SCROLL_SELL_VALUE[1]);
    });

    it("keeps the offer while seals remain and clears it with the last", () => {
        const some = gameReducer(
            opened({ sealedScrolls: { fire: 2 } }),
            sellSealedScroll("fire", 1)
        );
        expect(some.sealOffers).toEqual({ fire: [...FIRE_OFFER] });
        const all = gameReducer(some, sellSealedScroll("fire", 1));
        expect(all.sealOffers).toEqual({});
    });

    it("is refused outside town and for bad counts", () => {
        const state = opened();
        for (const count of [0, -2, NaN, Infinity]) {
            expect(gameReducer(state, sellSealedScroll("fire", count))).toEqual(state);
        }
        expect(gameReducer(away(state), sellSealedScroll("fire", 1))).toEqual(away(state));
    });
});
