import { afterEach, describe, expect, it, vi } from "vitest";
import { Events } from "phaser";
import { clearDustLog, dustLog } from "./dashDust";
import Player from "./Player";
import Enemy from "@entities/Enemy/Enemy";
import Retaliation from "@entities/Spells/Retaliation";
import SanguinePact from "@entities/Spells/SanguinePact";
import { PLAYER_DAMAGE_DEALT, WEAPON_SOURCE, spellSource } from "@entities/Enemy/events";
import type { DamageSourceKind } from "@entities/Enemy/events";
import { SPELL_VALUES } from "@/lib/spellValues";
import store from "@store";
import { setDashCooldown } from "@store/runtimeReducer";
import { loadGame } from "@store/gameReducer";
import type { PassiveType, SpellType } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";
import type { Time } from "phaser";
import type Spell from "@entities/Spells/Spell";
import DamageReductionStacks from "./DamageReductionStacks";

vi.mock("@entities/Weapons/Projectile", () => ({ default: vi.fn() }));
vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));

// Passives S4 (docs/specs/passives.md → Seams): crit damage, lifesteal, damage
// reduction and thorns in the player's hit/damage path. Real store and real
// resolver; Phaser mocked at the entity seam (prototype instances, a real
// scene emitter).

const slots = <T>(...ids: (T | null)[]): (T | null)[] => [
    ...ids,
    ...Array<null>(5 - ids.length).fill(null),
];

function equip(...passives: PassiveType[]) {
    equipAs("Warrior", ...passives);
}

function equipAs(character: PlayerName, ...passives: PassiveType[]) {
    store.dispatch(
        loadGame({
            level: { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 }, // all passive slots open
            character,
            currentArea: "forest",
            learnedSpells: {},
            abilityLoadout: slots<SpellType>(),
            learnedPassives: passives,
            passiveLoadout: slots(...passives),
        })
    );
}

afterEach(() => {
    equip();
    vi.restoreAllMocks();
});

function makeHealth(start = 100) {
    let hp = start;
    return {
        getValue: () => hp,
        adjustValue: vi.fn((adj: number) => {
            hp = Math.max(0, hp + adj);
        }),
    };
}

function makePlayer({ defence = 0 } = {}) {
    const events = new Events.EventEmitter();
    const player = Object.create(Player.prototype) as Player;
    const health = makeHealth();
    Object.assign(player, {
        alive: true,
        x: 0,
        y: 0,
        stats: { defence, attack_power: 10, attack_speed: 1, critical_chance: 100 },
        health,
        shield: {},
        scene: { events, time: { addEvent: vi.fn() } },
        weapon: { swoosh: vi.fn() },
        banes: { modify: <T>(stats: T) => stats },
        positionWeapon: vi.fn(),
    });
    vi.spyOn(player, "retaliate").mockImplementation(() => {});
    events.on(PLAYER_DAMAGE_DEALT, player.lifesteal, player);
    return { player, events, health };
}

function makeEnemy(hp = 1000) {
    const events = new Events.EventEmitter();
    const enemy = Object.create(Enemy.prototype) as Enemy;
    const health = makeHealth(hp);
    Object.assign(enemy, { alive: true, x: 0, y: 0, scene_events: events, health });
    return { enemy, events, health };
}

// The player's own damage reaches the player's lifesteal listener.
function wire(enemyEvents: Events.EventEmitter, playerEvents: Events.EventEmitter) {
    enemyEvents.on(PLAYER_DAMAGE_DEALT, (event: unknown) =>
        playerEvents.emit(PLAYER_DAMAGE_DEALT, event)
    );
}

