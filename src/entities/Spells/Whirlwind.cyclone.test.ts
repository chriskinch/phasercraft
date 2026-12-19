import { afterEach, describe, expect, it, vi } from "vitest";
import store from "@store";
import { equipAbility, loadGame, readPassiveScroll } from "@store/gameReducer";
import type { GameState } from "@store/gameReducer";
import { ABILITY_SLOTS } from "@/types/game";
import type { PassiveType, SpellType } from "@/types/game";
import { AUGMENT_PARAMS } from "@/lib/augments";
import { resolvePassives } from "@/lib/passives";
import { hittable } from "@entities/Enemy/hittable.testutil";
import Whirlwind from "./Whirlwind";

vi.mock("@entities/Weapons/Projectile", () => ({ default: vi.fn() }));
vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));

// Cyclone (#933, docs/specs/passives.md → Legendary): Whirlwind spins 3 times
// over 1.5 s. Real store (the augment is read live through the resolver); the
// spell is the real prototype with a constructor-free fake and a fake
// `scene.time` that runs TimerEvents the way Phaser's Clock does (callback,
// then the repeat count drops), as in the other Spell tests.

const slots = <T>(...ids: (T | null)[]): (T | null)[] => [
    ...ids,
    ...Array<null>(ABILITY_SLOTS - ids.length).fill(null),
];

function setup(overrides: Partial<GameState> = {}) {
    store.dispatch(
        loadGame({
            level: { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 }, // all passive slots open
            character: "Warrior",
            currentArea: "forest",
            learnedSpells: { Whirlwind: 1, Enrage: 1 },
            abilityLoadout: slots<SpellType>("Whirlwind"),
            learnedPassives: ["Cyclone"],
            passiveLoadout: slots<PassiveType>("Cyclone"),
            passiveScrolls: {},
            ...overrides,
        })
    );
}

interface FakeTimer {
    delay: number;
    elapsed: number;
    repeatCount: number;
    removed: boolean;
    callback: () => void;
    getRepeatCount(): number;
    remove: ReturnType<typeof vi.fn>;
}

function fakeClock() {
    const timers: FakeTimer[] = [];
    const time = {
        addEvent: vi.fn((cfg: { delay: number; repeat: number; callback: () => void }) => {
            const timer: FakeTimer = {
                delay: cfg.delay,
                elapsed: 0,
                repeatCount: cfg.repeat,
                removed: false,
                callback: cfg.callback,
                getRepeatCount: () => timer.repeatCount,
                remove: vi.fn(() => {
                    timer.removed = true;
                }),
            };
            timers.push(timer);
            return timer;
        }),
    };
    // Advance every live timer by `ms`: fire on each full delay, then repeat
    // or end, as Phaser.Time.Clock does.
    const advance = (ms: number) => {
        for (const timer of [...timers]) {
            timer.elapsed += ms;
            while (!timer.removed && timer.elapsed >= timer.delay) {
                timer.elapsed -= timer.delay;
                timer.callback();
                if (timer.repeatCount > 0) timer.repeatCount--;
                else timer.removed = true;
            }
        }
    };
    return { time, timers, advance };
}

function makeEnemy(x: number) {
    return {
        active: true,
        body: {
            position: {
                clone: () => ({
                    subtract: (p: { x: number; y: number }) => ({ x: x - p.x, y: -p.y }),
                }),
            },
        },
        banes: { dots: vi.fn(() => []), applyDot: vi.fn() },
        ...hittable(),
    };
}

function makeSpell(enemies: ReturnType<typeof makeEnemy>[]) {
    const clock = fakeClock();
    const spell = Object.create(Whirlwind.prototype) as Whirlwind;
    Object.assign(spell, {
        spellType: "Whirlwind",
        type: "physical",
        range: 120,
        cap: 5,
        hasAnimation: true,
        spinTimers: [],
        player: {
            alive: true,
            x: 0,
            y: 0,
            body: { position: { x: 0, y: 0 } },
            resource: { off: vi.fn(), adjustValue: vi.fn() },
        },
        button: { cleanup: vi.fn() },
        scene: {
            enemies: { getChildren: () => enemies },
            time: clock.time,
            events: { emit: vi.fn(), off: vi.fn() },
        },
    });
    vi.spyOn(spell, "setValue").mockReturnValue({ amount: 30, crit: false });
    const startAnimation = vi.spyOn(spell, "startAnimation").mockImplementation(() => {});
    return { spell, ...clock, startAnimation };
}

