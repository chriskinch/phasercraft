import {
    costResource,
    reducedHealthCost,
    schoolCostMods,
    spellCooldownFor,
    spellCostFor,
} from "./spellCost";
import type { SpellCostMods } from "./spellCost";
import { extendDuration, levelFactor, scaleEffect, scaledDuration } from "./levelScaling";
import { SPELL_DEFS } from "@/types/game";
import type { PlayerStats, SpellLevel, SpellType } from "@/types/game";
import type { EffectValue } from "@entities/UI/StatusEffects";
import { ENEMY_DOT_DEFS } from "@entities/UI/baneDefs";
import {
    NO_SCHOOL_BONUSES,
    augmentParams,
    chainOfLightJumps,
    consecrationRadius,
    enrageBerserk,
    overcharge,
    judgementHeal,
    swiftPrayerHealingMultiplier,
    shatterguardAbsorbMultiplier,
    shatterguardBlastDamage,
    augmentCooldownAddSec,
    focusAfterimage,
    multishotTargetCap,
    reclaimHealBack,
    ricochetDamage,
    schoolDamageMultiplier,
    soulTetherDrain,
    stompRadius,
    stompTargetCap,
    summonStatsMultiplier,
    type SchoolBonuses,
} from "./augments";
import type { AugmentId, AugmentParams } from "@/types/augments";
import { effectStrengthMultiplier } from "./effectBonuses";
import { NO_EFFECT_BONUSES } from "./effectBonuses";
import type { EffectBonuses, EffectStrengthKind } from "./effectBonuses";
import type { DurationTags, SpellValueOptions } from "./spells/shared";
import Absolution from "./spells/Absolution";
import AimedShot from "./spells/AimedShot";
import BattleStomp from "./spells/BattleStomp";
import BloodFurnace from "./spells/BloodFurnace";
import Charge from "./spells/Charge";
import Consecration from "./spells/Consecration";
import Doom from "./spells/Doom";
import Rewind from "./spells/Rewind";
import GlassSpire from "./spells/GlassSpire";
import EarthShield from "./spells/EarthShield";
import Enrage from "./spells/Enrage";
import Enfeeble from "./spells/Enfeeble";
import Entangle from "./spells/Entangle";
import Undertow from "./spells/Undertow";
import Eruption from "./spells/Eruption";
import Faith from "./spells/Faith";
import Fireball from "./spells/Fireball";
import Focus from "./spells/Focus";
import ForkedBolt from "./spells/ForkedBolt";
import Frostbolt from "./spells/Frostbolt";
import GraniteSigil from "./spells/GraniteSigil";
import SecondDawn from "./spells/SecondDawn";
import SearingRay from "./spells/SearingRay";
import Harmony from "./spells/Harmony";
import Heal from "./spells/Heal";
import Immolate from "./spells/Immolate";
import Invocation from "./spells/Invocation";
import ManaShield from "./spells/ManaShield";
import Multishot from "./spells/Multishot";
import PowerInfusion from "./spells/PowerInfusion";
import Miasma from "./spells/Miasma";
import Petrify from "./spells/Petrify";
import Retaliation from "./spells/Retaliation";
import SanguinePact from "./spells/SanguinePact";
import RimeAegis from "./spells/RimeAegis";
import Shatter from "./spells/Shatter";
import SiphonSoul from "./spells/SiphonSoul";
import Smite from "./spells/Smite";
import SnareTrap from "./spells/SnareTrap";
import SummonBeast from "./spells/SummonBeast";
import RaiseThrall from "./spells/RaiseThrall";
import RaiseUndead from "./spells/RaiseUndead";
import Veilstep from "./spells/Veilstep";
import Verdict from "./spells/Verdict";
import Whirlwind from "./spells/Whirlwind";

export type { DurationKind, DurationTags, SpellValueOptions } from "./spells/shared";

// Combat keeps critical selection between scaling and reduction. No RNG or
// rounding here: previews and combat use the same deterministic expression.
// `bonuses`: the player's effect-strength passives, for a healing or shield value.
export const scaledSpellValue = (
    { base, key, kind }: SpellValueOptions,
    stats: PlayerStats,
    spell: SpellType | undefined,
    level: SpellLevel,
    bonuses: Partial<EffectBonuses> = {}
): number => {
    const stat = stats[key];
    const power = typeof stat === "number" ? stat : 0;
    return (
        (base + base * (power / 100) + power / 10) *
        levelFactor(spell, "power", level) *
        effectStrengthMultiplier(kind, bonuses)
    );
};

// The slow seam (docs/specs/passives.md → Deep Chill): a slow the player's
// spell applies, with its school's slow bonuses (`schoolBonuses`, exact school).
// Duration: the slow-duration bonus adds to the effect-duration bonus, one
// extension through the S2 seam. Strength: the speed cut grows by the
// slow-strength bonus. Boss resistance still shortens it (cc-tagged Effects).
// Shared by combat and the preview.
export const slowDurationPct = (bonuses: Partial<SchoolBonuses & EffectBonuses>): number =>
    (bonuses.durationPct ?? 0) + (bonuses.slowDurationPct ?? 0);

export const slowStrengthMultiplier = (bonuses: Partial<SchoolBonuses>): number =>
    1 + (bonuses.slowStrengthPct ?? 0) / 100;

// The root seam (docs/specs/passives.md → Rootbound): a root the player's spell
// applies, with its school's root-duration bonus (`schoolBonuses`, exact
// school) added to the effect-duration bonus: one extension through the S2
// seam. Boss resistance still shortens it (the cc-tagged `root` effect).
// Shared by combat (`playerRootDuration`) and the preview.
export const rootDurationPct = (bonuses: Partial<SchoolBonuses & EffectBonuses>): number =>
    (bonuses.durationPct ?? 0) + (bonuses.rootDurationPct ?? 0);

// The boon seam (docs/specs/passives.md → Inner Blaze): the bonus on a boon a
// player's spell applies. Its school's boon-duration bonus (`schoolBonuses`,
// exact school) adds to the effect-duration bonus: one extension through the
// S2 seam, so a ticking boon keeps whole ticks. Shared by combat
// (`playerBoonDuration`) and the preview.
export const boonDurationPct = (bonuses: Partial<SchoolBonuses & EffectBonuses>): number =>
    (bonuses.durationPct ?? 0) + (bonuses.boonDurationPct ?? 0);

