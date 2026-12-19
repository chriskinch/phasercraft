// Augment ids and their typed params (docs/specs/passives.md → Data model, F7).
// An augment id is the camelCase of its passive's name; only epic and legendary
// passives carry one. Units are in the field name: `Pct` is whole percent,
// `Sec` is seconds, a bare noun is a count. A spell reads the params through
// `augmentParams(id)` (src/lib/augments.ts) when the augment is active.

// No tunable numbers (behaviour only).
export type NoAugmentParams = Record<never, never>;

// Generic school-wide bonuses an epic can declare. Read by shared seams, never
// by a named spell: `schoolDamagePct` scales the damage of the epic's school's
// spells (every player spell hit, in `Enemy.hit`) and every damage estimate in
// `spellPreview`; `schoolSlowStrengthPct` / `schoolSlowDurationPct` scale the
// speed cut and duration of the slows the school's spells apply, in combat and
// `spellPreview`; `schoolCostReductionPct` cuts the mana / rage / energy cost
// of the school's spells through the S3 cost seam (`schoolCostMods`), in combat
// and on the cards; `schoolBoonDurationPct` extends the boons the school's
// spells apply (`playerBoonDuration`, boons tagged `durationBoon`), in combat
// and `spellPreview`; `schoolSlowedCritChance` adds crit chance (points) to
// the school's spell hits on a slowed target, at the crit roll (`Spell.setValue`
// with its target); `schoolHealthCostReductionPct` cuts the health the school's
// spells cost (`reducedHealthCost`, e.g. Blood Furnace's drain), in combat and
// `spellPreview` (the generic `cost_reduction` never touches health costs);
// `schoolLifestealPct` heals the player for a share of the damage the school's
// spell hits deal, added to the S4 lifesteal (`Player.lifesteal`);
// `schoolRootDurationPct` extends the roots the school's
// spells apply (`playerRootDuration`, roots tagged `durationCC: "root"`), in
// combat and `spellPreview`; `schoolSummonStatsPct` scales the attack power
// and max health of the minions the school's spells summon (the minion
// augment hook, `applySummonAugments`), in combat and `spellPreview`.
// An epic sets one only when its story also wires the same bonus into combat,
// so estimates never run ahead of play.
export interface SchoolBonusParams {
    schoolDamagePct?: number;
    schoolSlowStrengthPct?: number;
    schoolSlowDurationPct?: number;
    schoolCostReductionPct?: number;
    schoolBoonDurationPct?: number;
    schoolSlowedCritChance?: number;
    schoolHealthCostReductionPct?: number;
    schoolLifestealPct?: number;
    schoolRootDurationPct?: number;
    schoolSummonStatsPct?: number;
}

// Epic: school-wide augments, 2 per base school.
export interface EpicAugmentParams {
    // All school-wide cost reduction, read by the S3 cost seam (#907).
    resonance: { schoolCostReductionPct: number } & SchoolBonusParams;
    leyline: { cooldownCutSec: number } & SchoolBonusParams;
    kindling: { burnDurationSec: number; burnTickDamage: number } & SchoolBonusParams;
    // All school-wide: fire boon duration and fire damage (#910).
    innerBlaze: { schoolBoonDurationPct: number; schoolDamagePct: number } & SchoolBonusParams;
    radiance: { shieldMaxHpPct: number } & SchoolBonusParams;
    devotion: {
        damageReductionPct: number;
        durationSec: number;
        maxStacks: number;
    } & SchoolBonusParams;
    // All school-wide slow bonus, read by the shared slow seam (#913).
    deepChill: { schoolSlowStrengthPct: number; schoolSlowDurationPct: number } & SchoolBonusParams;
    // All school-wide crit chance vs slowed targets, read at the crit roll (#914).
    brittle: { schoolSlowedCritChance: number } & SchoolBonusParams;
    // All school-wide: earth root duration and earth summon stats (#915).
    rootbound: { schoolRootDurationPct: number; schoolSummonStatsPct: number } & SchoolBonusParams;
    stonehide: { shieldMaxHpPct: number } & SchoolBonusParams;
    // All school-wide: dark health costs and dark spell-hit lifesteal (#917).
    hunger: {
        schoolHealthCostReductionPct: number;
        schoolLifestealPct: number;
    } & SchoolBonusParams;
    gravePact: { minionDurationPct: number; killExtendSec: number } & SchoolBonusParams;
}

