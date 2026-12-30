import { describe, it, expect, vi, beforeEach } from "vitest";
import { killXp, lootDifficulty, statMultiplierForLevel } from "@helpers/levelBands";
import { stubEffects } from "@entities/Effects/testEffects";
import Enemy from "./Enemy";
import Miniboss from "./Miniboss";
import Projectile from "@entities/Weapons/Projectile";
import type { CombatType } from "@/types/game";
import { playSfx } from "@services/sfx";
import Special from "@entities/Loot/Special";
import { dropSchematic } from "@entities/Loot/Schematic";
import SealedScroll from "@entities/Loot/SealedScroll";
import PassiveScroll from "@entities/Loot/PassiveScroll";
import Crafting from "@entities/Loot/Crafting";
import store from "@store";
import { loadGame } from "@store/gameReducer";

// Enemy.attack VFX: melee/healer enemies play the player's swoosh angled at the
// player and hit immediately; ranged enemies fire a homing bolt and the hit
// lands on impact. Constructor-free fake on the real prototype, with the
// Projectile module mocked at the entity seam.

vi.mock("@entities/Weapons/Projectile", () => ({ default: vi.fn() }));
vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));
vi.mock("@entities/Loot/Special", () => ({ default: vi.fn() }));
vi.mock("@entities/Loot/Schematic", () => ({ dropSchematic: vi.fn() }));
vi.mock("@entities/Loot/SealedScroll", () => ({ default: vi.fn() }));
vi.mock("@entities/Loot/PassiveScroll", () => ({ default: vi.fn() }));
vi.mock("@entities/Loot/Crafting", () => ({ default: vi.fn() }));
// The scene's shared selection ring, at the module seam.
const ring = vi.hoisted(() => ({ attach: vi.fn(), detach: vi.fn() }));
vi.mock("@entities/UI/SelectionRing", () => ({ default: { for: vi.fn(() => ring) } }));

interface EnemyUnderTest {
    x: number;
    y: number;
    combat_type: CombatType;
    stats: { damage: number; attack_speed: number };
    states: { movement: string; attack: string };
    scene: {
        player: { x: number; y: number };
        events: { emit: ReturnType<typeof vi.fn> };
        time: { addEvent: ReturnType<typeof vi.fn> };
        add: { sprite: ReturnType<typeof vi.fn> };
    };
    weapon: { setAngle: ReturnType<typeof vi.fn>; swoosh: ReturnType<typeof vi.fn> };
    attack(): void;
}

function makeBurst() {
    return {
        setDepth: vi.fn(),
        setPosition: vi.fn(),
        on: vi.fn(),
        once: vi.fn(),
        play: vi.fn(),
        destroy: vi.fn(),
    };
}

function makeEnemy(combat_type: CombatType): EnemyUnderTest {
    const enemy = Object.create(Enemy.prototype) as EnemyUnderTest;
    enemy.x = 0;
    enemy.y = 0;
    enemy.combat_type = combat_type;
    enemy.stats = { damage: 12, attack_speed: 1 };
    enemy.states = { movement: "chasing", attack: "primed" };
    enemy.scene = {
        player: { x: 0, y: 100 },
        events: { emit: vi.fn() },
        time: { addEvent: vi.fn() },
        add: { sprite: vi.fn(() => makeBurst()) },
    };
    enemy.weapon = { setAngle: vi.fn(), swoosh: vi.fn() };
    return enemy;
}

const ProjectileMock = vi.mocked(Projectile);

