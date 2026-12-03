import { beforeEach, describe, expect, it, vi } from "vitest";
import { Events, Scenes } from "phaser";
import SummonBeast from "./SummonBeast";
import Effects from "@entities/Effects/Effects";
import { fakeClock } from "@entities/Effects/testEffects";
import store from "@store";
import { setAbilityState } from "@store/runtimeReducer";
import { AUGMENT_PARAMS } from "@/lib/augments";
import { resolvePassives } from "@/lib/passives";
import { primalBondHeal, spellPreview } from "@/lib/spellValues";
import { spellDefDefaults } from "@/types/game";
import type { SpellType } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";
import type { AugmentId } from "@/types/augments";
import type { MinionSummon } from "@entities/Minion/Allies";
import type Enemy from "@entities/Enemy/Enemy";
import type Minion from "@entities/Minion/Minion";

// Primal Bond (#958, docs/specs/passives.md → Legendary): Command heals each
// beast 30% of its max health and makes it taunt its target and the enemies
// near it. Phaser is mocked at the entity seam: the allied group hands out
// fake minions, the scene's enemies are points with real Effects (boss ones
// with the 0.5 CC multiplier), and the augments are the test's, read through
// the real Spell hook.

let active: AugmentId[] = [];
vi.mock("@helpers/playerAugments", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@helpers/playerAugments")>()),
    playerAugments: () => active,
}));

type FakeMinion = Minion & Events.EventEmitter & { hp: number };
type FakeEnemy = Enemy & { effects: Effects };

const BOND = AUGMENT_PARAMS.primalBond;

function make() {
    const events = new Events.EventEmitter();
    const { clock, timers } = fakeClock();
    const enemies: FakeEnemy[] = [];
    const scene = {
        events,
        time: { delayedCall: vi.fn(() => ({ remove: vi.fn() })) },
        tweens: { addCounter: vi.fn(() => ({ getValue: () => 0, stop: vi.fn() })) },
        allies: { summon: vi.fn() },
        enemies: { getChildren: () => enemies },
    };
    const minions: FakeMinion[] = [];
    scene.allies.summon.mockImplementation((definition: MinionSummon, at: { x: number }) => {
        const minion = new Events.EventEmitter() as FakeMinion;
        const max = definition.stats.health_max;
        Object.assign(minion, {
            scene,
            x: at.x,
            y: 0,
            alive: true,
            hp: max,
            stats: { ...definition.stats },
            monster: { setTint: vi.fn() },
            health: {
                stats: { max },
                getValue: () => minion.hp,
                adjustValue: vi.fn((amount: number) => {
                    minion.hp = Math.min(max, minion.hp + amount);
                    return 0;
                }),
            },
            focus: vi.fn(),
            dismiss: vi.fn(() => Object.assign(minion, { alive: false })),
        });
        minions.push(minion);
        return minion;
    });
    const enemyAt = (x: number, y: number, ccMult = 1) => {
        const enemy = { x, y, alive: true, monster: {} } as FakeEnemy;
        enemy.effects = new Effects(clock as never, () => {}, { ccDurationMult: () => ccMult });
        enemies.push(enemy);
        return enemy;
    };
    const resource = { name: "mana", adjustValue: vi.fn(), off: vi.fn(), getValue: () => 100 };
    const spell = Object.create(SummonBeast.prototype) as SummonBeast;
    Object.assign(spell, {
        ...spellDefDefaults("SummonBeast"),
        scene,
        player: {
            x: 0,
            y: 0,
            stats: { attack_power: 100, health_max: 200, attack_speed: 2, speed: 160 },
            resource,
        },
        slotState: "primary",
        pets: [],
        level: 1,
        typedCost: 75,
        hasAnimation: false,
        enabled: true,
        button: {
            setEnabled: vi.fn(),
            setEvents: vi.fn(),
            out: vi.fn(),
            swapIcon: vi.fn(),
            hideCooldown: vi.fn(),
            showCooldown: vi.fn(),
            setCooldownText: vi.fn(),
            cleanup: vi.fn(),
        },
    });
    spell.applyLevel();
    // Summon, then Command (each recovers on its own cooldown; skipped here).
    const summon = () => spell.castSpell();
    const command = (target: Enemy) => {
        spell.cooldownTimer = undefined;
        spell.castSpell(target);
    };
    const tauntedBy = (enemy: FakeEnemy) =>
        enemy.effects.list({ id: "taunt" }).map((effect) => effect.source);
    return { spell, scene, minions, enemyAt, timers, summon, command, tauntedBy };
}

