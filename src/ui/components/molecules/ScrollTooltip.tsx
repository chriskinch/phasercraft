import SpellPreviewDetails from "./SpellPreviewDetails";
import React from "react";
import { Tooltip } from "react-tooltip";
import { SPELL_DEFS } from "@/types/game";
import SchoolBadge from "@components/SchoolBadge";
import type { SpellLevel } from "@/types/game";
import { costResource } from "@/lib/spellCost";
import { formatSeconds } from "@/lib/spellValues";
import { useSpellPreview } from "@ui/hooks/useSpellPreview";
import type { SpellType } from "@entities/Spells/AssignSpell";
import type { ScrollStatus } from "@/lib/scrollStatus";
import styles from "./PartTooltip.module.css";
import own from "./ScrollTooltip.module.css";

interface ScrollTooltipProps {
    id: string;
    spell: SpellType;
    level: SpellLevel;
    status: ScrollStatus;
    // The player's resource as stored ("Rage", "Mana", "Energy"; any case);
    // cost is shown in it, as the cast charges it.
    resource?: string;
    // Anchor-relative placement; edge columns open inward so the card stays
    // inside the inventory box.
    place?: "top" | "top-start" | "top-end";
}

// Hover/tap card for a scroll in the Equipment Scrolls tab: name, level and
// classes, effect, cost and cooldown, then the readability hint (purple when
// the scroll can be read, red when not).
const ScrollTooltip: React.FC<ScrollTooltipProps> = ({
    id,
    spell,
    level,
    status,
    resource,
    place = "top",
}) => {
    const def = SPELL_DEFS[spell];
    const costKey = costResource(resource);
    // Cost and cooldown with the passives' reductions.
    const preview = useSpellPreview(spell, level, costKey)!;

    return (
        <Tooltip
            className={`${styles.tooltip} ${own.tooltip}`}
            id={id}
            variant="light"
            place={place}
            globalCloseEvents={{ clickOutsideAnchor: true }}
        >
            <div className={`${styles.card} ${own.card}`}>
                <h3 className={styles.title}>{def.name} Scroll</h3>
                <p className={own.muted}>
                    Level {level} · <SchoolBadge school={def.school} />
                </p>
                <SpellPreviewDetails spell={spell} level={level} resource={resource} />
                <p className={own.muted}>
                    Cost {preview.cost} {costKey} · Cooldown {formatSeconds(preview.cooldown)}s
                </p>
                <p
                    className={`${own.hint} ${status.readable ? own.readable : own.blocked}`}
                    data-testid="scroll-hint"
                >
                    {status.hint}
                </p>
            </div>
        </Tooltip>
    );
};

export default ScrollTooltip;
