import { afterEach, describe, expect, it } from "vitest";
import Boons from "./Boons";
import type { StatusEffect } from "./StatusEffects";
import { fakeClock } from "@entities/Effects/testEffects";
import store from "@store";
import { loadGame, setLevel } from "@store/gameReducer";
import { LEVEL_STAT_GAINS } from "@/lib/levelStats";

// Level stat gains with a live Boons (real levelStats, no passives): an active
// boon sits on top of base + level gains, and a level-up mid-boon keeps both.

const boon = (value: StatusEffect["value"]) =>
    ({ name: "a", duration: 10, value }) as unknown as StatusEffect;
const level = (currentLevel: number) => ({ currentLevel, xpRemaining: 0, toNextLevel: 0 });
const base = { attack_power: 100, magic_power: 100, health_max: 1000, defence: 20 };

let active: Boons | undefined;
afterEach(() => active?.cleanup());

function setup(currentLevel: number) {
    store.dispatch(
        loadGame({
            level: level(currentLevel),
            character: "Mage",
            currentArea: "forest",
            learnedPassives: [],
            base_stats: { ...base },
            stats: { ...base },
        })
    );
    const clock = fakeClock();
    active = new Boons({ time: clock.clock } as never, {} as never);
    return { boons: active, clock, stats: () => store.getState().game.stats };
}

describe("Boons: level stat gains", () => {
    it("an active boon adds on top of base + level gains", () => {
        const { boons, clock, stats } = setup(10);
        boons.addEffect(boon({ attack_power: 50 }));
        expect(stats().attack_power).toBe(100 + 9 * LEVEL_STAT_GAINS.attack_power + 50);
        expect(stats().health_max).toBe(1000 + 9 * LEVEL_STAT_GAINS.health_max);

        clock.expireAll();
        expect(stats().attack_power).toBe(100 + 9 * LEVEL_STAT_GAINS.attack_power);
    });

    it("a level-up while a boon is active keeps the boon and the new gains", () => {
        const { boons, stats } = setup(10);
        boons.addEffect(boon({ attack_power: 50 }));
        store.dispatch(setLevel(level(11)));
        expect(stats().attack_power).toBe(100 + 10 * LEVEL_STAT_GAINS.attack_power + 50);
        expect(stats().defence).toBe(20 + 10 * LEVEL_STAT_GAINS.defence);
    });
});