describe("Enemy path integration", () => {
    it("follows and reuses a chase route, then stops and idles at its fallback", () => {
        const enemy = Object.create(Enemy.prototype) as Enemy;
        const target = { x: 1000, y: 0 };
        const findPath = vi.fn(() => [{ x: 20, y: 0 }]);
        const moveTo = vi.fn();
        const monster = { idle: vi.fn(), walk: vi.fn(), unfreeze: vi.fn() };
        const body = {
            x: -4,
            y: -4,
            width: 8,
            height: 8,
            speed: 0,
            allowDrag: true,
            maxVelocity: { x: 100 },
            velocity: { x: 0, y: 0 },
            updateFromGameObject: vi.fn(),
            setAcceleration: vi.fn(),
            setVelocity: vi.fn(),
        };
        Object.assign(enemy, {
            x: 0,
            y: 0,
            target,
            state: "spawned",
            key: "imp",
            states: { movement: "chasing", attack: "recovering" },
            aggro_radius: 2000,
            attack_radius: 40,
            caution: 1,
            stats: { speed: 100 },
            health: { update: vi.fn(), getValue: () => 100 },
            effects: stubEffects(),
            monster,
            body,
            scene: {
                player: target,
                navigation: { findPath },
                physics: { moveTo, world: { fixedStep: true, fps: 60 } },
            },
        });
        enemy.update(0, 16);
        enemy.update(16, 16);
        expect(findPath).toHaveBeenCalledOnce();
        expect(moveTo).toHaveBeenLastCalledWith(enemy, 20, 0, 3.2);
        expect(body.allowDrag).toBe(false);
        enemy.x = 20;
        enemy.update(32, 16);
        expect(body.setVelocity).toHaveBeenLastCalledWith(0);
        expect(monster.idle).toHaveBeenCalled();
        expect(enemy.states.movement).toBe("idle");
        enemy.update(48, 16);
        expect(findPath).toHaveBeenCalledOnce();
    });

    it("retreating (#1099): runs from the player to just past the distance, then stops", () => {
        const enemy = Object.create(Enemy.prototype) as Enemy;
        const player = { x: 0, y: 0 };
        const findPath = vi.fn((_from: unknown, goal: { x: number; y: number }) => [goal]);
        const moveTo = vi.fn();
        const monster = { idle: vi.fn(), walk: vi.fn(), unfreeze: vi.fn() };
        const attack = vi.fn();
        const body = {
            x: 96,
            y: -4,
            width: 8,
            height: 8,
            speed: 0,
            allowDrag: true,
            maxVelocity: { x: 100 },
            velocity: { x: 0, y: 0 },
            updateFromGameObject: vi.fn(),
            setAcceleration: vi.fn(),
            setVelocity: vi.fn(),
        };
        Object.assign(enemy, {
            x: 100,
            y: 0,
            target: player,
            state: "spawned",
            key: "thief",
            states: { movement: "chasing", attack: "primed" },
            aggro_radius: 250,
            attack_radius: 200,
            caution: 1,
            retreat_distance: 400,
            stats: { speed: 100 },
            health: { update: vi.fn(), getValue: () => 100 },
            effects: stubEffects(),
            monster,
            body,
            attack,
            scene: {
                player,
                navigation: { findPath },
                physics: { moveTo, world: { fixedStep: true, fps: 60 } },
            },
        });

        enemy.update(0, 16);

        expect(attack).not.toHaveBeenCalled();
        expect(findPath).toHaveBeenCalledOnce();
        const goal = findPath.mock.calls[0]![1];
        expect(goal.x).toBeCloseTo(416);
        expect(goal.y).toBeCloseTo(0);
        expect(enemy.states.movement).toBe("chasing");

        // Beyond aggro range it keeps running until clear of the distance.
        enemy.x = 300;
        enemy.update(16, 16);
        expect(enemy.states.movement).toBe("chasing");

        enemy.x = 420;
        enemy.update(32, 16);
        expect(enemy.states.movement).toBe("idle");
        expect(monster.idle).toHaveBeenCalled();
    });
});

describe("Enemy.attack", () => {
    beforeEach(() => {
        ProjectileMock.mockClear();
        vi.mocked(playSfx).mockClear();
    });

    it.each(["melee", "healer"] as const)("%s swings the swoosh at the player and hits", (type) => {
        const enemy = makeEnemy(type);

        enemy.attack();

        expect(enemy.weapon.setAngle).toHaveBeenCalledWith(90);
        expect(enemy.weapon.swoosh).toHaveBeenCalledTimes(1);
        expect(ProjectileMock).not.toHaveBeenCalled();
        expect(enemy.scene.add.sprite).not.toHaveBeenCalled();
        expect(enemy.scene.events.emit).toHaveBeenCalledWith("enemy:attack", 12, type, enemy);
        expect(playSfx).toHaveBeenCalledTimes(1);
        expect(playSfx).toHaveBeenCalledWith("hurt");
    });

    it("ranged fires a bolt at the player and hits on impact", () => {
        const enemy = makeEnemy("ranged");

        enemy.attack();

        expect(enemy.weapon.swoosh).not.toHaveBeenCalled();
        expect(ProjectileMock).toHaveBeenCalledTimes(1);
        const opts = ProjectileMock.mock.calls[0]![0];
        expect(opts.key).toBe("enemy-bolt");
        expect(opts.target).toBe(enemy.scene.player);
        expect(enemy.scene.events.emit).not.toHaveBeenCalled();

        opts.onImpact(enemy.scene.player);

        expect(enemy.scene.events.emit).toHaveBeenCalledWith("enemy:attack", 12, "ranged", enemy);
        expect(enemy.scene.add.sprite).toHaveBeenCalledWith(0, 100, "enemy-bolt", 0);
        const burst = enemy.scene.add.sprite.mock.results[0]!.value;
        expect(burst.play).toHaveBeenCalledWith("enemy-bolt-impact");
    });

    it("ranged plays the explosion sound on impact, not on firing", () => {
        const enemy = makeEnemy("ranged");
        enemy.attack();
        expect(playSfx).not.toHaveBeenCalled();

        ProjectileMock.mock.calls[0]![0].onImpact(enemy.scene.player);

        expect(playSfx).toHaveBeenCalledTimes(1);
        expect(playSfx).toHaveBeenCalledWith("explosion");
    });

    it("ranged impact burst removes itself when its animation completes", () => {
        const enemy = makeEnemy("ranged");
        enemy.attack();
        ProjectileMock.mock.calls[0]![0].onImpact(enemy.scene.player);
        const burst = enemy.scene.add.sprite.mock.results[0]!.value;

        const [, onComplete] = burst.once.mock.calls[0]!;
        onComplete();

        expect(burst.destroy).toHaveBeenCalledTimes(1);
    });

    it("does nothing while recovering", () => {
        const enemy = makeEnemy("ranged");
        enemy.states.attack = "recovering";

        enemy.attack();

        expect(ProjectileMock).not.toHaveBeenCalled();
        expect(enemy.scene.events.emit).not.toHaveBeenCalled();
    });
});

