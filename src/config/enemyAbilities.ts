import enemyTypes from "@config/enemies";
import type { AbilityDef, AbilityKind, AbilityOf } from "@/types/game";
import { BANE_DEFS, BANE_KINDS, type BaneKind } from "@entities/UI/baneDefs";

// Pure data side of the enemy ability framework (#622): per-kind validation of
// the `abilities` entries in config/enemies/, and how promotion to miniboss scales
// each kind's params. The Phaser side (attach/release) is the registry in
// @entities/Enemy/abilities. Both are mapped over `AbilityKind`, so a new kind
// in the `AbilityDef` union does not compile until it has an entry in each.

// How promotion to miniboss scales ability params (agreed 2026-10-10, #620):
// aura and death-blast radius ×1.5; summon count +1 and summon cap ×2. Other
// kinds are unscaled unless added here. The kinds themselves land in later
// stories (aura #626, death blast #627, summon #628, support #629); their
// scalers read these.
export const MINIBOSS_ABILITY_SCALING = {
    radius: 1.5,
    summon_count_bonus: 1,
    summon_cap: 2,
} as const;

export const scaleMinibossRadius = (radius: number): number =>
    radius * MINIBOSS_ABILITY_SCALING.radius;
export const scaleMinibossSummonCount = (count: number): number =>
    count + MINIBOSS_ABILITY_SCALING.summon_count_bonus;
export const scaleMinibossSummonCap = (cap: number): number =>
    Math.round(cap * MINIBOSS_ABILITY_SCALING.summon_cap);

type AbilityScaler<K extends AbilityKind> = (def: AbilityOf<K>) => AbilityOf<K>;
export type AbilityScalers = { [K in AbilityKind]: AbilityScaler<K> };

export const MINIBOSS_ABILITY_SCALERS: AbilityScalers = {
    // A self-buff: the threshold and multiplier stay the creature's own.
    enrage: (def) => ({ ...def }),
    // Support auras (#629): radius ×1.5, like every radius-based kind.
    haste: (def) => ({ ...def, radius: scaleMinibossRadius(def.radius) }),
    shieldAllies: (def) => ({ ...def, radius: scaleMinibossRadius(def.radius) }),
    // A keep-away distance, not an area of effect: unscaled.
    flee: (def) => ({ ...def }),
    summon: (def) => ({
        ...def,
        count: scaleMinibossSummonCount(def.count),
        cap: scaleMinibossSummonCap(def.cap),
    }),
    // Not in the agreed scaling: a promoted splitter splits as its creature does.
    split: (def) => ({ ...def }),
    deathBlast: (def) => ({ ...def, radius: scaleMinibossRadius(def.radius) }),
    aura: (def) => ({ ...def, radius: scaleMinibossRadius(def.radius) }),
    // Not in the agreed miniboss factors (#620): unscaled pending a balance call.
    onHit: (def) => ({ ...def }),
    // Not in the agreed miniboss factors (#620): unscaled pending a balance call.
    steal: (def) => ({ ...def }),
    // Miniboss move changes (windups 10% shorter, an extra move) land in #1176.
    signature: (def) => ({ ...def }),
};

/** A promoted copy of `def`, scaled by its kind's scaler. Never mutates `def`. */
export function scaleAbilityForMiniboss<K extends AbilityKind>(
    def: AbilityOf<K>,
    scalers: AbilityScalers = MINIBOSS_ABILITY_SCALERS
): AbilityOf<K> {
    // TypeScript cannot correlate `scalers[def.kind]` with `def` across the
    // union; the mapped type guarantees the pairing.
    const scale = scalers[def.kind] as unknown as AbilityScaler<K>;
    return scale(def);
}

export function scaleAbilitiesForMiniboss(
    abilities: AbilityDef[],
    scalers: AbilityScalers = MINIBOSS_ABILITY_SCALERS
): AbilityDef[] {
    return abilities.map((def) => scaleAbilityForMiniboss(def, scalers));
}

// --- Validation --------------------------------------------------------------

type AbilityValidator = (def: Record<string, unknown>) => string[];

const isFiniteNumber = (value: unknown): value is number =>
    typeof value === "number" && Number.isFinite(value);
const isPositive = (value: unknown): value is number => isFiniteNumber(value) && value > 0;

const isPositiveInteger = (value: unknown): value is number =>
    isFiniteNumber(value) && Number.isInteger(value) && value > 0;

// Minions are spawned by species id, so it must name a creature in config/enemies/.
const speciesErrors = (kind: string, species: unknown): string[] =>
    typeof species === "string" && Object.prototype.hasOwnProperty.call(enemyTypes, species)
        ? []
        : [`${kind}.species must be a species in config/enemies/`];
const isBaneKind = (value: unknown): value is BaneKind =>
    (BANE_KINDS as readonly unknown[]).includes(value);

