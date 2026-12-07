import React from "react";
import { useSelector } from "react-redux";
import ScrollIcon from "@components/ScrollIcon";
import PassiveScrollIcon from "@components/PassiveScrollIcon";
import SealedScrollIcon from "@components/SealedScrollIcon";
import ScrollTooltip from "./ScrollTooltip";
import PaginationControls from "@components/PaginationControls";
import { usePagination, useMeasuredPageSize } from "@ui/hooks/usePagination";
import { PASSIVE_DEFS, SPELL_DEFS } from "@/types/game";
import type { PassiveType } from "@/types/game";
import { scrollStacks, scrollStatus } from "@/lib/scrollStatus";
import type { ScrollStackView, ScrollStatus } from "@/lib/scrollStatus";
import { passiveScrollStacks, passiveScrollStatus } from "@/lib/passiveStatus";
import type { PassiveScrollStackView, PassiveScrollStatus } from "@/lib/passiveStatus";
import { sealName, sealStacks } from "@/lib/sealStatus";
import type { SealStackView } from "@/lib/sealStatus";
import { NEW_PIP_IMAGE } from "@helpers/passiveScrollSprites";
import type { RootState } from "@store";
import { ICON_TILE, ICON_TILE_GAP } from "@ui/themes";
// Same tiles and count badge as the Parts grid.
import styles from "./ComponentsGrid.module.css";
import own from "./ScrollsGrid.module.css";

const FALLBACK = 12;

interface ScrollsGridProps {
    // Controlled selection (a `scrollKey`); the Equipment screen owns it because
    // the Learn / Sell buttons act on it.
    selectedKey: string | null;
    onSelect: (key: string) => void;
    // Tooltip hint per stack. Defaults to the Equipment Learn rules; the Arcanum
    // passes its Merge rules.
    statusFor?: (stack: ScrollStackView) => ScrollStatus;
    // Also list passive scrolls, after the spell scrolls (Equipment Scrolls tab,
    // Arcanum Merge tab).
    passives?: boolean;
    // Rewrites a passive tile's Learn status (the Arcanum passes its Merge hint);
    // its `state` still drives the greyed school badge and the new pip.
    passiveStatusFor?: (status: PassiveScrollStatus, passive: PassiveType) => PassiveScrollStatus;
    // Also list sealed scrolls (#1062), between the spell and passive scrolls
    // (Equipment Scrolls tab).
    sealed?: boolean;
}

type Stack =
    | ({ kind: "spell" } & ScrollStackView)
    | ({ kind: "sealed" } & SealStackView)
    | ({ kind: "passive" } & PassiveScrollStackView);

