import React, { useState } from "react";
import { useSelector, useDispatch } from "react-redux";

import Button from "@components/Button";
import FilterMenu from "@components/FilterMenu";
import type { FilterOption } from "@components/FilterMenu";
import Stock from "@components/Stock";
import { PagerSlotContext } from "@components/PaginationControls";
import theme from "@ui/themes.module.css";
import { buyLoot, toggleFilter } from "@store/gameReducer";
import { sortBy } from "@ui/operations/helpers";
import { useArmory } from "@ui/hooks/useArmory";
import { matchesAll } from "@/lib/filter";
import { PASSIVE_STAT_LABELS } from "@/lib/passiveText";
import type { RootState } from "@store";
import styles from "./Armory.module.css";

type SortKey = "qualitySort" | "pool";

// The stats armory gear rolls, as filter options.
const FILTER_OPTIONS: FilterOption[] = (
    [
        "attack_power",
        "magic_power",
        "attack_speed",
        "critical_chance",
        "health_max",
        "health_regen_rate",
        "health_regen_value",
        "defence",
        "speed",
    ] as const
).map((key) => ({ key, label: PASSIVE_STAT_LABELS[key] }));

const Armory: React.FC = () => {
    const dispatch = useDispatch();
    const coins = useSelector((state: RootState) => state.game.coins);
    const filters = useSelector((state: RootState) => state.game.filters);
    const selected = useSelector((state: RootState) => state.game.selected);
    const { items, status, buy, restockStore } = useArmory();
    const [sortKey, setSortKey] = useState<SortKey | null>(null);
    const [pagerSlot, setPagerSlot] = useState<HTMLDivElement | null>(null);

    if (status === "loading") return <div>Loading...</div>;
    if (status === "unavailable") return <div>The merchant is currently unavailable.</div>;

    // Sort and filter were the gateway's / Apollo cache's job; they are plain
    // client-side derivations now. Filtering keeps items whose stats include every
    // selected stat name (mirrors the old gateway filter).
    const activeFilters = filters ?? [];
    const filtered = items.filter((item) =>
        matchesAll(
            activeFilters,
            item.stats.map((stat) => stat.name)
        )
    );
    const visible = sortKey ? sortBy(filtered, { key: sortKey, order: "desc" }) : filtered;

    return (
        <PagerSlotContext.Provider value={pagerSlot}>
            <div className={styles.armoryContainer}>
                <section>
                    <h3>Sort</h3>
                    <Button text="Quality" onClick={() => setSortKey("qualitySort")} />
                    <Button text="Stats" onClick={() => setSortKey("pool")} />
                    <FilterMenu
                        options={FILTER_OPTIONS}
                        selected={activeFilters}
                        onToggle={(key) => dispatch(toggleFilter(key))}
                        onClear={() => dispatch(toggleFilter(""))}
                    />
                </section>
                <section className={`${theme.pixelEmboss} ${styles.stockSection}`}>
                    <Stock items={visible} />
                </section>
                {/* Pager on top, actions at the bottom (as Equipment/Merchant). */}
                <div className={styles.actionsColumn}>
                    <div ref={setPagerSlot} className={styles.pagerSlot} />
                    <section className={styles.actionsSection}>
                        <Button
                            text="Buy"
                            onClick={() => {
                                if (selected && selected.cost <= coins) {
                                    dispatch(buyLoot(selected));
                                    void buy(selected.id);
                                } else {
                                    console.log("CANNOT AFFORD");
                                }
                            }}
                        />
                        <Button text="Restock" onClick={() => void restockStore(45)} />
                    </section>
                </div>
            </div>
        </PagerSlotContext.Provider>
    );
};

export default Armory;
