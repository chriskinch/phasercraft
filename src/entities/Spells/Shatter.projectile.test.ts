import { describe, expect, it, vi } from "vitest";
import Shatter from "./Shatter";
import Projectile from "@entities/Weapons/Projectile";
import type Enemy from "@entities/Enemy/Enemy";

vi.mock("@entities/Weapons/Projectile", () => ({ default: vi.fn() }));
vi.mock("@services/sfx", () => ({ playSfx: vi.fn() }));

function setup() {
    const spell = Object.create(Shatter.prototype) as Shatter;
    Object.assign(spell, {
        player: { x: 0, y: 0, resource: { off: vi.fn() } },
        scene: { events: { off: vi.fn() } },
        button: { cleanup: vi.fn() },
        hasAnimation: false,
        slotState: "primary",
        projectile: { key: "frostbolt-effect", frame: 0, speed: 400 },
        type: "magic",
        shatterBonus: 0.5,
        setValue: vi.fn(() => ({ amount: 40, crit: false })),
    });
    let slow = true;
    const enemy = {
        x: 50,
        y: 50,
        alive: true,
        health: { adjustValue: vi.fn() },
        banes: { hasSlow: () => slow, stunned: false, consumeSlows: vi.fn() },
    } as unknown as Enemy;
    return {
        spell,
        enemy,
        expire: () => {
            slow = false;
        },
    };
}

describe("Shatter inherited projectile and lifecycle", () => {
    it("launches existing ice art and reads control only at real Spell impact", () => {
        vi.mocked(Projectile).mockClear();
        const { spell, enemy, expire } = setup();
        spell.launchProjectile(enemy);
        expect(enemy.health.adjustValue).not.toHaveBeenCalled();
        const launch = vi.mocked(Projectile).mock.calls[0][0];
        expect(launch).toMatchObject({ key: "frostbolt-effect", speed: 400, target: enemy });
        expire();
        launch.onImpact(enemy);
        expect(enemy.health.adjustValue).toHaveBeenCalledWith(-40, "magic", false);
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
