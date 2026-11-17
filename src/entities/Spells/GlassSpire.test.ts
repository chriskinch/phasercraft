import { Events, GameObjects } from "phaser";
import { describe, it, expect, vi } from "vitest";
import GlassSpire from "./GlassSpire";
import Turret, { type TurretOptions } from "@entities/Construct/Turret";
import { SPELL_DEFS, SPELL_RECIPES, type SpellOptions } from "@/types/game";
import { scaledSpellValue } from "@/lib/spellValues";
import { canLearn } from "@/lib/classKits";

vi.mock("./Spell", () => ({
    default: class {
        level = 1;
        spellType = "GlassSpire" as const;
        constructor(config: Record<string, unknown>) {
            Object.assign(this, config);
        }
        setValue(value: Parameters<typeof scaledSpellValue>[0]) {
            return {
                amount: scaledSpellValue(
                    value,
                    { magic_power: 100 },
                    this.spellType,
                    this.level as 1 | 2 | 3
                ),
                crit: false,
            };
        }
        cleanup() {}
    },
}));
vi.mock("@entities/Construct/Turret", () => ({
    default: vi.fn(function () {
        const events = new Events.EventEmitter();
        return {
            active: true,
            destroy: vi.fn(() => events.emit(GameObjects.Events.DESTROY)),
            once: events.once.bind(events),
            emit: events.emit.bind(events),
            setOrigin: vi.fn(),
            play: vi.fn(),
            setScale: vi.fn(),
            setAlpha: vi.fn(),
        };
    }),
}));
function setup() {
    vi.mocked(Turret).mockClear();
    const timers: { delay: number; callback: () => void; remove: ReturnType<typeof vi.fn> }[] = [];
    const tweens: {
        config: { alpha: number; onComplete: () => void };
        remove: ReturnType<typeof vi.fn>;
    }[] = [];
    const scene = {
        time: {
            delayedCall: vi.fn((delay: number, callback: () => void) => {
                const timer = { delay, callback, remove: vi.fn() };
                timers.push(timer);
                return timer;
            }),
        },
        tweens: {
            add: vi.fn((config: { alpha: number; onComplete: () => void }) => {
                const tween = { config, remove: vi.fn() };
                tweens.push(tween);
                return tween;
            }),
        },
        constructs: {},
        enemies: {},
        textures: { exists: () => true },
        anims: {
            exists: vi.fn(() => false),
            create: vi.fn(),
            generateFrameNumbers: vi.fn(() => []),
        },
    };
    const player = {};
    const spell = new GlassSpire({ scene, player } as unknown as SpellOptions);
    return { spell, scene, player, timers, tweens };
}

