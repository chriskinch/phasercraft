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
import { SEAL_OFFER_SIZE, SEAL_OFFER_SIZE_BOSS, migrateSeals } from "@/lib/sealedScrolls";

// Sealed scrolls (#1060): the `sealedScrolls`, `sealOffers` and `sealPity` save
// slices and their actions (docs/specs/scroll-discovery.md).

const init = () => gameReducer(undefined, { type: "@@INIT" });

const warrior = (overrides: Partial<GameState> = {}): GameState => ({
    ...gameReducer(init(), selectCharacter("Warrior")),
    currentArea: "town",
    ...overrides,
});

type SaveArg = Parameters<typeof loadGame>[0];

const FIRE_OFFER = ["Fireball", "Enrage", "Retaliation"] as const;

// A warrior in town holding one mob fire seal with a saved offer.
const opened = (overrides: Partial<GameState> = {}): GameState =>
    warrior({
        sealedScrolls: { fire: { mob: 1 } },
        sealOffers: { fire: { mob: [...FIRE_OFFER] } },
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
        const { sealedScrolls, sealOffers, sealPity, ...old } = warrior();
        void sealedScrolls;
        void sealOffers;
        void sealPity;
        const loaded = gameReducer(init(), loadGame(old as SaveArg));
        expect(loaded.sealedScrolls).toEqual({});
        expect(loaded.sealOffers).toEqual({});
        expect(loaded.sealPity).toBe(0);
    });
});

describe("migrateSeals", () => {
    it("drops unknown schools and kinds and non-positive counts", () => {
        const { sealedScrolls } = migrateSeals(
            {
                sealedScrolls: {
                    fire: { mob: 2, boss: 0, elite: 1 },
                    lava: { mob: 1 },
                    dark: { boss: 1.5 },
                    frost: "x",
                },
            },
            "Warrior",
            null
        );
        expect(sealedScrolls).toEqual({ fire: { mob: 2 } });
    });

    it("keeps only valid offers for held seals", () => {
        const { sealOffers } = migrateSeals(
            {
                sealedScrolls: { fire: { mob: 1 }, dark: { mob: 1 } },
                sealOffers: {
                    fire: { mob: [...FIRE_OFFER], boss: [...FIRE_OFFER] },
                    // Not a dark spell.
                    dark: { mob: ["Fireball", "Enrage", "Retaliation"] },
                },
            },
            "Warrior",
            null
        );
        expect(sealOffers).toEqual({ fire: { mob: [...FIRE_OFFER] } });
    });

    it("floors pity and loads a bad one as 0", () => {
        expect(migrateSeals({ sealPity: 3.7 }, null, null).sealPity).toBe(3);
        for (const bad of [-1, NaN, Infinity, "2", null]) {
            expect(migrateSeals({ sealPity: bad }, null, null).sealPity).toBe(0);
        }
    });
});

describe("addSealedScroll", () => {
    it("adds a seal by school and kind", () => {
        let state = warrior();
        state = gameReducer(state, addSealedScroll("fire", "mob"));
        state = gameReducer(state, addSealedScroll("fire", "mob"));
        state = gameReducer(state, addSealedScroll("fire", "boss"));
        expect(state.sealedScrolls).toEqual({ fire: { mob: 2, boss: 1 } });
    });

    it("ignores unknown schools and kinds", () => {
        const state = warrior();
        expect(gameReducer(state, addSealedScroll("lava" as never, "mob"))).toEqual(state);
        expect(gameReducer(state, addSealedScroll("fire", "elite" as never))).toEqual(state);
    });
});

describe("seal pity", () => {
    it("adds one per picked-up seal of a school the player can't learn, resets on their own", () => {
        let state = warrior();
        state = gameReducer(state, addSealedScroll("dark", "mob"));
        state = gameReducer(state, addSealedScroll("light", "boss"));
        expect(state.sealPity).toBe(2);
        state = gameReducer(state, addSealedScroll("fire", "mob"));
        expect(state.sealPity).toBe(0);
    });

    it("is unchanged by an ignored seal", () => {
        const state = warrior({ sealPity: 2 });
        expect(gameReducer(state, addSealedScroll("lava" as never, "mob")).sealPity).toBe(2);
    });
});

