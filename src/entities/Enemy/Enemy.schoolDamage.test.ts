import { afterEach, describe, expect, it, vi } from "vitest";
import { Events } from "phaser";
import Enemy from "./Enemy";
import { PLAYER_DAMAGE_DEALT, THORNS_SOURCE, WEAPON_SOURCE, spellSource } from "./events";
import store from "@store";
import { loadGame } from "@store/gameReducer";
import { ABILITY_SLOTS } from "@/types/game";
import type { PassiveType, SpellType } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";

vi.mock("@entities/Weapons/Projectile", () => ({ default: vi.fn() }));
vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));

// Inner Blaze (#910): fire damage +10%, in the one sink for damage dealt to an
// enemy (`Enemy.hit`), keyed by the hit's source (a player spell) and that
// spell's exact school. Real store and resolver; Phaser mocked at the entity
// seam (a prototype instance with a fake health and a real emitter).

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

function makeEnemy(hp = 1000) {
    const events = new Events.EventEmitter();
    const enemy = Object.create(Enemy.prototype) as Enemy;
    let value = hp;
    const health = {
        getValue: () => value,
        adjustValue: vi.fn((adj: number) => {
            value = Math.max(0, value + adj);
        }),
    };
    Object.assign(enemy, { alive: true, x: 0, y: 0, scene_events: events, health });
    return { enemy, events, health };
}

const dealt = (health: ReturnType<typeof makeEnemy>["health"]) =>
    health.adjustValue.mock.calls.map(([adj]) => -adj);

describe("fire damage (Inner Blaze)", () => {
    it.each<SpellType>(["Fireball", "Consecration", "Retaliation"])(
        "a %s hit deals +10% with Inner Blaze equipped",
        (spell) => {
            const { enemy, health } = makeEnemy();
            enemy.hit({ power: 100, type: "magic", source: spellSource(spell) });
            equip(["InnerBlaze"]);
            enemy.hit({ power: 100, type: "magic", source: spellSource(spell) });
            const [plain, boosted] = dealt(health);
            expect(plain).toBe(100);
            expect(boosted).toBeCloseTo(110);
        }
    );

    it("stacks multiplicatively with the crit damage passive and reports the boosted power", () => {
        equip(["InnerBlaze", "Assassin"]);
        const { enemy, events, health } = makeEnemy();
        const seen = vi.fn();
        events.on(PLAYER_DAMAGE_DEALT, seen);
        enemy.hit({ power: 100, type: "magic", crit: true, source: spellSource("Fireball") });
        // ×1.2 crit damage × 1.1 fire damage.
        expect(dealt(health)[0]).toBeCloseTo(132);
        expect(seen.mock.calls[0]![0]).toMatchObject({ power: expect.closeTo(132) as number });
    });

    it("leaves combo-school and other-school spells alone", () => {
        equip(["InnerBlaze"]);
        const { enemy, health } = makeEnemy();
        // Immolate is flare (fire + fire), Undertow water (fire + frost),
        // Frostbolt frost, Smite light.
        for (const spell of ["Immolate", "Undertow", "Frostbolt", "Smite"] as const) {
            enemy.hit({ power: 100, type: "magic", source: spellSource(spell) });
        }
        expect(dealt(health)).toEqual([100, 100, 100, 100]);
    });

    it("leaves weapon, DoT, minion, thorns and enemy-credited hits alone", () => {
        equip(["InnerBlaze"]);
        const { enemy, health } = makeEnemy();
        enemy.hit({ power: 100, source: WEAPON_SOURCE });
        enemy.hit({ power: 100, source: { kind: "dot", id: "burn" } });
        enemy.hit({ power: 100, by: { killer: "minion", tags: [] } });
        enemy.hit({ power: 100, source: THORNS_SOURCE });
        enemy.hit({
            power: 100,
            source: spellSource("Fireball"),
            by: { killer: "enemy", tags: ["death-blast"] },
        });
        // A spell source with no spell id (unnamed) has no school.
        enemy.hit({ power: 100, source: spellSource() });
        expect(dealt(health)).toEqual([100, 100, 100, 100, 100, 100]);
    });

    it("does nothing without Inner Blaze, or when it is inactive (school lost)", () => {
        equip(["Kindling"]);
        const { enemy, health } = makeEnemy();
        enemy.hit({ power: 100, source: spellSource("Fireball") });
        // An Occultist has no fire school: the equipped epic is inactive.
        equip(["InnerBlaze"], "Occultist" as PlayerName);
        enemy.hit({ power: 100, source: spellSource("Fireball") });
        expect(dealt(health)).toEqual([100, 100]);
    });
});