describe("Glass Spire", () => {
    it("places a shared player-owned turret at the committed ground point", () => {
        const { spell, scene, player } = setup();
        spell.effect({ x: 120, y: 80 });
        expect(Turret).toHaveBeenCalledWith(
            expect.objectContaining({
                scene,
                owner: player,
                constructs: scene.constructs,
                enemies: scene.enemies,
                x: 120,
                y: 80,
                range: 250,
                cadence: 1000,
                lifespan: 8,
                muzzle: { x: 0, y: -84 },
            })
        );
        expect(spell.item?.setOrigin).toHaveBeenCalledWith(0.5, 50 / 52);
    });
    it("loops the pixel hover while keeping the construct at the ground point", () => {
        const { spell, scene } = setup();
        spell.effect({ x: 120, y: 80 });
        expect(scene.anims.create).toHaveBeenCalledWith(
            expect.objectContaining({
                key: "glass-spire-hover",
                frameRate: 12.5,
                repeat: -1,
            })
        );
        expect(scene.anims.generateFrameNumbers).toHaveBeenCalledWith("glass-spire-construct", {
            start: 0,
            end: 31,
        });
        expect(spell.item?.play).toHaveBeenCalledWith("glass-spire-hover");
        expect(vi.mocked(Turret).mock.calls[0]![0]).toMatchObject({ x: 120, y: 80 });
        scene.anims.exists.mockReturnValue(true);
        spell.effect({ x: 130, y: 90 });
        expect(scene.anims.create).toHaveBeenCalledOnce();
        expect(spell.item?.play).toHaveBeenCalledWith("glass-spire-hover");
    });
    it("hides the reticle and uses crisp 2× visual scaling", () => {
        const { spell } = setup();
        expect(spell.hideTargetReticle).toBe(true);
        spell.effect({ x: 1, y: 2 });
        expect(spell.item?.setScale).toHaveBeenCalledWith(2);
    });
    it("fades in on placement and fades out during the final 250ms of lifespan", () => {
        const { spell, timers, tweens } = setup();
        spell.effect({ x: 1, y: 2 });
        expect(spell.item?.setAlpha).toHaveBeenCalledWith(0);
        expect(tweens[0]!.config).toMatchObject({ targets: spell.item, alpha: 1, duration: 250 });
        expect(timers[0]!.delay).toBe(7750);
        tweens[0]!.config.onComplete();
        timers[0]!.callback();
        expect(tweens[1]!.config).toMatchObject({ targets: spell.item, alpha: 0, duration: 250 });
        expect(spell.item?.destroy).not.toHaveBeenCalled();
    });
    it("cleans visual timers/tweens on replacement, destroy and repeated cleanup", () => {
        const { spell, timers, tweens } = setup();
        spell.effect({ x: 1, y: 2 });
        spell.effect({ x: 3, y: 4 });
        expect(timers[0]!.remove).toHaveBeenCalledOnce();
        expect(tweens[0]!.remove).toHaveBeenCalledOnce();
        timers[0]!.callback(); // A stale callback cannot fade the replacement.
        expect(tweens).toHaveLength(2);
        spell.item!.emit(GameObjects.Events.DESTROY, spell.item!);
        spell.cleanup();
        spell.cleanup();
        expect(timers[1]!.remove).toHaveBeenCalledOnce();
        expect(tweens[1]!.remove).toHaveBeenCalledOnce();
    });
    it("replaces the previous spire and cleans the remaining one once", () => {
        const { spell } = setup();
        spell.effect({ x: 1, y: 2 });
        const first = spell.item!;
        spell.effect({ x: 3, y: 4 });
        expect(first.destroy).toHaveBeenCalledOnce();
        const second = spell.item!;
        spell.cleanup();
        Object.assign(spell, { scene: undefined });
        spell.cleanup();
        expect(second.destroy).toHaveBeenCalledOnce();
        expect(spell.item).toBeUndefined();
    });
    it("does nothing without a placement or a combat constructs group", () => {
        const { spell, scene } = setup();
        spell.effect();
        Object.assign(scene, { constructs: undefined });
        spell.effect({ x: 1, y: 2 });
        expect(Turret).not.toHaveBeenCalled();
    });
    it.each([
        [1, 8, 50],
        [2, 10, 67.5],
        [3, 12, 90],
    ] as const)(
        "scales L%i lifespan and shard power, keeping cadence and range fixed",
        (level, lifespan, power) => {
            const { spell } = setup();
            spell.level = level;
            spell.applyLevel();
            spell.applyLevel();
            spell.effect({ x: 0, y: 0 });
            const options = vi.mocked(Turret).mock.calls[0]![0];
            expect(options).toMatchObject({ lifespan, cadence: 1000, range: 250 });
            const enemy = { isRooted: () => false, hit: vi.fn() };
            options.onImpact(enemy as unknown as Parameters<TurretOptions["onImpact"]>[0]);
            expect(enemy.hit).toHaveBeenCalledWith({
                power,
                type: "magic",
                crit: false,
                source: { kind: "spell", id: "GlassSpire" },
            });
        }
    );
    it.each([true, false])(
        "checks rooted state on impact (rooted=%s), without consuming it",
        (rooted) => {
            const { spell } = setup();
            spell.effect({ x: 0, y: 0 });
            const enemy = { isRooted: vi.fn(() => rooted), hit: vi.fn() };
            vi.mocked(Turret).mock.calls[0]![0].onImpact(
                enemy as unknown as Parameters<TurretOptions["onImpact"]>[0]
            );
            expect(enemy.hit).toHaveBeenCalledWith(
                expect.objectContaining({ power: rooted ? 60 : 50 })
            );
            expect(enemy.isRooted).toHaveBeenCalledOnce();
        }
    );
    it("preserves critical hits when applying the rooted bonus", () => {
        const { spell } = setup();
        vi.spyOn(spell, "setValue").mockReturnValue({ amount: 75, crit: true });
        const enemy = { isRooted: () => true, hit: vi.fn() };
        spell.hitShard(enemy as unknown as Parameters<TurretOptions["onImpact"]>[0]);
        expect(enemy.hit).toHaveBeenCalledWith(expect.objectContaining({ power: 90, crit: true }));
    });
    it("uses the issue's fixed budget, school, recipe and scaling", () => {
        expect(SPELL_DEFS.GlassSpire).toMatchObject({
            school: "obsidian",
            targetKind: "ground",
            cooldown: 15,
            energyCooldown: 0,
            cost: { rage: 0, mana: 100, energy: 50 },
        });
        expect(SPELL_RECIPES.GlassSpire).toEqual({
            materials: { scrap: 10, bone: 6, "dino-scale": 3 },
            coins: 80,
            special: "troll-heart",
        });
        expect(canLearn("Mage", null, "GlassSpire")).toBe(false);
        expect(canLearn("Ranger", null, "GlassSpire")).toBe(false);
        expect(canLearn("Mage", { class: "wizard", second: "Mage" }, "GlassSpire")).toBe(true);
        expect(canLearn("Mage", { class: "conjurer", second: "Ranger" }, "GlassSpire")).toBe(true);
        expect(canLearn("Ranger", { class: "hunter", second: "Ranger" }, "GlassSpire")).toBe(true);
        expect(canLearn("Mage", { class: "warlock", second: "Occultist" }, "GlassSpire")).toBe(
            false
        );
    });
});
