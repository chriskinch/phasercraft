import type { PlayerName } from "@entities/Player/AssignClass";

export type ClassType = "warrior" | "cleric" | "mage" | "occultist" | "ranger";
export type CombatType = "melee" | "ranged" | "healer";
// The six base spell schools. Every spell belongs to one (SpellDef.school).
export type SchoolType = "arcane" | "fire" | "light" | "frost" | "earth" | "dark";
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

export interface AscendedClassDef {
    // Fixed per ascended class, replacing the base class's resource.
    resource: AscendedResource;
    // Spritesheet texture key baked by scripts/build-player-sheets.ts (#645).
    texture: string;
}

// Per-ascended-class identity (docs/specs/ascension.md → Ascended classes).
export const ASCENDED_CLASS_DEFS: Record<AscendedClass, AscendedClassDef> = {
    knight: { resource: "Rage", texture: "knight" },
    paladin: { resource: "Mana", texture: "paladin" },
    "death knight": { resource: "Rage", texture: "death-knight" },
    enchanter: { resource: "Mana", texture: "enchanter" },
    warden: { resource: "Energy", texture: "warden" },
    priest: { resource: "Mana", texture: "priest" },
    elementalist: { resource: "Mana", texture: "elementalist" },
    monk: { resource: "Energy", texture: "monk" },
    druid: { resource: "Mana", texture: "druid" },
    wizard: { resource: "Mana", texture: "wizard" },
    warlock: { resource: "Mana", texture: "warlock" },
    conjurer: { resource: "Mana", texture: "conjurer" },
    necromancer: { resource: "Mana", texture: "necromancer" },
    assassin: { resource: "Energy", texture: "assassin" },
    hunter: { resource: "Energy", texture: "hunter" },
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
