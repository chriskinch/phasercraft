import { afterEach, describe, expect, it } from "vitest";
import Boons from "./Boons";
import type { StatusEffect } from "./StatusEffects";
import { fakeClock } from "@entities/Effects/testEffects";
import store from "@store";
import { setBaseStats, setStats } from "@store/gameReducer";

const boon = (name: string, value: StatusEffect["value"], duration = 10) =>
    ({ name, duration, value }) as unknown as StatusEffect;

function setup() {
    store.dispatch(setBaseStats({ attack_power: 100, defence: 10 }));
    store.dispatch(setStats({ attack_power: 100, defence: 10 }));
    const clock = fakeClock();
    const boons = new Boons({ time: clock.clock } as never, {} as never);
    return { boons, clock, stats: () => store.getState().game.stats };
}

let active: Boons | undefined;
afterEach(() => active?.cleanup());

describe("Boons: game.stats mirror (#639)", () => {
    it("sums every active boon's deltas off the base stats, and reverts on expiry", () => {
        const { boons, clock, stats } = setup();
        active = boons;
        boons.addEffect(boon("a", { attack_power: (base: number) => base * 0.5 }));
        boons.addEffect(boon("b", { attack_power: 10, defence: 5 }));
        expect(stats()).toMatchObject({ attack_power: 160, defence: 15 });

        clock.expireAll();
        expect(stats()).toMatchObject({ attack_power: 100, defence: 10 });
    });

    it("a recast refreshes the same spell instead of stacking", () => {
        const { boons, clock, stats } = setup();
        active = boons;
        const spell = boon("a", { attack_power: 20 });
        boons.addEffect(spell);
        boons.addEffect(spell);
        expect(stats().attack_power).toBe(120);
        expect(clock.live()).toHaveLength(1);
    });

    it("keeps active boons when base stats change (e.g. equipment)", () => {
        const { boons, stats } = setup();
        active = boons;
        boons.addEffect(boon("a", { attack_power: (base: number) => base * 0.5 }));
        store.dispatch(setBaseStats({ attack_power: 200 }));
        expect(stats().attack_power).toBe(300);
    });

    it("mirrors each active boon's spell icon to the HUD, and clears it on expiry", () => {
        const { boons, clock } = setup();
        active = boons;
        const spell = Object.assign(boon("a", { attack_power: 1 }, 6), { icon_name: "icon_x" });
        boons.addEffect(spell);
        expect(store.getState().game.playerBoons).toEqual([
            { icon: "icon_x", durationMs: 6000, expiresAt: 6000 },
        ]);
        clock.expireAll();
        expect(store.getState().game.playerBoons).toEqual([]);
    });

    it("stops mirroring after cleanup", () => {
        const { boons, stats } = setup();
        boons.addEffect(boon("a", { attack_power: 20 }));
        boons.cleanup();
        boons.cleanup();
        store.dispatch(setBaseStats({ attack_power: 50 }));
        store.dispatch(setStats({ attack_power: 50 }));
        expect(stats().attack_power).toBe(50);
        expect(boons.getChildren()).toEqual([]);
    });
});