afterEach(() => vi.restoreAllMocks());

describe("Whirlwind + Cyclone", () => {
    it("spins 3 times over 1.5 s, each spin hitting every enemy in range", () => {
        setup();
        const near = makeEnemy(50);
        const far = makeEnemy(200);
        const { spell, advance, startAnimation } = makeSpell([near, far]);

        spell.effect();
        expect(near.hit).toHaveBeenCalledTimes(1);

        advance(749);
        expect(near.hit).toHaveBeenCalledTimes(1);
        advance(1);
        expect(near.hit).toHaveBeenCalledTimes(2);
        advance(749);
        expect(near.hit).toHaveBeenCalledTimes(2);
        advance(1); // t = 1.5 s: the last spin
        expect(near.hit).toHaveBeenCalledTimes(3);
        advance(5000);
        expect(near.hit).toHaveBeenCalledTimes(3);

        for (const [params] of near.hit.mock.calls) {
            expect(params).toMatchObject({
                power: 30,
                type: "physical",
                source: { kind: "spell", id: "Whirlwind" },
            });
        }
        expect(far.hit).not.toHaveBeenCalled();
        // Each follow-up spin replays the spin VFX (the cast plays the first).
        expect(startAnimation).toHaveBeenCalledTimes(2);
        // Each spin rolls its own value (and crit).
        expect(spell.setValue).toHaveBeenCalledTimes(3);
    });

    it("re-scans on each spin: an enemy that walks into range is hit from then on", () => {
        setup();
        const enemies = [makeEnemy(50)];
        const { spell, advance } = makeSpell(enemies);

        spell.effect();
        const late = makeEnemy(60);
        enemies.push(late);
        advance(750);
        advance(750);

        expect(enemies[0]!.hit).toHaveBeenCalledTimes(3);
        expect(late.hit).toHaveBeenCalledTimes(2);
    });

    it("reads its numbers from AUGMENT_PARAMS", () => {
        expect(AUGMENT_PARAMS.cyclone).toEqual({ spins: 3, durationSec: 1.5, cooldownAddSec: 1 });
        setup();
        const { spell, time } = makeSpell([makeEnemy(50)]);
        spell.effect();
        expect(time.addEvent).toHaveBeenCalledWith(
            expect.objectContaining({ delay: 750, repeat: 1 })
        );
    });

    it("extra spins are not casts: one cost, one cooldown, one spell:cast", () => {
        setup();
        const near = makeEnemy(50);
        const { spell, advance, startAnimation } = makeSpell([near]);
        Object.assign(spell, { typedCost: 30, cooldownDelay: false, cooldownDelayAll: false });
        const startCooldown = vi
            .spyOn(spell as unknown as { startCooldown(): void }, "startCooldown")
            .mockImplementation(() => {});

        spell.castSpell();
        advance(1500);

        expect(near.hit).toHaveBeenCalledTimes(3);
        expect(spell.player.resource.adjustValue).toHaveBeenCalledTimes(1);
        expect(startCooldown).toHaveBeenCalledTimes(1);
        expect(spell.scene.events.emit).toHaveBeenCalledTimes(1);
        expect(spell.scene.events.emit).toHaveBeenCalledWith("spell:cast", spell);
        expect(startAnimation).toHaveBeenCalledTimes(3);
    });

    it("a recast inside the window runs its own spins", () => {
        setup();
        const near = makeEnemy(50);
        const { spell, advance } = makeSpell([near]);

        spell.effect();
        advance(750);
        spell.effect();
        advance(750);
        advance(750);

        expect(near.hit).toHaveBeenCalledTimes(6);
    });

    it("stops spinning once the player is dead", () => {
        setup();
        const near = makeEnemy(50);
        const { spell, advance } = makeSpell([near]);

        spell.effect();
        (spell.player as { alive: boolean }).alive = false;
        advance(1500);

        expect(near.hit).toHaveBeenCalledTimes(1);
    });

    it("cleanup() removes pending spins, idempotently", () => {
        setup();
        const near = makeEnemy(50);
        const { spell, timers, advance } = makeSpell([near]);

        spell.effect();
        spell.cleanup();
        spell.cleanup();
        advance(1500);

        expect(timers[0]!.remove).toHaveBeenCalledTimes(1);
        expect(near.hit).toHaveBeenCalledTimes(1);
    });

    it("forgets a finished cast's timer", () => {
        setup();
        const { spell, timers, advance } = makeSpell([makeEnemy(50)]);

        spell.effect();
        advance(1500);
        spell.cleanup();

        expect(timers[0]!.remove).not.toHaveBeenCalled();
    });
});

