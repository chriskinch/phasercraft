import React, { useCallback, useState } from "react";
import { useSelector, useDispatch } from "react-redux";
import {
    sellLoot,
    sellComponent,
    sellComponentStack,
    readScroll,
    sellScroll,
    readPassiveScroll,
    sellPassiveScroll,
    sellSealedScroll,
    learnSchematic,
    sellSchematic,
} from "@store/gameReducer";
import Button from "@components/Button";
import ListTabs from "@components/ListTabs";
import { PagerSlotContext } from "@components/PaginationControls";
import type { ListTab } from "@components/ListTabs";
import GearGrid from "@components/GearGrid";
import ComponentsGrid from "@components/ComponentsGrid";
import SpecialsGrid from "@components/SpecialsGrid";
import ScrollsGrid from "@components/ScrollsGrid";
import SchematicsGrid from "@components/SchematicsGrid";
import Toast from "@components/Toast";
import DroppableSlot from "@components/DroppableSlot";
import GroupedAttributes from "@components/GroupedAttributes";
import CharacterSummary from "@components/CharacterSummary";
import SellValuePopup from "@components/SellValuePopup";
import {
    COMPONENT_DEFS,
    PASSIVE_DEFS,
    PASSIVE_SELL_VALUE,
    SCROLL_SELL_VALUE,
    recipeById,
    schematicSellValue,
} from "@/types/game";
import { learnToast, scrollStacks, scrollStatus } from "@/lib/scrollStatus";
import { passiveLearnToast, passiveScrollStacks, passiveScrollStatus } from "@/lib/passiveStatus";
import { sealStacks } from "@/lib/sealStatus";
import type { RootState } from "@store";
import theme from "@ui/themes.module.css";
import styles from "./Equipment.module.css";

type Tab = "gear" | "parts" | "special" | "scrolls" | "schematics";

const TABS: ListTab<Tab>[] = [
    { id: "gear", label: "Gear" },
    { id: "parts", label: "Parts" },
    { id: "special", label: "Special" },
    { id: "scrolls", label: "Scrolls" },
    { id: "schematics", label: "Schematics" },
];

// Learn button colour (as the Blacksmith "Use item").
const LEARN_COLOR = "#c9a3ff";

