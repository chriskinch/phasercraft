import React from "react";
import { useDispatch, useSelector } from "react-redux";
import Loot from "@components/Loot";
import PaginationControls from "@components/PaginationControls";
import { selectLoot } from "@store/gameReducer";
import { usePagination, useMeasuredPageSize } from "@ui/hooks/usePagination";
import type { LootItem } from "@/types/game";
import type { RootState } from "@store";
import { ICON_TILE, ICON_TILE_GAP } from "@ui/themes";
import styles from "./Stock.module.css";

const FALLBACK = 12;

// The Armory's stock: as many items as fit the space, paginated like the other
// shop grids. Clicking an item selects it for the Armory's Buy button.
const Stock = ({ items }: { items: LootItem[] }) => {
    const dispatch = useDispatch();
    const selected = useSelector((state: RootState) => state.game.selected);
    const { ref, cols, pageSize } = useMeasuredPageSize(
        ICON_TILE,
        ICON_TILE,
        ICON_TILE_GAP,
        FALLBACK
    );
    const { pageItems, page, pageCount, hasPrev, hasNext, next, prev } = usePagination(
        items,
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
                data-testid="armory-stock"
            >
                {pageItems.map((loot) => (
                    <Loot
                        key={loot.id}
                        loot={loot}
                        isSelected={selected ? selected.id === loot.id : false}
                        setSelected={() => dispatch(selectLoot(loot))}
                    />
                ))}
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

export default Stock;
