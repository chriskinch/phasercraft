import { describe, it, expect, vi } from "vitest";
import Retaliation from "./Retaliation";

interface RetaliationUnderTest {
    spellType: string;
    duration: number;
    reflect: number;
    timer?: { remove: ReturnType<typeof vi.fn> };
    scene: {
        time: { addEvent: ReturnType<typeof vi.fn> };
        events: { on: ReturnType<typeof vi.fn>; off: ReturnType<typeof vi.fn> };
    };
    player: {
        boons: { addEffect: ReturnType<typeof vi.fn>; contains: ReturnType<typeof vi.fn> };
        hero: { setTint: ReturnType<typeof vi.fn>; clearTint: ReturnType<typeof vi.fn> };
    };
    stored: number;
    novaRings: unknown[];
    effect(): void;
    clearEffect(): void;
    cleanup(): void;
    augmentParams: ReturnType<typeof vi.fn>;
    counter(incoming: { damage: number; attackType?: string; attacker?: unknown }): void;
}

function make(): RetaliationUnderTest {
    const spell = Object.create(Retaliation.prototype) as RetaliationUnderTest;
    spell.spellType = "Retaliation";
    spell.duration = 5;
    spell.reflect = 0.5;
    // No augments by default (inactive / not equipped).
    spell.augmentParams = vi.fn(() => null);
    spell.stored = 0;
    spell.novaRings = [];
    spell.scene = {
        time: { addEvent: vi.fn(() => ({ remove: vi.fn() })) },
        events: { on: vi.fn(), off: vi.fn() },
    };
    spell.player = {
        boons: { addEffect: vi.fn(), contains: vi.fn(() => false) },
        hero: { setTint: vi.fn(), clearTint: vi.fn() },
    };
    return spell;
}

const enemy = (burning = false) => ({
    alive: true,
    hit: vi.fn(),
    banes: { hasDot: vi.fn(() => burning), applyDot: vi.fn() },
});
const BURN = { burnDurationSec: 2, burnTickDamage: 20 };
const withRetort = (spell: RetaliationUnderTest) => {
    spell.augmentParams = vi.fn((id: string) => (id === "burningRetort" ? BURN : null));
};