// Legendary: named-ability augments, 2 per base-school spell.
export interface LegendaryAugmentParams {
    truestrike: { extraPierce: number; throughPx: number };
    huntersPatience: { windUpReductionPct: number; fullHealthDamagePct: number };
    aftershock: { delaySec: number; damagePct: number };
    faultLine: { radiusPct: number; extraTargets: number };
    unstoppable: { hitRadiusPx: number; overshootPx: number };
    momentum: { killWindowSec: number };
    tunnelVision: { extendSec: number; maxExtendSec: number };
    afterimage: { bonusSharePct: number; durationSec: number };
    surge: NoAugmentParams;
    echo: { cooldownCutSec: number };
    shatterguard: { absorbReductionPct: number; blastPct: number; radiusPx: number };
    layeredWard: { charges: number };
    splitArrows: { extraTargets: number };
    ricochet: { bounces: number; bounceDamagePct: number; bounceRange: number };
    cyclone: { spins: number; durationSec: number; cooldownAddSec: number };
    lacerate: { maxStacks: number };
    hallowedTrail: { radiusReductionPct: number };
    sanctifiedGround: { radiusPct: number; burnDurationSec: number; burnTickDamage: number };
    bloodlust: { extendSec: number; maxExtendSec: number };
    berserk: { healthThresholdPct: number; bonusMultiplier: number };
    // Fireball explodes on impact: `splashPct` of the hit to every other
    // enemy within `splashRadius` px of the target (#939).
    explosive: { splashPct: number; splashRadius: number };
    twinFlame: { damagePct: number };
    overcharge: { bonusPct: number; healthDrainPctPerSec: number };
    // minionBonusPct: share (%) of Power Infusion's bonuses its minions and pet get.
    sharedPower: { minionBonusPct: number };
    burningRetort: { burnDurationSec: number; burnTickDamage: number };
    vengeance: { storePct: number; novaRadius: number };
    steadfast: { shieldPct: number; shieldMaxHpPct: number };
    zeal: { rangePx: number };
    swiftPrayer: { healingReductionPct: number };
    overflow: { radiusPx: number; damagePct: number };
    chainOfLight: { jumps: number; jumpPct: number; jumpRange: number };
    judgement: { healMultiplier: number; shieldMaxHpPct: number };
    glacialSpike: { throughPx: number };
    frozenSolid: { freezeSec: number };
    bedrock: { extraCharges: number; damageReductionPctPerCharge: number };
    quakeShell: { stunSec: number; radius: number };
    caltrops: { traps: number; damagePct: number };
    barbedNet: { spreadRadius: number };
    packLeader: { beasts: number; statsPct: number };
    primalBond: { healPct: number; tauntSec: number; tauntRadiusPx: number };
    crimsonEngine: { spellDamagePct: number };
    reclaim: { healBackPct: number; durationSec: number };
    contagion: { jumpTargets: number; rangePx: number };
    withering: { damageTakenPct: number };
    legion: { minionsPerCorpse: number; minionCap: number; durationReductionPct: number };
    graveBurst: { damagePct: number; radiusPx: number };
    soulTether: { drainPct: number; rangePx: number };
    glutton: { shieldMaxHpPct: number };
}

export type AugmentParamsMap = EpicAugmentParams & LegendaryAugmentParams;
export type EpicAugmentId = keyof EpicAugmentParams;
export type LegendaryAugmentId = keyof LegendaryAugmentParams;
export type AugmentId = keyof AugmentParamsMap;
export type AugmentParams<K extends AugmentId> = Readonly<AugmentParamsMap[K]>;
