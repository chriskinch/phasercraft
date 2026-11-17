import { Events } from "phaser";
import { describe, expect, it, vi } from "vitest";
import Health from "./Health";
import Shield from "./Shield";
import Boons from "@entities/UI/Boons";
import type { StatusEffect } from "@entities/UI/StatusEffects";
import type Player from "@entities/Player/Player";
import Heal from "@entities/Spells/Heal";
import Consecration from "@entities/Spells/Consecration";
import SanguinePact from "@entities/Spells/SanguinePact";
import GraniteSigil from "@entities/Spells/GraniteSigil";
import ManaShield from "@entities/Spells/ManaShield";
import RimeAegis from "@entities/Spells/RimeAegis";
import { PLAYER_DAMAGE_DEALT } from "@entities/Enemy/events";
import { SPELL_VALUES } from "@/lib/spellValues";

vi.mock("@entities/UI/CombatText", () => ({ default: vi.fn() }));

function setup() {
    const timers: { remove: ReturnType<typeof vi.fn>; fire(): void }[] = [];
    const scene = {
        events: new Events.EventEmitter(),
        time: {
            addEvent: vi.fn(
                (config: {
                    callback: (...args: unknown[]) => void;
                    callbackScope?: unknown;
                    args?: unknown[];
                }) => {
                    const timer = {
                        remove: vi.fn(),
                        fire: () => config.callback.apply(config.callbackScope, config.args ?? []),
                    };
                    timers.push(timer);
                    return timer;
                }
            ),
        },
        add: {
            graphics: () => ({
                setDepth: vi.fn().mockReturnThis(),
                lineStyle: vi.fn(),
                strokeCircle: vi.fn(),
                lineBetween: vi.fn(),
                destroy: vi.fn(),
            }),
        },
    };
    const children = new Set<StatusEffect>();
    const boons = Object.assign(Object.create(Boons.prototype) as Boons, {
        scene,
        timers: {},
        add: (effect: StatusEffect) => children.add(effect),
        remove: (effect: StatusEffect) => children.delete(effect),
        contains: (effect: StatusEffect) => children.has(effect),
        getChildren: () => [...children],
    });
    const player = Object.assign(Object.create(null) as Player, {
        name: "player",
        boons,
        add: vi.fn(),
        x: 0,
        y: 0,
        centre: () => ({ x: 0, y: 0 }),
        hero: { setTint: vi.fn(), clearTint: vi.fn() },
        banes: { applyOwnedSlow: vi.fn(), removeOwnedSlow: vi.fn() },
    });
    const healthEvents = new Events.EventEmitter();
    const health = Object.assign(Object.create(Health.prototype) as Health, {
        scene,
        container: player,
        stats: { max: 1000, value: 500, regen_rate: 1, regen_value: 10 },
        absorb: null,
        fillBar: vi.fn(),
        emit: healthEvents.emit.bind(healthEvents),
    });
    const shieldEvents = new Events.EventEmitter();
    const shield = Object.assign(Object.create(Shield.prototype) as Shield, {
        scene,
        container: player,
        stats: { max: 1000, value: 0 },
        fillBar: vi.fn(),
        toggleVisible: vi.fn(),
        emit: shieldEvents.emit.bind(shieldEvents),
        on: shieldEvents.on.bind(shieldEvents),
        once: shieldEvents.once.bind(shieldEvents),
        off: shieldEvents.off.bind(shieldEvents),
    });
    shieldEvents.on("change", shield.onChangeHandler, shield);
    Object.assign(player, { health, shield });
    const pact = Object.assign(Object.create(SanguinePact.prototype) as SanguinePact, {
        name: "sanguinepact",
        duration: 10,
        value: {},
        scene,
        player,
        healingReceivedMultiplier: SPELL_VALUES.SanguinePact.healingReceivedMultiplier,
    });
    const sigil = Object.assign(Object.create(GraniteSigil.prototype) as GraniteSigil, {
        name: "granitesigil",
        spellType: "GraniteSigil",
        level: 1,
        value: {},
        scene,
        player,
        shieldGainMultiplier: SPELL_VALUES.GraniteSigil.shieldGainMultiplier,
    });
    return { scene, timers, children, boons, player, health, shield, pact, sigil };
}