export const ABILITY_VALIDATORS: { [K in AbilityKind]: AbilityValidator } = {
    enrage: (def) => {
        const errors: string[] = [];
        if (!isFiniteNumber(def.threshold) || def.threshold <= 0 || def.threshold >= 1)
            errors.push("enrage.threshold must be a number between 0 and 1 (exclusive)");
        if (!isFiniteNumber(def.speed) || def.speed <= 0)
            errors.push("enrage.speed must be a positive number");
        return errors;
    },
    haste: (def) => {
        const errors: string[] = [];
        if (!isPositive(def.radius)) errors.push("haste.radius must be a positive number");
        if (!isFiniteNumber(def.speed) || def.speed < 1)
            errors.push("haste.speed must be a multiplier of at least 1");
        if (!isFiniteNumber(def.attack_speed) || def.attack_speed < 1)
            errors.push("haste.attack_speed must be a multiplier of at least 1");
        return errors;
    },
    shieldAllies: (def) => {
        const errors: string[] = [];
        if (!isPositive(def.radius)) errors.push("shieldAllies.radius must be a positive number");
        if (!isPositive(def.interval))
            errors.push("shieldAllies.interval must be a positive number of seconds");
        if (!isFiniteNumber(def.amount) || def.amount <= 0 || def.amount > 1)
            errors.push("shieldAllies.amount must be a fraction of max health in (0, 1]");
        return errors;
    },
    flee: (def) => (isPositive(def.distance) ? [] : ["flee.distance must be a positive number"]),
    summon: (def) => {
        const errors = speciesErrors("summon", def.species);
        if (!isPositiveInteger(def.count)) errors.push("summon.count must be a positive integer");
        if (!isFiniteNumber(def.interval) || def.interval <= 0)
            errors.push("summon.interval must be a positive number of seconds");
        if (
            def.initial_delay !== undefined &&
            (!isPositive(def.initial_delay) ||
                (isFiniteNumber(def.interval) && def.initial_delay > def.interval))
        )
            errors.push("summon.initial_delay must be positive and no greater than interval");
        if (!isPositiveInteger(def.cap)) errors.push("summon.cap must be a positive integer");
        return errors;
    },
    split: (def) => {
        const errors = speciesErrors("split", def.species);
        if (!isPositiveInteger(def.count)) errors.push("split.count must be a positive integer");
        if (!isFiniteNumber(def.scale) || def.scale <= 0)
            errors.push("split.scale must be a positive number");
        if (!isFiniteNumber(def.hp) || def.hp <= 0 || def.hp > 1)
            errors.push("split.hp must be a number in (0, 1]");
        return errors;
    },
    deathBlast: (def) => {
        const errors: string[] = [];
        if (!isFiniteNumber(def.radius) || def.radius <= 0)
            errors.push("deathBlast.radius must be a positive number");
        if (!isFiniteNumber(def.damage) || def.damage < 0)
            errors.push("deathBlast.damage must be a non-negative number");
        if (def.fuse_ms !== undefined && (!isFiniteNumber(def.fuse_ms) || def.fuse_ms < 0))
            errors.push("deathBlast.fuse_ms must be a non-negative number");
        if (def.bane !== undefined) {
            const bane = def.bane as { kind?: unknown } | null;
            const known = BANE_KINDS as readonly unknown[];
            if (typeof bane !== "object" || bane === null || !known.includes(bane.kind))
                errors.push(`deathBlast.bane.kind must be one of ${BANE_KINDS.join(", ")}`);
        }
        return errors;
    },
    aura: (def) => {
        const errors: string[] = [];
        if (!isFiniteNumber(def.radius) || def.radius <= 0)
            errors.push("aura.radius must be a positive number");
        if (!isFiniteNumber(def.damage) || def.damage < 0)
            errors.push("aura.damage must be a non-negative number");
        if (!isFiniteNumber(def.intervalMs) || def.intervalMs <= 0)
            errors.push("aura.intervalMs must be a positive number");
        if (def.bane !== undefined) errors.push(...validateBaneRequest(def.bane));
        return errors;
    },
    onHit: (def) => {
        const errors: string[] = [];
        if (!isBaneKind(def.bane))
            errors.push(`onHit.bane must be one of ${BANE_KINDS.join(", ")}`);
        if (!isFiniteNumber(def.chance) || def.chance <= 0 || def.chance > 1)
            errors.push("onHit.chance must be a number in (0, 1]");
        if (
            def.durationMs !== undefined &&
            (!isFiniteNumber(def.durationMs) || def.durationMs <= 0)
        )
            errors.push("onHit.durationMs must be a positive number");
        if (def.every !== undefined && !isPositiveInteger(def.every))
            errors.push("onHit.every must be a positive integer");
        if (def.magnitude !== undefined && (!isFiniteNumber(def.magnitude) || def.magnitude <= 0))
            errors.push("onHit.magnitude must be a positive number");
        else if (
            isBaneKind(def.bane) &&
            !BANE_DEFS[def.bane].tick &&
            isFiniteNumber(def.magnitude) &&
            def.magnitude > 1
        )
            errors.push(
                "onHit.magnitude must be at most 1 for stat banes (a fraction of the stat)"
            );
        return errors;
    },
    steal: (def) => {
        const errors: string[] = [];
        if (!isFiniteNumber(def.fraction) || def.fraction <= 0 || def.fraction > 1)
            errors.push("steal.fraction must be a number in (0, 1]");
        if (!isPositiveInteger(def.max)) errors.push("steal.max must be a positive integer");
        if (!isPositiveInteger(def.count)) errors.push("steal.count must be a positive integer");
        if (!isFiniteNumber(def.cooldown) || def.cooldown < 0)
            errors.push("steal.cooldown must be a non-negative number of seconds");
        if (!isPositive(def.distance)) errors.push("steal.distance must be a positive number");
        return errors;
    },
    signature: (def) => validateSignature(def),
};