// Lifecycle (#459): enemies now spawn in place with no drop-in, register one
// collider against the player (the enemy-vs-enemy one lives on BiomeScene), and
// can be silently despawned. Same constructor-free fake on the real prototype.

interface LifecycleEnemy {
    alive: boolean;
    active: boolean;
    state: string;
    selected: boolean;
    home: { x: number; y: number };
    states: { movement: string; attack: string };
    effects: { cleanup: ReturnType<typeof vi.fn>; list: () => unknown[] };
    banes: {
        clearDots: ReturnType<typeof vi.fn>;
        getChildren: ReturnType<typeof vi.fn>;
        dots: ReturnType<typeof vi.fn>;
    };
    wandering_looped_timer: { remove: ReturnType<typeof vi.fn> } | null;
    swing: { remove: ReturnType<typeof vi.fn> } | null;
    circling: { remove: ReturnType<typeof vi.fn> } | null;
    player_collider?: { destroy: ReturnType<typeof vi.fn> };
    destination: { x: number; y: number } | null;
    scene_events: {
        on: ReturnType<typeof vi.fn>;
        off: ReturnType<typeof vi.fn>;
        emit: ReturnType<typeof vi.fn>;
    };
    scene: {
        selected: unknown;
        player: { hero: object };
        enemies: { remove: ReturnType<typeof vi.fn> };
        active_enemies: { remove: ReturnType<typeof vi.fn> };
        physics: {
            add: { collider: ReturnType<typeof vi.fn> };
            accelerateToObject: ReturnType<typeof vi.fn>;
        };
        time: { addEvent: ReturnType<typeof vi.fn> };
    };
    body: {
        setAcceleration: ReturnType<typeof vi.fn>;
        setVelocity: ReturnType<typeof vi.fn>;
        maxVelocity: { x: number };
    };
    monster: { idle?: ReturnType<typeof vi.fn> };
    stats: { speed: number };
    abilities: { kind: "enrage"; cleanup: ReturnType<typeof vi.fn> }[];
    on: ReturnType<typeof vi.fn>;
    emit: ReturnType<typeof vi.fn>;
    destroy: ReturnType<typeof vi.fn>;
    dropLoot: ReturnType<typeof vi.fn>;
    cleanup(): void;
    despawn(): void;
    enemySpawned(): void;
    wander(): void;
}

function makeLifecycleEnemy(): LifecycleEnemy {
    const enemy = Object.create(Enemy.prototype) as LifecycleEnemy;
    const timer = () => ({ remove: vi.fn() });
    enemy.alive = true;
    enemy.active = true;
    enemy.state = "spawned";
    enemy.selected = false;
    enemy.home = { x: 400, y: 300 };
    enemy.states = { movement: "idle", attack: "primed" };
    enemy.effects = stubEffects() as unknown as typeof enemy.effects;
    enemy.banes = {
        clearDots: vi.fn(),
        getChildren: vi.fn(() => []),
        dots: vi.fn(() => []),
    };
    enemy.wandering_looped_timer = timer();
    enemy.swing = timer();
    enemy.circling = timer();
    enemy.player_collider = { destroy: vi.fn() };
    enemy.destination = null;
    enemy.scene_events = { on: vi.fn(), off: vi.fn(), emit: vi.fn() };
    enemy.scene = {
        selected: null,
        player: { hero: {} },
        enemies: { remove: vi.fn() },
        active_enemies: { remove: vi.fn() },
        physics: {
            add: { collider: vi.fn(() => ({ destroy: vi.fn() })) },
            accelerateToObject: vi.fn(),
        },
        time: { addEvent: vi.fn(() => timer()) },
    };
    enemy.body = { setAcceleration: vi.fn(), setVelocity: vi.fn(), maxVelocity: { x: 1000 } };
    enemy.monster = { idle: vi.fn() };
    enemy.stats = { speed: 50 };
    enemy.abilities = [
        { kind: "enrage", cleanup: vi.fn() },
        { kind: "enrage", cleanup: vi.fn() },
    ];
    enemy.on = vi.fn();
    enemy.emit = vi.fn();
    enemy.destroy = vi.fn();
    enemy.dropLoot = vi.fn();
    return enemy;
}

