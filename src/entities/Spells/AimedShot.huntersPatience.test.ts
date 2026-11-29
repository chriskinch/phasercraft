import { describe, it, expect, vi } from "vitest";
import AimedShot from "./AimedShot";
import type Enemy from "@entities/Enemy/Enemy";
import { ABILITY_SLOTS } from "@/types/game";
import type { PassiveType, SpellOptions, SpellType } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";
import { resolvePassives } from "@/lib/passives";
import { AUGMENT_PARAMS, augmentParams } from "@/lib/augments";
import type { AugmentId } from "@/types/augments";
import { SPELL_VALUES, spellPreview } from "@/lib/spellValues";
import { hittable } from "@entities/Enemy/hittable.testutil";

// Hunter's Patience: Piercing Bolt's wind-up -50% and +50% damage to
// full-HP enemies. Augments come from the real resolver.

let augments: AugmentId[] = [];

vi.mock("./Spell", () => ({
    default: class {
        constructor(config: Record<string, unknown>) {
            Object.assign(this, config);
        }
        setValue() {
            return { amount: 100, crit: false };
        }
        augmentParams(id: AugmentId) {
            return augmentParams(augments, id);
        }
    },
}));

const slots = <T>(...ids: (T | null)[]): (T | null)[] => [
    ...ids,
    ...Array<null>(ABILITY_SLOTS - ids.length).fill(null),
];

const equip = (passives: PassiveType[], abilities: SpellType[] = ["AimedShot"]) => {
    augments = resolvePassives({
        character: "Ranger" as PlayerName,
        ascension: null,
        abilityLoadout: slots(...abilities),
        passiveLoadout: slots(...passives),
        learnedPassives: passives,
    }).augments;
};

const spell = () => new AimedShot({ scene: {} } as unknown as SpellOptions);
const enemy = (hp: number) => hittable(hp, 100) as unknown as Enemy & ReturnType<typeof hittable>;
const dealt = (hp: number) => {
    const target = enemy(hp);
    spell().effect(target);
    return target.health.adjustValue.mock.calls[0]![0] as number;
};

describe("AimedShot × Hunter's Patience", () => {
    it("halves the wind-up", () => {
        equip(["HuntersPatience"]);
        const base = SPELL_VALUES.AimedShot.castTime;
        expect(spell().windUpTime()).toBeCloseTo(
            base * (1 - AUGMENT_PARAMS.huntersPatience.windUpReductionPct / 100)
        );
        expect(spell().windUpTime()).toBeCloseTo(base / 2);
    });

    it("deals +50% only to full-HP targets", () => {
        equip(["HuntersPatience"]);
        expect(dealt(100)).toBe(-150);
        expect(dealt(99)).toBe(-100);
    });

    it.each<[string, PassiveType[], SpellType[]]>([
        ["unequipped", [], ["AimedShot"]],
        ["inactive: Piercing Bolt not slotted", ["HuntersPatience"], ["Fireball"]],
    ])("changes nothing when %s", (_, passives, abilities) => {
        equip(passives, abilities);
        expect(spell().windUpTime()).toBe(SPELL_VALUES.AimedShot.castTime);
        expect(dealt(100)).toBe(-100);
    });

    it("applies on the next cast after a mid-run swap", () => {
        equip([]);
        const s = spell();
        expect(s.windUpTime()).toBe(1.25);
        equip(["HuntersPatience"]);
        expect(s.windUpTime()).toBeCloseTo(0.625);
    });

    it("stacks with Truestrike: pierce stays on, wind-up and damage still change", () => {
        equip(["Truestrike", "HuntersPatience"]);
        const s = spell();
        const pierce = (s as unknown as { projectilePierce(): { maxExtra?: number } | undefined })
            .projectilePierce;
        expect(pierce.call(s)?.maxExtra).toBe(AUGMENT_PARAMS.truestrike.extraPierce);
        expect(s.windUpTime()).toBeCloseTo(0.625);
        expect(dealt(100)).toBe(-150);
    });
});

describe("spellPreview × Hunter's Patience", () => {
    const stats = { attack_power: 100, magic_power: 0 };
    it("shows the shortened wind-up and the full-HP damage", () => {
        const base = spellPreview("AimedShot", 1, stats);
        const patient = spellPreview("AimedShot", 1, stats, stats, "mana", undefined, {}, [
            "huntersPatience",
        ]);
        expect(base.rows.map((r) => r.label)).toEqual(["Damage"]);
        const row = (label: string) => patient.rows.find((r) => r.label === label)!;
        expect(row("Wind-up").value).toBeCloseTo(0.625);
        expect(row("Damage vs full HP").value).toBeCloseTo(base.rows[0]!.value * 1.5);
        expect(row("Damage").value).toBe(base.rows[0]!.value);
    });
});
