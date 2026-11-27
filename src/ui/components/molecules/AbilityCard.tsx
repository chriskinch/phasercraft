import React from "react";
import { SPELL_DEFS } from "@/types/game";
import SchoolBadge from "@components/SchoolBadge";
import { useSpellPreview } from "@ui/hooks/useSpellPreview";
import { formatSeconds } from "@/lib/spellValues";
import SpellPreviewDetails from "./SpellPreviewDetails";
import type { SlotState, SpellCost, SpellLevel, SpellType } from "@/types/game";
import styles from "./AbilityCard.module.css";

// Card border by spell level: L1 grey, L2 green (fine), L3 blue (rare) — the
// item rarity colours, as on scroll tooltips.
export const LEVEL_COLORS: Record<SpellLevel, string> = {
    1: "#bbbbbb",
    2: "#00dd00",
    3: "#0077ff",
};

interface AbilityCardProps {
    spell: SpellType | null;
    level: SpellLevel;
    state?: SlotState;
    // The player's resource; the card shows the cost in it.
    resourceType: keyof SpellCost;
    // Shown when no spell is given (an empty slot).
    emptyText?: string;
    // Extra line under the level (picker: "Equipped in slot N").
    note?: string;
}

const formatRange = ({
    castRange,
    targetKind,
}: Pick<(typeof SPELL_DEFS)[SpellType], "castRange" | "targetKind">): string => {
    if (castRange !== undefined) return `${castRange}`;
    return targetKind === "self" ? "Self" : targetKind === "remote-enemy" ? "Unlimited" : "—";
};

// The ability card (spec: docs/specs/abilities-ui.md → Ability card): the
// Blacksmith result card's white face with a 5px border in the level colour.
const AbilityCard: React.FC<AbilityCardProps> = ({
    spell,
    level,
    state = "primary",
    resourceType,
    emptyText = "Tap a slot to see its ability.",
    note,
}) => {
    // Cost and cooldown with the passives' reductions (shared with the scroll
    // tooltip and the runtime through spellPreview).
    const preview = useSpellPreview(spell, level, resourceType);
    if (!spell || !preview) {
        return (
            <section className={styles.card} data-testid="ability-card">
                <p className={styles.muted}>{emptyText}</p>
            </section>
        );
    }

    const def = SPELL_DEFS[spell];
    const alternate = state === "primary" ? def.alternate : undefined;
    const current = state === "alternate" ? (def.alternate ?? def) : def;
    const currentCost = state === "alternate" ? (preview.alternate ?? preview) : preview;
    const alternateCost = preview.alternate;

    return (
        <section
            className={styles.card}
            style={{ "--level-color": LEVEL_COLORS[level] } as React.CSSProperties}
            data-testid="ability-card"
            aria-label={`${current.name} details`}
        >
            <h3 className={styles.name}>{current.name}</h3>
            <p className={styles.muted}>
                Level {level} · <SchoolBadge school={def.school} />
            </p>
            {note && <p className={styles.note}>{note}</p>}
            <p className={styles.description}>{current.description ?? def.description}</p>
            <SpellPreviewDetails spell={spell} level={level} resource={resourceType} showNext />
            <dl className={styles.rows}>
                <div>
                    <dt>Cost</dt>
                    <dd>
                        {currentCost.cost} {resourceType}
                    </dd>
                </div>
                <div>
                    <dt>Cooldown</dt>
                    <dd>{formatSeconds(currentCost.cooldown)}s</dd>
                </div>
                <div>
                    <dt>Range</dt>
                    <dd>{formatRange(current)}</dd>
                </div>
            </dl>
            {alternate && alternateCost && (
                // A two-state slot (#739): the state it switches to in a run.
                <div data-testid="ability-card-alternate">
                    <p className={styles.alternate}>
                        Switches to <strong>{alternate.name}</strong>
                    </p>
                    <dl className={styles.rows}>
                        <div>
                            <dt>Cost</dt>
                            <dd>
                                {alternateCost.cost} {resourceType}
                            </dd>
                        </div>
                        <div>
                            <dt>Cooldown</dt>
                            <dd>{formatSeconds(alternateCost.cooldown)}s</dd>
                        </div>
                    </dl>
                </div>
            )}
        </section>
    );
};

export default AbilityCard;