beforeEach(() => {
    active = [];
    store.dispatch(setAbilityState({ spell: "SummonBeast", state: "primary" }));
});

describe("Primal Bond", () => {
    it("Command heals the beast 30% of its max health (never past it)", () => {
        active = ["primalBond"];
        const { minions, enemyAt, summon, command } = make();
        summon();
        const [beast] = minions as [FakeMinion];
        // Lone beast: 2 × the player's 200 max health.
        beast.hp = 100;
        command(enemyAt(300, 0));
        expect(beast.health.adjustValue).toHaveBeenCalledWith(400 * 0.3, "heal", false);
        expect(beast.hp).toBe(100 + primalBondHeal(400, BOND));
        beast.hp = 350;
        command(enemyAt(300, 0));
        expect(beast.health.adjustValue).toHaveBeenLastCalledWith(50, "heal", false);
        expect(beast.hp).toBe(400);
        // At full health: no heal (no "+0" text).
        command(enemyAt(300, 0));
        expect(beast.health.adjustValue).toHaveBeenCalledTimes(2);
    });

    it("taunts the Command target and every live enemy within the radius of the beast", () => {
        active = ["primalBond"];
        const { minions, enemyAt, timers, summon, command, tauntedBy } = make();
        summon();
        const [beast] = minions as [FakeMinion];
        const target = enemyAt(600, 0);
        const near = enemyAt(0, BOND.tauntRadiusPx);
        const far = enemyAt(0, BOND.tauntRadiusPx + 1);
        const dead = enemyAt(10, 0);
        dead.alive = false;
        command(target);
        expect(tauntedBy(target)).toEqual([beast]);
        expect(tauntedBy(near)).toEqual([beast]);
        expect(tauntedBy(far)).toEqual([]);
        expect(tauntedBy(dead)).toEqual([]);
        expect(timers.map((timer) => timer.delay)).toEqual([4000, 4000]);
        expect(BOND.tauntSec).toBe(4);
    });

    it("boss resistance applies: a boss is taunted for half as long", () => {
        active = ["primalBond"];
        const { enemyAt, timers, summon, command } = make();
        summon();
        const boss = enemyAt(50, 0, 0.5);
        command(boss);
        expect(timers.map((timer) => timer.delay)).toEqual([BOND.tauntSec * 1000 * 0.5]);
        expect(boss.effects.timed({ id: "taunt" })[0]!.durationMs).toBe(2000);
    });

    it("does nothing extra when inactive: Command only redirects and buffs", () => {
        const { minions, enemyAt, summon, command, tauntedBy } = make();
        summon();
        const [beast] = minions as [FakeMinion];
        beast.hp = 100;
        const target = enemyAt(50, 0);
        command(target);
        expect(beast.focus).toHaveBeenCalledWith(target);
        expect(beast.health.adjustValue).not.toHaveBeenCalled();
        expect(tauntedBy(target)).toEqual([]);
    });

    it("reads the augment live: unequipping it stops the next Command's heal and taunt", () => {
        active = ["primalBond"];
        const { minions, enemyAt, summon, command, tauntedBy } = make();
        summon();
        const [beast] = minions as [FakeMinion];
        beast.hp = 100;
        active = [];
        const target = enemyAt(50, 0);
        command(target);
        expect(beast.health.adjustValue).not.toHaveBeenCalled();
        expect(tauntedBy(target)).toEqual([]);
    });

    it("stacks with Pack Leader: every beast heals 30% of its own max health and taunts", () => {
        active = ["packLeader", "primalBond"];
        const { minions, enemyAt, summon, command, tauntedBy } = make();
        summon();
        expect(minions).toHaveLength(2);
        for (const beast of minions) beast.hp = 0;
        const target = enemyAt(300, 0);
        command(target);
        for (const beast of minions) {
            // 60% of a lone beast's 400 max health.
            expect(beast.health.stats.max).toBeCloseTo(240);
            expect(beast.hp).toBeCloseTo(240 * 0.3);
        }
        expect(tauntedBy(target)).toEqual(minions);
    });

    it("clears a beast's taunts when it dies, keeping its packmate's", () => {
        active = ["packLeader", "primalBond"];
        const { minions, enemyAt, summon, command, tauntedBy } = make();
        summon();
        const [first, second] = minions as [FakeMinion, FakeMinion];
        const target = enemyAt(300, 0);
        command(target);
        first.alive = false;
        first.emit("minion:dead");
        expect(tauntedBy(target)).toEqual([second]);
        second.alive = false;
        second.emit("destroy");
        expect(tauntedBy(target)).toEqual([]);
    });

    it("clears every taunt on a recast, cleanup and scene shutdown", () => {
        active = ["primalBond"];
        const recast = make();
        recast.summon();
        const target = recast.enemyAt(50, 0);
        recast.command(target);
        recast.spell.effect();
        expect(recast.tauntedBy(target)).toEqual([]);

        const cleaned = make();
        cleaned.summon();
        const other = cleaned.enemyAt(50, 0);
        cleaned.command(other);
        cleaned.spell.cleanup();
        cleaned.spell.cleanup();
        expect(cleaned.tauntedBy(other)).toEqual([]);

        const shutdown = make();
        shutdown.summon();
        const third = shutdown.enemyAt(50, 0);
        shutdown.command(third);
        shutdown.scene.events.emit(Scenes.Events.SHUTDOWN);
        expect(shutdown.tauntedBy(third)).toEqual([]);
    });
});