describe("Retaliation", () => {
    it("adds a boon, tints, listens for damage and schedules expiry", () => {
        const spell = make();
        spell.effect();
        expect(spell.player.boons.addEffect).toHaveBeenCalledWith(spell);
        expect(spell.player.hero.setTint).toHaveBeenCalledWith(0x6699ff);
        expect(spell.scene.events.on).toHaveBeenCalledWith("player:damaged", spell.counter, spell);
        expect(spell.scene.time.addEvent.mock.calls[0]![0].delay).toBe(5001);
    });

    it("re-cast does not double-register the listener", () => {
        const spell = make();
        spell.effect();
        spell.effect();
        expect(spell.scene.events.on).toHaveBeenCalledTimes(1);
    });

    it.each(["melee", "ranged"])(
        "reflects a share of %s damage and reduces the hit",
        (attackType) => {
            const spell = make();
            const e = enemy();
            const incoming = { damage: 41, attackType, attacker: e };
            spell.counter(incoming);
            expect(e.hit).toHaveBeenCalledWith({
                power: 21,
                type: "physical",
                source: { kind: "spell", id: "Retaliation" },
            });
            expect(incoming.damage).toBe(20);
        }
    );

    it("never reflects more than the hit", () => {
        const spell = make();
        spell.reflect = 1.5;
        const e = enemy();
        const incoming = { damage: 10, attackType: "melee", attacker: e };
        spell.counter(incoming);
        expect(e.hit).toHaveBeenCalledWith({
            power: 10,
            type: "physical",
            source: { kind: "spell", id: "Retaliation" },
        });
        expect(incoming.damage).toBe(0);
    });

    it("ignores dead or missing attackers", () => {
        const spell = make();
        const e = enemy();
        const dead = { damage: 40, attackType: "melee", attacker: { ...e, alive: false } };
        const none = { damage: 40, attackType: "melee" };
        spell.counter(dead);
        spell.counter(none);
        expect(e.hit).not.toHaveBeenCalled();
        expect(dead.damage).toBe(40);
        expect(none.damage).toBe(40);
    });

    it("expiry releases the listener and clears the tint", () => {
        const spell = make();
        spell.effect();
        spell.clearEffect();
        expect(spell.scene.events.off).toHaveBeenCalledWith("player:damaged", spell.counter, spell);
        expect(spell.player.hero.clearTint).toHaveBeenCalledTimes(1);
        expect(spell.timer).toBeUndefined();
    });

    it("cleanup removes timer and listener, idempotently", () => {
        const spell = make();
        spell.effect();
        const timer = spell.timer!;
        const proto = Object.getPrototypeOf(Retaliation.prototype) as { cleanup(): void };
        const superCleanup = vi.spyOn(proto, "cleanup").mockImplementation(() => {});
        spell.cleanup();
        spell.cleanup();
        expect(timer.remove).toHaveBeenCalledTimes(1);
        expect(spell.scene.events.off).toHaveBeenCalledTimes(1);
        superCleanup.mockRestore();
    });

    describe("Burning Retort", () => {
        const burnCall = { kind: "burn", source: "player", damage: 20, durationMs: 2000 };

        it("burns the attacker when it is reflected at", () => {
            const spell = make();
            withRetort(spell);
            const e = enemy();
            spell.counter({ damage: 40, attackType: "melee", attacker: e });
            expect(e.hit).toHaveBeenCalledTimes(1);
            expect(e.banes.applyDot).toHaveBeenCalledWith(burnCall);
        });

        it("leaves an already-burning attacker unchanged", () => {
            const spell = make();
            withRetort(spell);
            const e = enemy(true);
            spell.counter({ damage: 40, attackType: "melee", attacker: e });
            expect(e.hit).toHaveBeenCalledTimes(1);
            expect(e.banes.applyDot).not.toHaveBeenCalled();
        });

        it("does nothing when inactive", () => {
            const spell = make();
            const e = enemy();
            spell.counter({ damage: 40, attackType: "melee", attacker: e });
            expect(e.hit).toHaveBeenCalledTimes(1);
            expect(e.banes.applyDot).not.toHaveBeenCalled();
        });

        it("does not burn when nothing is reflected or the attacker dies", () => {
            const spell = make();
            withRetort(spell);
            const e = enemy();
            spell.counter({ damage: 0, attackType: "melee", attacker: e });
            e.hit.mockImplementation(() => {
                e.alive = false;
            });
            spell.counter({ damage: 40, attackType: "melee", attacker: e });
            expect(e.banes.applyDot).not.toHaveBeenCalled();
        });

        it("stacks with Vengeance: burn still applies and reflect is unchanged", () => {
            const spell = make();
            spell.augmentParams = vi.fn((id: string) =>
                id === "burningRetort" ? BURN : id === "vengeance" ? {} : null
            );
            const e = enemy();
            const incoming = { damage: 40, attackType: "melee", attacker: e };
            spell.counter(incoming);
            expect(incoming.damage).toBe(20);
            expect(e.banes.applyDot).toHaveBeenCalledWith(burnCall);
        });
    });

    describe("Vengeance", () => {
        const VENGEANCE = { storePct: 50, novaRadius: 140 };
        const withVengeance = (spell: RetaliationUnderTest, retort = false) => {
            spell.augmentParams = vi.fn((id: string) =>
                id === "vengeance" ? VENGEANCE : id === "burningRetort" && retort ? BURN : null
            );
        };
        const attach = (spell: RetaliationUnderTest, enemies: unknown[]) => {
            const ring = {
                setStrokeStyle: vi.fn().mockReturnThis(),
                setFillStyle: vi.fn().mockReturnThis(),
                setScale: vi.fn().mockReturnThis(),
                destroy: vi.fn(),
            };
            const s = spell as unknown as Record<string, unknown>;
            s.scene = {
                ...spell.scene,
                enemies: { getChildren: () => enemies },
                add: { circle: vi.fn(() => ring) },
                tweens: { add: vi.fn(), killTweensOf: vi.fn() },
            };
            s.player = {
                ...spell.player,
                alive: true,
                x: 0,
                y: 0,
                body: { position: { x: 0, y: 0 } },
            };
            return ring;
        };
        const body = (x: number) => ({
            position: { clone: () => ({ subtract: (o: { x: number }) => ({ x: x - o.x, y: 0 }) }) },
            x,
        });
        const near = (x: number) => ({ ...enemy(), body: body(x) });

        it("stores a share of reflected damage while still reflecting", () => {
            const spell = make();
            withVengeance(spell);
            const e = enemy();
            const incoming = { damage: 40, attackType: "melee", attacker: e };
            spell.counter(incoming);
            spell.counter({ damage: 20, attackType: "ranged", attacker: e });
            expect(e.hit).toHaveBeenCalledTimes(2);
            expect(incoming.damage).toBe(20);
            expect(spell.stored).toBe(15); // (20 + 10) * 50%
        });

        it("does not store when inactive", () => {
            const spell = make();
            spell.counter({ damage: 40, attackType: "melee", attacker: enemy() });
            expect(spell.stored).toBe(0);
        });

        it("releases the stored total to nearby enemies on end, then clears it", () => {
            const spell = make();
            withVengeance(spell);
            spell.counter({ damage: 40, attackType: "melee", attacker: enemy() });
            const inside = near(100);
            const outside = near(300);
            const ring = attach(spell, [inside, outside]);
            spell.clearEffect();
            expect(inside.hit).toHaveBeenCalledWith({
                power: 10,
                type: "physical",
                source: { kind: "spell", id: "Retaliation" },
            });
            expect(outside.hit).not.toHaveBeenCalled();
            expect(spell.stored).toBe(0);
            expect(ring.setScale).toHaveBeenCalled();
            spell.clearEffect();
            expect(inside.hit).toHaveBeenCalledTimes(1);
        });

        it("hits every in-range enemy even when a lethal hit removes one from the group", () => {
            const spell = make();
            withVengeance(spell);
            spell.counter({ damage: 40, attackType: "melee", attacker: enemy() });
            const children: ReturnType<typeof near>[] = [];
            const first = near(50);
            first.hit.mockImplementation(() => {
                children.splice(children.indexOf(first), 1);
            });
            const second = near(80);
            children.push(first, second);
            attach(spell, children);
            // attach() captured the live array via getChildren: keep it live.
            (
                spell.scene as unknown as { enemies: { getChildren: () => unknown[] } }
            ).enemies.getChildren = () => children;
            spell.clearEffect();
            expect(first.hit).toHaveBeenCalledTimes(1);
            expect(second.hit).toHaveBeenCalledTimes(1);
        });

        it("no nova when nothing stored, player dead, or augment removed", () => {
            const spell = make();
            withVengeance(spell);
            const e = near(50);
            attach(spell, [e]);
            spell.clearEffect();
            expect(e.hit).not.toHaveBeenCalled();

            spell.counter({ damage: 40, attackType: "melee", attacker: enemy() });
            (spell.player as unknown as { alive: boolean }).alive = false;
            spell.clearEffect();
            expect(e.hit).not.toHaveBeenCalled();
            expect(spell.stored).toBe(0);

            withVengeance(spell);
            spell.counter({ damage: 40, attackType: "melee", attacker: enemy() });
            spell.augmentParams = vi.fn(() => null);
            (spell.player as unknown as { alive: boolean }).alive = true;
            spell.clearEffect();
            expect(e.hit).not.toHaveBeenCalled();
        });

        it("stacks with Burning Retort", () => {
            const spell = make();
            withVengeance(spell, true);
            const e = enemy();
            spell.counter({ damage: 40, attackType: "melee", attacker: e });
            expect(e.banes.applyDot).toHaveBeenCalled();
            expect(spell.stored).toBe(10);
        });

        it("cleanup drops the store and destroys rings", () => {
            const spell = make();
            withVengeance(spell);
            spell.counter({ damage: 40, attackType: "melee", attacker: enemy() });
            const ring = { destroy: vi.fn() };
            spell.novaRings.push(ring);
            attach(spell, []);
            const proto = Object.getPrototypeOf(Retaliation.prototype) as { cleanup(): void };
            const superCleanup = vi.spyOn(proto, "cleanup").mockImplementation(() => {});
            spell.cleanup();
            expect(spell.stored).toBe(0);
            expect(ring.destroy).toHaveBeenCalled();
            superCleanup.mockRestore();
        });
    });
});