describe("Enemy.cleanup", () => {
    it("releases its timers, effects and player collider", () => {
        const enemy = makeLifecycleEnemy();
        const { wandering_looped_timer, swing, circling, player_collider } = enemy;

        enemy.cleanup();

        expect(wandering_looped_timer!.remove).toHaveBeenCalled();
        expect(swing!.remove).toHaveBeenCalled();
        expect(circling!.remove).toHaveBeenCalled();
        expect(enemy.effects.cleanup).toHaveBeenCalled();
        expect(enemy.banes.clearDots).toHaveBeenCalledWith();
        expect(player_collider!.destroy).toHaveBeenCalledTimes(1);
    });

    it("releases every ability handle, once (#622)", () => {
        const enemy = makeLifecycleEnemy();
        const handles = enemy.abilities;

        enemy.cleanup();
        enemy.cleanup();

        handles.forEach((handle) => expect(handle.cleanup).toHaveBeenCalledTimes(1));
        expect(enemy.abilities).toEqual([]);
    });

    it("removes each scene listener with the handler it registered", () => {
        const enemy = makeLifecycleEnemy();

        enemy.cleanup();

        const off = enemy.scene_events.off.mock.calls;
        expect(off).toContainEqual(["pointerdown:game", Enemy.prototype.deselect, enemy]);
        expect(off).toContainEqual(["pointerdown:enemy", Enemy.prototype.deselect, enemy]);
        expect(off).toContainEqual(["shutdown", Enemy.prototype.cleanup, enemy]);
    });

    it("is idempotent — the collider is only destroyed once", () => {
        // destroy() nulls the collider's world, so a second call would throw.
        const enemy = makeLifecycleEnemy();
        const collider = enemy.player_collider!;

        enemy.cleanup();
        expect(() => enemy.cleanup()).not.toThrow();

        expect(collider.destroy).toHaveBeenCalledTimes(1);
        expect(enemy.wandering_looped_timer).toBeNull();
        expect(enemy.swing).toBeNull();
        expect(enemy.circling).toBeNull();
    });
});

describe("Enemy.despawn", () => {
    it("is silent: no enemy:dead, no loot", () => {
        const enemy = makeLifecycleEnemy();

        enemy.despawn();

        expect(enemy.emit).not.toHaveBeenCalledWith("enemy:dead", expect.anything());
        expect(enemy.scene_events.emit).not.toHaveBeenCalledWith("enemy:dead", expect.anything());
        expect(enemy.dropLoot).not.toHaveBeenCalled();
    });

    it("announces enemy:despawned, leaves its groups and destroys itself", () => {
        const enemy = makeLifecycleEnemy();

        enemy.despawn();

        expect(enemy.scene_events.emit).toHaveBeenCalledWith("enemy:despawned", enemy);
        expect(enemy.scene.enemies.remove).toHaveBeenCalledWith(enemy);
        expect(enemy.scene.active_enemies.remove).toHaveBeenCalledWith(enemy);
        expect(enemy.destroy).toHaveBeenCalledTimes(1);
        expect(enemy.alive).toBe(false);
        expect(enemy.active).toBe(false);
    });

    it("announces the despawn while still selected, then deselects", () => {
        // The player decides whether to stop chasing by comparing its target
        // to the despawned enemy, so the event must fire before deselect().
        const enemy = makeLifecycleEnemy();
        enemy.selected = true;
        enemy.scene.selected = enemy;
        ring.detach.mockClear();
        let selected_at_emit: unknown;
        enemy.scene_events.emit.mockImplementation(() => {
            selected_at_emit = enemy.scene.selected;
        });

        enemy.despawn();

        expect(selected_at_emit).toBe(enemy);
        expect(enemy.scene.selected).toBeNull();
        expect(ring.detach).toHaveBeenCalledWith(enemy);
    });

    it("does nothing to an enemy that is already dead", () => {
        // A dead enemy stays on screen decomposing; it must not also despawn.
        const enemy = makeLifecycleEnemy();
        enemy.alive = false;

        enemy.despawn();

        expect(enemy.scene_events.emit).not.toHaveBeenCalled();
        expect(enemy.destroy).not.toHaveBeenCalled();
    });
});

describe("Enemy.death", () => {
    it("emits enemy:dead on the scene with the dying enemy itself", () => {
        // The spawn director counts a kill by identity, so the payload must be
        // this exact instance, not a copy or an id.
        const enemy = makeLifecycleEnemy() as LifecycleEnemy & {
            monster: { death: ReturnType<typeof vi.fn> };
            health: { remove: ReturnType<typeof vi.fn>; getValue: ReturnType<typeof vi.fn> };
            deselect(): void;
            decompose: ReturnType<typeof vi.fn>;
            death(): void;
            input?: { enabled: boolean };
        };
        const emit = vi.fn();
        Object.assign(enemy.scene, {
            events: { emit, off: vi.fn() },
            physics: { ...enemy.scene.physics, world: { disable: vi.fn() } },
        });
        enemy.monster = { death: vi.fn() };
        enemy.health = { remove: vi.fn(), getValue: vi.fn(() => 0) };
        enemy.decompose = vi.fn();

        enemy.death();

        expect(emit).toHaveBeenCalledWith("enemy:dead", enemy);
    });

    it("stops its DoTs at once, without waiting for the corpse's destroy (#702)", () => {
        const enemy = makeLifecycleEnemy() as LifecycleEnemy & {
            monster: { death: ReturnType<typeof vi.fn> };
            health: { remove: ReturnType<typeof vi.fn>; getValue: ReturnType<typeof vi.fn> };
            decompose: ReturnType<typeof vi.fn>;
            death(): void;
        };
        Object.assign(enemy.scene, {
            events: { emit: vi.fn(), off: vi.fn() },
            physics: { ...enemy.scene.physics, world: { disable: vi.fn() } },
        });
        enemy.monster = { death: vi.fn() };
        enemy.health = { remove: vi.fn(), getValue: vi.fn(() => 0) };
        enemy.decompose = vi.fn();

        enemy.death();

        expect(enemy.banes.clearDots).toHaveBeenCalledWith();
        expect(enemy.alive).toBe(false);
    });

    it("pins the corpse's depth to its middle once it leaves the feet sort", () => {
        const enemy = makeLifecycleEnemy() as LifecycleEnemy & {
            monster: { death: ReturnType<typeof vi.fn> };
            health: { remove: ReturnType<typeof vi.fn>; getValue: ReturnType<typeof vi.fn> };
            decompose: ReturnType<typeof vi.fn>;
            death(): void;
            setDepth: ReturnType<typeof vi.fn>;
            y: number;
        };
        Object.assign(enemy.scene, {
            events: { emit: vi.fn(), off: vi.fn() },
            physics: { ...enemy.scene.physics, world: { disable: vi.fn() } },
        });
        enemy.monster = { death: vi.fn() };
        enemy.health = { remove: vi.fn(), getValue: vi.fn(() => 0) };
        enemy.decompose = vi.fn();
        enemy.setDepth = vi.fn();
        enemy.y = 240;

        enemy.death();

        expect(enemy.setDepth).toHaveBeenCalledExactlyOnceWith(240);
    });
});

