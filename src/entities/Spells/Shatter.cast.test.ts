import { describe, expect, it, vi } from "vitest";
import Shatter from "./Shatter";
import Projectile from "@entities/Weapons/Projectile";
import { playSfx } from "@services/sfx";
import type Enemy from "@entities/Enemy/Enemy";
import { hittable } from "@entities/Enemy/hittable.testutil";

vi.mock("@entities/Weapons/Projectile", () => ({ default: vi.fn() }));
vi.mock("@services/sfx", () => ({ playSfx: vi.fn() }));

function setup() {
    const spell = Object.create(Shatter.prototype) as Shatter;
    let mana = 100;
    let slow = true;
    Object.assign(spell, {
        player: {
            x: 0,
            y: 0,
            resource: {
                off: vi.fn(),
                adjustValue: vi.fn((amount: number) => {
                    mana += amount;
                }),
            },
        },
        scene: {
            events: { off: vi.fn(), emit: vi.fn() },
            tweens: { addCounter: vi.fn(() => ({ getValue: () => 0 })) },
        },
        button: { cleanup: vi.fn() },
        anims: { play: vi.fn() },
        x: -100,
        y: -100,
        hasAnimation: true,
        slotState: "primary",
        name: "shatter",
        typedCost: 45,
        cooldown: 1,
        type: "magic",
        shatterBonus: 0.5,
        setValue: vi.fn(() => ({ amount: 40, crit: false })),
    });
    const enemy = {
        x: 50,
        y: 50,
        alive: true,
        ...hittable(),
        banes: {
            hasSlow: () => slow,
            stunned: false,
            consumeSlows: vi.fn(() => {
                slow = false;
            }),
        },
    } as unknown as Enemy;
    return { spell, enemy, mana: () => mana };
}

describe("Shatter instant cast and lifecycle", () => {
    it("damages and consumes slow synchronously, pays mana and starts cooldown without a projectile", () => {
        vi.mocked(Projectile).mockClear();
        vi.mocked(playSfx).mockClear();
        const { spell, enemy, mana } = setup();
        spell.castSpell(enemy);
        expect(enemy.health.adjustValue).toHaveBeenCalledWith(-60, "magic", false);
        expect(enemy.banes.consumeSlows).toHaveBeenCalledOnce();
        expect(enemy.banes.hasSlow()).toBe(false);
        expect(spell.player.resource.adjustValue).toHaveBeenCalledWith(-45);
        expect(mana()).toBe(55);
        expect(spell.scene.tweens.addCounter).toHaveBeenCalledWith(
            expect.objectContaining({ duration: 1000 })
        );
        expect(spell.cooldownTimer).toBeDefined();
        expect(Projectile).not.toHaveBeenCalled();
        expect(spell.scene.events.emit).toHaveBeenCalledWith("spell:cast", spell);
        expect(spell.anims.play).toHaveBeenCalledWith("shatter-animation");
        expect(playSfx).toHaveBeenCalledWith("explosion");
        expect([spell.x, spell.y]).toEqual([enemy.x, enemy.y]);
    });

    it("positions the ice effect before starting its animation", () => {
        const { spell, enemy } = setup();
        vi.mocked(spell.anims.play).mockImplementation(() => {
            expect([spell.x, spell.y]).toEqual([enemy.x, enemy.y]);
            return spell;
        });
        spell.castSpell(enemy);
    });

    it("inherited cleanup releases scene/resource/button bindings idempotently", () => {
        const { spell } = setup();
        spell.cleanup();
        spell.cleanup();
        expect(spell.scene.events.off).toHaveBeenCalledWith(
            "spell:disableall",
            spell.killSpell,
            spell
        );
        expect(spell.scene.events.off).toHaveBeenCalledWith(
            "spell:enableall",
            spell.monitorSpell,
            spell
        );
        expect(spell.scene.events.off).toHaveBeenCalledWith("shutdown", spell.cleanup, spell);
        expect(spell.player.resource.off).toHaveBeenCalledWith(
            "change",
            spell.onResourceChangeHandler,
            spell
        );
        expect(spell.button.cleanup).toHaveBeenCalledTimes(2);
    });
});
