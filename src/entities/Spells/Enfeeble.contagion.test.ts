import { Events } from "phaser";
import { afterEach, describe, expect, it, vi } from "vitest";
import Enfeeble from "./Enfeeble";
import Banes from "@entities/UI/Banes";
import Enemy from "@entities/Enemy/Enemy";
import { ENEMY_KILLED, snapshotBane, type DeathContext } from "@entities/Enemy/death";
import { attachEffects, fakeClock } from "@entities/Effects/testEffects";
import type { SpellOptions, PassiveType, SpellType } from "@/types/game";
import { ABILITY_SLOTS } from "@/types/game";
import { AUGMENT_PARAMS, augmentParams } from "@/lib/augments";
import { playerAugments } from "@helpers/playerAugments";
import store from "@store";
import { loadGame } from "@store/gameReducer";

// Contagion (#961): an Enfeebled enemy's death passes Enfeeble to the 2 nearest
// non-Enfeebled enemies. Spell base (a Phaser Sprite) replaced at the entity
// seam; augments resolve from the real store, so loadout gating is real.
vi.mock("./Spell", () => ({
    default: class {
        constructor(config: Record<string, unknown>) {
            Object.assign(this, config);
        }
        cleanup(): void {}
        augmentParams(id: Parameters<typeof augmentParams>[1]) {
            return augmentParams(playerAugments(), id);
        }
    },
}));

const equip = (passives: PassiveType[], loadout: SpellType[]) =>
    store.dispatch(
        loadGame({
            level: { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 },
            character: "Occultist",
            currentArea: "forest",
            learnedSpells: Object.fromEntries(loadout.map((id) => [id, 1])),
            abilityLoadout: [...loadout, ...Array<null>(ABILITY_SLOTS - loadout.length).fill(null)],
            learnedPassives: passives,
            passiveLoadout: [
                ...passives,
                ...Array<null>(ABILITY_SLOTS - passives.length).fill(null),
            ],
        })
    );

function fixture() {
    const pack: Enemy[] = [];
    const { clock, timers } = fakeClock();
    const scene = {
        events: new Events.EventEmitter(),
        time: clock,
        enemies: { getChildren: () => pack },
    };
    let id = 0;
    const spawn = (x: number, y = 0) => {
        const enemy = Object.create(Enemy.prototype) as Enemy;
        let hp = 100;
        Object.assign(enemy, {
            uuid: `e${id++}`,
            x,
            y,
            alive: true,
            active: true,
            base_stats: { damage: 100, speed: 50 },
            stats: { damage: 100, speed: 50 },
            monster: { setTint: vi.fn(), clearTint: vi.fn() },
            health: { getValue: () => hp, setDead: () => (hp = 0) },
        });
        enemy.banes = new Banes(scene as never, enemy);
        attachEffects(enemy, clock);
        pack.push(enemy);
        return enemy;
    };
    // As Enemy.death(): ENEMY_KILLED goes out while the corpse is still alive
    // and in the group; only afterwards is it flagged dead and removed.
    const kill = (enemy: Enemy) => {
        (enemy.health as unknown as { setDead(): void }).setDead();
        const context = {
            id: enemy.uuid,
            x: enemy.x,
            y: enemy.y,
            boss: false,
            banes: enemy.effects.list({ polarity: "debuff" }).map(snapshotBane),
        } as unknown as DeathContext;
        scene.events.emit(ENEMY_KILLED, context);
        enemy.alive = false;
        enemy.active = false;
        pack.splice(pack.indexOf(enemy), 1);
    };
    const spell = new Enfeeble({ scene } as unknown as SpellOptions);
    const enfeebled = () => pack.filter((e) => e.effects.has("enfeeble")).map((e) => e.uuid);
    return { scene, timers, spawn, kill, spell, enfeebled };
}