// Bestiary (#636): a death counts a kill of the species; a minion's does not.
describe("Enemy.death bestiary kill", () => {
    const die = (minion: boolean, miniboss = false) => {
        const enemy = makeLifecycleEnemy() as LifecycleEnemy & {
            monster: { death: ReturnType<typeof vi.fn> };
            health: { remove: ReturnType<typeof vi.fn>; getValue: ReturnType<typeof vi.fn> };
            decompose: ReturnType<typeof vi.fn>;
            death(): void;
            key: string;
            minion: boolean;
        };
        Object.assign(enemy.scene, {
            events: { emit: vi.fn(), off: vi.fn() },
            physics: { ...enemy.scene.physics, world: { disable: vi.fn() } },
        });
        enemy.monster = { death: vi.fn() };
        enemy.health = { remove: vi.fn(), getValue: vi.fn(() => 0) };
        enemy.decompose = vi.fn();
        enemy.key = "fungant";
        enemy.minion = minion;
        if (miniboss) Object.setPrototypeOf(enemy, Miniboss.prototype);
        enemy.death();
    };

    beforeEach(() => store.dispatch(loadGame({})));

    it("records a kill of its species", () => {
        die(false);
        expect(store.getState().game.bestiary.fungant).toEqual({ kills: 1, seenDrops: [] });
    });

    it("does not count a minion", () => {
        die(true);
        expect(store.getState().game.bestiary.fungant).toBeUndefined();
    });

    it("counts a miniboss as its own entry, not its species", () => {
        die(false, true);
        expect(store.getState().game.bestiary).toEqual({
            "miniboss:fungant": { kills: 1, seenDrops: [] },
        });
    });
});

describe("Enemy.enemySpawned", () => {
    it.each([true, false])("routes a target tap before selection (consumed=%s)", (consumed) => {
        const enemy = makeLifecycleEnemy();
        const consumeTargetTap = vi.fn(() => consumed);
        const emit = vi.fn();
        const select = vi.fn();
        Object.assign(enemy.scene.player, { casting: { consumeTargetTap } });
        Object.assign(enemy.scene, { events: { emit } });
        Object.assign(enemy, { select });
        enemy.enemySpawned();
        const handler = enemy.on.mock.calls.find(
            ([name]) => name === "pointerdown"
        )![1] as () => void;
        handler();
        expect(consumeTargetTap).toHaveBeenCalledWith(enemy);
        if (consumed) {
            expect(emit).not.toHaveBeenCalled();
            expect(select).not.toHaveBeenCalled();
        } else {
            expect(emit).toHaveBeenCalledWith("pointerdown:enemy", enemy);
            expect(select).toHaveBeenCalledOnce();
        }
    });

    it("stores the player collider rather than leaking it", () => {
        const enemy = makeLifecycleEnemy();
        enemy.player_collider = undefined;

        enemy.enemySpawned();

        expect(enemy.scene.physics.add.collider).toHaveBeenCalledTimes(1);
        expect(enemy.scene.physics.add.collider).toHaveBeenCalledWith(
            enemy.scene.player.hero,
            enemy
        );
        expect(enemy.player_collider).toBe(enemy.scene.physics.add.collider.mock.results[0]!.value);
        expect(enemy.state).toBe("spawned");
    });
});

describe("Enemy.setWandering", () => {
    it("replaces rather than orphans an existing wander loop", () => {
        const enemy = makeLifecycleEnemy() as LifecycleEnemy & { setWandering(): void };
        const first = enemy.wandering_looped_timer!;

        enemy.setWandering();

        expect(first.remove).toHaveBeenCalledTimes(1);
        expect(enemy.wandering_looped_timer).not.toBe(first);
        expect(enemy.wandering_looped_timer).toBe(enemy.scene.time.addEvent.mock.results[0]!.value);
    });
});

