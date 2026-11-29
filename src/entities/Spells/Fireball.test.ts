import { beforeEach, describe, expect, it, vi } from "vitest";
import { augmentParams } from "@/lib/augments";
import type { AugmentId } from "@/types/augments";
import type Enemy from "@entities/Enemy/Enemy";
import type { SpellOptions } from "@/types/game";
import Fireball, { EXPLOSIVE_BURST_KEY } from "./Fireball";

// Explosive (#939, docs/specs/passives.md → Legendary): Fireball explodes on
// impact for 60% of its hit to every other enemy within 70 px. Phaser is
// mocked at the entity seam: the Spell base is a stub whose augment hook reads
// the test's active augments through the real lib helper.

let active: AugmentId[] = [];
// The amount the next setValue() returns (L1 at 100 MP: 45 + 45 + 10).
let amount = 100;

const projectiles: { target: unknown; onImpact(target: unknown): void }[] = [];
vi.mock("@services/sfx", () => ({ playSfx: vi.fn() }));
vi.mock("@entities/Weapons/Projectile", () => ({
    default: class {
        constructor(options: { target: unknown; onImpact(target: unknown): void }) {
            projectiles.push(options);
        }
    },
}));
vi.mock("./Spell", () => ({
    default: class {
        level = 1;
        spellType = "Fireball";
        scene!: unknown;
        player!: { isCritical(): boolean; x: number; y: number };
        launched: unknown[] = [];
        baseCleanups = 0;
        constructor(config: Record<string, unknown>) {
            Object.assign(this, config);
        }
        launchProjectile(target: unknown) {
            this.launched.push(target);
        }
        setValue() {
            const crit = this.player.isCritical();
            return { crit, amount: crit ? amount * 1.5 : amount };
        }
        augmentParams(id: AugmentId) {
            return augmentParams(active, id);
        }
        cleanup() {
            this.baseCleanups++;
        }
    },
}));

beforeEach(() => {
    projectiles.length = 0;
    active = [];
    amount = 100;
});

function setup(crit = false) {
    const images: {
        destroy: ReturnType<typeof vi.fn>;
        x: number;
        y: number;
        key: string;
    }[] = [];
    const tweens: { remove: ReturnType<typeof vi.fn>; config: Record<string, unknown> }[] = [];
    const textures = new Set<string>();
    const enemies: Enemy[] = [];
    const scene = {
        events: { on: vi.fn(), off: vi.fn() },
        textures: { exists: (key: string) => textures.has(key) },
        make: {
            graphics: vi.fn(() => ({
                fillStyle: vi.fn(),
                fillCircle: vi.fn(),
                generateTexture: vi.fn((key: string) => textures.add(key)),
                destroy: vi.fn(),
            })),
        },
        add: {
            image: vi.fn((x: number, y: number, key: string) => {
                const image = {
                    x,
                    y,
                    key,
                    destroy: vi.fn(),
                    setScale: vi.fn(() => image),
                    setDepth: vi.fn(() => image),
                };
                images.push(image);
                return image;
            }),
        },
        tweens: {
            add: vi.fn((config: Record<string, unknown>) => {
                const tween = { remove: vi.fn(), config };
                tweens.push(tween);
                return tween;
            }),
        },
        enemies: { getChildren: () => enemies },
    };
    const player = { isCritical: () => crit, x: 0, y: 0 };
    const spell = new Fireball({
        scene,
        player,
        spellType: "Fireball",
        castRange: 250,
        projectile: { key: "fireball-effect", frame: 0, speed: 400 },
    } as unknown as SpellOptions);
    const addEnemy = (x: number, y = 0, extra: Partial<Record<string, unknown>> = {}) => {
        const enemy = {
            x,
            y,
            health: 1000,
            alive: true,
            active: true,
            hit: vi.fn(),
            ...extra,
        } as unknown as Enemy;
        enemies.push(enemy);
        return enemy;
    };
    return { spell, scene, images, tweens, addEnemy };
}

const hitsOf = (enemy: Enemy) =>
    (enemy.hit as ReturnType<typeof vi.fn>).mock.calls.map(([params]) => params);
const fire = { type: "magic", source: { kind: "spell", id: "Fireball" } };