const ZONE_SHAPES = ["circle", "line", "cone", "halfCircle", "ring", "fan"];
const CONTROL_EFFECTS = ["stun", "root"];

function validateSignature(def: Record<string, unknown>): string[] {
    const errors: string[] = [];
    const optionalPositive = (key: string): void => {
        if (def[key] !== undefined && !isPositive(def[key]))
            errors.push(`signature.${key} must be a positive number`);
    };
    if (typeof def.name !== "string" || def.name === "")
        errors.push("signature.name must be a non-empty string");
    if (!ZONE_SHAPES.includes(def.shape as string))
        errors.push(`signature.shape must be one of ${ZONE_SHAPES.join(", ")}`);
    if (!isPositive(def.size)) errors.push("signature.size must be a positive number");
    ["width", "spread", "gap", "reach"].forEach(optionalPositive);
    if (def.count !== undefined && !isPositiveInteger(def.count))
        errors.push("signature.count must be a positive integer");
    if (def.at !== undefined && def.at !== "self" && def.at !== "target")
        errors.push('signature.at must be "self" or "target"');
    if (!isPositive(def.windup))
        errors.push("signature.windup must be a positive number of seconds");
    if (!isPositive(def.damage)) errors.push("signature.damage must be a positive multiplier");
    const cd = def.cooldown;
    if (
        !Array.isArray(cd) ||
        cd.length !== 2 ||
        !isPositive(cd[0]) ||
        !isPositive(cd[1]) ||
        (cd[0] as number) > (cd[1] as number)
    )
        errors.push("signature.cooldown must be [min, max] positive seconds, min ≤ max");
    if (def.charge !== undefined && (typeof def.charge !== "boolean" || def.shape !== "line"))
        errors.push("signature.charge must be a boolean, on a line zone only");
    if (def.blink !== undefined && typeof def.blink !== "boolean")
        errors.push("signature.blink must be a boolean");
    if (def.blink === true && def.charge === true)
        errors.push("signature.blink and signature.charge can't both be set");
    if (def.effect !== undefined) {
        const effect = def.effect as Record<string, unknown> | null;
        const kind = effect?.kind;
        if (typeof effect !== "object" || effect === null) {
            errors.push("signature.effect must be an object");
        } else if (CONTROL_EFFECTS.includes(kind as string)) {
            if (!isPositive(effect.seconds))
                errors.push(`signature.effect.seconds must be a positive number for ${kind}`);
        } else if (isBaneKind(kind)) {
            if (effect.seconds !== undefined && !isPositive(effect.seconds))
                errors.push("signature.effect.seconds must be a positive number");
            if (effect.magnitude !== undefined && !isPositive(effect.magnitude))
                errors.push("signature.effect.magnitude must be a positive number");
        } else {
            errors.push("signature.effect.kind must be stun, root or a bane kind");
        }
    }
    return errors;
}

// A bane from JSON: a known kind, optionally a positive durationMs. Stat and
// tick overrides stay in code (BANE_DEFS); stats are functions JSON cannot hold.
function validateBaneRequest(bane: unknown): string[] {
    if (typeof bane !== "object" || bane === null) return ["aura.bane must be an object"];
    const { kind, durationMs, ...rest } = bane as Record<string, unknown>;
    const errors: string[] = [];
    if (!(BANE_KINDS as readonly unknown[]).includes(kind))
        errors.push(`aura.bane.kind must be one of ${BANE_KINDS.join(", ")}`);
    if (durationMs !== undefined && (!isFiniteNumber(durationMs) || durationMs <= 0))
        errors.push("aura.bane.durationMs must be a positive number");
    if (Object.keys(rest).length > 0)
        errors.push(`aura.bane has unsupported fields: ${Object.keys(rest).join(", ")}`);
    return errors;
}

export const isAbilityKind = (kind: unknown): kind is AbilityKind =>
    typeof kind === "string" && Object.prototype.hasOwnProperty.call(ABILITY_VALIDATORS, kind);

/**
 * Problems with one raw `abilities` entry (as read from config/enemies/, where
 * JSON typing widens `kind` to string); empty when it is a valid AbilityDef.
 */
export function validateAbility(def: unknown): string[] {
    if (typeof def !== "object" || def === null) return ["ability must be an object"];
    const entry = def as Record<string, unknown>;
    if (!isAbilityKind(entry.kind)) return [`unknown ability kind: ${String(entry.kind)}`];
    return ABILITY_VALIDATORS[entry.kind](entry);
}
