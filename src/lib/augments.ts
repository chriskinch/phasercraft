import { PASSIVE_DEFS } from "@/types/game";
import type { AnySchool, SchoolType } from "@/config/classes";
import type { AugmentId, AugmentParams, EpicAugmentId, SchoolBonusParams } from "@/types/augments";

// The augment hook (docs/specs/passives.md → Data model, F7): pure and
// Phaser-free. A spell asks `hasAugment(id)` and reads `augmentParams(id)`
// against the active augments (`resolvePassives().augments`, which already
// leaves out inactive passives). Epic augments are school-wide and filtered by
// exact school; legendary ones name an ability through their passive. No spell
// names here: ids are passive-named.

// Every augment's tunable numbers, from the catalogue. PLACEHOLDER values: each
// epic / legendary story consumes and tunes its own.
export const AUGMENT_PARAMS: { readonly [K in AugmentId]: AugmentParams<K> } = {
    // Epic
    resonance: { schoolCostReductionPct: 15 },
    leyline: { cooldownCutSec: 0.5 },
    // burnTickDamage = the default enemy burn tick (ENEMY_DOT_DEFS.burn).
    kindling: { burnDurationSec: 2, burnTickDamage: 20 },
    innerBlaze: { schoolBoonDurationPct: 25, schoolDamagePct: 10 },
    radiance: { shieldMaxHpPct: 10 },
    devotion: { damageReductionPct: 3, durationSec: 3, maxStacks: 3 },
    deepChill: { schoolSlowStrengthPct: 40, schoolSlowDurationPct: 50 },
    brittle: { schoolSlowedCritChance: 15 },
    rootbound: { schoolRootDurationPct: 30, schoolSummonStatsPct: 20 },
    stonehide: { shieldMaxHpPct: 5 },
    hunger: { schoolHealthCostReductionPct: 25, schoolLifestealPct: 10 },
    gravePact: { minionDurationPct: 25, killExtendSec: 0.25 },
    // Legendary
    truestrike: { extraPierce: 2, throughPx: 400 },
    huntersPatience: { windUpReductionPct: 50, fullHealthDamagePct: 50 },
    aftershock: { delaySec: 1, damagePct: 50 },
    faultLine: { radiusPct: 40, extraTargets: 3 },
    unstoppable: { hitRadiusPx: 28, overshootPx: 80 },
    momentum: { killWindowSec: 2 },
    tunnelVision: { extendSec: 0.5, maxExtendSec: 3 },
    afterimage: { bonusSharePct: 50, durationSec: 6 },
    surge: {},
    echo: { cooldownCutSec: 1 },
    // The blast hits enemies within `radiusPx` of the player.
    shatterguard: { absorbReductionPct: 40, blastPct: 100, radiusPx: 150 },
    layeredWard: { charges: 2 },
    splitArrows: { extraTargets: 2 },
    ricochet: { bounces: 1, bounceDamagePct: 50, bounceRange: 150 },
    // The extra spins cost Whirlwind `cooldownAddSec` more cooldown.
    cyclone: { spins: 3, durationSec: 1.5, cooldownAddSec: 1 },
    lacerate: { maxStacks: 5 },
    hallowedTrail: { radiusReductionPct: 25 },
    sanctifiedGround: { radiusPct: 30, burnDurationSec: 2, burnTickDamage: 10 },
    bloodlust: { extendSec: 1, maxExtendSec: 5 },
    berserk: { healthThresholdPct: 40, bonusMultiplier: 2 },
    explosive: { splashPct: 60, splashRadius: 70 },
    twinFlame: { damagePct: 60 },
    overcharge: { bonusPct: 50, healthDrainPctPerSec: 3 },
    sharedPower: { minionBonusPct: 100 },
    // Same burn as Kindling (the default enemy burn tick).
    burningRetort: { burnDurationSec: 2, burnTickDamage: 20 },
    vengeance: { storePct: 50, novaRadius: 140 },
    steadfast: { shieldPct: 30, shieldMaxHpPct: 10 },
    zeal: { rangePx: 200 },
    swiftPrayer: { healingReductionPct: 20 },
    overflow: { radiusPx: 150, damagePct: 100 },
    chainOfLight: { jumps: 2, jumpPct: 70, jumpRange: 150 },
    judgement: { healMultiplier: 2, shieldMaxHpPct: 15 },
    // How far the bolt flies on past its target, piercing all in its path.
    glacialSpike: { throughPx: 200 },
    frozenSolid: { freezeSec: 1 },
    bedrock: { extraCharges: 4, damageReductionPctPerCharge: 1 },
    quakeShell: { stunSec: 1, radius: 100 },
    caltrops: { traps: 2, damagePct: 100 },
    barbedNet: { spreadRadius: 60 },
    packLeader: { beasts: 2, statsPct: 60 },
    // Command heals each beast `healPct` % of its max health and makes it
    // taunt its target and every enemy within `tauntRadiusPx` for `tauntSec`
    // (a CC: boss resistance halves it).
    primalBond: { healPct: 30, tauntSec: 4, tauntRadiusPx: 150 },
    crimsonEngine: { spellDamagePct: 20 },
    reclaim: { healBackPct: 50, durationSec: 5 },
    // Jumps reach the nearest non-Enfeebled enemies within `rangePx` of the corpse.
    contagion: { jumpTargets: 2, rangePx: 200 },
    withering: { damageTakenPct: 15 },
    legion: { minionsPerCorpse: 2, minionCap: 8, durationReductionPct: 30 },
    // An expiring minion deals `damagePct` % of its max health to every enemy
    // within `radiusPx` of it.
    graveBurst: { damagePct: 50, radiusPx: 80 },
    // The second drain takes the nearest other enemy within `rangePx` of the target.
    soulTether: { drainPct: 50, rangePx: 150 },
    glutton: { shieldMaxHpPct: 20 },
};