describe("Fireball without Explosive", () => {
    it("hits only its target and draws no burst", () => {
        const { spell, scene, images, addEnemy } = setup();
        const target = addEnemy(0);
        const near = addEnemy(10);
        spell.effect(target);
        expect(hitsOf(target)).toEqual([{ ...fire, power: 100, crit: false }]);
        expect(hitsOf(near)).toEqual([]);
        expect(images).toHaveLength(0);
        expect(scene.make.graphics).not.toHaveBeenCalled();
    });

    it("ignores other augments (Fireball's other legendary alone)", () => {
        active = ["twinFlame", "kindling"];
        const { spell, addEnemy } = setup();
        const target = addEnemy(0);
        const near = addEnemy(10);
        spell.effect(target);
        expect(hitsOf(near)).toEqual([]);
    });
});

describe("Fireball with Explosive", () => {
    beforeEach(() => {
        active = ["explosive"];
    });

    it("deals 60% of the hit to every other living enemy within 70 px", () => {
        const { spell, addEnemy } = setup();
        const target = addEnemy(100, 100);
        const inside = addEnemy(170, 100);
        const diagonal = addEnemy(140, 140);
        const outside = addEnemy(171, 100);
        const dead = addEnemy(110, 100, { alive: false });
        const inactive = addEnemy(110, 100, { active: false });
        spell.effect(target);
        expect(hitsOf(target)).toEqual([{ ...fire, power: 100, crit: false }]);
        for (const enemy of [inside, diagonal])
            expect(hitsOf(enemy)).toEqual([{ ...fire, power: 60, crit: false }]);
        for (const enemy of [outside, dead, inactive]) expect(hitsOf(enemy)).toEqual([]);
    });

    it("shares the hit's crit roll", () => {
        const { spell, addEnemy } = setup(true);
        const target = addEnemy(0);
        const near = addEnemy(20);
        spell.effect(target);
        expect(hitsOf(target)).toEqual([{ ...fire, power: 150, crit: true }]);
        expect(hitsOf(near)).toEqual([{ ...fire, power: 90, crit: true }]);
    });

    it("explodes where the fireball landed, even when the hit moves the target", () => {
        const { spell, images, addEnemy } = setup();
        const target = addEnemy(0, 0);
        (target.hit as ReturnType<typeof vi.fn>).mockImplementation(() => {
            target.x = 500;
        });
        const near = addEnemy(30);
        spell.effect(target);
        expect(hitsOf(near)).toHaveLength(1);
        expect(images[0]).toMatchObject({ x: 0, y: 0, key: EXPLOSIVE_BURST_KEY });
    });

    it("explodes with no other enemy near, drawing the burst once from a shared texture", () => {
        const { spell, scene, images, addEnemy } = setup();
        const target = addEnemy(0);
        spell.effect(target);
        spell.effect(target);
        expect(hitsOf(target)).toHaveLength(2);
        expect(images).toHaveLength(2);
        expect(scene.make.graphics).toHaveBeenCalledTimes(1);
    });

    it("applies on the next impact after it is learned or swapped (read live)", () => {
        active = [];
        const { spell, addEnemy } = setup();
        const target = addEnemy(0);
        const near = addEnemy(10);
        spell.effect(target);
        expect(hitsOf(near)).toHaveLength(0);
        active = ["explosive"];
        spell.effect(target);
        expect(hitsOf(near)).toHaveLength(1);
        active = [];
        spell.effect(target);
        expect(hitsOf(near)).toHaveLength(1);
    });

    it("ignores a target without health", () => {
        const { spell, images, addEnemy } = setup();
        const near = addEnemy(0);
        spell.effect({ x: 0, y: 0 } as never);
        expect(hitsOf(near)).toEqual([]);
        expect(images).toHaveLength(0);
    });
});

// Twin Flame's second fireball lands through the same impact, so with both
// legendaries each fireball explodes, for 60% of its own hit.
describe("Explosive with Twin Flame", () => {
    beforeEach(() => {
        active = ["explosive", "twinFlame"];
    });

    it("still explodes for 60% with both legendaries active", () => {
        const { spell, addEnemy } = setup();
        const target = addEnemy(0);
        const near = addEnemy(10);
        spell.effect(target);
        expect(hitsOf(near)).toEqual([{ ...fire, power: 60, crit: false }]);
    });

    it("explodes every fireball that lands, around its own target, for 60% of that hit", () => {
        const { spell, images, addEnemy } = setup();
        const first = addEnemy(0);
        const second = addEnemy(300);
        const nearFirst = addEnemy(20);
        const nearSecond = addEnemy(320);
        spell.effect(first);
        // A weaker second fireball (e.g. a 60% one): its splash is 60% of it.
        amount = 60;
        spell.effect(second);
        expect(hitsOf(nearFirst)).toEqual([{ ...fire, power: 60, crit: false }]);
        expect(hitsOf(nearSecond)).toEqual([{ ...fire, power: 36, crit: false }]);
        expect(hitsOf(first)).toHaveLength(1);
        expect(hitsOf(second)).toHaveLength(1);
        expect(images).toHaveLength(2);
    });
});