// The equipment screen owns the inventory filter (Gear | Parts | Special | Scrolls |
// Schematics) and the sell
// controls together: both grids share the single Sell button in the actions
// column, so the tab, the selected component stack and the sell quantity all
// live here rather than inside the inventory panel.
const Equipment: React.FC = () => {
    const dispatch = useDispatch();
    const {
        character,
        equipment: { amulet, body, helm, weapon },
        stats,
        selected,
        inventory,
        components,
        scrolls,
        sealedScrolls,
        learnedSpells,
        abilityLoadout,
        passiveScrolls,
        learnedPassives,
        passiveLoadout,
        level: { currentLevel: playerLevel },
        ascension,
        schematics,
        recipes,
        currentArea,
    } = useSelector((state: RootState) => state.game);
    // Scrolls and schematics only sell in town (no Sell button elsewhere).
    const inTown = currentArea === "town";

    const [tab, setTab] = useState<Tab>("gear");
    const [pagerSlot, setPagerSlot] = useState<HTMLDivElement | null>(null);
    const [selectedComponentId, setSelectedComponentId] = useState<string | null>(null);
    // Raw requested quantity; clamped on read to [1, stack.quantity] so a shrinking
    // stack or a change of selection can never leave it out of range.
    const [rawQty, setRawQty] = useState(1);
    const [selectedScrollKey, setSelectedScrollKey] = useState<string | null>(null);
    const [selectedSchematicId, setSelectedSchematicId] = useState<string | null>(null);
    const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
    const clearToast = useCallback(() => setToast(null), []);

    // Resolved against the live store, so a stack that gets sold out (and removed)
    // falls back to null instead of leaving a stale reference behind.
    const stack = components.find((s) => s.id === selectedComponentId) ?? null;
    const qty = stack ? Math.min(Math.max(1, rawQty), stack.quantity) : 1;
    const onParts = tab === "parts";
    // Specials are spent at the Blacksmith, never sold, so Sell is off here.
    const onSpecial = tab === "special";
    const onScrolls = tab === "scrolls";
    const onSchematics = tab === "schematics";
    // Resolved against the live store, so one learnt or sold out drops the selection.
    const schematic =
        selectedSchematicId && (schematics[selectedSchematicId] ?? 0) > 0
            ? (recipeById(selectedSchematicId) ?? null)
            : null;
    const schematicKnown = !!schematic && recipes.includes(schematic.id);

    // Like `stack`: resolved against the live store so a scroll stack read or
    // sold down to zero drops the selection.
    const scroll = scrollStacks(scrolls).find((s) => s.key === selectedScrollKey) ?? null;
    const abilities = { character, ascension, learnedSpells, abilityLoadout };
    // A selected passive scroll (#893), resolved the same way.
    const passiveScroll =
        passiveScrollStacks(passiveScrolls).find((s) => s.key === selectedScrollKey) ?? null;
    // A selected sealed scroll (#1062): sold here, opened only at the Arcanum.
    const seal =
        sealStacks(sealedScrolls, character, ascension).find((s) => s.key === selectedScrollKey) ??
        null;
    const status = scroll
        ? scrollStatus(abilities, scroll.spell, scroll.level)
        : passiveScroll
          ? passiveScrollStatus(
                { character, ascension, learnedPassives, passiveLoadout, level: playerLevel },
                passiveScroll.passive
            )
          : null;

    const notify = (message: string) => setToast((t) => ({ id: (t?.id ?? 0) + 1, message }));

    const learn = () => {
        if (onSchematics) {
            if (!schematic || schematicKnown) return;
            dispatch(learnSchematic(schematic.id));
            notify(`Learnt the ${schematic.result.name} recipe`);
            return;
        }
        if (!status?.readable) return;
        if (passiveScroll) {
            const message = passiveLearnToast(passiveLoadout, playerLevel, passiveScroll.passive);
            dispatch(readPassiveScroll(passiveScroll.passive));
            notify(message);
            return;
        }
        if (!scroll) return;
        const message = learnToast(abilities, scroll.spell, scroll.level);
        dispatch(readScroll(scroll.spell, scroll.level));
        notify(message);
    };

    const sell = () => {
        if (onSpecial) return;
        if (onSchematics) {
            schematic && dispatch(sellSchematic(schematic.id));
            return;
        }
        if (onScrolls) {
            // One at a time (spec).
            if (scroll) dispatch(sellScroll(scroll.spell, scroll.level, 1));
            else if (passiveScroll) dispatch(sellPassiveScroll(passiveScroll.passive, 1));
            else if (seal) dispatch(sellSealedScroll(seal.school, 1));
            return;
        }
        if (onParts) {
            stack && dispatch(sellComponent(stack.id, qty));
            return;
        }
        selected && inventory.includes(selected)
            ? dispatch(sellLoot(selected))
            : console.log("Nothing to sell?");
    };

    return (
        <PagerSlotContext.Provider value={pagerSlot}>
            <div className={styles.equipmentContainer}>
                <section className={styles.characterData}>
                    <CharacterSummary />
                    <div className={styles.characterStats}>
                        <GroupedAttributes stats={stats} />
                    </div>
                </section>
                <section className={styles.equipmentSection}>
                    <DroppableSlot slot="helm" loot={helm} />
                    <DroppableSlot slot="body" loot={body} />
                    <DroppableSlot slot="weapon" loot={weapon} />
                    <DroppableSlot slot="amulet" loot={amulet} />
                </section>
                <div className={styles.listPanel}>
                    {/* List tabs sit on top of the list they switch, so the actions
                    column holds only actions and fits a phone's height. */}
                    <ListTabs tabs={TABS} active={tab} onSelect={setTab} label="Inventory" />
                    <section className={`${theme.pixelEmboss} ${styles.inventorySection}`}>
                        <div className={styles.listArea}>
                            {onParts ? (
                                <ComponentsGrid
                                    selectedId={selectedComponentId}
                                    onSelectStack={setSelectedComponentId}
                                />
                            ) : onSpecial ? (
                                <SpecialsGrid />
                            ) : onSchematics ? (
                                <SchematicsGrid
                                    selectedId={selectedSchematicId}
                                    onSelect={setSelectedSchematicId}
                                />
                            ) : onScrolls ? (
                                <ScrollsGrid
                                    selectedKey={selectedScrollKey}
                                    onSelect={setSelectedScrollKey}
                                    passives
                                    sealed
                                />
                            ) : (
                                <GearGrid />
                            )}
                        </div>
                        {/* Sell value lives in the inventory box, not the action column. */}
                        {onParts && stack && (
                            <SellValuePopup value={COMPONENT_DEFS[stack.type].sellValue * qty} />
                        )}
                        {onScrolls && scroll && inTown && (
                            <SellValuePopup value={SCROLL_SELL_VALUE[scroll.level]} />
                        )}
                        {onScrolls && passiveScroll && inTown && (
                            <SellValuePopup
                                value={PASSIVE_SELL_VALUE[PASSIVE_DEFS[passiveScroll.passive].tier]}
                            />
                        )}
                        {onScrolls && seal && inTown && (
                            // A seal sells for an L1 scroll's value (spec decision).
                            <SellValuePopup value={SCROLL_SELL_VALUE[1]} />
                        )}
                        {onSchematics && schematic && inTown && (
                            <SellValuePopup value={schematicSellValue(schematic)} />
                        )}
                        {toast && (
                            <Toast key={toast.id} message={toast.message} onDone={clearToast} />
                        )}
                    </section>
                </div>
                <div className={styles.actionsColumn}>
                    {/* The grids' pager renders here, so the list gets the full height. */}
                    <div ref={setPagerSlot} className={styles.pagerSlot} />
                    <section className={styles.actionsSection}>
                        {onParts && (
                            // No quantity readout between the buttons — the number on the
                            // Sell button below is the counter.
                            <div className={styles.stepper} data-testid="sell-stepper">
                                <Button
                                    text="-"
                                    disabled={!stack || qty <= 1}
                                    onClick={() => setRawQty(qty - 1)}
                                />
                                <Button
                                    text="+"
                                    disabled={!stack || qty >= stack.quantity}
                                    onClick={() => setRawQty(qty + 1)}
                                />
                            </div>
                        )}
                        {/* A seal has no Learn: it is opened at the Arcanum. */}
                        {onScrolls && !seal && (
                            // Disabled (grey) whenever the read would be refused; the
                            // tooltip's hint line says why.
                            <Button
                                text="Learn"
                                bg_color={status?.readable ? LEARN_COLOR : undefined}
                                disabled={!status?.readable}
                                onClick={learn}
                            />
                        )}
                        {onSchematics && (
                            <Button
                                text={schematicKnown ? "Known" : "Learn"}
                                bg_color={schematic && !schematicKnown ? LEARN_COLOR : undefined}
                                disabled={!schematic || schematicKnown}
                                onClick={learn}
                            />
                        )}
                        {/* Scrolls and schematics sell in town only: no Sell button elsewhere. */}
                        {((!onScrolls && !onSchematics) || inTown) && (
                            <Button
                                text={onParts && qty > 1 ? `Sell ${qty}` : "Sell"}
                                disabled={
                                    onSpecial ||
                                    (onParts && !stack) ||
                                    (onScrolls && !scroll && !passiveScroll && !seal) ||
                                    (onSchematics && !schematic)
                                }
                                onClick={sell}
                            />
                        )}
                        {onParts && (
                            <Button
                                text="Sell All"
                                disabled={!stack}
                                onClick={() => stack && dispatch(sellComponentStack(stack.id))}
                            />
                        )}
                    </section>
                </div>
            </div>
        </PagerSlotContext.Provider>
    );
};

export default Equipment;
