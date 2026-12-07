import type { SpellProjectileConfig } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";

export type ClassType = "warrior" | "cleric" | "mage" | "occultist" | "ranger";
export type CombatType = "melee" | "ranged" | "healer";
// The six base spell schools. Every spell belongs to one (SpellDef.school).
export type SchoolType = "arcane" | "fire" | "light" | "frost" | "earth" | "dark";
// Every base school, in SchoolType order.
export const BASE_SCHOOLS: readonly SchoolType[] = [
    "arcane",
    "fire",
    "light",
    "frost",
    "earth",
    "dark",
];
// The 15 ascended classes, each named by a pair of base classes (ascended_classes).
export type AscendedClass =
    | "knight"
    | "paladin"
    | "enchanter"
    | "death knight"
    | "warden"
    | "priest"
    | "elementalist"
    | "monk"
    | "druid"
    | "wizard"
    | "warlock"
    | "conjurer"
    | "necromancer"
    | "assassin"
    | "hunter";
// Combo schools: one per pairing of two base schools (ascended_schools).
export type AscendedSchoolType =
    | "divine"
    | "holy"
    | "cryo"
    | "smite"
    | "nature"
    | "ki"
    | "flare"
    | "water"
    | "beam"
    | "lava"
    | "blood"
    | "ice"
    | "time"
    | "stone"
    | "undead"
    | "lightning"
    | "fortify"
    | "shadow"
    | "obsidian"
    | "poison"
    | "death";

const class_schools: Record<ClassType, SchoolType[]> = {
    warrior: ["arcane", "fire"],
    cleric: ["light", "fire"],
    mage: ["fire", "frost", "arcane", "earth"],
    occultist: ["frost", "dark"],
    ranger: ["arcane", "earth"],
};

// The schools a base class can learn spells from (docs/specs/ascension.md).
export const classSchools = (name: PlayerName): readonly SchoolType[] =>
    class_schools[name.toLowerCase() as Lowercase<PlayerName>];

// Display name of a school: "fire" → "Fire".
export const schoolLabel = (school: string): string =>
    school.charAt(0).toUpperCase() + school.slice(1);

const ascended_classes: Record<AscendedClass, [ClassType, ClassType]> = {
    knight: ["warrior", "warrior"],
    paladin: ["cleric", "warrior"],
    enchanter: ["mage", "warrior"],
    "death knight": ["occultist", "warrior"],
    warden: ["ranger", "warrior"],
    priest: ["cleric", "cleric"],
    elementalist: ["cleric", "mage"],
    monk: ["cleric", "occultist"],
    druid: ["cleric", "ranger"],
    wizard: ["mage", "mage"],
    warlock: ["mage", "occultist"],
    conjurer: ["mage", "ranger"],
    necromancer: ["occultist", "occultist"],
    assassin: ["occultist", "ranger"],
    hunter: ["ranger", "ranger"],
};

const ascended_schools: Record<AscendedSchoolType, [SchoolType, SchoolType]> = {
    divine: ["light", "light"],
    holy: ["light", "fire"],
    cryo: ["light", "frost"],
    smite: ["light", "arcane"],
    nature: ["light", "earth"],
    ki: ["light", "dark"],
    flare: ["fire", "fire"],
    water: ["fire", "frost"],
    beam: ["fire", "arcane"],
    lava: ["fire", "earth"],
    blood: ["fire", "dark"],
    ice: ["frost", "frost"],
    time: ["frost", "arcane"],
    stone: ["frost", "earth"],
    undead: ["frost", "dark"],
    lightning: ["arcane", "arcane"],
    fortify: ["arcane", "earth"],
    shadow: ["arcane", "dark"],
    obsidian: ["earth", "earth"],
    poison: ["earth", "dark"],
    death: ["dark", "dark"],
};

// Every combo school, in table order.
export const ASCENDED_SCHOOLS = Object.keys(ascended_schools) as AscendedSchoolType[];

// Order-independent pair match. Sorts copies so the tables are never reordered.
export function matchAscended(a: readonly string[], b: readonly string[]): boolean {
    return [...a].sort().join() === [...b].sort().join();
}

export function getSpellSchools(type: ClassType | AscendedClass): string[] {
    if (class_schools.hasOwnProperty(type)) {
        return class_schools[type as ClassType];
    } else if (ascended_classes.hasOwnProperty(type)) {
        return getAscendedSchools(type as AscendedClass);
    } else {
        throw new Error("Error: Not a valid class or ascended class!");
    }
}

export function getAscendedClass(types: ClassType[]): AscendedClass | null {
    for (const ascended in ascended_classes) {
        if (matchAscended(ascended_classes[ascended as AscendedClass], types)) {
            return ascended as AscendedClass;
        }
    }
    return null;
}

export function getAscendedSchools(type: AscendedClass): AnySchool[] {
    const primary_spells = class_schools[ascended_classes[type][0]];
    const secondary_spells = class_schools[ascended_classes[type][1]];

    const spell_map = primary_spells.map((ps) => secondary_spells.map((ss) => [ps, ss]));
    const spells_combos = spell_map.flat();

    const spells = spells_combos.map((spell) => {
        for (const ascended in ascended_schools) {
            if (matchAscended(ascended_schools[ascended as AscendedSchoolType], spell)) {
                return ascended;
            }
        }
        return null;
    });

    // Every entry is a SchoolType or an ascended_schools key.
    return uniqEs6(spells.concat(secondary_spells).concat(primary_spells).sort()) as AnySchool[];
}

function uniqEs6(arrArg: (string | null)[]): string[] {
    return arrArg.filter((elem, pos, arr) => {
        return elem !== null && arr.indexOf(elem) === pos;
    }) as string[];
}