describe("Enemy.wander", () => {
    it("wanders within 30px of where it spawned", () => {
        const enemy = makeLifecycleEnemy();

        for (let i = 0; i < 50; i++) {
            enemy.wander();
            expect(Math.abs(enemy.destination!.x - enemy.home.x)).toBeLessThanOrEqual(30);
            expect(Math.abs(enemy.destination!.y - enemy.home.y)).toBeLessThanOrEqual(30);
        }
    });
});

// `special` and `scroll` entries must drop their own entity, not fall through
// dropLoot's default branch into a Crafting component.
describe("Enemy.dropLoot", () => {
    beforeEach(() => vi.mocked(Special).mockClear());

    const dropOne = (name: string) => {
        const enemy = Object.create(Enemy.prototype) as {
            x: number;
            y: number;
            scene: object;
            key: string;
            loot_table: Array<{ name: string; rate: number; bonus: number }>;
            dropLoot(): void;
        };
        enemy.x = 5;
        enemy.y = 6;
        enemy.scene = {};
        enemy.key = "ghoul";
        enemy.loot_table = [{ name, rate: 100, bonus: 0 }];
        enemy.dropLoot();
        return enemy;
    };

    it("drops a Special for a special entry", () => {
        const enemy = dropOne("special");

        expect(vi.mocked(Special)).toHaveBeenCalledTimes(1);
        expect(vi.mocked(Special)).toHaveBeenCalledWith({
            scene: enemy.scene,
            x: 5,
            y: 6,
            source: { entry: "ghoul", drop: "special" },
        });
        expect(vi.mocked(Crafting)).not.toHaveBeenCalled();
    });

    it("drops a Soul Prism Special for a soul-prism entry", () => {
        const enemy = dropOne("soul-prism");

        expect(vi.mocked(Special)).toHaveBeenCalledTimes(1);
        expect(vi.mocked(Special)).toHaveBeenCalledWith({
            scene: enemy.scene,
            x: 5,
            y: 6,
            source: { entry: "ghoul", drop: "soul-prism" },
            id: "soul-prism",
        });
        expect(vi.mocked(Crafting)).not.toHaveBeenCalled();
    });

    it("drops a biome special by name (#635)", () => {
        const enemy = dropOne("lich-phylactery");

        expect(vi.mocked(Special)).toHaveBeenCalledTimes(1);
        expect(vi.mocked(Special)).toHaveBeenCalledWith({
            scene: enemy.scene,
            x: 5,
            y: 6,
            source: { entry: "ghoul", drop: "lich-phylactery" },
            id: "lich-phylactery",
        });
        expect(vi.mocked(Crafting)).not.toHaveBeenCalled();
    });

    it("drops a SealedScroll of its species for a scroll entry (#1061)", () => {
        vi.mocked(SealedScroll).mockClear();
        const enemy = dropOne("scroll");

        expect(vi.mocked(SealedScroll)).toHaveBeenCalledTimes(1);
        expect(vi.mocked(SealedScroll)).toHaveBeenCalledWith({
            scene: enemy.scene,
            x: 5,
            y: 6,
            source: { entry: "ghoul", drop: "scroll" },
            species: "ghoul",
            boss: false,
        });
        expect(vi.mocked(Crafting)).not.toHaveBeenCalled();
    });

    it("drops a miniboss's SealedScroll as a boss seal of its species (#1061)", () => {
        vi.mocked(SealedScroll).mockClear();
        const enemy = Object.create(Miniboss.prototype) as Miniboss;
        Object.assign(enemy, {
            x: 5,
            y: 6,
            scene: {},
            key: "orc",
            loot_table: [{ name: "scroll", rate: 100, bonus: 0 }],
        });

        enemy.dropLoot();

        expect(vi.mocked(SealedScroll)).toHaveBeenCalledWith(
            expect.objectContaining({
                species: "orc",
                boss: true,
                source: { entry: "miniboss:orc", drop: "scroll" },
            })
        );
    });

    it("drops a PassiveScroll at the mob's loot difficulty, not floored (#894)", () => {
        vi.mocked(PassiveScroll).mockClear();
        vi.mocked(Crafting).mockClear();
        const enemy = Object.create(Enemy.prototype) as Enemy;
        Object.assign(enemy, {
            x: 5,
            y: 6,
            scene: {},
            key: "orc",
            difficulty: 2.5,
            loot_table: [{ name: "passive", rate: 100, bonus: 0 }],
        });

        enemy.dropLoot();

        expect(vi.mocked(PassiveScroll)).toHaveBeenCalledTimes(1);
        expect(vi.mocked(PassiveScroll)).toHaveBeenCalledWith({
            scene: enemy.scene,
            x: 5,
            y: 6,
            source: { entry: "orc", drop: "passive" },
            // On the loot-boost scale, not the stat multiplier (#1153).
            difficulty: lootDifficulty(2.5),
            boss: false,
        });
        expect(vi.mocked(Crafting)).not.toHaveBeenCalled();
    });

    it("drops a miniboss's PassiveScroll with the boss floor (#894)", () => {
        vi.mocked(PassiveScroll).mockClear();
        const enemy = Object.create(Miniboss.prototype) as Miniboss;
        Object.assign(enemy, {
            x: 5,
            y: 6,
            scene: {},
            key: "orc",
            difficulty: 1,
            loot_table: [{ name: "passive", rate: 100, bonus: 0 }],
        });

        enemy.dropLoot();

        expect(vi.mocked(PassiveScroll)).toHaveBeenCalledWith(
            expect.objectContaining({
                boss: true,
                difficulty: 1,
                source: { entry: "miniboss:orc", drop: "passive" },
            })
        );
    });

    it("drops a schematic carrying the mob's tier and coin multiplier", () => {
        vi.mocked(Crafting).mockClear();
        const enemy = Object.create(Enemy.prototype) as Enemy;
        Object.assign(enemy, {
            x: 5,
            y: 6,
            scene: {},
            key: "orc",
            tier: 4,
            coin_multiplier: 2,
            loot_table: [{ name: "schematic", rate: 100, bonus: 0 }],
        });

        enemy.dropLoot();

        expect(vi.mocked(dropSchematic)).toHaveBeenCalledTimes(1);
        expect(vi.mocked(dropSchematic)).toHaveBeenCalledWith({
            scene: enemy.scene,
            x: 5,
            y: 6,
            source: { entry: "orc", drop: "schematic" },
            tier: 4,
            coin_multiplier: 2,
        });
        expect(vi.mocked(Crafting)).not.toHaveBeenCalled();
    });

    it("drops nothing from a minion (#628)", () => {
        [Special, SealedScroll, Crafting].forEach((ctor) => vi.mocked(ctor).mockClear());
        const enemy = Object.create(Enemy.prototype) as Enemy;
        Object.assign(enemy, {
            x: 5,
            y: 6,
            scene: {},
            minion: true,
            loot_table: [
                { name: "special", rate: 100, bonus: 0 },
                { name: "scroll", rate: 100, bonus: 0 },
                { name: "leather", rate: 100, bonus: 0 },
            ],
        });

        enemy.dropLoot();

        expect(vi.mocked(Special)).not.toHaveBeenCalled();
        expect(vi.mocked(SealedScroll)).not.toHaveBeenCalled();
        expect(vi.mocked(Crafting)).not.toHaveBeenCalled();
    });
});

