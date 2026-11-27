import { afterEach, describe, expect, it, vi } from "vitest";
import { Events } from "phaser";
import Player from "./Player";
import PlayerBanes from "@entities/UI/PlayerBanes";
import { BANE_DEFS } from "@entities/UI/baneDefs";
import { fakeClock } from "@entities/Effects/testEffects";
import store from "@store";
import { equipPassive, loadGame, readPassiveScroll, setCurrentArea } from "@store/gameReducer";
import type { GameState } from "@store/gameReducer";
import type { PassiveType } from "@/types/game";

vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));

// Passives S5 (docs/specs/passives.md → Seams): `cc_reduction` shortens control
// applied to the player (stuns, roots, freezes, hostile slows) by its whole
// percent, read live from the equipped passives. Only the duration changes,
// never a slow's strength. Constructor-free Player on the real prototype with
// real PlayerBanes, faked at the body, movement and scene seams.

const slots = (...ids: PassiveType[]): (PassiveType | null)[] => [
    ...ids,
    ...Array<null>(5 - ids.length).fill(null),
];

function setup(overrides: Partial<GameState> = {}) {
    store.dispatch(
        loadGame({
            level: { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 }, // all passive slots open
            character: "Warrior",
            currentArea: "forest",
            learnedPassives: [],
            passiveLoadout: slots(),
            passiveScrolls: { Stoneskin: 1, IronWill: 1 },
            ...overrides,
        })
    );
    const clock = fakeClock();
    const player = Object.create(Player.prototype) as Player;
    Object.assign(player, {
        alive: true,
        stats: { speed: 100 },
        scene: { events: new Events.EventEmitter(), time: clock.clock },
        body: { immovable: false, speed: 0, setVelocity: vi.fn() },
        movement: { cancel: vi.fn(), request: vi.fn(), follow: vi.fn(() => true) },
        idle: vi.fn(),
        walk: vi.fn(),
        refreshSpeed: vi.fn(),
    });
    const banes = new PlayerBanes({ time: { ...clock.clock, now: 0 } } as never, player);
    Object.assign(player, { banes });
    active = banes;
    const duration = (id: string) =>
        banes.effects.timed({ id: id as never }).map((effect) => effect.durationMs);
    return { player, banes, duration };
}

let active: PlayerBanes | undefined;
afterEach(() => active?.cleanup());

const equipped = (...ids: PassiveType[]): Partial<GameState> => ({
    learnedPassives: ids,
    passiveLoadout: slots(...ids),
});

const SLOW_MS = BANE_DEFS.slow.durationMs;

describe("Player CC reduction (Passives S5)", () => {
    it("leaves control durations unchanged with no CC reduction", () => {
        const { player, banes, duration } = setup();
        expect(player.cc_duration_mult).toBe(1);
        banes.applyControl("stun", {}, 1000);
        banes.apply({ kind: "slow" });
        expect(duration("stun")).toEqual([1000]);
        expect(duration("bane-slow")).toEqual([SLOW_MS]);
    });

    it.each([
        ["Stoneskin", 0.95],
        ["IronWill", 0.85],
    ] as const)("%s shortens a stun, root, freeze and slow on the player", (id, mult) => {
        const { player, banes, duration } = setup(equipped(id));
        expect(player.cc_duration_mult).toBeCloseTo(mult);

        banes.applyControl("stun", {}, 1000);
        banes.applyControl("root", {}, 2000);
        banes.applyControl("frozen", {}, 4000);
        banes.apply({ kind: "slow" });

        expect(duration("stun")[0]).toBeCloseTo(1000 * mult);
        expect(duration("root")[0]).toBeCloseTo(2000 * mult);
        expect(duration("frozen")[0]).toBeCloseTo(4000 * mult);
        expect(duration("bane-slow")[0]).toBeCloseTo(SLOW_MS * mult);
        expect(player.isStunned()).toBe(true);
    });

    it("never weakens the slow itself: speed is cut by the same amount", () => {
        const { player, banes } = setup(equipped("Stoneskin", "IronWill"));
        banes.apply({ kind: "slow" });
        // BANE_DEFS.slow: −40% move speed, CC reduction or not.
        expect(banes.modify(player.stats).speed).toBeCloseTo(60);
    });

    it("stacks both passives (5% + 15% = 20% shorter)", () => {
        const { player, banes, duration } = setup(equipped("Stoneskin", "IronWill"));
        expect(player.cc_duration_mult).toBeCloseTo(0.8);
        banes.applyControl("stun", {}, 1000);
        banes.apply({ kind: "slow" });
        expect(duration("stun")[0]).toBeCloseTo(800);
        expect(duration("bane-slow")[0]).toBeCloseTo(SLOW_MS * 0.8);
    });

    it("reads the passives live: learning or removing one applies to the next control", () => {
        const { banes, duration } = setup();
        // Reading a scroll learns and auto-equips it, even mid-run.
        store.dispatch(readPassiveScroll("IronWill"));
        banes.applyControl("stun", {}, 1000);
        expect(duration("stun")[0]).toBeCloseTo(850);

        banes.effects.remove();
        store.dispatch(setCurrentArea("town"));
        store.dispatch(equipPassive(0, null));
        banes.applyControl("stun", {}, 1000);
        expect(duration("stun")).toEqual([1000]);
    });

    it("leaves an owned (self-inflicted) slow, a spell's own cost, at full length", () => {
        const { banes, duration } = setup(equipped("IronWill"));
        banes.applyOwnedSlow({}, { durationMs: 5000, speed: (speed) => -speed * 0.2 });
        expect(duration("bane-slow")).toEqual([5000]);
    });

    it("does not touch non-control banes", () => {
        const { banes, duration } = setup(equipped("IronWill"));
        banes.apply({ kind: "weaken" });
        expect(duration("bane-weaken")).toEqual([BANE_DEFS.weaken.durationMs]);
    });
});