// L1 effect constants. Subclasses consume these too; do not copy combat
// literals into a UI-only registry. Unscaled fields intentionally stay at L1.
export const SPELL_VALUES = {
    Absolution,
    AimedShot,
    BattleStomp,
    BloodFurnace,
    Charge,
    Consecration,
    Doom,
    Rewind,
    GlassSpire,
    EarthShield,
    Enrage,
    Enfeeble,
    Entangle,
    Undertow,
    Eruption,
    Faith,
    Fireball,
    Focus,
    ForkedBolt,
    Frostbolt,
    GraniteSigil,
    SecondDawn,
    SearingRay,
    Harmony,
    Heal,
    Immolate,
    Invocation,
    ManaShield,
    Multishot,
    PowerInfusion,
    Miasma,
    Petrify,
    Retaliation,
    SanguinePact,
    RimeAegis,
    Shatter,
    SiphonSoul,
    Smite,
    SnareTrap,
    SummonBeast,
    RaiseThrall,
    RaiseUndead,
    Veilstep,
    Verdict,
    Whirlwind,
} satisfies Record<SpellType, DurationTags & Record<string, unknown>>;

// Shared by combat and the ability preview. Apply the heal's level curve once
// to both components; the damage's separate `power` curve must not multiply it again.
// `bonuses`: the player's healing done.
export const secondDawnHealing = (
    maxHealth: number,
    magicPower: number,
    level: SpellLevel,
    bonuses: Partial<EffectBonuses> = {}
): number =>
    (maxHealth * SPELL_VALUES.SecondDawn.heal_pct +
        magicPower * SPELL_VALUES.SecondDawn.healingPerMagicPower) *
    levelFactor("SecondDawn", "heal_pct", level) *
    effectStrengthMultiplier("healing", bonuses);

// Explosive (#939): the splash a Fireball deals on impact to each other enemy
// near its target, as a share of the hit that exploded (before the school
// damage bonus, which each hit takes in `Enemy.hit`). Shared by combat
// (Fireball) and the preview.
export const explosiveSplash = (
    hit: number,
    { splashPct }: Pick<AugmentParams<"explosive">, "splashPct">
): number => (hit * splashPct) / 100;

// Twin Flame (#940): the second fireball's hit, as a share of a normal one
// (`damagePct` %). Shared by combat (Fireball) and the preview.
export const twinFlameDamage = (
    hit: number,
    { damagePct }: Pick<AugmentParams<"twinFlame">, "damagePct">
): number => (hit * damagePct) / 100;

// Caltrops (#955): Snare Trap's traps per cast and the multiplier on each
// trap's damage and bleed (+damagePct %). Shared by combat and the preview.
export const snareTrapCount = (
    caltrops: Pick<AugmentParams<"caltrops">, "traps"> | null
): number => (caltrops ? caltrops.traps : 1);
export const snareTrapMultiplier = (
    caltrops: Pick<AugmentParams<"caltrops">, "damagePct"> | null
): number => (caltrops ? 1 + caltrops.damagePct / 100 : 1);

// Legion (#963): Raise Undead's minions per corpse, its minion cap and each
// minion's lifespan (s), `durationReductionPct` % shorter (before Grave Pact's
// summon bonus, which applies on top). Shared by combat (RaiseUndead) and the
// preview.
export const raiseUndeadArmy = (
    legion: AugmentParams<"legion"> | null
): { perCorpse: number; cap: number; duration: number } => {
    const { cap, duration } = SPELL_VALUES.RaiseUndead;
    return legion
        ? {
              perCorpse: legion.minionsPerCorpse,
              cap: legion.minionCap,
              duration: (duration * (100 - legion.durationReductionPct)) / 100,
          }
        : { perCorpse: 1, cap, duration };
};

// Grave Burst (#964): the damage an expiring Raise Undead minion deals each
// enemy within `radiusPx` of it, `damagePct` % of its max health. Shared by
// combat (`RaiseUndead.onMinionExpired`, from the minion's own max health) and
// the preview (from the minion stat share, as % of the corpse's health).
export const graveBurstDamage = (
    maxHealth: number,
    { damagePct }: Pick<AugmentParams<"graveBurst">, "damagePct">
): number => (maxHealth * damagePct) / 100;

// Pack Leader (#957): Summon Beast's beasts per cast and the multiplier on
// each beast's attack power and max health (`statsPct` % of a lone beast's,
// through the summon stats multiplier; Rootbound's school bonus applies on top,
// per beast). Shared by combat (SummonBeast) and the preview.
export const summonBeastPack = (
    packLeader: Pick<AugmentParams<"packLeader">, "beasts" | "statsPct"> | null
): { beasts: number; statsMultiplier: number } =>
    packLeader
        ? {
              beasts: packLeader.beasts,
              statsMultiplier: summonStatsMultiplier({ summonStatsPct: packLeader.statsPct - 100 }),
          }
        : { beasts: 1, statsMultiplier: 1 };

// Primal Bond (#958): the health one Command restores to a beast, `healPct` %
// of its max health (0 without the augment). Shared by combat (SummonBeast)
// and the preview.
export const primalBondHeal = (
    maxHealth: number,
    primalBond: Pick<AugmentParams<"primalBond">, "healPct"> | null
): number => (primalBond ? (maxHealth * primalBond.healPct) / 100 : 0);

// Hunter's Patience (#920): Piercing Bolt's wind-up (s) shortened by
// `windUpReductionPct`, and its damage raised by `fullHealthDamagePct` against
// a full-health target. Shared by combat and the preview.
export const aimedShotWindUp = (
    patience: Pick<AugmentParams<"huntersPatience">, "windUpReductionPct"> | null
): number =>
    SPELL_VALUES.AimedShot.castTime * (patience ? 1 - patience.windUpReductionPct / 100 : 1);
export const aimedShotFullHealthMultiplier = (
    patience: Pick<AugmentParams<"huntersPatience">, "fullHealthDamagePct"> | null
): number => (patience ? 1 + patience.fullHealthDamagePct / 100 : 1);

// Bedrock (#953): Earth Shield's charge count, +`extraCharges`. Shared by
// combat and the preview.
export const earthShieldCapacity = (
    bedrock: Pick<AugmentParams<"bedrock">, "extraCharges"> | null
): number => SPELL_VALUES.EarthShield.capacity + (bedrock?.extraCharges ?? 0);

