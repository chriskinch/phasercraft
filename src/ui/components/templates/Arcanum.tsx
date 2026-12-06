import React, { useCallback, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { combineScrolls, dispelPassiveScroll, dispelScroll, tradeScroll } from "@store/gameReducer";
import Button from "@components/Button";
import ScrollsGrid from "@components/ScrollsGrid";
import { PagerSlotContext } from "@components/PaginationControls";
import Toast from "@components/Toast";
import ArcanumCraft from "@components/ArcanumCraft";
import ArcanumAttune from "@components/ArcanumAttune";
import ArcanumUnseal from "@components/ArcanumUnseal";
import { SCROLL_MERGE_COUNT, SPELL_DEFS } from "@/types/game";
import type { PassiveType } from "@/types/game";
import { mergeStatus, scrollStacks } from "@/lib/scrollStatus";
import { passiveScrollStacks } from "@/lib/passiveStatus";
import type { PassiveScrollStatus } from "@/lib/passiveStatus";
import { passiveArcanumHint, passiveDispelYieldText } from "@/lib/passiveText";
import {
    PASSIVE_TRADE_STATUS,
    dispelStatus,
    dispelYield,
    passiveDispelStatus,
    tradeStatus,
    yieldText,
} from "@/lib/spellCraft";
import type { ScrollStackView } from "@/lib/scrollStatus";
import type { RootState } from "@store";
import theme from "@ui/themes.module.css";
import styles from "./Arcanum.module.css";

// Merge button colour (as Equipment "Learn" / Blacksmith "Use item").
const MERGE_COLOR = "#c9a3ff";

const statusFor = ({ spell, level, count }: ScrollStackView) => mergeStatus(spell, level, count);

// A passive tile's tooltip in the Merge tab: never mergeable, so the hint points
// at Dispel. The Learn state is kept so an off-school badge still greys out.
const passiveStatusFor = (status: PassiveScrollStatus, id: PassiveType): PassiveScrollStatus => ({
    ...status,
    readable: false,
    hint: passiveArcanumHint(id),
});

// Arcanum (#386, #582): the town shop for scrolls. The header tabs pick Merge
// (3 of a spell at one level → 1 of the next; Trade a scroll to learn its
// recipe; Dispel one into parts), Craft (learnt recipes → L1 scrolls) or
// Attune (an epic passive scroll → a legendary of its school, #901) or Unseal
// (a sealed scroll → 1 of its offered spells, #1062).
// Same scroll grid as Equipment → Scrolls; its tooltip hint carries the Merge
// rule, and the selected stack's Trade/Dispel hints sit under the grid.
// Passive scrolls (#896) follow the spell scrolls; they only Dispel.
const Arcanum: React.FC = () => {
    const dispatch = useDispatch();
    const game = useSelector((state: RootState) => state.game);
    const { scrolls, passiveScrolls, arcanumTab } = game;
    const [selectedKey, setSelectedKey] = useState<string | null>(null);
    const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
    const [pagerSlot, setPagerSlot] = useState<HTMLDivElement | null>(null);
    const clearToast = useCallback(() => setToast(null), []);
    const notify = useCallback(
        (message: string) => setToast((t) => ({ id: (t?.id ?? 0) + 1, message })),
        []
    );

    if (arcanumTab === "craft") return <ArcanumCraft />;
    if (arcanumTab === "attune") return <ArcanumAttune />;
    if (arcanumTab === "unseal") return <ArcanumUnseal />;

    // Resolved against the live store, so a stack used up drops the selection.
    const stacks = scrollStacks(scrolls);
    const passiveStacks = passiveScrollStacks(passiveScrolls);
    const scroll = stacks.find((s) => s.key === selectedKey) ?? null;
    const passiveScroll = passiveStacks.find((s) => s.key === selectedKey) ?? null;
    const merge = scroll ? statusFor(scroll) : null;
    const trade = scroll
        ? tradeStatus(game, scroll.spell, scroll.level)
        : passiveScroll
          ? PASSIVE_TRADE_STATUS
          : null;
    const dispel = scroll
        ? dispelStatus(game, scroll.spell, scroll.level)
        : passiveScroll
          ? passiveDispelStatus(game, passiveScroll.passive)
          : null;

    const onMerge = () => {
        if (!scroll || !merge?.readable) return;
        const { spell, level } = scroll;
        dispatch(combineScrolls(spell, level));
        notify(`Merged ${SCROLL_MERGE_COUNT} ${SPELL_DEFS[spell].name} L${level} → L${level + 1}`);
    };

    const onTrade = () => {
        if (!scroll || !trade?.enabled) return;
        dispatch(tradeScroll(scroll.spell, scroll.level));
        notify(`Learnt the ${SPELL_DEFS[scroll.spell].name} recipe`);
    };

    const onDispel = () => {
        if (!dispel?.enabled) return;
        if (passiveScroll) {
            // The specials are rolled in the action creator; the toast names them.
            const action = dispelPassiveScroll(passiveScroll.passive);
            dispatch(action);
            notify(`Got ${passiveDispelYieldText(passiveScroll.passive, action.payload.specials)}`);
            return;
        }
        if (!scroll) return;
        const { spell, level } = scroll;
        dispatch(dispelScroll(spell, level));
        notify(`Got ${yieldText(dispelYield(spell, level))}`);
    };

    return (
        <PagerSlotContext.Provider value={pagerSlot}>
            <div className={styles.container}>
                <section className={`${theme.pixelEmboss} ${styles.inventorySection}`}>
                    {stacks.length === 0 && passiveStacks.length === 0 ? (
                        <p className={styles.empty}>No scrolls yet. Find them in dungeons.</p>
                    ) : (
                        <ScrollsGrid
                            selectedKey={selectedKey}
                            onSelect={setSelectedKey}
                            statusFor={statusFor}
                            passives
                            passiveStatusFor={passiveStatusFor}
                        />
                    )}
                    {toast && <Toast key={toast.id} message={toast.message} onDone={clearToast} />}
                </section>
                {trade && dispel && (
                    <ul className={styles.hints} data-testid="arcanum-hints">
                        <li>Trade: {trade.hint}</li>
                        <li>Dispel: {dispel.hint}</li>
                    </ul>
                )}
                {/* Pager on top, actions at the bottom (as Equipment/Merchant). */}
                <div className={styles.actionsColumn}>
                    <div ref={setPagerSlot} className={styles.pagerSlot} />
                    <section className={styles.actionsSection}>
                        {/* Disabled (grey) whenever the action would be refused; the
                    tooltip / hint lines say why. */}
                        <Button
                            text="Merge"
                            bg_color={merge?.readable ? MERGE_COLOR : undefined}
                            disabled={!merge?.readable}
                            onClick={onMerge}
                        />
                        <Button
                            text="Trade"
                            bg_color={trade?.enabled ? MERGE_COLOR : undefined}
                            disabled={!trade?.enabled}
                            onClick={onTrade}
                        />
                        <Button text="Dispel" disabled={!dispel?.enabled} onClick={onDispel} />
                    </section>
                </div>
            </div>
        </PagerSlotContext.Provider>
    );
};

export default Arcanum;
