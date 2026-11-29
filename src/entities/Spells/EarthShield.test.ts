import { describe, it, expect, vi } from "vitest";
import EarthShield from "./EarthShield";
import { SPELL_VALUES, earthShieldCapacity, spellPreview } from "@/lib/spellValues";
import { AUGMENT_PARAMS } from "@/lib/augments";
import type { AugmentId } from "@/types/augments";
import { hittable } from "@entities/Enemy/hittable.testutil";

// Constructor-free fake on the real prototype; only the seams the methods
// under test touch are stubbed.
interface Fake {
    type: string;
    ready: boolean;
    charges: number;
    capacity: number;
    rate: number;
    radius: number;
    lifespan: number;
    lifespanTimer: { remove: ReturnType<typeof vi.fn>; getRemaining?: () => number } | null;
    motion: { remove: ReturnType<typeof vi.fn>; restart: ReturnType<typeof vi.fn> } | null;
    throttleDelay: { remove: ReturnType<typeof vi.fn> };
    anims: { currentAnim: { resume: ReturnType<typeof vi.fn> } | null };
    body: { setEnable: ReturnType<typeof vi.fn> };
    scene: { time: { addEvent: ReturnType<typeof vi.fn> } };
    setValue: ReturnType<typeof vi.fn>;
    augmentParams: ReturnType<typeof vi.fn>;
    player: { grantDamageReduction: ReturnType<typeof vi.fn> };
    effect(): void;
    setScale: ReturnType<typeof vi.fn>;
    setVisible: ReturnType<typeof vi.fn>;
    setPosition: ReturnType<typeof vi.fn>;
    setCooldown: ReturnType<typeof vi.fn>;
    monitorSpell: ReturnType<typeof vi.fn>;
    targetCentre: ReturnType<typeof vi.fn>;
    cooldownTimer?: unknown;
    touch(enemy: unknown): void;
    end(): void;
    throttle(): unknown;
    animationStart(): void;
}

function makeShield(overrides: Partial<Fake> = {}): Fake {
    const shield = Object.create(EarthShield.prototype) as Fake;
    Object.assign(shield, {
        type: "magic",
        ready: true,
        charges: 8,
        capacity: 8,
        rate: 250,
        radius: 40,
        lifespan: 20,
        lifespanTimer: { remove: vi.fn(), getRemaining: () => 20000 },
        motion: { remove: vi.fn(), restart: vi.fn() },
        throttleDelay: { remove: vi.fn() },
        anims: { currentAnim: { resume: vi.fn() } },
        body: { setEnable: vi.fn() },
        scene: { time: { addEvent: vi.fn(() => ({ id: "timer" })) } },
        setValue: vi.fn(() => ({ amount: 12, crit: true })),
        augmentParams: vi.fn(() => null),
        player: { grantDamageReduction: vi.fn() },
        setScale: vi.fn(),
        setVisible: vi.fn(),
        setPosition: vi.fn(),
        setCooldown: vi.fn(() => "cooldown"),
        monitorSpell: vi.fn(),
        targetCentre: vi.fn(() => ({ x: 100, y: 50 })),
        ...overrides,
    });
    return shield;
}

const makeEnemy = () => ({ ...hittable() });

describe("EarthShield.touch", () => {
    it("damages the enemy, spends a charge, shrinks and starts the throttle", () => {
        const shield = makeShield();
        const enemy = makeEnemy();

        shield.touch(enemy);

        expect(shield.setValue).toHaveBeenCalledWith(SPELL_VALUES.EarthShield.damage);
        expect(enemy.health.adjustValue).toHaveBeenCalledWith(-12, "magic", true);
        expect(shield.charges).toBe(7);
        expect(shield.setScale).toHaveBeenCalledWith(7 / 8);
        expect(shield.ready).toBe(false);
        expect(shield.scene.time.addEvent).toHaveBeenCalledTimes(1);
    });

    it("ignores contacts while throttled", () => {
        const shield = makeShield({ ready: false });
        const enemy = makeEnemy();

        shield.touch(enemy);

        expect(enemy.health.adjustValue).not.toHaveBeenCalled();
        expect(shield.charges).toBe(8);
    });

    it("ends the shield when the last charge is spent", () => {
        const shield = makeShield({ charges: 1 });

        shield.touch(makeEnemy());

        expect(shield.setVisible).toHaveBeenCalledWith(false);
        expect(shield.body.setEnable).toHaveBeenCalledWith(false);
        expect(shield.charges).toBe(shield.capacity);
    });
});