export interface SpellPreviewRow {
    label: string;
    value: number;
    unit: string;
    signed?: boolean;
}
// A slot state's cast cost (in the previewed resource) and cooldown (s),
// with the passives' cost / cooldown reductions applied.
export interface SpellPreviewCost {
    cost: number;
    cooldown: number;
}
export interface SpellPreview extends SpellPreviewCost {
    rows: SpellPreviewRow[];
    notes: string[];
    // A two-state slot's alternate state (#739).
    alternate?: SpellPreviewCost;
}
interface Effects extends DurationTags {
    window?: number;
    damage?: SpellValueOptions | number;
    healing?: SpellValueOptions;
    shield?: SpellValueOptions;
    damageMultiplier?: number;
    duration?: number;
    lifespan?: number;
    modifiers?: Record<string, EffectValue>;
}
// BattleStomp's base stomp radius (px); Fault Line widens it.
export const BATTLESTOMP_RADIUS = 100;
export const CONSECRATION_RADIUS = 80;

const effects: Record<SpellType, Effects> = SPELL_VALUES;

// Entangle's HoT ticks per cast: the base ticks, extended in whole ticks by the
// effect-duration bonus. Shared by combat and the preview.
export const entangleHotTicks = (level: SpellLevel, durationPct = 0): number => {
    const { hotTicks, hotInterval } = SPELL_VALUES.Entangle;
    const seconds = scaledDuration(
        "Entangle",
        hotTicks * hotInterval,
        level,
        durationPct,
        hotInterval,
        "hotDuration"
    );
    return Math.round(seconds / hotInterval);
};

/** Total bleed per application; shares the trap's existing damage level curve. */
export const snareTrapBleedDamage = (stats: PlayerStats, level: SpellLevel): number =>
    scaledSpellValue(SPELL_VALUES.SnareTrap.bleed, stats, undefined, 1) *
    levelFactor("SnareTrap", "damage", level);

