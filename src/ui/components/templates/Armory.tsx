import React, { useEffect, useState } from "react";
import { useSelector, useDispatch } from "react-redux";

import Button from "@components/Button";
import Stock from "@components/Stock";
import { PagerSlotContext } from "@components/PaginationControls";
import theme from "@ui/themes.module.css";
import { buyLoot, payArmoryRestock, toggleFilter } from "@store/gameReducer";
import { freshArmoryRestock, restockCost, restockResetIn } from "@/lib/armoryRestock";
import { armoryCeiling } from "@/lib/armoryTier";
import { sortBy } from "@ui/operations/helpers";
import { useArmory } from "@ui/hooks/useArmory";
import { matchesAll } from "@/lib/filter";
import type { RootState } from "@store";
import styles from "./Armory.module.css";

type SortKey = "qualitySort" | "pool";

const Armory: React.FC = () => {
    const dispatch = useDispatch();
    const coins = useSelector((state: RootState) => state.game.coins);
    const filters = useSelector((state: RootState) => state.game.filters);
    const selected = useSelector((state: RootState) => state.game.selected);
    const unlockedBiomes = useSelector((state: RootState) => state.game.unlockedBiomes);
    const restockState = useSelector(
        (state: RootState) => state.game.armoryRestock ?? freshArmoryRestock()
    );
    const { items, status, buy, restockStore } = useArmory();
    const [sortKey, setSortKey] = useState<SortKey | null>(null);
    const [pagerSlot, setPagerSlot] = useState<HTMLDivElement | null>(null);
    // One restock at a time; it is charged only once the merchant restocks.
    const [restocking, setRestocking] = useState(false);
    // Re-render when the escalated price resets, so an open Armory shows the base.
    const [, setResetTick] = useState(0);
    const { count: restockCount, since: restockSince } = restockState;
    useEffect(() => {
        const wait = restockResetIn({ count: restockCount, since: restockSince }, Date.now());
        if (!wait) return;
        const timer = setTimeout(() => setResetTick((n) => n + 1), wait);
        return () => clearTimeout(timer);
    }, [restockCount, restockSince]);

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

    const filterOn = (filter: string) => activeFilters.includes(filter);
    // Wall-clock price; re-read on every render (coins, restocks and the reset re-render).
    // eslint-disable-next-line react-hooks/purity -- the price follows the clock
    const restockPrice = restockCost(restockState, Date.now());

    return (
        <PagerSlotContext.Provider value={pagerSlot}>
            <div className={styles.armoryContainer}>
                <section>
                    <h3>Sort</h3>
                    <Button text="Quality" onClick={() => setSortKey("qualitySort")} />
                    <Button text="Stats" onClick={() => setSortKey("pool")} />
                </section>
                <section>
                    <h3>Filter</h3>
                    <div className={styles.filterGrid}>
                        <Button
                            text="AP"
                            on={filterOn("attack_power")}
                            onClick={() => dispatch(toggleFilter("attack_power"))}
                        />
                        <Button
                            text="MP"
                            on={filterOn("magic_power")}
                            onClick={() => dispatch(toggleFilter("magic_power"))}
                        />
                        <Button
                            text="AS"
                            on={filterOn("attack_speed")}
                            onClick={() => dispatch(toggleFilter("attack_speed"))}
                        />
                        <Button
                            text="CC"
                            on={filterOn("critical_chance")}
                            onClick={() => dispatch(toggleFilter("critical_chance"))}
                        />
                        <Button
                            text="HM"
                            on={filterOn("health_max")}
                            onClick={() => dispatch(toggleFilter("health_max"))}
                        />
                        <Button
                            text="HR"
                            on={filterOn("health_regen_rate")}
                            onClick={() => dispatch(toggleFilter("health_regen_rate"))}
                        />
                        <Button
                            text="HV"
                            on={filterOn("health_regen_value")}
                            onClick={() => dispatch(toggleFilter("health_regen_value"))}
                        />
                        <Button
                            text="DF"
                            on={filterOn("defence")}
                            onClick={() => dispatch(toggleFilter("defence"))}
                        />
                        <Button
                            text="SP"
                            on={filterOn("speed")}
                            onClick={() => dispatch(toggleFilter("speed"))}
                        />
                    </div>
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
                        <Button
                            text="Restock"
                            disabled={restocking || coins < restockPrice}
                            onClick={() => {
                                if (restocking || coins < restockPrice) return;
                                const now = Date.now();
                                setRestocking(true);
                                restockStore(45, armoryCeiling(unlockedBiomes ?? []))
                                    .then(() => dispatch(payArmoryRestock(now)))
                                    .catch(() => undefined) // failed restock: nothing charged
                                    .finally(() => setRestocking(false));
                            }}
                        />
                        {/* Cost under the button: the escalating price outgrows the
                            fixed-width column if it sits in the label. */}
                        <span className={styles.restockCost} data-testid="restock-cost">
                            Cost {restockPrice}
                        </span>
                    </section>
                </div>
            </div>
        </PagerSlotContext.Provider>
    );
};

export default Armory;