// Twin Flame (#940): a second fireball at the nearest other living enemy in
// cast range, for 60%.
describe("Twin Flame", () => {
    const cast = (spell: Fireball, target: Enemy) =>
        spell.launchProjectile(target as unknown as Parameters<Fireball["launchProjectile"]>[0]);

    it("launches a second fireball at the nearest other enemy in range", () => {
        active = ["twinFlame"];
        const { spell, addEnemy } = setup();
        const target = addEnemy(100);
        addEnemy(200);
        const nearest = addEnemy(50);
        addEnemy(400);
        cast(spell, target);
        expect(projectiles).toHaveLength(1);
        expect(projectiles[0]!.target).toBe(nearest);
    });

    it("lands for 60% of a normal hit, with its own crit roll", () => {
        active = ["twinFlame"];
        const { spell, addEnemy } = setup(true);
        const target = addEnemy(100);
        const other = addEnemy(50);
        cast(spell, target);
        projectiles[0]!.onImpact(other);
        expect(hitsOf(other)).toEqual([{ ...fire, power: 90, crit: true }]);
        expect(hitsOf(target)).toHaveLength(0);
    });

    it("fires nothing when no other living enemy is in cast range", () => {
        active = ["twinFlame"];
        const { spell, addEnemy } = setup();
        const target = addEnemy(100);
        addEnemy(300);
        addEnemy(20, 0, { alive: false });
        cast(spell, target);
        expect(projectiles).toHaveLength(0);
    });

    it("changes nothing when not equipped", () => {
        const { spell, addEnemy } = setup();
        const target = addEnemy(100);
        addEnemy(50);
        cast(spell, target);
        expect(projectiles).toHaveLength(0);
    });

    it("the aimed fireball still lands for the full hit", () => {
        active = ["twinFlame"];
        const { spell, addEnemy } = setup();
        const target = addEnemy(100);
        spell.effect(target);
        expect(hitsOf(target)).toEqual([{ ...fire, power: 100, crit: false }]);
    });

    it("the second fireball also explodes with Explosive: two exploding fireballs", () => {
        active = ["twinFlame", "explosive"];
        const { spell, images, addEnemy } = setup();
        const target = addEnemy(100);
        const other = addEnemy(-100);
        const nearOther = addEnemy(-120);
        cast(spell, target);
        projectiles[0]!.onImpact(other);
        expect(hitsOf(other)).toEqual([{ ...fire, power: 60, crit: false }]);
        expect(hitsOf(nearOther)).toEqual([{ ...fire, power: 36, crit: false }]);
        expect(images).toHaveLength(1);
    });
});

describe("Explosive burst lifecycle", () => {
    beforeEach(() => {
        active = ["explosive"];
    });

    it("releases a burst when its fade completes", () => {
        const { spell, images, tweens, addEnemy } = setup();
        spell.effect(addEnemy(0));
        (tweens[0]!.config.onComplete as () => void)();
        expect(images[0]!.destroy).toHaveBeenCalledTimes(1);
        expect(tweens[0]!.remove).toHaveBeenCalled();
        spell.cleanup();
        expect(images[0]!.destroy).toHaveBeenCalledTimes(1);
    });

    it("releases fading bursts in cleanup(), idempotently, then runs the base cleanup", () => {
        const { spell, images, tweens, addEnemy } = setup();
        spell.effect(addEnemy(0));
        spell.effect(addEnemy(400));
        spell.cleanup();
        spell.cleanup();
        for (const image of images) expect(image.destroy).toHaveBeenCalledTimes(1);
        for (const tween of tweens) expect(tween.remove).toHaveBeenCalled();
        expect((spell as unknown as { baseCleanups: number }).baseCleanups).toBe(2);
    });

    it("is safe to clean up before any burst", () => {
        const { spell } = setup();
        expect(() => spell.cleanup()).not.toThrow();
    });
});