// Summoned minions and split children (#628).
describe("Enemy.makeMinion", () => {
    function scaled() {
        const enemy = Object.create(Enemy.prototype) as Enemy;
        enemy.scaleToDifficulty(
            {
                damage: 10,
                speed: 50,
                range: 40,
                attack_speed: 1.5,
                health_max: 100,
                health_regen_rate: 0,
            },
            1,
            1
        );
        return enemy;
    }

    it("flags the enemy and zeroes its XP, keeping its scaled health", () => {
        const enemy = scaled();
        const health_max = enemy.stats.health_max;

        enemy.makeMinion({});

        expect(enemy.minion).toBe(true);
        expect(enemy.xp).toBe(0);
        expect(enemy.stats.health_max).toBe(health_max);
    });

    it("replaces max health when given", () => {
        const enemy = scaled();

        enemy.makeMinion({ health_max: 30 });

        expect(enemy.base_stats.health_max).toBe(30);
        expect(enemy.stats).toMatchObject({ health_max: 30, health_value: 30 });
    });
});

describe("Enemy stun", () => {
    function makeStunnable(stunned: boolean) {
        const enemy = Object.create(Enemy.prototype) as Enemy;
        const attack = vi.fn();
        const accelerateToObject = vi.fn();
        Object.assign(enemy, {
            state: "spawned",
            x: 0,
            y: 0,
            attack_radius: 100,
            states: { attack: "primed", movement: "chasing" },
            effects: stubEffects({ stun: stunned }),
            health: { update: vi.fn(), getValue: () => 10 },
            body: { setAcceleration: vi.fn(), setVelocity: vi.fn(), maxVelocity: { x: 100 } },
            monster: { freeze: vi.fn(), unfreeze: vi.fn() },
            stats: { speed: 50 },
            target: {},
            setDepth: vi.fn(),
            attack,
            scene: { player: { x: 10, y: 0 }, physics: { accelerateToObject } },
        });
        return { enemy, attack, accelerateToObject };
    }

    it("a stunned enemy halts and neither attacks nor moves", () => {
        const { enemy, attack, accelerateToObject } = makeStunnable(true);

        enemy.update(0, 16);
        enemy.move();

        expect(attack).not.toHaveBeenCalled();
        expect(accelerateToObject).not.toHaveBeenCalled();
        expect(enemy.body.setVelocity).toHaveBeenCalledWith(0, 0);
        expect(enemy.monster.freeze).toHaveBeenCalled();
    });

    it("an unstunned enemy in range attacks", () => {
        const { enemy, attack } = makeStunnable(false);
        Object.assign(enemy, {
            movementAnimationHandler: vi.fn(),
            isInAggroDistance: () => false,
            destination: null,
        });
        enemy.update(0, 16);
        expect(attack).toHaveBeenCalled();
        expect(enemy.monster.unfreeze).toHaveBeenCalled();
    });
});