// Any school a character can have: a base school or a combo school.
export type AnySchool = SchoolType | AscendedSchoolType;

// The persisted ascension (docs/specs/ascension.md → Save format). `character`
// stays the base class; `second` is the class picked at the altar.
export interface Ascension {
    class: AscendedClass;
    second: PlayerName;
}

// Player level at which ascension opens (docs/specs/ascension.md).
export const ASCENSION_LEVEL = 50;

export type AscendedResource = "Rage" | "Mana" | "Energy";

export interface AutoAttackProfile {
    type: "melee" | "ranged";
    range: number;
}

// Reuse the existing basic-attack projectile for ascended ranged attacks.
const AUTO_ATTACK_PROJECTILE: SpellProjectileConfig = {
    key: "multishot-effect",
    frame: 0,
    speed: 500,
};

export interface AscendedClassDef {
    // Fixed per ascended class, replacing the base class's resource.
    resource: AscendedResource;
    // Spritesheet texture key baked by scripts/build-player-sheets.ts (#645).
    texture: string;
    autoAttack: AutoAttackProfile;
}

// Per-ascended-class identity (docs/specs/ascension.md → Ascended classes).
export const ASCENDED_CLASS_DEFS: Record<AscendedClass, AscendedClassDef> = {
    knight: { resource: "Rage", texture: "knight", autoAttack: { type: "melee", range: 40 } },
    paladin: { resource: "Mana", texture: "paladin", autoAttack: { type: "melee", range: 40 } },
    "death knight": {
        resource: "Rage",
        texture: "death-knight",
        autoAttack: { type: "melee", range: 40 },
    },
    enchanter: {
        resource: "Mana",
        texture: "enchanter",
        autoAttack: { type: "ranged", range: 80 },
    },
    warden: { resource: "Energy", texture: "warden", autoAttack: { type: "ranged", range: 120 } },
    priest: { resource: "Mana", texture: "priest", autoAttack: { type: "ranged", range: 80 } },
    elementalist: {
        resource: "Mana",
        texture: "elementalist",
        autoAttack: { type: "ranged", range: 80 },
    },
    monk: { resource: "Energy", texture: "monk", autoAttack: { type: "melee", range: 40 } },
    druid: { resource: "Mana", texture: "druid", autoAttack: { type: "ranged", range: 80 } },
    wizard: { resource: "Mana", texture: "wizard", autoAttack: { type: "ranged", range: 80 } },
    warlock: { resource: "Mana", texture: "warlock", autoAttack: { type: "ranged", range: 80 } },
    conjurer: { resource: "Mana", texture: "conjurer", autoAttack: { type: "ranged", range: 80 } },
    necromancer: {
        resource: "Mana",
        texture: "necromancer",
        autoAttack: { type: "ranged", range: 80 },
    },
    assassin: { resource: "Energy", texture: "assassin", autoAttack: { type: "melee", range: 40 } },
    hunter: { resource: "Energy", texture: "hunter", autoAttack: { type: "ranged", range: 120 } },
};

export const ASCENDED_CLASSES = Object.keys(ASCENDED_CLASS_DEFS) as AscendedClass[];

export const isAscendedClass = (value: unknown): value is AscendedClass =>
    typeof value === "string" && Object.prototype.hasOwnProperty.call(ASCENDED_CLASS_DEFS, value);

const toClassType = (name: PlayerName): ClassType => name.toLowerCase() as ClassType;

// The ascended class a base + second class make: Warrior + Cleric → "paladin".
export const ascendedClassFor = (base: PlayerName, second: PlayerName): AscendedClass => {
    const ascended = getAscendedClass([toClassType(base), toClassType(second)]);
    // Every pair of the 5 base classes is in ascended_classes (tested).
    if (!ascended) throw new Error(`No ascended class for ${base} × ${second}`);
    return ascended;
};

// The resource and sprite texture the Player uses: the ascended class's when
// ascended, else the base class's own (`texture` = its sheet, `classification`).
export const playerLook = (
    texture: string,
    resource_type: string | undefined,
    ascension: Ascension | null
): { texture: string; resource_type: string | undefined } =>
    ascension
        ? {
              texture: ASCENDED_CLASS_DEFS[ascension.class].texture,
              resource_type: ASCENDED_CLASS_DEFS[ascension.class].resource,
          }
        : { texture, resource_type };

// Display title: "death knight" → "Death Knight".
export const ascendedTitle = (type: AscendedClass): string =>
    type.replace(/\b\w/g, (c) => c.toUpperCase());

// Every school the character has: its base class's when not ascended, else the
// ascended class's (both classes' base schools + their combo schools).
export const playerSchools = (
    character: PlayerName,
    ascension: Ascension | null
): readonly AnySchool[] =>
    ascension ? getAscendedSchools(ascension.class) : classSchools(character);

// The two base schools a combo school pairs; a base school pairs with itself.
export const schoolParents = (school: AnySchool): readonly [SchoolType, SchoolType] =>
    Object.prototype.hasOwnProperty.call(ascended_schools, school)
        ? ascended_schools[school as AscendedSchoolType]
        : [school as SchoolType, school as SchoolType];

// The ascended class owns its attack delivery, independent of the starting class.
// Null restores the base attack when leaving ascension.
export const playerAttackProjectile = (
    base: SpellProjectileConfig | undefined,
    ascension: Ascension | null
): SpellProjectileConfig | undefined => {
    if (!ascension) return base;
    return ASCENDED_CLASS_DEFS[ascension.class].autoAttack.type === "ranged"
        ? AUTO_ATTACK_PROJECTILE
        : undefined;
};