export const AUGMENT_IDS = Object.keys(AUGMENT_PARAMS) as AugmentId[];

// Each epic augment's school, from its passive.
const EPIC_AUGMENT_SCHOOL: ReadonlyMap<AugmentId, SchoolType> = new Map(
    Object.values(PASSIVE_DEFS).flatMap((def) =>
        def.tier === "epic" ? [[def.augment, def.school] as const] : []
    )
);

export const isEpicAugment = (id: AugmentId): id is EpicAugmentId => EPIC_AUGMENT_SCHOOL.has(id);

// Whether `id` is among the active augments.
export const hasAugment = (augments: readonly AugmentId[], id: AugmentId): boolean =>
    augments.includes(id);

// BattleStomp's stomp radius (px) and pack cap with Fault Line active: radius
// +radiusPct %, cap +extraTargets. Shared by combat and the ability card.
export const stompRadius = (augments: readonly AugmentId[], base: number): number => {
    const params = augmentParams(augments, "faultLine");
    return params ? base * (1 + params.radiusPct / 100) : base;
};
export const stompTargetCap = (augments: readonly AugmentId[], base: number): number =>
    base + (augmentParams(augments, "faultLine")?.extraTargets ?? 0);

// Seconds an active legendary adds to its ability's base cooldown (Cyclone:
// Whirlwind). Added before the passives' % cut, so cooldown reduction applies
// to it too. Shared by combat (Spell's cost mods) and the ability card.
export const augmentCooldownAddSec = (spell: string, augments: readonly AugmentId[]): number =>
    spell === "Whirlwind" ? (augmentParams(augments, "cyclone")?.cooldownAddSec ?? 0) : 0;

// Consecration's zone radius (px). One helper for combat and the ability card:
// each radius augment contributes a multiplicative factor: Sanctified Ground
// (+30%) and Hallowed Trail (-25%) stack to x0.975.
export const composeRadius = (base: number, factors: readonly number[]): number =>
    factors.reduce((radius, factor) => radius * factor, base);
export const consecrationRadius = (augments: readonly AugmentId[], base: number): number => {
    const sanctified = augmentParams(augments, "sanctifiedGround");
    const trail = augmentParams(augments, "hallowedTrail");
    return composeRadius(base, [
        sanctified ? 1 + sanctified.radiusPct / 100 : 1,
        trail ? 1 - trail.radiusReductionPct / 100 : 1,
    ]);
};

// Shared Power: Power Infusion's stat bonuses scaled to the share (%) its
// minions and pet get, or null without the augment. A function bonus (a share
// of the stat) stays one, so it resolves against the minion's own stat. Shared
// by combat (`PowerInfusion.effect`) and the ability card note.
export const sharedPowerModifiers = <T extends Record<string, number | ((base: number) => number)>>(
    augments: readonly AugmentId[],
    modifiers: T
): Record<string, number | ((base: number) => number)> | null => {
    const params = augmentParams(augments, "sharedPower");
    if (!params) return null;
    const share = params.minionBonusPct / 100;
    return Object.fromEntries(
        Object.entries(modifiers).map(([key, value]) => [
            key,
            typeof value === "function" ? (base: number) => value(base) * share : value * share,
        ])
    );
};

