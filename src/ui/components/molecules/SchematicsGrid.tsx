import React from "react";
import { useSelector } from "react-redux";
import { Tooltip } from "react-tooltip";
import LootIcon from "@components/LootIcon";
import PaginationControls from "@components/PaginationControls";
import { usePagination, useMeasuredPageSize } from "@ui/hooks/usePagination";
import { RECIPES } from "@/types/game";
import { colorForQuality } from "@/lib/armoryClient";
import { SCHEMATIC_ICON_CATEGORY } from "@helpers/schematicSprites";
import type { RootState } from "@store";
import { ICON_TILE, ICON_TILE_GAP } from "@ui/themes";
// Same tiles and count badge as the Parts grid.
import styles from "./ComponentsGrid.module.css";
import tooltipStyles from "./PartTooltip.module.css";

const FALLBACK = 12;

interface SchematicsGridProps {
    // Controlled selection (a recipe id); the Equipment screen owns it because
    // the Learn / Sell buttons act on it.
    selectedId: string | null;
    onSelect: (id: string) => void;
}

// The inventory's Schematics tab: held schematics, one tile per recipe with its
// count. The tooltip says whether it can be learnt or is already known.
const SchematicsGrid: React.FC<SchematicsGridProps> = ({ selectedId, onSelect }) => {
    const { schematics, recipes } = useSelector(
        (state: RootState) => ({
            schematics: state.game.schematics,
            recipes: state.game.recipes,
        }),
        (a, b) => a.schematics === b.schematics && a.recipes === b.recipes
    );
    const held = RECIPES.filter((r) => (schematics[r.id] ?? 0) > 0);

    const { ref, cols, pageSize } = useMeasuredPageSize(
        ICON_TILE,
        ICON_TILE,
        ICON_TILE_GAP,
        FALLBACK
    );
    const { pageItems, page, pageCount, hasPrev, hasNext, next, prev } = usePagination(
        held,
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
                    } as React.CSSProperties
                }
                data-testid="schematics-grid"
            >
                {pageItems.map((recipe) => {
                    const { quality, name } = recipe.result;
                    const tooltipId = `schematic-${recipe.id}`;
                    const known = recipes.includes(recipe.id);
                    const isSelected = recipe.id === selectedId;
                    return (
                        <React.Fragment key={recipe.id}>
                            <Tooltip
                                className={tooltipStyles.tooltip}
                                id={tooltipId}
                                variant="light"
                                globalCloseEvents={{ clickOutsideAnchor: true }}
                            >
                                <div
                                    className={tooltipStyles.card}
                                    style={{ borderColor: colorForQuality(quality) }}
                                >
                                    <h3 className={tooltipStyles.title}>{name} Schematic</h3>
                                    <p className={tooltipStyles.effect}>
                                        {known
                                            ? "Already known: sell in town"
                                            : "Learn to craft it"}
                                    </p>
                                </div>
                            </Tooltip>
                            <button
                                type="button"
                                data-tooltip-id={tooltipId}
                                className={styles.slot}
                                onContextMenu={(e) => e.preventDefault()}
                                aria-pressed={isSelected}
                                aria-label={`${name} Schematic ×${schematics[recipe.id]}`}
                                onClick={() => onSelect(recipe.id)}
                            >
                                <LootIcon
                                    category={SCHEMATIC_ICON_CATEGORY}
                                    color={colorForQuality(quality)}
                                    icon={quality}
                                    selected={isSelected}
                                />
                                <span className={styles.badge}>{schematics[recipe.id]}</span>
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

export default SchematicsGrid;