describe("Enemy depth", () => {
    // BiomeScene.sortCharactersByFeet owns a live enemy's depth (on its feet)
    // and runs after the group update each frame; a write here would be
    // overwritten unseen and still queue a display-list sort.
    it("update does not write the enemy's depth", () => {
        const enemy = Object.create(Enemy.prototype) as Enemy;
        const setDepth = vi.fn();
        Object.assign(enemy, { state: "dead", setDepth });

        enemy.update(0, 16);

        expect(setDepth).not.toHaveBeenCalled();
    });
});

describe("Enemy.movementAnimationHandler", () => {
    it("walks on a vertical path segment and idles immediately on completion", () => {
        const enemy = Object.create(Enemy.prototype) as Enemy;
        const monster = { walk: vi.fn(), idle: vi.fn() };
        const body = { velocity: { x: 0, y: 20 }, setAcceleration: vi.fn(), setVelocity: vi.fn() };
        Object.assign(enemy, { key: "imp", monster, body, states: { movement: "wandering" } });
        enemy.movementAnimationHandler();
        expect(monster.walk).toHaveBeenCalledWith("imp-right-up");
        enemy.setIdle();
        expect(body.setVelocity).toHaveBeenCalledWith(0);
        expect(body.setAcceleration).toHaveBeenCalledWith(0);
        expect(monster.idle).toHaveBeenCalledOnce();
    });
    function makeWalker(vx: number) {
        const enemy = Object.create(Enemy.prototype) as Enemy;
        const monster = { walk: vi.fn(), idle: vi.fn() };
        Object.assign(enemy, { key: "imp", monster, body: { velocity: { x: vx, y: 0 } } });
        return { enemy, monster };
    }

    it.each([
        [-40, "imp-left-down"],
        [40, "imp-right-up"],
    ])("walks with velocity x %d as %s", (vx, anim) => {
        const { enemy, monster } = makeWalker(vx);

        enemy.movementAnimationHandler();

        expect(monster.walk).toHaveBeenCalledWith(anim);
        expect(monster.idle).not.toHaveBeenCalled();
    });

    it("idles when not moving sideways", () => {
        const { enemy, monster } = makeWalker(0);

        enemy.movementAnimationHandler();

        expect(monster.idle).toHaveBeenCalledTimes(1);
        expect(monster.walk).not.toHaveBeenCalled();
    });
});

describe("Enemy.scaleToDifficulty", () => {
    const base = {
        damage: 60,
        health_max: 200,
        speed: 50,
        range: 40,
        attack_speed: 0.98,
        health_regen_rate: 0,
    };

    function scaled(difficulty: number) {
        const enemy = Object.create(Enemy.prototype) as Enemy;
        enemy.scaleToDifficulty({ ...base }, 2, difficulty);
        return enemy;
    }

    it("leaves today's stats, XP and coin value untouched at 1", () => {
        const enemy = scaled(1);
        expect(enemy.stats).toMatchObject({ damage: 60, health_max: 200, health_value: 200 });
        expect(enemy.xp).toBe(Math.round(killXp(200, 1)));
        expect(enemy.coin_multiplier).toBe(2);
        expect(enemy.level).toBe(1);
    });

    it("scales health and damage, starting at full health", () => {
        const enemy = scaled(3);
        expect(enemy.base_stats).toMatchObject({ damage: 180, health_max: 600 });
        expect(enemy.stats.health_value).toBe(600);
        expect(enemy.stats.speed).toBe(50);
        expect(enemy.difficulty).toBe(3);
    });

    it("is worth killXp of its scaled max health at its level (#1153)", () => {
        const at10 = scaled(statMultiplierForLevel(10));
        expect(at10.xp).toBe(Math.round(killXp(at10.stats.health_max, at10.level)));
        expect(scaled(6).xp).toBeGreaterThan(scaled(3).xp);
    });

    it("drops coins and gems worth the creature's multiplier × difficulty", () => {
        expect(scaled(1.5).coin_multiplier).toBe(3);
        expect(scaled(6).coin_multiplier).toBe(12);
    });

    it("shows its area level as its level, whatever its species (#1153)", () => {
        expect(scaled(statMultiplierForLevel(20)).level).toBe(20);
        expect(scaled(statMultiplierForLevel(40)).level).toBe(40);
    });
});

describe("Enemy.scaleSprite", () => {
    it("scales the sprite alone, up from its feet (#631)", () => {
        const enemy = Object.create(Enemy.prototype) as Enemy;
        const monster = { height: 32, y: 0, setScale: vi.fn() };
        const health = { y: -30 };
        const level_label = { y: -31 };
        const setScale = vi.fn();
        const setSize = vi.fn();
        Object.assign(enemy, { monster, health, level_label, setScale, setSize });

        enemy.scaleSprite(2);

        expect(monster.setScale).toHaveBeenCalledWith(2);
        // Bottom edge stays at +16: centre moves up by half the growth.
        expect(monster.y).toBe(-16);
        expect(setScale).not.toHaveBeenCalled();
        expect(setSize).not.toHaveBeenCalled();
        expect([health.y, level_label.y]).toEqual([-30, -31]);
    });
});