// The params of `id` when it is active, else null (an inactive passive's
// augment is off).
export const augmentParams = <K extends AugmentId>(
    augments: readonly AugmentId[],
    id: K
): AugmentParams<K> | null => (augments.includes(id) ? AUGMENT_PARAMS[id] : null);

// The active school-wide (epic) augments of exactly `school`. A combo school
// is its own school: a fire epic is not a flare one.
export const schoolAugments = (
    augments: readonly AugmentId[],
    school: AnySchool
): EpicAugmentId[] =>
    augments.filter(
        (id): id is EpicAugmentId => isEpicAugment(id) && EPIC_AUGMENT_SCHOOL.get(id) === school
    );

// The school-wide bonuses that apply to a spell of `school`, summed over its
// active epic augments' generic params (SchoolBonusParams).
export interface SchoolBonuses {
    // Whole percent added to the spell's damage.
    damagePct: number;
    // Whole percent off the spell's mana / rage / energy cost, added to the
    // passives' `cost_reduction` (the S3 cost seam: `schoolCostMods`).
    costReductionPct: number;
    // Whole percent added to the speed cut of the slows the spell applies.
    slowStrengthPct: number;
    // Whole percent added to the duration of the slows the spell applies (on
    // top of the effect-duration bonus, additively: the S2 seam).
    slowDurationPct: number;
    // Whole percent added to the duration of the boons the spell applies (on
    // top of the effect-duration bonus, additively: the S2 seam, whole ticks).
    boonDurationPct: number;
    // Crit chance (points) added to the spell's hits on a slowed target, on
    // top of the player's crit chance (additively).
    slowedCritChance: number;
    // Whole percent off the health the spell costs (`reducedHealthCost`). Only
    // this school bonus cuts health costs; `cost_reduction` never does.
    healthCostReductionPct: number;
    // Whole percent of the damage the spell's hits deal healed back, added to
    // the passives' lifesteal (additively).
    lifestealPct: number;
    // Whole percent added to the duration of the roots the spell applies (on
    // top of the effect-duration bonus, additively: the S2 seam).
    rootDurationPct: number;
    // Whole percent added to the attack power and max health of the minions
    // the spell summons.
    summonStatsPct: number;
}

export const NO_SCHOOL_BONUSES: Readonly<SchoolBonuses> = Object.freeze({
    damagePct: 0,
    costReductionPct: 0,
    slowStrengthPct: 0,
    slowDurationPct: 0,
    boonDurationPct: 0,
    slowedCritChance: 0,
    healthCostReductionPct: 0,
    lifestealPct: 0,
    rootDurationPct: 0,
    summonStatsPct: 0,
});

export const schoolBonuses = (
    augments: readonly AugmentId[],
    school: AnySchool,
    params: { readonly [K in EpicAugmentId]: SchoolBonusParams } = AUGMENT_PARAMS
): SchoolBonuses => {
    const bonuses = { ...NO_SCHOOL_BONUSES };
    for (const id of schoolAugments(augments, school)) {
        bonuses.damagePct += params[id].schoolDamagePct ?? 0;
        bonuses.costReductionPct += params[id].schoolCostReductionPct ?? 0;
        bonuses.slowStrengthPct += params[id].schoolSlowStrengthPct ?? 0;
        bonuses.slowDurationPct += params[id].schoolSlowDurationPct ?? 0;
        bonuses.boonDurationPct += params[id].schoolBoonDurationPct ?? 0;
        bonuses.slowedCritChance += params[id].schoolSlowedCritChance ?? 0;
        bonuses.healthCostReductionPct += params[id].schoolHealthCostReductionPct ?? 0;
        bonuses.lifestealPct += params[id].schoolLifestealPct ?? 0;
        bonuses.rootDurationPct += params[id].schoolRootDurationPct ?? 0;
        bonuses.summonStatsPct += params[id].schoolSummonStatsPct ?? 0;
    }
    return bonuses;
};

// The multiplier on a spell's damage from its school's damage bonus: e.g. a
// fire spell at +10% → ×1.1. Shared by combat (`Enemy.hit`) and the preview.
export const schoolDamageMultiplier = (bonuses: Partial<SchoolBonuses>): number =>
    1 + (bonuses.damagePct ?? 0) / 100;