// Estimates include passives (docs/specs/passives.md → Rules): `stats` carries
// the resolved passive stat % (game.stats), and `bonuses` the school-wide
// bonuses of the spell's school (`schoolBonuses`), applied to every damage row,
// plus the effect bonuses (`resolveEffectBonuses`): healing done and shield
// strength on healing / shield rows, effect duration on the durations of the
// boons, DoTs/HoTs and CC the spell applies (whole ticks, as in combat), and
// the school's slow bonuses on a slow's strength and duration (`durationCC`),
// and the school's boon-duration bonus on a boon's duration (`durationBoon`).
// `augments`: the active augments, for a legendary that changes its named
// ability's numbers (Split Arrows: Volley's targets; Explosive: Fireball's splash).
export function spellPreview(
    spell: SpellType,
    level: SpellLevel,
    stats: PlayerStats,
    baseStats: PlayerStats = stats,
    resource = "mana",
    bonuses: Partial<SchoolBonuses & EffectBonuses> = NO_SCHOOL_BONUSES,
    mods: SpellCostMods = {},
    augments: readonly AugmentId[] = []
): SpellPreview {
    const def = effects[spell];
    const rows: SpellPreviewRow[] = [];
    const notes: string[] = [];
    const add = (label: string, value: number, unit: string, signed = false) =>
        rows.push({ label, value, unit, signed });
    const damageMultiplier = schoolDamageMultiplier(bonuses);
    const addDamage = (label: string, value: number, unit: string) =>
        add(label, value * damageMultiplier, unit);
    // A summoned minion's attack power / health rows take its school's summon
    // stats bonus, as the summon hook does in combat.
    const summonStats = summonStatsMultiplier(bonuses);
    const scale = (value: number, aspect: string) => value * levelFactor(spell, aspect, level);
    const effect = { ...NO_EFFECT_BONUSES, ...bonuses };
    // An applied effect's duration (s) with the effect-duration bonus; `tick`
    // for a ticking one (whole ticks).
    const extend = (seconds: number, tick?: number) =>
        extendDuration(seconds, effect.durationPct, tick);
    const amount = (value: SpellValueOptions) => {
        const scaled = scaledSpellValue(value, stats, spell, level, effect);
        return value.reducer ? value.reducer(scaled) : scaled;
    };
    const tick = spell === "Consecration" || spell === "Faith" || spell === "SearingRay";
    const particle = spell === "SiphonSoul";
    const area =
        spell === "Whirlwind" ||
        spell === "BattleStomp" ||
        spell === "Multishot" ||
        spell === "Absolution" ||
        spell === "Eruption" ||
        spell === "Undertow" ||
        spell === "SecondDawn";
    const ricochet = spell === "Multishot" ? augmentParams(augments, "ricochet") : null;
    const caltrops = spell === "SnareTrap" ? augmentParams(augments, "caltrops") : null;
    const barbedNet = spell === "SnareTrap" ? augmentParams(augments, "barbedNet") : null;
    const army =
        spell === "RaiseUndead" ? raiseUndeadArmy(augmentParams(augments, "legion")) : null;
    const trapMultiplier = snareTrapMultiplier(caltrops);
    if (def.damage !== undefined) {
        addDamage(
            "Damage",
            typeof def.damage === "number"
                ? scale(def.damage, "damage") * (spell === "SnareTrap" ? trapMultiplier : 1)
                : amount(def.damage) * (def.damageMultiplier ?? 1),
            particle
                ? "per particle"
                : tick
                  ? "per target / tick"
                  : area
                    ? "per target"
                    : spell === "EarthShield"
                      ? "per contact"
                      : spell === "GlassSpire"
                        ? "per shard"
                        : "per hit"
        );
    }
    if (spell === "SnareTrap") {
        // Damage per tick is the base budget's; a duration bonus adds ticks.
        const { durationMs, tick } = ENEMY_DOT_DEFS.bleed;
        const bleedMs = extendDuration(durationMs, effect.durationPct, tick.intervalMs);
        addDamage(
            "Bleed",
            (snareTrapBleedDamage(stats, level) * trapMultiplier * bleedMs) / durationMs,
            "over full duration"
        );
        add("Bleed duration", bleedMs / 1000, "s");
        add("Tick interval", ENEMY_DOT_DEFS.bleed.tick.intervalMs / 1000, "s");
        notes.push(
            "Bleed scales with attack power and cannot crit. Repeated bleeds stack and extend their shared duration."
        );
        if (caltrops) {
            add("Traps", snareTrapCount(caltrops), "per cast");
            notes.push(
                `Places ${caltrops.traps} traps per cast; each trap's damage and bleed is +${caltrops.damagePct}%.`
            );
        }
    }
    if (barbedNet) {
        add("Root spread", barbedNet.spreadRadius, "px");
        notes.push(
            `The root spreads to enemies within ${barbedNet.spreadRadius} px of the trapped enemy, for the same duration.`
        );
    }
    // Swift Prayer: Heal heals less for having no wind-up (as in `Heal.effect`).
    const healingMultiplier = spell === "Heal" ? swiftPrayerHealingMultiplier(augments) : 1;
    const overflow = spell === "Heal" ? augmentParams(augments, "overflow") : null;
    if (overflow)
        notes.push(
            `Overhealing pulses ${overflow.damagePct}% of the overheal as damage to enemies within ${overflow.radiusPx} px.`
        );
    if (def.healing)
        add("Healing", amount(def.healing) * healingMultiplier, tick ? "HP per tick" : "HP");
    // Shatterguard: Barrier absorbs less (as in `ManaShield.effect`).
    const shatterguard = spell === "ManaShield" ? augmentParams(augments, "shatterguard") : null;
    const shieldMultiplier = shatterguardAbsorbMultiplier(shatterguard);
    if (def.shield) add("Shield", amount(def.shield) * shieldMultiplier, "damage absorbed");
    if (shatterguard && def.shield) {
        addDamage(
            "Break blast",
            shatterguardBlastDamage(amount(def.shield) * shieldMultiplier, shatterguard),
            "damage per enemy when it breaks"
        );
        add("Blast radius", shatterguard.radiusPx, "px");
        notes.push(
            `When the shield breaks it deals ${shatterguard.blastPct}% of the damage it absorbed to enemies within ${shatterguard.radiusPx} px.`
        );
    }
    const ward = spell === "ManaShield" ? augmentParams(augments, "layeredWard") : null;
    if (ward) {
        add("Charges", ward.charges, "shields");
        notes.push(
            `Holds ${ward.charges} charges: each is a full shield, raised when the last one breaks.`
        );
    }
    if (def.duration !== undefined) {
        // Frostbolt, Faith, Charge, BattleStomp and SiphonSoul do not apply
        // duration level scaling in combat.
        const scaled = [
            "BloodFurnace",
            "Enrage",
            "Enfeeble",
            "Undertow",
            "Entangle",
            "Focus",
            "GraniteSigil",
            "SecondDawn",
            "Immolate",
            "Invocation",
            "Petrify",
            "PowerInfusion",
            "Retaliation",
            "SnareTrap",
            "SummonBeast",
            "Veilstep",
            "Verdict",
        ].includes(spell);
        const base = army ? army.duration : scaled ? scale(def.duration, "duration") : def.duration;
        add(
            spell === "SummonBeast"
                ? "Command duration"
                : spell === "SnareTrap" || spell === "Entangle"
                  ? "Root"
                  : spell === "Charge" ||
                      spell === "BattleStomp" ||
                      spell === "Verdict" ||
                      spell === "Petrify"
                    ? "Stun"
                    : "Duration",
            def.durationKind !== "effect"
                ? base
                : def.durationCC === "slow"
                  ? extendDuration(base, slowDurationPct(effect), def.durationTick)
                  : def.durationCC === "root"
                    ? extendDuration(base, rootDurationPct(effect), def.durationTick)
                    : def.durationBoon
                      ? extendDuration(base, boonDurationPct(effect), def.durationTick)
                      : extend(base, def.durationTick),
            "s"
        );
    }
    if (def.lifespan !== undefined)
        add(
            "Lasts",
            spell === "SnareTrap" || spell === "Miasma" || spell === "GlassSpire"
                ? scale(def.lifespan, "lifespan")
                : spell === "Consecration"
                  ? extend(def.lifespan, SPELL_VALUES.Consecration.interval)
                  : def.lifespan,
            "s"
        );
    if (spell === "SanguinePact") {
        add("Health cost", SPELL_VALUES.SanguinePact.hpCost * 100, "% of current HP");
        add("Life steal", SPELL_VALUES.SanguinePact.lifesteal * 100, "% of damage dealt");
        add(
            "Healing received",
            (SPELL_VALUES.SanguinePact.healingReceivedMultiplier - 1) * 100,
            "%",
            true
        );
        notes.push(
            "Rounded up. Never kills you and ignores shields. No resource cost. Life steal counts weapon, spell and damage-over-time hits."
        );
    }
    if (spell === "Invocation" || spell === "PowerInfusion") {
        add(
            "Resource restored",
            scale(
                SPELL_VALUES[spell].resourcePerSecond[costResource(resource)],
                "resource_regen_value"
            ),
            `${resource} per second`
        );
        if (spell === "Invocation")
            notes.push(
                augmentParams(augments, "surge")
                    ? "Surge: instant cast. Restoration runs for the full duration without channelling, so you can move and cast during it."
                    : "Restoration stops when the channel ends."
            );
    }
    switch (spell) {
        case "Shatter":
            add(
                "Control bonus",
                scale(SPELL_VALUES.Shatter.bonus, "shatter_bonus") * 100,
                "% damage"
            );
            notes.push(
                "Bonus applies once against slowed or stunned targets. Consumes all slows; stuns remain."
            );
            break;
        case "Entangle":
            // Hit is fixed by level (no level factor, no crit); the heal scales with `power`.
            addDamage(
                "Damage",
                scaledSpellValue(SPELL_VALUES.Entangle.hit, stats, undefined, level),
                "per target"
            );
            add("Healing", amount(SPELL_VALUES.Entangle.hot), "HP per root, per tick");
            notes.push(
                `Roots the nearest ${SPELL_VALUES.Entangle.cap} enemies in the area. Heals each second for ${entangleHotTicks(level, effect.durationPct)} seconds per enemy rooted; recasting refreshes the heal.`
            );
            break;
        case "Fireball": {
            const twin = augmentParams(augments, "twinFlame");
            if (twin) {
                addDamage(
                    "Second fireball",
                    twinFlameDamage(amount(SPELL_VALUES.Fireball.damage), twin),
                    "at another enemy"
                );
                notes.push(
                    `Twin Flame: a second fireball at the nearest other enemy in range for ${twin.damagePct}% of the hit.`
                );
            }
            const explosive = augmentParams(augments, "explosive");
            if (explosive) {
                addDamage(
                    "Splash",
                    explosiveSplash(amount(SPELL_VALUES.Fireball.damage), explosive),
                    "per nearby enemy"
                );
                add("Splash radius", explosive.splashRadius, "px");
                notes.push(
                    `Explodes on impact: ${explosive.splashPct}% of the hit to every other enemy within ${explosive.splashRadius} px.`
                );
            }
            break;
        }
        case "ForkedBolt":
            add("Jumps", Math.round(scale(SPELL_VALUES.ForkedBolt.jumps, "jumps")), "jumps");
            notes.push(
                `Jumps to the nearest unhit enemy within ${SPELL_VALUES.ForkedBolt.hopRange} px. Each jump deals ${Math.round(SPELL_VALUES.ForkedBolt.falloff * 100)}% of the last hit, with no loss to or from a slowed enemy. Your minions relay the bolt for free.`
            );
            break;
        case "Absolution":
            notes.push(
                `Clears every bane on you. Healing is +${Math.round(SPELL_VALUES.Absolution.baneBonus * 100)}% per kind of bane cleared. Burns enemies within ${SPELL_VALUES.Absolution.radius} px; per-target damage falls above ${SPELL_VALUES.Absolution.cap} targets.`
            );
            break;
        case "Undertow":
            add("Radius", scale(SPELL_VALUES.Undertow.radius, "radius"), "px");
            add("Slow", SPELL_VALUES.Undertow.slow * 100, "%");
            notes.push(
                "Pulls over 0.4 s. Quenches burns into steam dealing their remaining damage within 60 px; steam does not scale again."
            );
            break;
        case "Eruption":
            addDamage("Burn", scale(SPELL_VALUES.Eruption.burn, "burnPerTick"), "per 0.5 s");
            add(
                "Burn duration",
                extend(
                    SPELL_VALUES.Eruption.burnDuration,
                    ENEMY_DOT_DEFS.burn.tick.intervalMs / 1000
                ),
                "s"
            );
            notes.push(
                `Bursts after ${SPELL_VALUES.Eruption.telegraph} s; enemies can walk out. Direct-hit damage falls above ${SPELL_VALUES.Eruption.cap} targets. The burn refreshes/replaces your existing burn. The direct hit deals ${Math.round((SPELL_VALUES.Eruption.controlledMultiplier - 1) * 100)}% more against rooted, stunned or frozen enemies.`
            );
            break;
        case "SecondDawn":
            add(
                "Healing",
                secondDawnHealing(stats.health_max ?? 0, stats.magic_power ?? 0, level, effect),
                "HP"
            );
            add("Radius", SPELL_VALUES.SecondDawn.radius, "px");
            notes.push(
                "Detonates on the next lethal hit or on expiry, healing you and damaging nearby enemies. A lethal hit leaves you at 1 HP before healing. Consumed before refreshing active boons and healing over time. Healing cannot critically strike. The 30-second cooldown starts on detonation."
            );
            break;
        case "SearingRay":
            add("Tick interval", SPELL_VALUES.SearingRay.interval, "s");
            add("Beam length", SPELL_VALUES.SearingRay.maxLength, "px");
            notes.push(
                "Uses your selected target; otherwise prime, then click or tap an enemy. Never auto-selects a target. Refreshes every DoT touched. Each boon at cast start adds 0.5 s, capped at 1 s. Stuns, explicit interrupts and player movement interrupt the channel. Ordinary hits, roots, slows and target death do not. You can still cancel the cast. Cooldown starts after the channel ends."
            );
            break;
        case "Harmony":
            add(
                "Life steal",
                scale(SPELL_VALUES.Harmony.lifesteal, "lifesteal") * 100,
                "% of damage dealt"
            );
            notes.push(
                "Includes your damage over time and minion damage. Recasting refreshes the boon rather than stacking it."
            );
            break;
        case "Rewind": {
            add("Rewind window", scale(SPELL_VALUES.Rewind.window, "window"), "s");
            add(
                "Bonus health",
                scale(SPELL_VALUES.Rewind.maxHealthBonus, "maxHealthBonus") * 100,
                "% max HP"
            );
            const bonus =
                ((baseStats.attack_power ?? 0) + (baseStats.magic_power ?? 0)) *
                scale(SPELL_VALUES.Rewind.damageBuff, "damageBuff");
            add("Bonus attack power", bonus, "AP");
            add("Bonus magic power", bonus, "MP");
            notes.push(
                "Restores recorded health plus the level bonus, never lowering health or exceeding max HP. Blinks to a walkable position from the same time and removes all debuffs. Power bonuses use combined base attack and magic power; recasting refreshes the six-second buff."
            );
            break;
        }
        case "GlassSpire":
            add("Range", SPELL_VALUES.GlassSpire.range, "px");
            add("Fire interval", SPELL_VALUES.GlassSpire.interval, "s");
            notes.push(
                "One spire at a time. Recasting replaces it. Shards deal 20% more damage to rooted enemies on impact."
            );
            break;
        case "Doom":
            add("Mana refund", 40, "Mana");
            notes.push(
                "Tap the ability, then an enemy. Keeps an existing attack target. Only base critical chance applies. Consuming this bane cancels its damage. Consumption or death while active refunds half the paid cost, once."
            );
            break;
        case "Immolate": {
            const burn = scale(SPELL_VALUES.Immolate.burn, "burnPerTick");
            addDamage("Burn", burn, "per tick");
            const { duration, durationTick } = SPELL_VALUES.Immolate;
            addDamage(
                "Total burn",
                burn * Math.round(extend(scale(duration, "duration"), durationTick) / durationTick),
                "over its duration"
            );
            notes.push(
                `If the target dies burning, the burn jumps once to the nearest enemy within ${SPELL_VALUES.Immolate.jumpRange} px. A jumped burn does not jump again.`
            );
            break;
        }

        case "Miasma":
            addDamage(
                "Poison",
                scale(SPELL_VALUES.Miasma.poisonPerTick, "poisonPerTick"),
                "per second"
            );
            notes.push(
                `Duration is how long the poison lingers after an enemy leaves the cloud. Enemies inside take ${Math.round(SPELL_VALUES.Miasma.dotBonus * 100)}% more from every damage-over-time effect. No direct hit.`
            );
            break;
        case "AimedShot": {
            const patience = augmentParams(augments, "huntersPatience");
            if (patience) {
                add("Wind-up", aimedShotWindUp(patience), "s");
                addDamage(
                    "Damage vs full HP",
                    amount(SPELL_VALUES.AimedShot.damage) * aimedShotFullHealthMultiplier(patience),
                    "against enemies at full health"
                );
            }
            break;
        }
        case "Verdict":
            notes.push("Deals 30% more damage against weakened targets.");
            break;
        case "Charge":
            // Unstoppable: the dash runs through the pack (as in `Charge.effect`).
            if (augmentParams(augments, "unstoppable"))
                notes.push("Passes through enemies, hitting and stunning each one on the path.");
            break;
        case "Whirlwind":
            notes.push(`Per-target damage falls above ${SPELL_VALUES[spell].cap} targets.`);
            {
                const lacerate = augmentParams(augments, "lacerate");
                if (lacerate)
                    notes.push(`Each hit applies a bleed stack (up to ${lacerate.maxStacks}).`);
            }
            break;
        case "BattleStomp":
            // Fault Line: wider stomp, higher pack cap (as in combat).
            if (augments.includes("faultLine"))
                add("Radius", stompRadius(augments, BATTLESTOMP_RADIUS), "px");
            notes.push(
                `Per-target damage falls above ${stompTargetCap(augments, SPELL_VALUES.BattleStomp.cap)} targets.`
            );
            // Aftershock: the second stomp (as in `BattleStomp.effect`).
            {
                const aftershock = augmentParams(augments, "aftershock");
                if (aftershock)
                    notes.push(
                        `A second stomp ${aftershock.delaySec} s later deals ${aftershock.damagePct}% damage and stuns again.`
                    );
            }
            break;
        case "Multishot":
            notes.push(
                `Hits up to ${multishotTargetCap(augments, SPELL_VALUES.Multishot.cap)} targets.`
            );
            // Ricochet: each arrow bounces to another enemy (as in combat).
            if (ricochet) {
                addDamage(
                    "Bounce",
                    ricochetDamage(amount(SPELL_VALUES.Multishot.damage), ricochet),
                    "per arrow"
                );
                notes.push(
                    `Each arrow bounces ${ricochet.bounces === 1 ? "once" : `${ricochet.bounces} times`} to the nearest other enemy within ${ricochet.bounceRange} px at ${ricochet.bounceDamagePct}% damage.`
                );
            }
            break;
        case "Smite": {
            // Chain of Light: each jump is a strike at the chain's scale, as in
            // combat (`Smite.effect`).
            // Judgement multiplies the Healing row first, so jumps inherit it.
            const judgement = judgementHeal(augments);
            if (judgement) {
                const at = rows.findIndex((r) => r.label === "Healing");
                if (at >= 0)
                    rows[at] = { ...rows[at]!, value: rows[at]!.value * judgement.multiplier };
                notes.push(
                    `Judgement: healing is doubled and overheal becomes a shield of up to ${judgement.shieldMaxHpPct}% max health.`
                );
            }
            const chain = chainOfLightJumps(augments);
            if (!chain) break;
            const row = (label: string) => rows.find((r) => r.label === label)?.value ?? 0;
            add("Jumps", chain.jumps, "enemies");
            add("Jump damage", row("Damage") * chain.scale, "per jump");
            add("Jump healing", row("Healing") * chain.scale, "HP per jump");
            notes.push(
                `Each jump strikes the nearest unhit enemy within ${chain.range} px at ${Math.round(chain.scale * 100)}% damage and healing.`
            );
            break;
        }
        case "Heal":
            if (augmentParams(augments, "swiftPrayer")) {
                notes.push(
                    `No wind-up; healing is ${Math.round((1 - healingMultiplier) * 100)}% lower.`
                );
            }
            break;
        case "Consecration":
            add("Tick interval", SPELL_VALUES.Consecration.interval, "s while inside");
            {
                const radius = consecrationRadius(augments, CONSECRATION_RADIUS);
                if (radius !== CONSECRATION_RADIUS) add("Radius", radius, "px");
                if (augmentParams(augments, "hallowedTrail")) notes.push("The zone follows you.");
                const sanctified = augmentParams(augments, "sanctifiedGround");
                if (sanctified) {
                    notes.push(
                        `Enemies inside burn for ${sanctified.burnDurationSec} s (${sanctified.burnTickDamage} per tick); a burning enemy is not re-burned.`
                    );
                }
            }
            break;
        case "EarthShield":
            {
                const bedrock = augmentParams(augments, "bedrock");
                add("Charges", earthShieldCapacity(bedrock), "contacts");
                if (bedrock) {
                    add(
                        "Damage reduction",
                        bedrock.damageReductionPctPerCharge,
                        "% per charge used, until the shield ends"
                    );
                }
                const quakeShell = augmentParams(augments, "quakeShell");
                if (quakeShell) {
                    add(
                        "Finale stun",
                        quakeShell.stunSec,
                        "s, enemies within the last-charge burst"
                    );
                    add("Finale radius", quakeShell.radius, "px");
                }
            }
            break;
        case "Faith":
            add("Tick interval", SPELL_VALUES.Faith.interval, "s");
            notes.push("Also heals immediately on cast.");
            {
                const zeal = augmentParams(augments, "zeal");
                if (zeal)
                    notes.push(
                        `Ticks at full health damage the nearest enemy within ${zeal.rangePx} px instead of healing.`
                    );
                const steadfast = augmentParams(augments, "steadfast");
                if (steadfast)
                    notes.push(
                        `Each healing tick also shields for ${steadfast.shieldPct}% of its heal, up to ${steadfast.shieldMaxHpPct}% max health.`
                    );
            }
            break;
        case "SiphonSoul":
            add(
                "Healing",
                amount(SPELL_VALUES.SiphonSoul.damage) *
                    effectStrengthMultiplier("healing", effect),
                "HP per returning particle"
            );
            add("Particle interval", SPELL_VALUES.SiphonSoul.interval, "s");
            {
                // Soul Tether: the second drain, as SiphonSoul.startTether runs it.
                const tether = soulTetherDrain(augmentParams(augments, "soulTether"));
                if (tether) {
                    add(
                        "Tether healing",
                        amount(SPELL_VALUES.SiphonSoul.damage) *
                            effectStrengthMultiplier("healing", effect) *
                            tether.scale,
                        "HP per returning particle"
                    );
                    notes.push(
                        `Also drains the nearest other enemy within ${tether.range} px at ${Math.round(tether.scale * 100)}% damage and healing.`
                    );
                }
            }
            notes.push("Channel can end early; healing arrives as particles return.");
            {
                const glutton = augmentParams(augments, "glutton");
                if (glutton)
                    notes.push(
                        `Overheal becomes a shield, up to ${glutton.shieldMaxHpPct}% max health.`
                    );
            }
            break;
        case "BloodFurnace":
            // Less the school's health-cost cut (Hunger), as in combat.
            add(
                "Health spent",
                reducedHealthCost(scale(SPELL_VALUES.BloodFurnace.hpPerTick, "hpPerTick"), bonuses),
                "HP per tick"
            );
            add(
                "Resource restored",
                scale(
                    SPELL_VALUES.BloodFurnace.resourcePerTick[costResource(resource)],
                    "manaPerTick"
                ),
                `${resource} per tick`
            );
            add("Tick interval", SPELL_VALUES.BloodFurnace.interval, "s");
            {
                // Reclaim: heals back a share of the health spent, as in combat.
                const ticks = Math.round(
                    extend(
                        SPELL_VALUES.BloodFurnace.duration,
                        SPELL_VALUES.BloodFurnace.durationTick
                    ) / SPELL_VALUES.BloodFurnace.interval
                );
                const spent = reducedHealthCost(
                    scale(SPELL_VALUES.BloodFurnace.hpPerTick, "hpPerTick"),
                    bonuses
                );
                const reclaim = reclaimHealBack(augments, spent * ticks);
                if (reclaim)
                    add(
                        "Heals back",
                        reclaim.amount,
                        `HP over ${reclaim.durationSec} s after it ends`
                    );
            }
            notes.push("Ends early if the next tick would consume your remaining health.");
            break;
        case "SummonBeast": {
            const packLeader = augmentParams(augments, "packLeader");
            const pack = summonBeastPack(packLeader);
            const beastStats = summonStats * pack.statsMultiplier;
            if (packLeader) add("Beasts", pack.beasts, "per cast");
            add(
                "Pet attack power",
                scale(SPELL_VALUES.SummonBeast.statShare, "stat_share") * 100 * beastStats,
                packLeader ? "% of your attack power each" : "% of your attack power"
            );
            add(
                "Pet max health",
                200 * beastStats,
                packLeader ? "% of your max HP each" : "% of your max HP"
            );
            add(
                "Command attack power",
                scale(SPELL_VALUES.SummonBeast.buff, "buff") * 100,
                "%",
                true
            );
            add(
                "Command attack interval",
                -scale(SPELL_VALUES.SummonBeast.buff, "buff") * 100,
                "%",
                true
            );
            const primalBond = augmentParams(augments, "primalBond");
            if (primalBond) {
                add("Command heal", primalBondHeal(100, primalBond), "% of pet max HP");
                add("Taunt duration", primalBond.tauntSec, "s");
                add("Taunt radius", primalBond.tauntRadiusPx, "px");
            }
            if (packLeader)
                notes.push(
                    `Summons ${pack.beasts} beasts at ${packLeader.statsPct}% stats each; they last until killed or the biome ends. Command redirects every beast to your target.`
                );
            else
                notes.push(
                    "Pet lasts until killed or the biome ends. Command redirects it to your target."
                );
            if (primalBond)
                notes.push(
                    `Command makes ${packLeader ? "each beast" : "the pet"} taunt your target and every enemy within ${primalBond.tauntRadiusPx} px (bosses: half as long).`
                );
            break;
        }
        case "RaiseThrall":
            add(
                "Thrall attack power",
                (stats.magic_power ?? 0) *
                    SPELL_VALUES.RaiseThrall.damageShare *
                    levelFactor(spell, "power", level) *
                    summonStats,
                "per hit"
            );
            add(
                "Thrall max health",
                (stats.health_max ?? 0) *
                    SPELL_VALUES.RaiseThrall.healthShare *
                    levelFactor(spell, "health", level) *
                    summonStats,
                "HP"
            );
            add("Aura slow", -SPELL_VALUES.RaiseThrall.slow * 100, "% speed", true);
            add("Aura weaken", -SPELL_VALUES.RaiseThrall.weaken * 100, "% damage", true);
            notes.push("One thrall at a time. Recasting replaces it. Aura refreshes every second.");
            break;
        case "RaiseUndead": {
            const { perCorpse, cap } = army ?? raiseUndeadArmy(null);
            if (perCorpse > 1) add("Minions", perCorpse, "per corpse");
            const minionStats =
                scale(SPELL_VALUES.RaiseUndead.statShare, "stat_share") * 100 * summonStats;
            add(
                "Minion stats",
                minionStats,
                perCorpse > 1
                    ? "% of the corpse's attack power and health each"
                    : "% of the corpse's attack power and health"
            );
            notes.push(
                `Raises the nearest corpse (not a boss) and consumes it${perCorpse > 1 ? `, as ${perCorpse} minions` : ""}. Up to ${cap} at once; the oldest is replaced. Raised minions leave no corpse.`
            );
            // Grave Burst: each minion's burst, as % of the corpse's health
            // (the minion's max health is its stat share of it).
            const burst = augmentParams(augments, "graveBurst");
            if (burst) {
                addDamage(
                    "Expiry burst",
                    graveBurstDamage(minionStats, burst),
                    "% of the corpse's health per enemy"
                );
                add("Burst radius", burst.radiusPx, "px");
                notes.push(
                    `Each minion explodes when its lifespan ends (not when killed or replaced): ${burst.damagePct}% of its max health as magic damage to enemies within ${burst.radiusPx} px.`
                );
            }
            break;
        }
        case "RimeAegis":
            add(
                "Attacker slow",
                -scale(SPELL_VALUES.RimeAegis.slow, "slow") * 100,
                "% speed",
                true
            );
            add("Attacker attack speed", -SPELL_VALUES.RimeAegis.attackSlow * 100, "% speed", true);
            add("Slow lasts", extend(SPELL_VALUES.RimeAegis.slowDuration), "s");
            notes.push(
                "Adds its own shield on top of any you have (up to your max health), spent first. When the ward ends only its remaining shield is removed."
            );
            break;
        case "Veilstep":
            add("Base damage", SPELL_VALUES.Veilstep.baseDamageMultiplier * 100, "% attack power");
            add("Damage per bane", SPELL_VALUES.Veilstep.damageBonusPerBane * 100, "%", true);
            add(
                "Crit chance per bane",
                SPELL_VALUES.Veilstep.critPointsPerBane,
                "percentage points",
                true
            );
            notes.push(
                "Next weapon hit consumes all distinct banes, including DoTs and control effects. Damage compounds per bane; crit points add, capped at 100%. Minimum range: 80 px. Blocked landings cost nothing."
            );
            break;
        case "Retaliation":
            add(
                "Reflect / reduce",
                scale(SPELL_VALUES.Retaliation.reflect, "reflect") * 100,
                "% of attacker hit"
            );
            {
                const vengeance = augmentParams(augments, "vengeance");
                if (vengeance) {
                    notes.push(
                        `Vengeance: ${vengeance.storePct}% of reflected damage is stored and released as a ${vengeance.novaRadius} px nova when the effect ends.`
                    );
                }
            }
            break;
        case "Frostbolt":
            add(
                "Target speed",
                SPELL_VALUES.Frostbolt.modifiers.speed(1) * slowStrengthMultiplier(effect) * 100,
                "% for duration"
            );
            // Legendary (named ability): same param combat reads.
            {
                const frozenSolid = augmentParams(augments, "frozenSolid");
                if (frozenSolid) add("Freeze on slowed", frozenSolid.freezeSec, "s", true);
            }
            break;
        case "Enfeeble":
            add(
                "Target damage",
                scale(SPELL_VALUES.Enfeeble.modifiers.damage(1), "damage") * 100,
                "% for duration"
            );
            // Legendary (named ability): same param combat reads.
            {
                const withering = augmentParams(augments, "withering");
                if (withering)
                    add("Damage taken", withering.damageTakenPct, "% for duration", true);
                const contagion = augmentParams(augments, "contagion");
                if (contagion) {
                    add("Jumps on death", contagion.jumpTargets, "enemies");
                    add("Jump range", contagion.rangePx, "px");
                    notes.push(
                        `Contagion: when an Enfeebled enemy dies, Enfeeble jumps to the ${contagion.jumpTargets} nearest enemies within ${contagion.rangePx} px at full duration, never onto one already Enfeebled.`
                    );
                }
            }
            break;
        case "GraniteSigil":
            add(
                "Shield gain",
                (SPELL_VALUES.GraniteSigil.shieldGainMultiplier - 1) * 100,
                "%",
                true
            );
            add("Self speed", -SPELL_VALUES.GraniteSigil.slow * 100, "% for duration");
            notes.push("Gains 1% of its starting defence bonus every time you are hit.");
            notes.push("Cleansing the slow keeps the defence boon.");
        // Falls through to the stat-boon preview.
        case "Enrage":
        case "Focus":
        case "SanguinePact":
        case "PowerInfusion": {
            const modifiers = scaleEffect(spell, SPELL_VALUES[spell].modifiers, level);
            // Berserk (named ability): the same helper combat reads; the card
            // shows the at-or-above-threshold numbers and notes the doubling.
            const berserk = spell === "Enrage" ? enrageBerserk(augments, 100) : null;
            // Overcharge (named ability): stat bonuses ×1.5; same helper as combat.
            const charge = spell === "PowerInfusion" ? overcharge(augments) : null;
            for (const [key, modifier] of Object.entries(modifiers)) {
                if (berserk && key.startsWith("health_regen")) continue;
                const base = baseStats[key];
                const delta =
                    typeof modifier === "function"
                        ? modifier(typeof base === "number" ? base : 0)
                        : modifier;
                const label =
                    {
                        defence: "Defence",
                        critical_chance: "Crit chance",
                        attack_power: "Attack power",
                        magic_power: "Magic power",
                        speed: "Move speed",
                        attack_speed: "Attack interval",
                        health_regen_value: "Health regen",
                        health_regen_rate: "Health regen interval",
                        resource_regen_value: "Resource regen",
                        resource_regen_rate: "Resource regen interval",
                    }[key] ?? key;
                const unit =
                    key === "critical_chance"
                        ? "percentage points"
                        : key.endsWith("rate") || key === "attack_speed"
                          ? "s"
                          : key === "health_regen_value"
                            ? "HP per tick"
                            : key === "resource_regen_value"
                              ? `${resource} per tick`
                              : key === "speed"
                                ? "px/s"
                                : "";
                add(label, charge ? delta * charge.multiplier : delta, unit, true);
            }
            if (charge && charge.drainPctPerSec > 0) {
                notes.push(
                    `Bonuses are +${Math.round((charge.multiplier - 1) * 100)}%, but it drains ${charge.drainPctPerSec}% of max HP per second while active. Never kills you and ignores shields.`
                );
            }
            const berserkParams = spell === "Enrage" ? augmentParams(augments, "berserk") : null;
            if (berserkParams) {
                notes.push(
                    `Below ${berserkParams.healthThresholdPct}% HP its bonuses are ×${berserkParams.bonusMultiplier}, but it no longer gives HP regen.`
                );
            }
            const bloodlust = spell === "Enrage" ? augmentParams(augments, "bloodlust") : null;
            if (bloodlust) {
                notes.push(
                    `Kills extend it by ${bloodlust.extendSec} s (max +${bloodlust.maxExtendSec} s).`
                );
            }
            const shared =
                spell === "PowerInfusion" ? augmentParams(augments, "sharedPower") : null;
            if (shared) {
                notes.push(
                    shared.minionBonusPct === 100
                        ? "Your minions and pet get the same bonuses for the same duration (summoned before the cast)."
                        : `Your minions and pet get ${shared.minionBonusPct}% of these bonuses for the same duration (summoned before the cast).`
                );
            }
            const tunnel = spell === "Focus" ? augmentParams(augments, "tunnelVision") : null;
            if (tunnel) {
                notes.push(
                    `Crits extend it by ${tunnel.extendSec} s (max +${tunnel.maxExtendSec} s).`
                );
            }
            const afterimage = spell === "Focus" ? focusAfterimage(augments) : null;
            if (afterimage) {
                notes.push(
                    `When it ends, ${afterimage.share * 100}% of its bonus stays for ${afterimage.durationSec} s.`
                );
            }
            break;
        }
    }
    const spellDef = SPELL_DEFS[spell];
    // The school's cost reduction (Resonance) adds to the passives' one.
    const costMods = schoolCostMods(mods, bonuses);
    // A legendary's added cooldown (Cyclone: Whirlwind), as in combat.
    const cooldownAddSec = augmentCooldownAddSec(spell, augments);
    const cooldownMods = cooldownAddSec ? { ...mods, cooldown_add_sec: cooldownAddSec } : mods;
    const costOf = (
        state: Parameters<typeof spellCostFor>[0] & Parameters<typeof spellCooldownFor>[0]
    ) => ({
        cost: spellCostFor(state, resource, costMods),
        cooldown: spellCooldownFor(state, resource, cooldownMods),
    });
    return {
        rows,
        notes,
        ...costOf(spellDef),
        ...(spellDef.alternate ? { alternate: costOf(spellDef.alternate) } : {}),
    };
}

const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
// A cooldown in seconds: whole seconds as before, a passive-reduced one to
// two decimals (9.4, 1.88).
export const formatSeconds = (seconds: number): string => number.format(seconds);
export const formatPreviewRow = ({ label, value, unit, signed }: SpellPreviewRow): string =>
    `${label}: ${signed && value >= 0 ? "+" : ""}${number.format(value)}${unit.startsWith("%") ? "" : " "}${unit}`.trim();

export const nextPreviewRows = (current: SpellPreview, next: SpellPreview): SpellPreviewRow[] =>
    next.rows.filter((row, index) => row.value !== current.rows[index]?.value);