describe("Primal Bond gating", () => {
    const slots = <T>(...ids: (T | null)[]): (T | null)[] => [
        ...ids,
        ...Array<null>(5 - ids.length).fill(null),
    ];
    const ranger = (abilities: SpellType[]) =>
        resolvePassives({
            character: "Ranger" as PlayerName,
            ascension: null,
            abilityLoadout: slots(...abilities),
            passiveLoadout: slots("PrimalBond"),
            learnedPassives: ["PrimalBond"],
        });

    it("is active with Summon Beast equipped, inactive (no augment, no Def) without it", () => {
        expect(ranger(["SummonBeast"]).augments).toEqual(["primalBond"]);
        expect(ranger(["SummonBeast"]).stats).toEqual({ defence: 6 });
        const off = ranger(["SnareTrap"]);
        expect(off.inactive).toEqual(["PrimalBond"]);
        expect(off.augments).toEqual([]);
        expect(off.stats).toEqual({});
    });
});

describe("Primal Bond on the card", () => {
    const stats = { attack_power: 100, health_max: 200 } as never;
    const card = (augments: AugmentId[]) =>
        spellPreview("SummonBeast", 1, stats, stats, "mana", undefined, {}, augments);
    const row = (augments: AugmentId[], label: string) =>
        card(augments).rows.find((r) => r.label === label)?.value;

    it("shows the Command heal and taunt as combat applies them", () => {
        expect(row(["primalBond"], "Command heal")).toBe(primalBondHeal(100, BOND));
        expect(row(["primalBond"], "Command heal")).toBe(30);
        expect(row(["primalBond"], "Taunt duration")).toBe(BOND.tauntSec);
        expect(row(["primalBond"], "Taunt radius")).toBe(BOND.tauntRadiusPx);
        expect(card(["primalBond"]).notes.join(" ")).toMatch(/taunt your target/);
        expect(card(["packLeader", "primalBond"]).notes.join(" ")).toMatch(/each beast taunt/);
    });

    it("adds nothing without the augment", () => {
        expect(row([], "Command heal")).toBeUndefined();
        expect(row(["packLeader"], "Taunt duration")).toBeUndefined();
    });
});