describe("crit damage (Keen Eye, Assassin)", () => {
    it.each<[PassiveType | null, number]>([
        [null, 15],
        ["KeenEye", 16.5],
        ["Assassin", 18],
    ])("a weapon crit with %s deals ×1.5 × (1 + crit damage)", (id, damage) => {
        if (id) equip(id);
        vi.spyOn(Math, "random").mockReturnValue(0);
        const { player } = makePlayer();
        const { enemy, health } = makeEnemy();
        player.attack(enemy);
        expect(health.adjustValue).toHaveBeenCalledOnce();
        expect(health.adjustValue.mock.calls[0]![0]).toBeCloseTo(-damage);
    });

    it("applies to player spell crits, and stacks additively", () => {
        equip("KeenEye", "Assassin");
        const { enemy, health } = makeEnemy();
        enemy.hit({ power: 30, type: "magic", crit: true, source: spellSource("Fireball") });
        expect(health.adjustValue.mock.calls[0]![0]).toBeCloseTo(-39);
    });

    it("leaves non-crits, minion crits and enemy-credited hits alone", () => {
        equip("Assassin");
        const { enemy, health } = makeEnemy();
        enemy.hit({ power: 30, source: WEAPON_SOURCE });
        enemy.hit({ power: 30, crit: true, by: { killer: "minion", tags: [] } });
        enemy.hit({ power: 30, crit: true, by: { killer: "enemy", tags: ["death-blast"] } });
        expect(health.adjustValue.mock.calls.map(([adj]) => adj)).toEqual([-30, -30, -30]);
    });

    it("reports the boosted power in PLAYER_DAMAGE_DEALT", () => {
        equip("Assassin");
        const { enemy, events } = makeEnemy();
        const seen = vi.fn();
        events.on(PLAYER_DAMAGE_DEALT, seen);
        enemy.hit({ power: 15, crit: true, source: WEAPON_SOURCE });
        expect(seen.mock.calls[0]![0]).toMatchObject({ amount: 18, power: 18, crit: true });
    });
});