describe("Whirlwind without an active Cyclone", () => {
    it("spins once when Cyclone is not equipped", () => {
        setup({ passiveLoadout: slots<PassiveType>() });
        const near = makeEnemy(50);
        const { spell, time, advance } = makeSpell([near]);

        spell.effect();
        advance(5000);

        expect(near.hit).toHaveBeenCalledTimes(1);
        expect(time.addEvent).not.toHaveBeenCalled();
    });

    it("spins once while Cyclone is inactive (Whirlwind not in the loadout)", () => {
        setup({ abilityLoadout: slots<SpellType>("Enrage") });
        expect(resolvePassives(store.getState().game).inactive).toContain("Cyclone");
        const near = makeEnemy(50);
        const { spell, time } = makeSpell([near]);

        spell.effect();

        expect(near.hit).toHaveBeenCalledTimes(1);
        expect(time.addEvent).not.toHaveBeenCalled();
    });

    it("reads Cyclone live: learned, then Whirlwind slotted, it applies on the next cast", () => {
        setup({
            currentArea: "town",
            abilityLoadout: slots<SpellType>("Enrage"),
            learnedPassives: [],
            passiveLoadout: slots<PassiveType>(),
            passiveScrolls: { Cyclone: 1 },
        });
        const near = makeEnemy(50);
        const { spell, advance } = makeSpell([near]);

        spell.effect();
        advance(1500);
        expect(near.hit).toHaveBeenCalledTimes(1);

        store.dispatch(readPassiveScroll("Cyclone"));
        store.dispatch(equipAbility(1, "Whirlwind"));
        spell.effect();
        advance(1500);
        expect(near.hit).toHaveBeenCalledTimes(4);
    });
});

describe("Cyclone + Lacerate", () => {
    // The pair is built to stack: Cyclone's spins are full Whirlwind hits, so
    // each enemy takes 3 spell hits per cast, each adding a Lacerate bleed
    // stack (the stacking itself is covered in Whirlwind.lacerate.test.ts).
    it("with both equipped, each enemy takes 3 Whirlwind hits per cast", () => {
        setup({
            learnedPassives: ["Cyclone", "Lacerate"],
            passiveLoadout: slots<PassiveType>("Cyclone", "Lacerate"),
        });
        const augments = resolvePassives(store.getState().game).augments;
        expect(augments).toEqual(expect.arrayContaining(["cyclone", "lacerate"]));
        const a = makeEnemy(40);
        const b = makeEnemy(80);
        const { spell, advance } = makeSpell([a, b]);

        spell.effect();
        advance(1500);

        expect(a.hit).toHaveBeenCalledTimes(3);
        expect(b.hit).toHaveBeenCalledTimes(3);
        expect(a.banes.applyDot).toHaveBeenCalledTimes(3);
        expect(b.banes.applyDot).toHaveBeenCalledTimes(3);
    });
});
