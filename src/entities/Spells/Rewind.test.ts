import { describe, expect, it, vi } from "vitest";
import Rewind from "./Rewind";
import { SPELL_DEFS, SPELL_RECIPES, spellCooldown, type SpellOptions } from "@/types/game";
import { canLearn } from "@/lib/classKits";

vi.mock("./Spell", () => ({
    default: class {
        level = 1;
        constructor(config: Record<string, unknown>) {
            Object.assign(this, config);
        }
        cleanup() {}
    },
}));

function setup(currentHealth = 100, recordedHealth = 300) {
    const graphics: { destroy: ReturnType<typeof vi.fn> }[] = [];
    const tweens: { remove: ReturnType<typeof vi.fn>; onComplete: () => void }[] = [];
    const scene = {
        time: { now: 10000 },
        add: {
            graphics: vi.fn(() => {
                const g = {
                    setDepth: vi.fn(() => g),
                    lineStyle: vi.fn(() => g),
                    strokeCircle: vi.fn(() => g),
                    setScale: vi.fn(),
                    destroy: vi.fn(),
                };
                graphics.push(g);
                return g;
            }),
        },
        tweens: {
            add: vi.fn((config: { onComplete: () => void }) => {
                const tween = { remove: vi.fn(), onComplete: config.onComplete };
                tweens.push(tween);
                return tween;
            }),
        },
    };
    const snapshot = { health: recordedHealth, x: 40, y: 50 };
    const player = {
        alive: true,
        x: 10,
        y: 20,
        health: { getValue: () => currentHealth, setValue: vi.fn() },
        history: { sampleAt: vi.fn(() => snapshot) },
        banes: { removeAppliedSince: vi.fn() },
        restorePosition: vi.fn(() => {
            player.x = 40;
            player.y = 50;
        }),
    };
    const spell = new Rewind({ scene, player } as unknown as SpellOptions);
    return { spell, player, scene, snapshot, graphics, tweens };
}

describe("Rewind", () => {
    it("restores health and position and cleanses only inside the window", () => {
        const { spell, player, snapshot, scene } = setup();
        spell.effect();
        expect(player.history.sampleAt).toHaveBeenCalledWith(3000);
        expect(player.health.setValue).toHaveBeenCalledWith(300);
        expect(player.restorePosition).toHaveBeenCalledWith(snapshot);
        expect(player.banes.removeAppliedSince).toHaveBeenCalledWith(7000);
        expect(scene.add.graphics).toHaveBeenNthCalledWith(1, { x: 10, y: 32 });
        expect(scene.add.graphics).toHaveBeenNthCalledWith(2, { x: 40, y: 62 });
    });

    it("never lowers current health", () => {
        const { spell, player } = setup(500, 200);
        spell.effect();
        expect(player.health.setValue).toHaveBeenCalledWith(500);
        expect(player.restorePosition).toHaveBeenCalled();
    });

    it.each([1, 2, 3] as const)("uses the L%s window without scaling resource costs", (level) => {
        const { spell, player } = setup();
        spell.level = level;
        spell.applyLevel();
        spell.effect();
        expect(player.history.sampleAt).toHaveBeenCalledWith([3000, 3990, 5010][level - 1]);
        expect(SPELL_DEFS.Rewind.cost).toEqual({ rage: 30, mana: 80, energy: 40 });
    });

    it("does nothing if no snapshot is available", () => {
        const { spell, player, graphics } = setup();
        player.history.sampleAt.mockReturnValue(undefined!);
        spell.effect();
        expect(player.health.setValue).not.toHaveBeenCalled();
        expect(player.banes.removeAppliedSince).not.toHaveBeenCalled();
        expect(player.restorePosition).not.toHaveBeenCalled();
        expect(graphics).toHaveLength(0);
    });

    it("does not restore a dead player", () => {
        const { spell, player } = setup();
        player.alive = false;
        spell.effect();
        expect(player.history.sampleAt).not.toHaveBeenCalled();
    });

    it("releases live VFX idempotently and drops completed VFX", () => {
        const { spell, graphics, tweens } = setup();
        spell.effect();
        tweens[0].onComplete();
        spell.cleanup();
        spell.cleanup();
        expect(graphics[0].destroy).toHaveBeenCalledOnce();
        expect(graphics[1].destroy).toHaveBeenCalledOnce();
        expect(tweens[1].remove).toHaveBeenCalledOnce();
    });

    it("uses the time school, approved resource policy, and proposed recipe", () => {
        expect(SPELL_DEFS.Rewind.school).toBe("time");
        expect(spellCooldown(SPELL_DEFS.Rewind, "mana")).toBe(30);
        expect(spellCooldown(SPELL_DEFS.Rewind, "rage")).toBe(30);
        expect(spellCooldown(SPELL_DEFS.Rewind, "energy")).toBe(0);
        expect(SPELL_RECIPES.Rewind).toEqual({
            materials: { cloth: 8, ichor: 6, "rune-shard": 2 },
            coins: 80,
            special: "void-pearl",
        });
        expect(canLearn("Mage", null, "Rewind")).toBe(false);
        expect(canLearn("Mage", { class: "wizard", second: "Mage" }, "Rewind")).toBe(true);
        expect(canLearn("Mage", { class: "elementalist", second: "Cleric" }, "Rewind")).toBe(false);
    });
});
