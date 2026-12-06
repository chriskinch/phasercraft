import React, { useCallback, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { openSeal, rollSealOffer, unseal } from "@store/gameReducer";
import AbilityCard from "@components/AbilityCard";
import Button from "@components/Button";
import SchoolBadge from "@components/SchoolBadge";
import SealedScrollIcon from "@components/SealedScrollIcon";
import Toast from "@components/Toast";
import { SPELL_DEFS } from "@/types/game";
import type { SpellType } from "@/types/game";
import type { SchoolType } from "@/config/classes";
import { scrollStatus } from "@/lib/scrollStatus";
import { costResource } from "@/lib/spellCost";
import { sealName, sealStacks } from "@/lib/sealStatus";
import type { RootState } from "@store";
import theme from "@ui/themes.module.css";
import grid from "../molecules/ComponentsGrid.module.css";
import arcanumStyles from "./Arcanum.module.css";
import styles from "./ArcanumUnseal.module.css";

// Unseal button colour (as Merge / Learn).
const UNSEAL_COLOR = "#c9a3ff";

// Arcanum → Unseal (#1062, docs/specs/scroll-discovery.md → Flows: Unseal): held
// seals by school, the character's own first. Choosing one shows its saved offer
// (rolled and saved the first time, never rerolled) as ability cards with the
// Scrolls-tab reading hint; pick a card, then Unseal for its L1 scroll. A school
// with a single spell offers just that one, already picked.
const ArcanumUnseal: React.FC = () => {
    const dispatch = useDispatch();
    const game = useSelector((state: RootState) => state.game);
    const { sealedScrolls, sealOffers, character, ascension, learnedSpells, abilityLoadout } = game;
    const resource = costResource(game.stats.resource_type);

    const [school, setSchool] = useState<SchoolType | null>(null);
    const [picked, setPicked] = useState<SpellType | null>(null);
    const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
    const clearToast = useCallback(() => setToast(null), []);

    const stacks = sealStacks(sealedScrolls, character, ascension);
    // Resolved against the live store: a school unsealed or sold out drops it.
    const seal = stacks.find((s) => s.school === school) ?? null;
    const offer = seal ? (sealOffers[seal.school] ?? null) : null;
    // A single-spell offer is the result: picked already, one confirm button.
    const choice =
        offer?.length === 1 ? offer[0]! : picked && offer?.includes(picked) ? picked : null;
    const abilities = { character, ascension, learnedSpells, abilityLoadout };
    const hintFor = (spell: SpellType) => scrollStatus(abilities, spell, 1);

    const choose = (next: SchoolType) => {
        setSchool(next);
        setPicked(null);
        // First open: roll and save the offer (the reducer keeps a saved one).
        if (!sealOffers[next]) dispatch(openSeal(next, rollSealOffer(game, next)));
    };

    const onUnseal = () => {
        if (!seal || !choice) return;
        dispatch(unseal(seal.school, choice));
        setSchool(null);
        setPicked(null);
        setToast((t) => ({
            id: (t?.id ?? 0) + 1,
            message: `Unsealed ${SPELL_DEFS[choice].name} — L1 scroll added`,
        }));
    };

    const body = () => {
        if (stacks.length === 0) {
            return <p className={arcanumStyles.empty}>No sealed scrolls. Find them in dungeons.</p>;
        }
        if (!seal) return <p className={arcanumStyles.empty}>Choose a seal to open it.</p>;
        if (!offer) return <p className={arcanumStyles.empty}>This seal can't be opened.</p>;
        return (
            <div
                className={`${styles.offer} ${offer.length === 1 ? styles.single : ""}`}
                style={{ "--offer-cols": offer.length } as React.CSSProperties}
                role="radiogroup"
                aria-label={`${sealName(seal.school)} offer`}
                data-testid="seal-offer"
            >
                {offer.map((spell) => {
                    const status = hintFor(spell);
                    const selected = spell === choice;
                    const pick = () => setPicked(spell);
                    return (
                        <div
                            key={spell}
                            role="radio"
                            aria-checked={selected}
                            aria-label={SPELL_DEFS[spell].name}
                            tabIndex={0}
                            className={`${styles.choice} ${selected ? styles.selected : ""}`}
                            onClick={pick}
                            onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                    e.preventDefault();
                                    pick();
                                }
                            }}
                        >
                            <AbilityCard spell={spell} level={1} resourceType={resource} />
                            <p
                                className={`${styles.hint} ${status.readable ? styles.readable : styles.blocked}`}
                                data-testid="unseal-hint"
                            >
                                {status.hint}
                            </p>
                        </div>
                    );
                })}
            </div>
        );
    };

    return (
        <div className={styles.container}>
            <section className={`${theme.pixelEmboss} ${styles.seals}`} aria-label="Sealed scrolls">
                {stacks.map(({ key, school: s, count }) => (
                    <button
                        key={key}
                        type="button"
                        className={grid.slot}
                        aria-pressed={s === seal?.school}
                        aria-label={`${sealName(s)} ×${count}`}
                        title={sealName(s)}
                        onClick={() => choose(s)}
                    >
                        <SealedScrollIcon school={s} selected={s === seal?.school} />
                        <span className={grid.badge}>{count}</span>
                    </button>
                ))}
            </section>
            <section className={styles.body}>
                {seal && (
                    <p className={styles.heading}>
                        {sealName(seal.school)} · <SchoolBadge school={seal.school} />
                        {offer && offer.length > 1 && " · pick 1"}
                    </p>
                )}
                {body()}
                {toast && <Toast key={toast.id} message={toast.message} onDone={clearToast} />}
            </section>
            <div className={arcanumStyles.actionsColumn}>
                <div />
                <section className={arcanumStyles.actionsSection}>
                    <Button
                        text="Unseal"
                        bg_color={choice ? UNSEAL_COLOR : undefined}
                        disabled={!choice}
                        onClick={onUnseal}
                    />
                </section>
            </div>
        </div>
    );
};

export default ArcanumUnseal;