describe("EarthShield Bedrock", () => {
    const bedrock = AUGMENT_PARAMS.bedrock;
    const withBedrock = (on: boolean) =>
        vi.fn((id: string) => (on && id === "bedrock" ? bedrock : null));

    it("adds the extra charges on cast and nothing when inactive", () => {
        const scene = {
            time: { addEvent: vi.fn(() => ({})) },
            physics: { world: { enable: vi.fn() }, add: { collider: vi.fn() } },
        };
        const body = { setCircle: vi.fn(), setOffset: vi.fn() };
        const on = makeShield({ augmentParams: withBedrock(true), scene, body } as never);
        on.effect();
        expect(on.capacity).toBe(SPELL_VALUES.EarthShield.capacity + 4);
        expect(on.charges).toBe(on.capacity);

        const off = makeShield({ augmentParams: withBedrock(false), scene, body } as never);
        off.effect();
        expect(off.capacity).toBe(SPELL_VALUES.EarthShield.capacity);
    });

    it("each charge used grants +1% DR for the shield's remaining life", () => {
        const shield = makeShield({
            augmentParams: withBedrock(true),
            capacity: 12,
            charges: 12,
            lifespanTimer: { remove: vi.fn(), getRemaining: () => 15000 },
        });
        shield.touch(makeEnemy());
        expect(shield.player.grantDamageReduction).toHaveBeenCalledWith("bedrock", {
            pctPerStack: 1,
            durationMs: 15000,
            maxStacks: 12,
        });
    });

    it("grants nothing when Bedrock is inactive", () => {
        const shield = makeShield();
        shield.touch(makeEnemy());
        expect(shield.player.grantDamageReduction).not.toHaveBeenCalled();
    });

    it("keeps the DR when the last charge ends the shield", () => {
        const shield = makeShield({ augmentParams: withBedrock(true), charges: 1 });
        shield.touch(makeEnemy());
        expect(shield.player.grantDamageReduction).toHaveBeenCalledTimes(1);
        expect(shield.setVisible).toHaveBeenCalledWith(false);
    });

    it("stacks with another legendary: Bedrock reads only its own params", () => {
        const shield = makeShield({
            augmentParams: vi.fn((id: string) =>
                id === "bedrock" ? bedrock : id === "quakeShell" ? {} : null
            ),
        });
        shield.touch(makeEnemy());
        expect(shield.player.grantDamageReduction).toHaveBeenCalledTimes(1);
    });
});

describe("EarthShield Quake Shell", () => {
    const quake = AUGMENT_PARAMS.quakeShell;
    const bedrock = AUGMENT_PARAMS.bedrock;
    const pos = (x: number) => ({
        x,
        y: 0,
        clone: () => ({ subtract: (o: { x: number; y: number }) => ({ x: x - o.x, y: -o.y }) }),
    });
    const near = (x = 50) => ({
        ...hittable(),
        vector: undefined,
        effects: { apply: vi.fn() },
        body: { position: pos(x) },
    });
    const setup = (ids: string[], enemies: unknown[], charges = 1) => {
        const add = vi.fn();
        const tween = { remove: vi.fn() };
        const ring = {
            setDepth: vi.fn().mockReturnThis(),
            fillStyle: vi.fn(),
            fillEllipse: vi.fn(),
            lineStyle: vi.fn(),
            strokeEllipse: vi.fn(),
            destroy: vi.fn(),
        };
        add.mockReturnValue(ring);
        const shield = makeShield({
            charges,
            augmentParams: vi.fn((id: string) =>
                ids.includes(id) ? (id === "bedrock" ? bedrock : quake) : null
            ),
            scene: {
                time: { addEvent: vi.fn(() => ({})) },
                enemies: { getChildren: () => enemies },
                add: { graphics: add },
                tweens: { add: vi.fn(() => tween) },
            },
            player: { body: { position: pos(0) }, grantDamageReduction: vi.fn() },
            quakeVfx: [],
            quakeTweens: [],
        } as never);
        return { shield, ring, tween };
    };

    it("stuns nearby enemies for 1 s only when the last charge is consumed", () => {
        const inside = near(50);
        const outside = near(400);
        const { shield } = setup(["quakeShell"], [inside, outside], 2);
        shield.touch(makeEnemy()); // 2 -> 1: no eruption
        expect(inside.effects.apply).not.toHaveBeenCalled();
        shield.ready = true;
        shield.touch(makeEnemy()); // 1 -> 0: erupts
        expect(inside.effects.apply).toHaveBeenCalledWith(
            expect.objectContaining({ id: "stun", durationMs: 1000 })
        );
        expect(outside.effects.apply).not.toHaveBeenCalled();
    });

    it("does nothing when inactive", () => {
        const inside = near(50);
        const { shield } = setup([], [inside]);
        shield.touch(makeEnemy());
        expect(inside.effects.apply).not.toHaveBeenCalled();
    });

    it("goes through the effect system so boss resistance applies, and stacks with Bedrock", () => {
        const inside = near(50);
        const { shield } = setup(["quakeShell", "bedrock"], [inside]);
        shield.touch(makeEnemy());
        expect(inside.effects.apply).toHaveBeenCalledTimes(1);
        expect(shield.player.grantDamageReduction).toHaveBeenCalledTimes(1);
    });

    it("releases the eruption VFX in cleanup()", () => {
        const { shield, ring, tween } = setup(["quakeShell"], [near(50)]);
        shield.touch(makeEnemy());
        (shield as unknown as { clearQuake(): void }).clearQuake();
        (shield as unknown as { clearQuake(): void }).clearQuake(); // idempotent
        expect(ring.destroy).toHaveBeenCalledTimes(1);
        expect(tween.remove).toHaveBeenCalledTimes(1);
    });
});

