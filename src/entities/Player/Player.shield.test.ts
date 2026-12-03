import { describe, expect, it, vi } from "vitest";
import { Events } from "phaser";
import Player from "./Player";
import Shield from "@entities/Resources/Shield";

// Shields absorb only up to their value; the rest of the hit reaches health,
// and only a hit the shield takes in full skips the cast interrupt. A real
// Shield (prototype instance, Phaser bars stubbed) so "change" and
// "shield:depleted" fire as in game.

function makeShield(value: number): Shield {
    const bar = () => ({ setVisible: vi.fn() });
    const shield = Object.assign(
        Object.create(Shield.prototype) as Shield,
        new Events.EventEmitter(),
        {
            stats: { value, max: 1000, missing: 1000 - value },
            bars: { current: bar(), background: bar() },
            setVisible: vi.fn(),
            fillBar: vi.fn(),
        }
    );
    shield.on("change", shield.onChangeHandler, shield);
    return shield;
}

function makeHealth(start = 100) {
    let hp = start;
    return {
        getValue: () => hp,
        adjustValue: vi.fn((adj: number) => {
            hp = Math.max(0, hp + adj);
        }),
    };
}

function makePlayer(shieldValue: number) {
    const events = new Events.EventEmitter();
    const emit = vi.spyOn(events, "emit");
    const player = Object.create(Player.prototype) as Player;
    const health = makeHealth();
    const shield = makeShield(shieldValue);
    Object.assign(player, {
        alive: true,
        stats: { defence: 0 },
        health,
        shield,
        scene: { events },
    });
    vi.spyOn(player, "retaliate").mockImplementation(() => {});
    const interrupted = () => emit.mock.calls.some(([name]) => name === "player:hit");
    return { player, health, shield, events, interrupted };
}

describe("Player.takeDamage (shield overflow)", () => {
    it("a hit bigger than the shield: the shield takes its value, health the rest", () => {
        const { player, health, shield } = makePlayer(5);

        player.takeDamage(300, "burn");

        expect(shield.getValue()).toBe(0);
        expect(health.adjustValue).toHaveBeenCalledOnce();
        expect(health.adjustValue).toHaveBeenCalledWith(-295, "burn");
        expect(health.getValue()).toBe(0);
    });

    it("a hit equal to the shield is absorbed in full; health is untouched", () => {
        const { player, health, shield } = makePlayer(20);

        player.takeDamage(20);

        expect(shield.getValue()).toBe(0);
        expect(health.adjustValue).not.toHaveBeenCalled();
    });

    it("a hit smaller than the shield only lowers the shield", () => {
        const { player, health, shield } = makePlayer(50);

        player.takeDamage(20);

        expect(shield.getValue()).toBe(30);
        expect(health.adjustValue).not.toHaveBeenCalled();
    });

    it("with no shield the whole hit goes to health", () => {
        const { player, health } = makePlayer(0);

        player.takeDamage(30, "poison");

        expect(health.adjustValue).toHaveBeenCalledWith(-30, "poison");
    });

    it("still fires shield:depleted when a hit breaks the shield and spills over", () => {
        const { player, health, shield } = makePlayer(5);
        const depleted = vi.fn(() => {
            // Listeners (e.g. ManaShield.end) see the break before the spill lands.
            expect(health.adjustValue).not.toHaveBeenCalled();
        });
        shield.once("shield:depleted", depleted);

        player.takeDamage(40);

        expect(depleted).toHaveBeenCalledOnce();
        expect(health.adjustValue).toHaveBeenCalledWith(-35, undefined);
    });

    it("reports the absorb (shield:absorbed) before the drop that may deplete", () => {
        const { player, shield } = makePlayer(5);
        const order: string[] = [];
        shield.on("shield:absorbed", (amount: number) => order.push(`absorbed:${amount}`));
        shield.once("shield:depleted", () => order.push("depleted"));

        player.takeDamage(40);

        expect(order).toEqual(["absorbed:5", "depleted"]);
    });

    it("does not fire shield:depleted while some shield remains", () => {
        const { player, shield } = makePlayer(50);
        const depleted = vi.fn();
        shield.on("shield:depleted", depleted);

        player.takeDamage(49);

        expect(depleted).not.toHaveBeenCalled();
    });
});

describe("Player.hit cast interrupt with a shield", () => {
    it("a hit the shield fully absorbs does not interrupt", () => {
        const { player, health, interrupted } = makePlayer(20);

        player.hit(20, "melee");

        expect(interrupted()).toBe(false);
        expect(health.adjustValue).not.toHaveBeenCalled();
    });

    it("a hit that spills past the shield interrupts and damages health", () => {
        const { player, health, events } = makePlayer(5);
        const onHit = vi.fn();
        events.on("player:hit", onHit);

        player.hit(300, "melee");

        expect(onHit).toHaveBeenCalledWith(player, "melee");
        expect(health.adjustValue).toHaveBeenCalledWith(-295, undefined);
    });

    it("interrupts before the spill lands, so the cast breaks on that hit", () => {
        const { player, health, events } = makePlayer(5);
        events.on("player:hit", () => expect(health.adjustValue).not.toHaveBeenCalled());

        player.hit(10);

        expect(health.adjustValue).toHaveBeenCalledWith(-5, undefined);
    });

    it("a hit with no shield interrupts", () => {
        const { player, interrupted } = makePlayer(0);

        player.hit(10, "ranged");

        expect(interrupted()).toBe(true);
    });
});

// Player.topUpShield (cast augments, e.g. Stonehide #916): raise the shield up
// to a share of max health; a bigger shield is never lowered.
describe("Player.topUpShield", () => {
    function withMaxHp(shieldValue: number, maxHp = 800) {
        const made = makePlayer(shieldValue);
        Object.assign(made.player.health, { stats: { max: maxHp } });
        return made;
    }

    it("no shield: grants 5% of max HP, and shows the shield bar", () => {
        const { player, shield } = withMaxHp(0);
        player.topUpShield(5);
        expect(shield.getValue()).toBe(40);
        expect(player.hasShield()).toBe(true);
        expect(shield.bars.current.setVisible).toHaveBeenLastCalledWith(true);
    });

    it("a smaller shield is topped up to the cap, not added on top", () => {
        const { player, shield } = withMaxHp(25);
        player.topUpShield(5);
        expect(shield.getValue()).toBe(40);
        // Recasting at the cap changes nothing.
        player.topUpShield(5);
        expect(shield.getValue()).toBe(40);
    });

    it("a bigger shield is kept as is", () => {
        const { player, shield } = withMaxHp(300);
        const change = vi.fn();
        shield.on("change", change);
        player.topUpShield(5);
        expect(shield.getValue()).toBe(300);
        expect(change).not.toHaveBeenCalled();
    });

    it("an amount adds at most that much, still capped", () => {
        const { player, shield } = withMaxHp(10);
        player.topUpShield(10, 15);
        expect(shield.getValue()).toBe(25);
        player.topUpShield(10, 500);
        expect(shield.getValue()).toBe(80);
        player.topUpShield(10, 0);
        expect(shield.getValue()).toBe(80);
    });

    it("the cap rounds down to whole points", () => {
        const { player, shield } = withMaxHp(0, 813);
        player.topUpShield(5);
        expect(shield.getValue()).toBe(40);
    });

    it("the granted shield absorbs hits as usual", () => {
        const { player, shield, health } = withMaxHp(0);
        player.topUpShield(5);
        player.takeDamage(50);
        expect(shield.getValue()).toBe(0);
        expect(health.adjustValue).toHaveBeenCalledExactlyOnceWith(-10, undefined);
    });
});