// The inventory's Scrolls tab: one tile per spell + level held, then one per
// sealed school held (own schools first), then one per passive held, each with a count badge and a tooltip carrying the readability
// hint. A passive not yet learned gets a gold sparkle pip.
const ScrollsGrid: React.FC<ScrollsGridProps> = ({
    selectedKey,
    onSelect,
    statusFor,
    passives = false,
    passiveStatusFor,
    sealed = false,
}) => {
    const {
        scrolls,
        sealedScrolls,
        passiveScrolls,
        character,
        ascension,
        learnedSpells,
        abilityLoadout,
        learnedPassives,
        passiveLoadout,
        playerLevel,
        resource,
    } = useSelector(
        (state: RootState) => ({
            scrolls: state.game.scrolls,
            sealedScrolls: state.game.sealedScrolls,
            passiveScrolls: state.game.passiveScrolls,
            character: state.game.character,
            ascension: state.game.ascension,
            learnedSpells: state.game.learnedSpells,
            abilityLoadout: state.game.abilityLoadout,
            learnedPassives: state.game.learnedPassives,
            passiveLoadout: state.game.passiveLoadout,
            playerLevel: state.game.level.currentLevel,
            resource: state.game.stats.resource_type,
        }),
        (a, b) =>
            a.scrolls === b.scrolls &&
            a.sealedScrolls === b.sealedScrolls &&
            a.passiveScrolls === b.passiveScrolls &&
            a.character === b.character &&
            a.ascension === b.ascension &&
            a.learnedSpells === b.learnedSpells &&
            a.abilityLoadout === b.abilityLoadout &&
            a.learnedPassives === b.learnedPassives &&
            a.passiveLoadout === b.passiveLoadout &&
            a.playerLevel === b.playerLevel &&
            a.resource === b.resource
    );
    const stacks: Stack[] = [
        ...scrollStacks(scrolls).map((s) => ({ kind: "spell" as const, ...s })),
        ...(sealed
            ? sealStacks(sealedScrolls, character, ascension).map((s) => ({
                  kind: "sealed" as const,
                  ...s,
              }))
            : []),
        ...(passives
            ? passiveScrollStacks(passiveScrolls).map((s) => ({ kind: "passive" as const, ...s }))
            : []),
    ];

    const { ref, cols, pageSize } = useMeasuredPageSize(
        ICON_TILE,
        ICON_TILE,
        ICON_TILE_GAP,
        FALLBACK
    );
    const { pageItems, page, pageCount, hasPrev, hasNext, next, prev } = usePagination(
        stacks,
        pageSize
    );

    return (
        <div className={styles.panel}>
            <div
                ref={ref}
                className={styles.grid}
                style={
                    {
                        "--cols": cols,
                        "--cell": `${ICON_TILE}px`,
                        "--gap": `${ICON_TILE_GAP}px`,
                        // Lets ScrollTooltip cap its width to the box (100cqw).
                        containerType: "inline-size",
                    } as React.CSSProperties
                }
                data-testid="scrolls-grid"
            >
                {pageItems.map((stack, i) => {
                    const { key, count } = stack;
                    // Open the card inward: left-half columns align its left edge to
                    // the tile, right-half its right edge; an odd grid's middle centres.
                    const col = i % cols;
                    const mid = (cols - 1) / 2;
                    const place = col < mid ? "top-start" : col > mid ? "top-end" : "top";
                    const isSelected = key === selectedKey;
                    const tooltipId = `scroll-${key}`;
                    if (stack.kind === "sealed") {
                        const { school } = stack;
                        return (
                            <React.Fragment key={key}>
                                <ScrollTooltip id={tooltipId} sealed={school} place={place} />
                                <button
                                    type="button"
                                    data-tooltip-id={tooltipId}
                                    className={styles.slot}
                                    onContextMenu={(e) => e.preventDefault()}
                                    aria-pressed={isSelected}
                                    aria-label={`${sealName(school)} ×${count}`}
                                    onClick={() => onSelect(key)}
                                >
                                    <SealedScrollIcon school={school} selected={isSelected} />
                                    <span className={styles.badge}>{count}</span>
                                </button>
                            </React.Fragment>
                        );
                    }
                    if (stack.kind === "passive") {
                        const { passive } = stack;
                        const learnStatus = passiveScrollStatus(
                            {
                                character,
                                ascension,
                                learnedPassives,
                                passiveLoadout,
                                level: playerLevel,
                            },
                            passive
                        );
                        const status = passiveStatusFor
                            ? passiveStatusFor(learnStatus, passive)
                            : learnStatus;
                        return (
                            <React.Fragment key={key}>
                                <ScrollTooltip
                                    id={tooltipId}
                                    passive={passive}
                                    status={status}
                                    place={place}
                                />
                                <button
                                    type="button"
                                    data-tooltip-id={tooltipId}
                                    className={styles.slot}
                                    onContextMenu={(e) => e.preventDefault()}
                                    aria-pressed={isSelected}
                                    aria-label={`${PASSIVE_DEFS[passive].name} Scroll ×${count}${status.state === "learn" ? ", new" : ""}`}
                                    onClick={() => onSelect(key)}
                                >
                                    <PassiveScrollIcon
                                        tier={PASSIVE_DEFS[passive].tier}
                                        selected={isSelected}
                                    />
                                    <span className={styles.badge}>{count}</span>
                                    {/* New = readable and not learned; learned and
                                    off-school scrolls get no pip. */}
                                    {status.state === "learn" && (
                                        <span
                                            className={own.newPip}
                                            style={{
                                                backgroundImage: `url(graphics/images/${NEW_PIP_IMAGE})`,
                                            }}
                                            data-testid="new-pip"
                                            aria-hidden="true"
                                        />
                                    )}
                                </button>
                            </React.Fragment>
                        );
                    }
                    const { spell, level } = stack;
                    const status = statusFor
                        ? statusFor(stack)
                        : scrollStatus(
                              { character, ascension, learnedSpells, abilityLoadout },
                              spell,
                              level
                          );
                    return (
                        <React.Fragment key={key}>
                            <ScrollTooltip
                                id={tooltipId}
                                spell={spell}
                                level={level}
                                status={status}
                                resource={resource}
                                place={place}
                            />
                            <button
                                type="button"
                                data-tooltip-id={tooltipId}
                                className={styles.slot}
                                onContextMenu={(e) => e.preventDefault()}
                                aria-pressed={isSelected}
                                aria-label={`${SPELL_DEFS[spell].name} Scroll L${level} ×${count}`}
                                onClick={() => onSelect(key)}
                            >
                                <ScrollIcon spell={spell} level={level} selected={isSelected} />
                                <span className={styles.badge}>{count}</span>
                            </button>
                        </React.Fragment>
                    );
                })}
            </div>
            <PaginationControls
                page={page}
                pageCount={pageCount}
                hasPrev={hasPrev}
                hasNext={hasNext}
                onPrev={prev}
                onNext={next}
            />
        </div>
    );
};

export default ScrollsGrid;