describe("openSeal", () => {
    const held = () => warrior({ sealedScrolls: { fire: { mob: 1, boss: 1 } } });

    it("saves a rolled offer for a held seal", () => {
        const state = held();
        const offer = rollSealOffer(state, "fire", "mob", () => 0.5);
        expect(offer).toHaveLength(SEAL_OFFER_SIZE);
        const next = gameReducer(state, openSeal("fire", "mob", offer));
        expect(next.sealOffers.fire?.mob).toEqual(offer);
    });

    it("rolls a bigger offer for a miniboss seal", () => {
        expect(rollSealOffer(held(), "fire", "boss", () => 0.5)).toHaveLength(SEAL_OFFER_SIZE_BOSS);
    });

    it("never rerolls a saved offer", () => {
        const state = opened();
        const next = gameReducer(
            state,
            openSeal("fire", "mob", ["Consecration", "Enrage", "Fireball"])
        );
        expect(next).toEqual(state);
    });

    it("ignores a seal that isn't held or an offer sealOffer couldn't roll", () => {
        const state = held();
        expect(gameReducer(state, openSeal("dark", "mob", ["SiphonSoul"]))).toEqual(state);
        // Too few, duplicated, or from another school.
        expect(gameReducer(state, openSeal("fire", "mob", ["Fireball"]))).toEqual(state);
        expect(
            gameReducer(state, openSeal("fire", "mob", ["Fireball", "Fireball", "Enrage"]))
        ).toEqual(state);
        expect(gameReducer(state, openSeal("fire", "mob", ["Fireball", "Enrage", "Heal"]))).toEqual(
            state
        );
    });
});

describe("unseal", () => {
    it("uses the seal, clears its offer and adds an L1 scroll", () => {
        const next = gameReducer(opened(), unseal("fire", "mob", "Enrage"));
        expect(next.sealedScrolls).toEqual({});
        expect(next.sealOffers).toEqual({});
        expect(next.scrolls.Enrage).toEqual({ 1: 1 });
    });

    it("clears the offer even when more seals of the kind are held", () => {
        const next = gameReducer(
            opened({ sealedScrolls: { fire: { mob: 2 } } }),
            unseal("fire", "mob", "Fireball")
        );
        expect(next.sealedScrolls).toEqual({ fire: { mob: 1 } });
        expect(next.sealOffers).toEqual({});
    });

    it("is refused for a spell outside the offer, an unopened seal, or outside town", () => {
        const state = opened();
        expect(gameReducer(state, unseal("fire", "mob", "Consecration"))).toEqual(state);
        expect(gameReducer(state, unseal("fire", "boss", "Fireball"))).toEqual(state);
        const away = opened({ currentArea: "forest" as GameState["currentArea"] });
        expect(gameReducer(away, unseal("fire", "mob", "Fireball"))).toEqual(away);
    });
});

describe("sellSealedScroll", () => {
    it("sells for an L1 scroll's value each, clamped to what is held", () => {
        const state = warrior({ sealedScrolls: { dark: { mob: 2 } }, coins: 0 });
        const next = gameReducer(state, sellSealedScroll("dark", "mob", 5));
        expect(next.sealedScrolls).toEqual({});
        expect(next.coins).toBe(2 * SCROLL_SELL_VALUE[1]);
    });

    it("clears the offer when the last seal of the kind is sold", () => {
        const next = gameReducer(opened(), sellSealedScroll("fire", "mob", 1));
        expect(next.sealOffers).toEqual({});
    });

    it("is refused outside town and for bad counts", () => {
        const state = opened();
        for (const count of [0, -2, NaN, Infinity]) {
            expect(gameReducer(state, sellSealedScroll("fire", "mob", count))).toEqual(state);
        }
        const away = opened({ currentArea: "forest" as GameState["currentArea"] });
        expect(gameReducer(away, sellSealedScroll("fire", "mob", 1))).toEqual(away);
    });
});