// Crimson Engine (Blood Furnace): the multiplier on a player spell hit while
// the furnace is burning: ×(1 + spellDamagePct/100); ×1 when the augment is
// inactive or the furnace is not running. Shared by combat (`Enemy.hit`).
export const crimsonEngineMultiplier = (
    augments: readonly AugmentId[],
    furnaceActive: boolean
): number => {
    const params = furnaceActive ? augmentParams(augments, "crimsonEngine") : null;
    return params ? 1 + params.spellDamagePct / 100 : 1;
};

// Reclaim (Blood Furnace): the health that heals back after the furnace ends,
// `healBackPct` of the health `spent` over `durationSec`; null when the augment
// is inactive or nothing was spent. Shared by combat and the preview.
export const reclaimHealBack = (
    augments: readonly AugmentId[],
    spent: number
): { amount: number; durationSec: number } | null => {
    const params = augmentParams(augments, "reclaim");
    if (!params || !(spent > 0)) return null;
    return { amount: (spent * params.healBackPct) / 100, durationSec: params.durationSec };
};

// The multiplier on a summoned minion's attack power and max health from its
// summoning spell's school (Rootbound): e.g. an earth summon at
// +20% → ×1.2. Shared by the summon hook (`applySummonAugments`) and the preview.
export const summonStatsMultiplier = (bonuses: Partial<SchoolBonuses>): number =>
    1 + (bonuses.summonStatsPct ?? 0) / 100;
// The most targets a capped multi-target spell hits: its base cap plus the
// extra targets of the active Split Arrows augment (Multishot only reads it).
// Shared by combat (`Multishot.enemiesInRange`) and the preview.
export const multishotTargetCap = (augments: readonly AugmentId[], base: number): number =>
    base + (augmentParams(augments, "splitArrows")?.extraTargets ?? 0);

// Ricochet (legendary): the damage of an arrow's bounce, as a share of the
// hit that bounced (before the school damage bonus, which each hit takes in
// `Enemy.hit`). Shared by combat (`Multishot`) and the preview.
export const ricochetDamage = (
    hit: number,
    { bounceDamagePct }: Pick<AugmentParams<"ricochet">, "bounceDamagePct">
): number => (hit * bounceDamagePct) / 100;

// The chain of the active Chain of Light augment: up to `jumps` further
// distinct enemies, each the nearest unhit one within `range` px of the last
// hit, struck at `scale` × the hit's damage and healing. Null when inactive.
// Shared by combat (`Smite.effect`) and the preview.
export const chainOfLightJumps = (
    augments: readonly AugmentId[]
): { jumps: number; scale: number; range: number } | null => {
    const params = augmentParams(augments, "chainOfLight");
    return params
        ? { jumps: params.jumps, scale: params.jumpPct / 100, range: params.jumpRange }
        : null;
};

// The second drain of the active Soul Tether augment: the nearest other live
// enemy within `range` px of Siphon Soul's target, drained at `scale` × the
// drain's damage and healing per particle, from its params (null when
// inactive). Shared by combat (`SiphonSoul.startTether`) and the preview.
export const soulTetherDrain = (
    params: AugmentParams<"soulTether"> | null
): { scale: number; range: number } | null =>
    params ? { scale: params.drainPct / 100, range: params.rangePx } : null;

// Judgement: Radiant Strike's heal multiplier and the cap (% of max health)
// its overheal shield can reach. Null when inactive. Shared by combat
// (`Smite.strike`) and the preview.
export const judgementHeal = (
    augments: readonly AugmentId[]
): { multiplier: number; shieldMaxHpPct: number } | null => {
    const params = augmentParams(augments, "judgement");
    return params
        ? { multiplier: params.healMultiplier, shieldMaxHpPct: params.shieldMaxHpPct }
        : null;
};

// The multiplier on Heal's healing from the active Swift Prayer augment (its
// trade-off: -20% -> x0.8); 1 without it. Shared by combat (`Heal.effect`) and
// the preview.
export const swiftPrayerHealingMultiplier = (augments: readonly AugmentId[]): number => {
    const params = augmentParams(augments, "swiftPrayer");
    return params ? 1 - params.healingReductionPct / 100 : 1;
};