describe("lifesteal (Vampiric Edge)", () => {
    const dealt = (kind: DamageSourceKind, amount = 100) => ({
        target: {},
        amount,
        power: amount * 2,
        type: "physical",
        crit: false,
        source: { kind },
    });

    it("heals nothing without the passive", () => {
        const { events, health } = makePlayer();
        events.emit(PLAYER_DAMAGE_DEALT, dealt("weapon"));
        expect(health.adjustValue).not.toHaveBeenCalled();
    });

    it.each(["weapon", "spell", "dot", "thorns"] as const)(
        "heals 3%% of %s damage actually dealt",
        (kind) => {
            equip("VampiricEdge");
            const { events, health } = makePlayer();
            events.emit(PLAYER_DAMAGE_DEALT, dealt(kind));
            expect(health.adjustValue).toHaveBeenCalledExactlyOnceWith(3, "heal", false);
        }
    );

    it("ignores minion damage, and a dead player", () => {
        equip("VampiricEdge");
        const { player, events, health } = makePlayer();
        events.emit(PLAYER_DAMAGE_DEALT, dealt("minion"));
        player.alive = false;
        events.emit(PLAYER_DAMAGE_DEALT, dealt("weapon"));
        expect(health.adjustValue).not.toHaveBeenCalled();
    });

    it("heals from a real weapon hit's health removed", () => {
        equip("VampiricEdge");
        vi.spyOn(Math, "random").mockReturnValue(0.99);
        const { player, events, health } = makePlayer();
        player.stats.attack_power = 200;
        const target = makeEnemy(50);
        wire(target.events, events);
        player.attack(target.enemy);
        // 200 power into 50 HP: 50 removed → 1.5 healed.
        expect(health.adjustValue).toHaveBeenCalledExactlyOnceWith(1.5, "heal", false);
    });

    it("is additive with a lifesteal boon (Sanguine Pact)", () => {
        equip("VampiricEdge");
        const { player, events, health } = makePlayer();
        const pact = Object.create(SanguinePact.prototype) as SanguinePact;
        Object.assign(pact, { player, scene: { events } });
        (pact as unknown as { startLifesteal(): void }).startLifesteal();
        events.emit(PLAYER_DAMAGE_DEALT, dealt("weapon"));
        expect(health.adjustValue.mock.calls).toEqual([
            [3, "heal", false],
            [100 * SPELL_VALUES.SanguinePact.lifesteal, "heal", false],
        ]);
    });

    // Hunger (#917): 3% lifesteal, and dark spell hits heal 10% more, additively.
    describe("with Hunger", () => {
        const hit = (source: { kind: DamageSourceKind; id?: string }, amount = 100) => ({
            ...dealt(source.kind, amount),
            source,
        });

        it("a dark spell hit heals 3% + 10% of the damage dealt, as one heal", () => {
            equipAs("Occultist", "Hunger");
            const { events, health } = makePlayer();
            events.emit(PLAYER_DAMAGE_DEALT, hit(spellSource("SiphonSoul")));
            expect(health.adjustValue).toHaveBeenCalledExactlyOnceWith(13, "heal", false);
        });

        it.each<[string, { kind: DamageSourceKind; id?: string }]>([
            ["weapon", WEAPON_SOURCE],
            ["a frost spell", spellSource("Frostbolt")],
            ["a combo-school (blood) spell", spellSource("SanguinePact")],
            ["a DoT tick", { kind: "dot", id: "bleed" }],
            ["a spell with no id", { kind: "spell" }],
        ])("%s only takes the 3% lifesteal", (_, source) => {
            equipAs("Occultist", "Hunger");
            const { events, health } = makePlayer();
            events.emit(PLAYER_DAMAGE_DEALT, hit(source));
            expect(health.adjustValue).toHaveBeenCalledExactlyOnceWith(3, "heal", false);
        });

        it("heals nothing from minion hits", () => {
            equipAs("Occultist", "Hunger");
            const { events, health } = makePlayer();
            events.emit(PLAYER_DAMAGE_DEALT, hit({ kind: "minion" }));
            expect(health.adjustValue).not.toHaveBeenCalled();
        });

        it("stacks additively with Vampiric Edge", () => {
            equipAs("Occultist", "Hunger", "VampiricEdge");
            const { events, health } = makePlayer();
            events.emit(PLAYER_DAMAGE_DEALT, hit(spellSource("SiphonSoul"), 50));
            expect(health.adjustValue).toHaveBeenCalledExactlyOnceWith(8, "heal", false);
        });

        it("is off without the dark school (a Warrior)", () => {
            equipAs("Warrior", "Hunger");
            const { events, health } = makePlayer();
            events.emit(PLAYER_DAMAGE_DEALT, hit(spellSource("SiphonSoul")));
            expect(health.adjustValue).not.toHaveBeenCalled();
        });

        it("heals from a real dark spell hit's health removed", () => {
            equipAs("Occultist", "Hunger");
            const { events, health } = makePlayer();
            const target = makeEnemy(40);
            wire(target.events, events);
            target.enemy.hit({ power: 100, type: "magic", source: spellSource("SiphonSoul") });
            // 100 power into 40 HP: 40 removed → 13% = 5.2 healed.
            expect(health.adjustValue).toHaveBeenCalledOnce();
            expect(health.adjustValue.mock.calls[0]![0]).toBeCloseTo(5.2);
        });
    });

    it("cleanup releases the listener with the handler it registered", () => {
        const player = Object.create(Player.prototype) as Player;
        const off = vi.fn();
        const stub = { cleanup: vi.fn() };
        Object.assign(player, {
            subscriptions: [],
            scene_events: { off },
            casting: stub,
            castBar: stub,
            health: stub,
            resource: stub,
            shield: stub,
            boons: stub,
            banes: stub,
        });
        player.cleanup();
        expect(off).toHaveBeenCalledWith(PLAYER_DAMAGE_DEALT, player.lifesteal, player);
    });

    it("cleanup clears the HUD dash cooldown, so the next run starts ready", () => {
        store.dispatch(setDashCooldown({ readyAt: Date.now() + 4000, cooldownMs: 4000 }));
        const player = Object.create(Player.prototype) as Player;
        const stub = { cleanup: vi.fn() };
        Object.assign(player, {
            subscriptions: [],
            scene_events: { off: vi.fn() },
            casting: stub,
            castBar: stub,
            health: stub,
            resource: stub,
            shield: stub,
            boons: stub,
            banes: stub,
        });
        player.cleanup();
        expect(store.getState().runtime.dashCooldown).toBeNull();
    });
});

