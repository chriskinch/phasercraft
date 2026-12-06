import SpellPreviewDetails from "./SpellPreviewDetails";
import React from "react";
import { Tooltip } from "react-tooltip";
import { PASSIVE_DEFS, SPELL_DEFS } from "@/types/game";
import SchoolBadge from "@components/SchoolBadge";
import type { PassiveType, SpellLevel } from "@/types/game";
import type { SchoolType } from "@/config/classes";
import { SEAL_HINT, sealName } from "@/lib/sealStatus";
import { costResource } from "@/lib/spellCost";
import { formatSeconds } from "@/lib/spellValues";
import { useSpellPreview } from "@ui/hooks/useSpellPreview";
import { passiveSchool } from "@/lib/passiveStatus";
import { passiveAugmentText, passiveKindLabel, passiveStatLines } from "@/lib/passiveText";
import { RARITY_COLOR, type LootRarity } from "@/lib/lootRarity";
import type { SpellType } from "@entities/Spells/AssignSpell";
import type { ScrollStatus } from "@/lib/scrollStatus";
import type { PassiveScrollStatus } from "@/lib/passiveStatus";
import styles from "./PartTooltip.module.css";
import own from "./ScrollTooltip.module.css";

interface BaseProps {
    id: string;
    // Anchor-relative placement; edge columns open inward so the card stays
    // inside the inventory box.
    place?: "top" | "top-start" | "top-end";
}

interface SpellScrollProps extends BaseProps {
    spell: SpellType;
    level: SpellLevel;
    status: ScrollStatus;
    // The player's resource as stored ("Rage", "Mana", "Energy"; any case);
    // cost is shown in it, as the cast charges it.
    resource?: string;
    passive?: never;
    sealed?: never;
}

interface PassiveScrollProps extends BaseProps {
    passive: PassiveType;
    status: PassiveScrollStatus;
    spell?: never;
    level?: never;
    resource?: never;
    sealed?: never;
}

interface SealedScrollProps extends BaseProps {
    // A sealed scroll (#1062) of this school: no spell yet, so no status.
    sealed: SchoolType;
    spell?: never;
    level?: never;
    status?: never;
    resource?: never;
    passive?: never;
}

type ScrollTooltipProps = SpellScrollProps | PassiveScrollProps | SealedScrollProps;

// A passive tier's border: the gear rarity colour (fine = the loot "uncommon").
const tierBorder = (id: PassiveType): string => {
    const tier = PASSIVE_DEFS[id].tier;
    return RARITY_COLOR[(tier === "fine" ? "uncommon" : tier) as LootRarity];
};

const Hint: React.FC<{ status: ScrollStatus | PassiveScrollStatus }> = ({ status }) => (
    <p
        className={`${own.hint} ${status.readable ? own.readable : own.blocked}`}
        data-testid="scroll-hint"
    >
        {status.hint}
    </p>
);

// A passive scroll (#893): "<Tier> passive · <School>" (school for epic and
// legendary, grey when the character lacks it), stat lines, the augment, hint.
const PassiveScrollCard: React.FC<{ passive: PassiveType; status: PassiveScrollStatus }> = ({
    passive,
    status,
}) => {
    const school = passiveSchool(passive);
    const augment = passiveAugmentText(passive);
    return (
        <div
            className={`${styles.card} ${own.card}`}
            style={{ borderColor: tierBorder(passive) }}
            data-testid="passive-scroll-card"
        >
            <h3 className={styles.title}>{PASSIVE_DEFS[passive].name} Scroll</h3>
            <p className={own.muted}>
                {passiveKindLabel(passive)}
                {school && (
                    <>
                        {" · "}
                        <SchoolBadge school={school} muted={status.state === "offSchool"} />
                    </>
                )}
            </p>
            <ul className={own.stats}>
                {passiveStatLines(passive).map((line) => (
                    <li key={line}>{line}</li>
                ))}
            </ul>
            {augment && (
                <p className={own.augment}>
                    {augment.ability && <strong>{augment.ability}: </strong>}
                    {augment.text}
                </p>
            )}
            <Hint status={status} />
        </div>
    );
};

// A sealed scroll (#1062): its school and where to open it. Which spell it
// holds is picked at the Arcanum, so there is no Learn state.
const SealedScrollCard: React.FC<{ school: SchoolType }> = ({ school }) => (
    <div className={`${styles.card} ${own.card}`} data-testid="sealed-scroll-card">
        <h3 className={styles.title}>{sealName(school)}</h3>
        <p className={own.muted}>
            Sealed · <SchoolBadge school={school} />
        </p>
        <p className={`${own.hint} ${own.readable}`} data-testid="scroll-hint">
            {SEAL_HINT}
        </p>
    </div>
);

// Hover/tap card for a scroll in the Equipment Scrolls tab. A spell scroll shows
// name, level and school, effect, cost and cooldown; a passive scroll its tier,
// stats and augment. Both end with the readability hint (purple when the scroll
// can be read, red when not).
const ScrollTooltip: React.FC<ScrollTooltipProps> = (props) => {
    const { id, place = "top" } = props;
    return (
        <Tooltip
            className={`${styles.tooltip} ${own.tooltip}`}
            id={id}
            variant="light"
            place={place}
            globalCloseEvents={{ clickOutsideAnchor: true }}
        >
            {props.sealed !== undefined ? (
                <SealedScrollCard school={props.sealed} />
            ) : props.passive !== undefined ? (
                <PassiveScrollCard passive={props.passive} status={props.status} />
            ) : (
                <SpellScrollCard {...props} />
            )}
        </Tooltip>
    );
};

const SpellScrollCard: React.FC<SpellScrollProps> = ({ spell, level, status, resource }) => {
    const def = SPELL_DEFS[spell];
    const costKey = costResource(resource);
    // Cost and cooldown with the passives' reductions.
    const preview = useSpellPreview(spell, level, costKey)!;
    return (
        <div className={`${styles.card} ${own.card}`}>
            <h3 className={styles.title}>{def.name} Scroll</h3>
            <p className={own.muted}>
                Level {level} · <SchoolBadge school={def.school} />
            </p>
            <SpellPreviewDetails spell={spell} level={level} resource={resource} />
            <p className={own.muted}>
                Cost {preview.cost} {costKey} · Cooldown {formatSeconds(preview.cooldown)}s
            </p>
            <Hint status={status} />
        </div>
    );
};

export default ScrollTooltip;
