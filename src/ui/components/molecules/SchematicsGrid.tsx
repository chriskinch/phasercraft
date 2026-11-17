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

// The inventory's Schematics tab: held, unlearnt schematics, one tile per
// recipe with its count. Display only — schematics are learnt at the Blacksmith.
const SchematicsGrid: React.FC = () => {
    const schematics = useSelector((state: RootState) => state.game.schematics);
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
                                    <p className={tooltipStyles.effect}>Learn at the Blacksmith</p>
                                </div>
                            </Tooltip>
                            <div
                                data-tooltip-id={tooltipId}
                                className={styles.slot}
                                onContextMenu={(e) => e.preventDefault()}
                                role="img"
                                aria-label={`${name} Schematic ×${schematics[recipe.id]}`}
                            >
                                <LootIcon
                                    category={SCHEMATIC_ICON_CATEGORY}
                                    color={colorForQuality(quality)}
                                    icon={quality}
                                />
                                <span className={styles.badge}>{schematics[recipe.id]}</span>
                            </div>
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