describe("damage reduction and thorns (Spite)", () => {
    const attacker = () =>
        ({ alive: true, hit: vi.fn() }) as unknown as Enemy & {
            hit: ReturnType<typeof vi.fn>;
        };

    it("without passives, an enemy hit is mitigated by defence alone and reflects nothing", () => {
        const { player, health } = makePlayer({ defence: 25 });
        const foe = attacker();
        player.hit(100, "melee", foe);
        expect(health.adjustValue).toHaveBeenCalledExactlyOnceWith(-80, undefined);
        expect(foe.hit).not.toHaveBeenCalled();
    });

    it("DR applies after defence: 100 power, 25 defence → 80, then 5% DR → 76", () => {
        equip("Spite");
        const { player, health } = makePlayer({ defence: 25 });
        player.hit(100, "ranged", attacker());
        expect(health.adjustValue).toHaveBeenCalledExactlyOnceWith(-76, undefined);
    });

    it("thorns reflects 10% of a melee hit's raw power (pre-defence, pre-DR)", () => {
        equip("Spite");
        const { player } = makePlayer({ defence: 25 });
        const foe = attacker();
        player.hit(100, "melee", foe);
        expect(foe.hit).toHaveBeenCalledExactlyOnceWith({
            power: 10,
            type: "physical",
            source: { kind: "thorns" },
        });
    });

    it("thorns ignores ranged hits and dead or missing attackers", () => {
        equip("Spite");
        const { player } = makePlayer();
        const ranged = attacker();
        player.hit(100, "ranged", ranged);
        const dead = attacker();
        dead.alive = false;
        player.hit(100, "melee", dead);
        expect(() => player.hit(100, "melee")).not.toThrow();
        expect(ranged.hit).not.toHaveBeenCalled();
        expect(dead.hit).not.toHaveBeenCalled();
    });

    it("is additive with Retaliation: thorns on raw power, Retaliation on the reduced hit", () => {
        equip("Spite");
        const { player, events, health } = makePlayer();
        const retaliation = Object.create(Retaliation.prototype) as Retaliation;
        Object.assign(retaliation, { spellType: "Retaliation", reflect: 0.5 });
        events.on("player:damaged", retaliation.counter, retaliation);
        const foe = attacker();
        player.hit(100, "melee", foe);
        // 100 → 95 after DR; Retaliation reflects ceil(95 × 0.5) = 48 and removes it.
        expect(foe.hit.mock.calls.map(([hit]) => hit)).toEqual([
            { power: 10, type: "physical", source: { kind: "thorns" } },
            { power: 48, type: "physical", source: { kind: "spell", id: "Retaliation" } },
        ]);
        expect(health.adjustValue).toHaveBeenCalledExactlyOnceWith(-47, undefined);
    });

    it("thorns damage counts as the player's for lifesteal", () => {
        equip("Spite", "VampiricEdge");
        const { player, events, health } = makePlayer();
        const foe = makeEnemy();
        wire(foe.events, events);
        player.hit(100, "melee", foe.enemy);
        expect(foe.health.adjustValue).toHaveBeenCalledExactlyOnceWith(-10, "physical", undefined);
        // Heal 3% of 10 thorns damage, then take 95.
        expect(health.adjustValue.mock.calls).toEqual([
            [0.3, "heal", false],
            [-95, undefined],
        ]);
    });
});

// Devotion (#912): each light cast adds 3% DR for 3 s (×3), through the cast
// hook into the same hit path, additively with the passives' DR.
describe("cast-granted damage reduction (Devotion)", () => {
    function equipAs(character: "Cleric" | "Mage", ...passives: PassiveType[]) {
        store.dispatch(
            loadGame({
                level: { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 },
                character,
                currentArea: "forest",
                learnedSpells: {},
                abilityLoadout: slots<SpellType>(),
                learnedPassives: passives,
                passiveLoadout: slots(...passives),
            })
        );
    }

    // A player whose stacks run on a clock advanced by hand.
    function makeCaster() {
        let now = 0;
        const timers: { due: number; callback: () => void; removed: boolean }[] = [];
        const clock = {
            addEvent: ({ delay, callback }: { delay: number; callback: () => void }) => {
                const timer = { due: now + delay, callback, removed: false };
                timers.push(timer);
                return { remove: () => (timer.removed = true) } as unknown as Time.TimerEvent;
            },
        };
        const advance = (ms: number) => {
            now += ms;
            for (const timer of timers.filter((t) => !t.removed && t.due <= now)) {
                timer.removed = true;
                timer.callback();
            }
        };
        const made = makePlayer();
        Object.assign(made.player, { damageReductionStacks: new DamageReductionStacks(clock) });
        const castSpell = (spellType: SpellType) => {
            const spell = { spellType, reduceCooldown: vi.fn() } as unknown as Spell;
            vi.spyOn(made.player, "spells", "get").mockReturnValue([spell]);
            made.player.spellCastAugments(spell);
        };
        // Damage taken from one 100-power hit (no defence).
        const hitFor = () => {
            made.health.adjustValue.mockClear();
            made.player.hit(100, "ranged");
            return -made.health.adjustValue.mock.calls[0]![0];
        };
        return { ...made, advance, castSpell, hitFor };
    }

    it("stacks to ×3 (9% DR) and no further", () => {
        equipAs("Cleric", "Devotion");
        const { castSpell, hitFor } = makeCaster();
        expect(hitFor()).toBe(100);
        castSpell("Heal");
        expect(hitFor()).toBe(97);
        castSpell("Smite");
        castSpell("Faith");
        expect(hitFor()).toBe(91);
        castSpell("Heal");
        expect(hitFor()).toBe(91);
    });

    it("expires 3 s after the last light cast", () => {
        equipAs("Cleric", "Devotion");
        const { castSpell, hitFor, advance } = makeCaster();
        castSpell("Heal");
        castSpell("Heal");
        advance(2999);
        expect(hitFor()).toBe(94);
        advance(1);
        expect(hitFor()).toBe(100);
    });

    it("non-light casts grant nothing; nothing while inactive (school lost)", () => {
        equipAs("Cleric", "Devotion");
        const cleric = makeCaster();
        cleric.castSpell("Fireball");
        cleric.castSpell("Absolution");
        expect(cleric.hitFor()).toBe(100);
        // Mage has no light school: the equipped epic is inactive.
        equipAs("Mage", "Devotion");
        const mage = makeCaster();
        mage.castSpell("Heal");
        expect(mage.hitFor()).toBe(100);
    });

    it("adds to the passives' DR: Spite 5% + 3 stacks = 14%", () => {
        equipAs("Cleric", "Devotion", "Spite");
        const { castSpell, hitFor } = makeCaster();
        for (let i = 0; i < 3; i++) castSpell("Heal");
        expect(hitFor()).toBe(86);
    });
});

