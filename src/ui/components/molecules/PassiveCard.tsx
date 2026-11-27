import React from "react";
import { SPELL_DEFS } from "@/types/game";
import type { PassiveType, SpellLevel } from "@/types/game";
import { formatPassive } from "@/lib/passiveFormat";
import SchoolBadge from "@components/SchoolBadge";
import SpellIcon from "@components/SpellIcon";
import SpellPreviewDetails from "./SpellPreviewDetails";
import cardStyles from "./AbilityCard.module.css";
import styles from "./PassiveCard.module.css";

interface PassiveCardProps {
    passive: PassiveType | null;
    // Why it has no effect right now (passiveInactiveReason), shown in red.
    inactiveReason?: string | null;
    // The character lacks the passive's school: its badge is greyed.
    offSchool?: boolean;
    // Extra line under the type line (picker: "Equipped in slot N").
    note?: string;
    // A legendary's named ability's learned level, for its estimate.
    abilityLevel?: SpellLevel;
    // Shown when no passive is given (an empty slot).
    emptyText?: string;
}

// The passive card (docs/specs/passives.md → Screens): the ability card's white
// face with a 5px border in the tier colour. Text comes from the shared
// formatter (formatPassive).
const PassiveCard: React.FC<PassiveCardProps> = ({
    passive,
    inactiveReason,
    offSchool,
    note,
    abilityLevel = 1,
    emptyText = "Tap a slot to see its passive.",
}) => {
    if (!passive) {
        return (
            <section className={cardStyles.card} data-testid="passive-card">
                <p className={cardStyles.muted}>{emptyText}</p>
            </section>
        );
    }

    const text = formatPassive(passive);
    const ability = text.ability ? SPELL_DEFS[text.ability] : null;

    return (
        <section
            className={cardStyles.card}
            style={{ "--level-color": text.color } as React.CSSProperties}
            data-testid="passive-card"
            data-tier={text.tier}
            aria-label={`${text.name} details`}
        >
            <h3 className={cardStyles.name}>{text.name}</h3>
            <p className={cardStyles.muted}>
                {text.tierLabel}
                {text.school && (
                    <>
                        {" · "}
                        <SchoolBadge school={text.school} greyed={offSchool} />
                    </>
                )}
            </p>
            {inactiveReason && <p className={styles.inactive}>{inactiveReason}</p>}
            {note && <p className={cardStyles.note}>{note}</p>}
            {text.statLines.length > 0 && (
                <ul className={styles.stats} aria-label="Stats">
                    {text.statLines.map((line) => (
                        <li key={line}>{line}</li>
                    ))}
                </ul>
            )}
            {text.augment && <p className={styles.augment}>{text.augment}</p>}
            {text.ability && ability && (
                <>
                    <p className={styles.augments}>
                        <span className={cardStyles.muted}>Augments</span>{" "}
                        <SpellIcon icon={ability.icon_name} scale={0.5} /> {ability.name}
                    </p>
                    <div className={styles.estimate} data-testid="passive-estimate">
                        <SpellPreviewDetails spell={text.ability} level={abilityLevel} />
                    </div>
                </>
            )}
        </section>
    );
};

export default PassiveCard;
