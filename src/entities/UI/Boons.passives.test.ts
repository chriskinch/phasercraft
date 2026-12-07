import { afterEach, describe, expect, it, vi } from "vitest";
import Boons from "./Boons";
import type { StatusEffect } from "./StatusEffects";
import { fakeClock } from "@entities/Effects/testEffects";
import store from "@store";
import {
    equipAbility,
    equipPassive,
    loadGame,
    readPassiveScroll,
    setStats,
} from "@store/gameReducer";
import type { GameState } from "@store/gameReducer";
import type { PassiveType, SpellType } from "@/types/game";

// These fixtures sit at Lv 50 to open every passive slot; level stat gains are
// covered in gameReducer.levelStats.test.ts, so keep them out of the numbers here.
vi.mock("@/lib/levelStats", () => ({
    LEVEL_STAT_GAINS: {},
    withLevelStats: <T>(stats: T) => stats,
}));

// Passives F2 (docs/specs/passives.md → Rules, Live changes): game.stats is base
// + gear + boons, then the active passives' % of that total. Learning or
// swapping a passive updates the running player's stats at once, with no scene
// restart, through the same store-subscription path as the mid-run loadout
// change. Mocked at the entity seam: a real Boons on a fake clock.

const boon = (name: string, value: StatusEffect["value"], duration = 10) =>
    ({ name, duration, value }) as unknown as StatusEffect;

const slots = <T>(...ids: (T | null)[]): (T | null)[] => [
    ...ids,
    ...Array<null>(5 - ids.length).fill(null),
];

const base = { attack_power: 100, magic_power: 100, critical_chance: 10 };

function setup(overrides: Partial<GameState> = {}) {
    store.dispatch(
        loadGame({
            level: { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 }, // all passive slots open
            character: "Mage",
            currentArea: "forest",
            learnedSpells: { Fireball: 1 },
            abilityLoadout: slots<SpellType>("Fireball"),
            learnedPassives: [],
            passiveLoadout: slots<PassiveType>(),
            passiveScrolls: { Brawn: 1, Precision: 1 },
            base_stats: { ...base },
            stats: { ...base },
            ...overrides,
        })
    );
    const clock = fakeClock();
    const boons = new Boons({ time: clock.clock } as never, {} as never);
    active = boons;
    return { boons, clock, stats: () => store.getState().game.stats };
}

let active: Boons | undefined;
afterEach(() => active?.cleanup());

describe("Boons: passive stats (F2)", () => {
    it("applies passive % to the total after gear and boons", () => {
        const { boons, clock, stats } = setup({
            learnedPassives: ["Brawn"],
            passiveLoadout: slots<PassiveType>("Brawn"),
        });
        boons.addEffect(boon("a", { attack_power: (b: number) => b * 0.5 }));
        expect(stats().attack_power).toBeCloseTo(157.5); // (100 + 50) × 1.05

        clock.expireAll();
        expect(stats().attack_power).toBeCloseTo(105);
    });

    it("a run starts with the stored passives applied, before any change", () => {
        // A loaded save re-derives too; stale passive-free stats here stand in
        // for anything that set them without the passives.
        store.dispatch(
            loadGame({
                level: { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 }, // all passive slots open
                character: "Mage",
                currentArea: "forest",
                learnedPassives: ["Brawn"],
                passiveLoadout: slots<PassiveType>("Brawn"),
                base_stats: { ...base },
            })
        );
        store.dispatch(setStats({ attack_power: 100 }));
        expect(store.getState().game.stats.attack_power).toBe(100);

        active = new Boons({ time: fakeClock().clock } as never, {} as never);
        expect(store.getState().game.stats.attack_power).toBeCloseTo(105);
    });

    it("reading a passive scroll mid-run updates the stats live, boons kept", () => {
        const { boons, stats } = setup();
        boons.addEffect(boon("a", { attack_power: 50 }));
        expect(stats().attack_power).toBe(150);

        store.dispatch(readPassiveScroll("Brawn"));
        expect(store.getState().game.passiveLoadout[0]).toBe("Brawn");
        expect(stats().attack_power).toBeCloseTo(157.5);

        store.dispatch(readPassiveScroll("Precision"));
        expect(stats().critical_chance).toBe(12); // points, not %
    });

    it("a town swap applies at once", () => {
        const { stats } = setup({
            currentArea: "town",
            learnedPassives: ["Brawn", "Insight"],
            passiveLoadout: slots<PassiveType>("Brawn"),
        });
        store.dispatch(equipPassive(0, "Insight"));
        expect(stats().attack_power).toBe(100);
        expect(stats().magic_power).toBeCloseTo(105);

        store.dispatch(equipPassive(0, null));
        expect(stats().magic_power).toBe(100);
    });

    it("slotting the named ability activates its legendary", () => {
        const { stats } = setup({
            currentArea: "town",
            abilityLoadout: slots<SpellType>(),
            learnedPassives: ["Explosive"],
            passiveLoadout: slots<PassiveType>("Explosive"),
        });
        store.dispatch(equipAbility(0, "Fireball"));
        expect(stats().magic_power).toBeCloseTo(106);

        store.dispatch(equipAbility(0, null));
        expect(stats().magic_power).toBe(100);
    });

    it("S1: existing-stat passives read mid-run land in game.stats at catalogue amounts", () => {
        const sheet = {
            ...base,
            speed: 100,
            defence: 100,
            health_max: 1000,
            attack_speed: 1,
            health_regen_rate: 1,
            health_regen_value: 10,
        };
        const read: PassiveType[] = [
            "Bulwark",
            "Swiftness",
            "Precision",
            "Lifeblood",
            "BattleTrance",
        ];
        const { stats } = setup({
            base_stats: { ...sheet },
            stats: { ...sheet },
            passiveScrolls: Object.fromEntries(read.map((id) => [id, 1])),
        });
        for (const id of read) store.dispatch(readPassiveScroll(id));
        expect(store.getState().game.passiveLoadout).toEqual(read);

        expect(stats().defence).toBeCloseTo(106);
        expect(stats().speed).toBeCloseTo(104);
        expect(stats().critical_chance).toBe(12);
        expect(stats().health_max).toBeCloseTo(1080);
        expect(stats().health_regen_value).toBeCloseTo(11.5);
        expect(stats().attack_power).toBeCloseTo(110);
        expect(stats().attack_speed).toBeCloseTo(0.94); // 6% shorter interval
        expect(stats().magic_power).toBe(100);
        expect(stats().health_regen_rate).toBe(1);
        // The base stays passive-free: passives apply once, on the total.
        expect(store.getState().game.base_stats).toEqual(sheet);
    });

    it("stops following the store after cleanup", () => {
        const { boons, stats } = setup({ currentArea: "town", learnedPassives: ["Brawn"] });
        boons.cleanup();
        store.dispatch(equipPassive(0, "Brawn"));
        expect(stats().attack_power).toBe(100);
    });
});