// Shatterguard's trade-off: the multiplier on Barrier's absorb (-40% -> x0.6)
// given its active params; 1 without them. Shared by combat (`ManaShield.effect`) and the preview.
export const shatterguardAbsorbMultiplier = (
    params: Pick<AugmentParams<"shatterguard">, "absorbReductionPct"> | null
): number => (params ? 1 - params.absorbReductionPct / 100 : 1);

// Shatterguard: the damage a broken Barrier layer deals each nearby enemy,
// `blastPct` % of what it absorbed. Shared by combat and the preview.
export const shatterguardBlastDamage = (
    absorbed: number,
    { blastPct }: Pick<AugmentParams<"shatterguard">, "blastPct">
): number => (absorbed * blastPct) / 100;

// Seconds a crit adds to the running Focus: Tunnel Vision's step, held to its
// total cap given the `extendedSec` already added to this cast. 0 without the
// augment. Shared by combat (`Focus.onCrit`) and the preview note.
export const focusCritExtension = (augments: readonly AugmentId[], extendedSec: number): number => {
    const params = augmentParams(augments, "tunnelVision");
    if (!params) return 0;
    return Math.max(0, Math.min(params.extendSec, params.maxExtendSec - extendedSec));
};

// Seconds a kill adds to the running Enrage: Bloodlust's step, held to its
// total cap given the `extendedSec` already added to this cast. 0 without the
// augment. Shared by combat (`Enrage.onEnemyKilled`) and the preview note.
export const enrageKillExtension = (
    augments: readonly AugmentId[],
    extendedSec: number
): number => {
    const params = augmentParams(augments, "bloodlust");
    if (!params) return 0;
    return Math.max(0, Math.min(params.extendSec, params.maxExtendSec - extendedSec));
};

// Berserk: how Enrage's stat bonuses read at `healthPct` (0-100) of max HP.
// `multiplier` doubles the crit and attack bonuses below the threshold (×1 at
// or above it); `regen` is false for as long as the augment is equipped (the
// drawback holds at any HP). null without the augment. Shared by combat
// (`Enrage` live values) and the preview note.
export const enrageBerserk = (
    augments: readonly AugmentId[],
    healthPct: number
): { multiplier: number; regen: false } | null => {
    const params = augmentParams(augments, "berserk");
    if (!params) return null;
    const low = healthPct < params.healthThresholdPct;
    return { multiplier: low ? params.bonusMultiplier : 1, regen: false };
};

// Overcharge: Power Infusion's stat bonuses are multiplied by `multiplier`
// (×1 without the augment) and it costs `drainPctPerSec` % of max HP each
// second while active (0 without). Shared by combat (`PowerInfusion`) and the
// preview card/note.
export const overcharge = (
    augments: readonly AugmentId[]
): { multiplier: number; drainPctPerSec: number } => {
    const params = augmentParams(augments, "overcharge");
    return params
        ? { multiplier: 1 + params.bonusPct / 100, drainPctPerSec: params.healthDrainPctPerSec }
        : { multiplier: 1, drainPctPerSec: 0 };
};

// HP one Overcharge tick takes: `pctPerSec` of max HP rounded up, never
// lethal (leaves at least 1 HP, so 0 at 1 HP).
export const overchargeDrainAmount = (current: number, max: number, pctPerSec: number): number =>
    Math.max(0, Math.min(Math.ceil((max * pctPerSec) / 100), current - 1));

// Afterimage: the share (0-1) of Focus's bonus kept once it ends and for how
// long (s), or null without the augment. Shared by combat (`Focus.clearEffect`)
// and the preview note.
export const focusAfterimage = (
    augments: readonly AugmentId[]
): { share: number; durationSec: number } | null => {
    const params = augmentParams(augments, "afterimage");
    return params ? { share: params.bonusSharePct / 100, durationSec: params.durationSec } : null;
};

/** What the crit seam reads off a spell's target (the Enemy seam). */
export interface CritTarget {
    isSlowed?(): boolean;
}

// The crit chance (points) a spell's school bonuses add to one hit on
// `target`, on top of the player's crit chance: the slowed-target bonus
// (Brittle) while the target is slowed when the roll is made. None without a
// target, or for a target that cannot be slowed (the player, an ally).
export const schoolCritBonus = (
    bonuses: Partial<SchoolBonuses>,
    target: CritTarget | undefined
): number => (target?.isSlowed?.() ? (bonuses.slowedCritChance ?? 0) : 0);