describe("incoming healing modifiers (#699)", () => {
    it.each(["direct", "hot", "lifesteal", "regen"])("boosts %s healing through Health", (kind) => {
        const { pact, player, health, scene } = setup();
        pact.effect();
        expect(health.getValue()).toBe(400); // 20% health payment is never boosted.
        if (kind === "direct") {
            const spell = Object.assign(Object.create(Heal.prototype) as Heal, {
                setValue: () => ({ amount: 50, crit: false }),
                type: "heal",
            });
            spell.effect(player);
        } else if (kind === "hot") {
            const spell = Object.assign(Object.create(Consecration.prototype) as Consecration, {
                player,
                setValue: () => ({ amount: 50, crit: false }),
            });
            spell.playerEffect();
        } else if (kind === "lifesteal") {
            scene.events.emit(PLAYER_DAMAGE_DEALT, { amount: 250, source: { kind: "dot" } });
        } else health.regenerate();
        expect(health.getValue()).toBe(kind === "regen" ? 415 : 475);
    });

    it("returns to normal on actual boon expiry and does not change damage or health costs", () => {
        const { pact, health, timers, boons } = setup();
        pact.effect();
        health.adjustValue(-100);
        expect(health.getValue()).toBe(300);
        timers[0]!.fire(); // StatusEffects' real removeEffect.
        expect(boons.healingReceivedMultiplier).toBe(1);
        health.adjustValue(50);
        expect(health.getValue()).toBe(350);
    });

    it("preserves caps, fractional rounding and ordinary healing without a modifier", () => {
        const { health, pact } = setup();
        health.adjustValue(10);
        expect(health.getValue()).toBe(510);
        pact.effect();
        health.adjustValue(0.5);
        expect(health.getValue()).toBe(409);
        health.adjustValue(1000);
        expect(health.getValue()).toBe(1000);
    });
});

describe("shield gain modifiers (#699)", () => {
    it("boosts both shield sources and removes only the ward's boosted portion", () => {
        const { sigil, player, shield, scene, timers } = setup();
        sigil.effect();
        const mana = Object.assign(Object.create(ManaShield.prototype) as ManaShield, {
            setVisible: vi.fn(),
            setValue: () => ({ amount: 50, crit: false }),
        });
        mana.effect(player);
        expect(shield.getValue()).toBe(60);
        const ward = Object.create(RimeAegis.prototype) as RimeAegis;
        Object.assign(ward, {
            player,
            scene,
            wardDuration: 10,
            setValue: () => ({ amount: 50, crit: false }),
            showOutline: vi.fn(),
            setCooldown: vi.fn(),
            monitorSpell: vi.fn(),
        });
        ward.effect();
        expect(shield.getValue()).toBe(120);
        timers[timers.length - 1]!.fire();
        expect(shield.getValue()).toBe(60); // Negative removal must not be multiplied.
        sigil.endSigil();
        shield.adjustValue(50);
        expect(shield.getValue()).toBe(110);
    });

    it("preserves existing shields, spending, caps and grants after boon expiry", () => {
        const { sigil, shield, timers, boons } = setup();
        shield.adjustValue(50);
        expect(shield.getValue()).toBe(50);
        sigil.effect();
        expect(shield.getValue()).toBe(50);
        shield.adjustValue(100);
        expect(shield.getValue()).toBe(170);
        shield.adjustValue(-20);
        expect(shield.getValue()).toBe(150);
        timers[0]!.fire(); // Boon expiry, independent of Granite's source timer.
        expect(boons.shieldGainMultiplier).toBe(1);
        shield.adjustValue(100);
        expect(shield.getValue()).toBe(250);
        shield.adjustValue(1000);
        expect(shield.getValue()).toBe(1000);
    });
});

describe("sustain ownership", () => {
    it("reads only active entries, refreshes without stacking, and resets on cleanup", () => {
        const { boons, children, pact, sigil, timers } = setup();
        boons.addEffect(pact);
        boons.addEffect(sigil);
        boons.addEffect(pact);
        expect(timers[0]!.remove).toHaveBeenCalledOnce();
        expect(boons.healingReceivedMultiplier).toBe(1.5);
        expect(boons.shieldGainMultiplier).toBe(1.2);
        children.delete(pact); // Group removal/destroy must not leave cached sustain.
        expect(boons.healingReceivedMultiplier).toBe(1);
        boons.cleanup();
        boons.cleanup();
        expect(boons.shieldGainMultiplier).toBe(1);
        expect(boons.timers).toEqual({});
    });

    it.each(["enemy", "minion"])("never boosts a %s resource even if it has boons", (name) => {
        const { player, boons, pact, sigil, health, shield } = setup();
        boons.addEffect(pact);
        boons.addEffect(sigil);
        player.name = name;
        health.adjustValue(100);
        shield.adjustValue(100);
        expect(health.getValue()).toBe(600);
        expect(shield.getValue()).toBe(100);
    });
});
