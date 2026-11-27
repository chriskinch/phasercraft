import { afterEach, describe, expect, it, vi } from "vitest";
import { Events } from "phaser";
import Player from "@entities/Player/Player";
import Enemy from "@entities/Enemy/Enemy";
import { PLAYER_DAMAGE_DEALT, WEAPON_SOURCE, spellSource } from "@entities/Enemy/events";
import type { DamageSource } from "@entities/Enemy/events";
import type { ActiveEffect } from "@entities/Effects/Effects";
import { playerAugments } from "@helpers/playerAugments";
import store from "@store";
import { loadGame } from "@store/gameReducer";
import { ABILITY_SLOTS } from "@/types/game";
import type { PassiveType, SpellType } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";
import { applySpellHitAugments } from "./spellHitAugments";

vi.mock("@entities/Weapons/Projectile", () => ({ default: vi.fn() }));
vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));

// Kindling (#909, docs/specs/passives.md → Augment hook pattern): a fire
// spell's direct hit applies a 2 s burn, never over an existing burn. Real
// store and resolver; Phaser mocked at the entity seam (fake banes).

const slots = <T>(...ids: (T | null)[]): (T | null)[] => [
    ...ids,
    ...Array<null>(ABILITY_SLOTS - ids.length).fill(null),
];

function equip(passives: PassiveType[], character: PlayerName = "Mage") {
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
    equip([]);
    vi.restoreAllMocks();
});

const KINDLING_BURN = { kind: "burn", source: "player", damage: 20, durationMs: 2000 };

function makeTarget({ burning = false } = {}) {
    return { banes: { hasDot: vi.fn(() => burning), applyDot: vi.fn() } };
}

function hitBy(source: DamageSource, target = makeTarget()) {
    applySpellHitAugments(
        { target, amount: 10, power: 10, type: "magic", crit: false, source },
        playerAugments
    );
    return target;
}

describe("applySpellHitAugments (Kindling)", () => {
    it("a fire spell hit applies a 2 s burn when Kindling is equipped", () => {
        equip(["Kindling"]);
        const target = hitBy(spellSource("Fireball"));
        expect(target.banes.hasDot).toHaveBeenCalledWith("burn");
        expect(target.banes.applyDot).toHaveBeenCalledExactlyOnceWith(KINDLING_BURN);
    });

    it("does nothing without Kindling, or when it is inactive (school lost)", () => {
        equip(["InnerBlaze"]);
        expect(hitBy(spellSource("Fireball")).banes.applyDot).not.toHaveBeenCalled();
        // Occultist has no fire school: the equipped epic is inactive.
        equip(["Kindling"], "Occultist");
        expect(hitBy(spellSource("Fireball")).banes.applyDot).not.toHaveBeenCalled();
    });

    it("never replaces a burn: an already-burning target is left unchanged", () => {
        equip(["Kindling"]);
        const target = hitBy(spellSource("Fireball"), makeTarget({ burning: true }));
        expect(target.banes.applyDot).not.toHaveBeenCalled();
    });

    it.each<SpellType>(["Frostbolt", "Immolate"])(
        "a non-fire (%s: frost, flare) spell hit applies nothing",
        (spell) => {
            equip(["Kindling"]);
            expect(hitBy(spellSource(spell)).banes.applyDot).not.toHaveBeenCalled();
        }
    );

    it.each<DamageSource>([
        WEAPON_SOURCE,
        { kind: "dot", id: "burn" },
        { kind: "minion" },
        { kind: "thorns" },
        { kind: "spell" },
    ])("ignores a hit that isn't a named player spell (%o)", (source) => {
        equip(["Kindling"]);
        expect(hitBy(source).banes.applyDot).not.toHaveBeenCalled();
    });
});

describe("Player wiring", () => {
    // A real Enemy.hit emitting PLAYER_DAMAGE_DEALT to the player's listener.
    function setup() {
        const events = new Events.EventEmitter();
        const player = Object.create(Player.prototype) as Player;
        events.on(PLAYER_DAMAGE_DEALT, player.spellHitAugments, player);
        const enemy = Object.create(Enemy.prototype) as Enemy;
        let hp = 1000;
        const banes = makeTarget().banes;
        Object.assign(enemy, {
            alive: true,
            scene_events: events,
            banes,
            health: {
                getValue: () => hp,
                adjustValue: (adj: number) => (hp += adj),
            },
        });
        return { enemy, banes };
    }

    it("a fire spell's Enemy.hit burns the enemy", () => {
        equip(["Kindling"]);
        const { enemy, banes } = setup();
        enemy.hit({ power: 30, type: "magic", source: spellSource("Fireball") });
        expect(banes.applyDot).toHaveBeenCalledExactlyOnceWith(KINDLING_BURN);
    });

    it("DoT ticks don't trigger it (hits only)", () => {
        equip(["Kindling"]);
        const { enemy, banes } = setup();
        const tick = {
            def: { id: "burn", tick: { type: "burn" } },
            source: "player",
        } as unknown as ActiveEffect;
        enemy.dotTick(tick, 20);
        expect(banes.applyDot).not.toHaveBeenCalled();
    });

    it("cleanup() releases the listener", () => {
        const off = vi.fn();
        const player = Object.create(Player.prototype) as Player;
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
        expect(off).toHaveBeenCalledWith(PLAYER_DAMAGE_DEALT, player.spellHitAugments, player);
    });
});