describe("dash for everyone (#1207)", () => {
    it("Space dashes without God mode", () => {
        localStorage.removeItem("settings");
        const player = Object.create(Player.prototype) as Player;
        const dashToward = vi.fn(() => true);
        Object.assign(player, {
            dash: { dashToward },
            mouse: { x: 10, y: 0 },
            getWorldPointer: () => ({ x: 10, y: 0 }),
        });
        expect(player.dashTowardPointer()).toBe(true);
        expect(dashToward).toHaveBeenCalledOnce();
    });
});

describe("dash look (#1207)", () => {
    afterEach(() => clearDustLog());
    const leaner = (sheet = "warrior", leans = true) => {
        const player = Object.create(Player.prototype) as Player;
        let leaning = false;
        const delayed: (() => void)[] = [];
        const hero = {
            displayHeight: 64,
            lean: vi.fn(() => (leaning = leans)),
            isLeaning: () => leaning,
            idle: vi.fn(() => (leaning = false)),
            walk: vi.fn(),
        };
        Object.assign(player, {
            x: 100,
            y: 50,
            depth: 5,
            alive: true,
            dashing: false,
            sheet,
            hero,
            destination: { x: null, y: null },
            body: { setVelocity: vi.fn() },
            scene: {
                time: { delayedCall: (_ms: number, fn: () => void) => delayed.push(fn) },
            },
        });
        return { player, hero, delayed, move: (x: number) => Object.assign(player, { x }) };
    };

    it("shows the class's lean, mirrored for a dash to the left", () => {
        const { player, hero } = leaner("mage");
        player.faceDash({ x: 0, y: 50 });
        expect(hero.lean).toHaveBeenCalledWith("mage", true);
        expect(hero.walk).not.toHaveBeenCalled();
        player.faceDash({ x: 200, y: 50 });
        expect(hero.lean).toHaveBeenLastCalledWith("mage", false);
    });

    it("falls back to the walk cycle for a sheet with no lean", () => {
        const { player, hero } = leaner("mystery", false);
        player.faceDash({ x: 200, y: 50 });
        expect(hero.walk).toHaveBeenCalledOnce();
    });

    it("puffs dust at the feet where it starts and where it lands", () => {
        const { player, move } = leaner();
        player.faceDash({ x: 196, y: 50 });
        move(196);
        player.endDash();
        expect(dustLog()).toEqual([
            { kind: "start", x: 100, y: 82 },
            { kind: "end", x: 196, y: 82 },
        ]);
    });

    it("holds the lean a beat on landing, then idles", () => {
        const { player, hero, delayed } = leaner();
        player.faceDash({ x: 196, y: 50 });
        player.endDash();
        expect(hero.idle).not.toHaveBeenCalled();
        expect(delayed).toHaveLength(1);
        delayed[0]!();
        expect(hero.idle).toHaveBeenCalledOnce();
    });

    it("leaves a walk that started during the hold alone", () => {
        const { player, hero, delayed } = leaner();
        player.faceDash({ x: 196, y: 50 });
        player.endDash();
        hero.isLeaning = () => false;
        delayed[0]!();
        expect(hero.idle).not.toHaveBeenCalled();
    });
});