describe("Contagion (legendary)", () => {
    afterEach(() => equip([], []));

    it("on death, Enfeebles the 2 nearest enemies at full duration", () => {
        equip(["Contagion"], ["Enfeeble"]);
        const { spawn, kill, spell, enfeebled, timers } = fixture();
        const source = spawn(0);
        const far = spawn(150);
        const near = spawn(40);
        const mid = spawn(-80);
        spell.effect(source);
        const start = timers.length;
        kill(source);
        expect(enfeebled()).toEqual([near.uuid, mid.uuid]);
        expect(far.effects.has("enfeeble")).toBe(false);
        // Each jump: the bane's expiry at full duration + the spell's tint clear.
        expect(
            timers
                .slice(start)
                .map((t) => t.delay)
                .sort()
        ).toEqual([0, 0, 1, 1].map((extra) => spell.duration * 1000 + extra).sort());
        expect(near.stats.damage).toBeCloseTo(10);
        expect(near.monster.setTint).toHaveBeenCalled();
    });

    it("skips already-Enfeebled enemies, so it spreads instead of multiplying", () => {
        equip(["Contagion"], ["Enfeeble"]);
        const { spawn, kill, spell, enfeebled } = fixture();
        const source = spawn(0);
        const taken = spawn(10);
        const next = spawn(20);
        const last = spawn(30);
        spell.effect(source);
        spell.effect(taken);
        const apply = vi.spyOn(taken.effects, "apply");
        kill(source);
        expect(enfeebled()).toEqual([taken.uuid, next.uuid, last.uuid]);
        // The existing one is not refreshed or replaced.
        expect(apply).not.toHaveBeenCalled();
    });

    it("chains on further deaths, with no jump limit", () => {
        equip(["Contagion"], ["Enfeeble"]);
        const { spawn, kill, spell, enfeebled } = fixture();
        const line = [0, 30, 60, 90, 120, 150, 180].map((x) => spawn(x));
        spell.effect(line[0]!);
        kill(line[0]!); // -> 30, 60
        expect(enfeebled()).toEqual([line[1]!.uuid, line[2]!.uuid]);
        kill(line[1]!); // 60 already has it -> 90 (and 120 within range)
        expect(enfeebled()).toEqual([line[2]!.uuid, line[3]!.uuid, line[4]!.uuid]);
        kill(line[2]!);
        kill(line[3]!);
        kill(line[4]!);
        expect(enfeebled()).toEqual([line[5]!.uuid, line[6]!.uuid]);
    });

    it("never jumps onto a dying (zero health) enemy or beyond its range", () => {
        equip(["Contagion"], ["Enfeeble"]);
        const { spawn, kill, spell, enfeebled } = fixture();
        const source = spawn(0);
        const dying = spawn(5);
        (dying.health as unknown as { setDead(): void }).setDead();
        const out = spawn(AUGMENT_PARAMS.contagion.rangePx + 1);
        const edge = spawn(-AUGMENT_PARAMS.contagion.rangePx);
        spell.effect(source);
        kill(source);
        expect(enfeebled()).toEqual([edge.uuid]);
        expect(out.effects.has("enfeeble")).toBe(false);
    });

    it("an un-Enfeebled death spreads nothing", () => {
        equip(["Contagion"], ["Enfeeble"]);
        const { spawn, kill, enfeebled } = fixture();
        const source = spawn(0);
        spawn(10);
        kill(source);
        expect(enfeebled()).toEqual([]);
    });

    it("no change when inactive: without the passive, or Enfeeble not equipped (read live)", () => {
        equip(["Contagion"], ["Enfeeble"]);
        const a = fixture();
        const source = a.spawn(0);
        a.spawn(10);
        a.spell.effect(source);
        equip([], ["Enfeeble"]);
        a.kill(source);
        expect(a.enfeebled()).toEqual([]);

        equip(["Contagion"], ["Frostbolt"]);
        const b = fixture();
        const other = b.spawn(0);
        b.spawn(10);
        b.spell.effect(other);
        b.kill(other);
        expect(b.enfeebled()).toEqual([]);
    });

    it("stacks with Withering: the jumped Enfeeble carries the damage taken bonus", () => {
        equip(["Contagion", "Withering"], ["Enfeeble"]);
        const { spawn, kill, spell } = fixture();
        const source = spawn(0);
        const near = spawn(10);
        spell.effect(source);
        kill(source);
        expect(near.effects.damageTakenMultiplier()).toBeCloseTo(
            1 + AUGMENT_PARAMS.withering.damageTakenPct / 100
        );
    });

    it("cleanup releases the death listener (idempotent)", () => {
        equip(["Contagion"], ["Enfeeble"]);
        const { scene, spawn, kill, spell, enfeebled } = fixture();
        const source = spawn(0);
        spawn(10);
        spell.effect(source);
        spell.cleanup();
        spell.cleanup();
        expect(scene.events.listenerCount(ENEMY_KILLED)).toBe(0);
        kill(source);
        expect(enfeebled()).toEqual([]);
    });
});