describe("EarthShield preview", () => {
    const stats = { attack_power: 0, magic_power: 100 };
    const preview = (aug: AugmentId[]) =>
        spellPreview("EarthShield", 1, stats, stats, "mana", undefined, {}, aug);

    it("shows +4 charges and the DR row only with Bedrock", () => {
        const charges = (aug: AugmentId[]) =>
            preview(aug).rows.find((r) => r.label === "Charges")!.value;
        expect(charges([])).toBe(SPELL_VALUES.EarthShield.capacity);
        expect(charges(["bedrock"])).toBe(SPELL_VALUES.EarthShield.capacity + 4);
        expect(preview([]).rows.some((r) => r.label === "Damage reduction")).toBe(false);
        expect(preview(["bedrock"]).rows.find((r) => r.label === "Damage reduction")!.value).toBe(
            1
        );
        expect(earthShieldCapacity(AUGMENT_PARAMS.bedrock)).toBe(
            SPELL_VALUES.EarthShield.capacity + 4
        );
    });
});

describe("EarthShield.end", () => {
    it("tears down timers and motion, restores charges and hides the shield", () => {
        const shield = makeShield({ charges: 2 });
        const { lifespanTimer, motion } = shield;
        const resume = shield.anims.currentAnim!.resume;

        shield.end();

        expect(shield.cooldownTimer).toBe("cooldown");
        expect(shield.monitorSpell).toHaveBeenCalled();
        expect(motion!.remove).toHaveBeenCalled();
        expect(lifespanTimer!.remove).toHaveBeenCalled();
        expect(shield.motion).toBeNull();
        expect(shield.lifespanTimer).toBeNull();
        expect(resume).toHaveBeenCalled();
        expect(shield.charges).toBe(8);
        expect(shield.body.setEnable).toHaveBeenCalledWith(false);
        expect(shield.setVisible).toHaveBeenCalledWith(false);
        expect(shield.setScale).toHaveBeenCalledWith(1);
    });

    it("does not throw when there is no motion, timer or animation", () => {
        const shield = makeShield({ motion: null, lifespanTimer: null });
        shield.anims.currentAnim = null;

        expect(() => shield.end()).not.toThrow();
    });
});

describe("EarthShield.throttle", () => {
    it("re-arms the shield and removes its delay timer when the delay fires", () => {
        const shield = makeShield({ ready: false });
        shield.throttle();

        const config = shield.scene.time.addEvent.mock.calls[0]![0] as {
            delay: number;
            callback: () => void;
        };
        expect(config.delay).toBe(250);
        config.callback.call(shield);

        expect(shield.ready).toBe(true);
        expect(shield.throttleDelay.remove).toHaveBeenCalledWith(false);
    });
});

describe("EarthShield.animationStart", () => {
    it("positions the shield one radius to the right of the target centre", () => {
        const shield = makeShield();

        shield.animationStart();

        expect(shield.setPosition).toHaveBeenCalledWith(140, 50);
    });

    it("leaves position alone when there is no target", () => {
        const shield = makeShield({ targetCentre: vi.fn(() => undefined) });

        shield.animationStart();

        expect(shield.setPosition).not.toHaveBeenCalled();
    });
});
