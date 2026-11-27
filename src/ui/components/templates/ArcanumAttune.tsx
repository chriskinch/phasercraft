import React, { useCallback, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { attunePassiveScroll } from "@store/gameReducer";
import Button from "@components/Button";
import ForgeSlot from "@components/ForgeSlot";
import PassiveScrollIcon from "@components/PassiveScrollIcon";
import SchoolBadge from "@components/SchoolBadge";
import Toast from "@components/Toast";
import { PASSIVE_ATTUNE_COST, SPELL_DEFS, specialById } from "@/types/game";
import type { PassiveType } from "@/types/game";
import { playerSchools, schoolLabel } from "@/config/classes";
import { formatPassive, PASSIVE_TIER_COLOR } from "@/lib/passiveFormat";
import { isKnownClass } from "@/lib/classKits";
import {
    attuneEpics,
    attuneOutcome,
    attunePool,
    attuneSchool,
    attuneStatus,
    attuneToast,
    cycleAttuneSpecial,
    fillAttuneSpecials,
} from "@/lib/passiveAttune";
import { pixelEmbossVars, STAT_POSITIVE, STAT_NEGATIVE } from "@ui/themes";
import type { RootState } from "@store";
// Same forge-line layout as Arcanum → Craft and the Blacksmith.
import styles from "./Blacksmith.module.css";
import arcanumStyles from "./Arcanum.module.css";
import own from "./ArcanumAttune.module.css";

// Arcanum → Attune (#901, docs/specs/passives.md → Legendary chase): an epic
// passive scroll + any 3 specials + coins → a random legendary of the epic's
// school, unlearned ones first. The Craft tab's recipe-picker view: the card
// opens a picker of held epic scrolls (off-school ones too); the cost row's
// special slots are pre-filled from what the player holds and change on tap.
// `attuneStatus` is the reducer's own guard, so the button can't disagree.

const STAT_VARS = {
    "--stat-positive": STAT_POSITIVE,
    "--stat-negative": STAT_NEGATIVE,
} as React.CSSProperties;

const EMPTY_SPECIAL_TINT = pixelEmbossVars({ rgb: "153,0,255", a: 0.08 });
const COIN_TINT = pixelEmbossVars({ rgb: "255,195,77", a: 0.25 });
const EPIC = PASSIVE_TIER_COLOR.epic;
const LEGENDARY = PASSIVE_TIER_COLOR.legendary;

const ArcanumAttune: React.FC = () => {
    const dispatch = useDispatch();
    const game = useSelector((state: RootState) => state.game);
    const { passiveScrolls, learnedPassives, specials, coins, character, ascension } = game;

    const [view, setView] = useState<"forge" | "picker">("forge");
    const [slotted, setSlotted] = useState<PassiveType | null>(null);
    const [previewed, setPreviewed] = useState<PassiveType | null>(null);
    const [picks, setPicks] = useState<string[]>([]);
    const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
    const clearToast = useCallback(() => setToast(null), []);

    // Held epic scrolls, the character's schools first.
    const schools = isKnownClass(character) ? playerSchools(character, ascension) : [];
    const epics = attuneEpics(passiveScrolls, schools);
    // Resolved against the live store, so a used-up stack drops out.
    const held = (id: PassiveType | null): id is PassiveType => !!id && epics.includes(id);
    const epic = held(slotted) ? slotted : null;
    const preview = held(previewed) ? previewed : null;
    // Kept picks the player still holds, the rest filled from what is left.
    const cost = fillAttuneSpecials(specials, picks);
    const status = epic ? attuneStatus(game, epic, cost) : null;

    const onAttune = () => {
        if (!epic || !status?.enabled) return;
        const action = attunePassiveScroll(epic, cost);
        const result = attuneOutcome(learnedPassives, epic, action.payload.roll);
        dispatch(action);
        if (result) setToast((t) => ({ id: (t?.id ?? 0) + 1, message: attuneToast(epic, result) }));
    };

    // --- Epic scroll picker -------------------------------------------------
    if (view === "picker") {
        return (
            <div className={styles.blacksmith} style={STAT_VARS} data-testid="attune-picker">
                <section
                    className={styles.pickerList}
                    role="listbox"
                    aria-label="Epic passive scrolls"
                >
                    {epics.length === 0 && (
                        <p className={styles.muted}>
                            No epic passive scrolls. Find them in dungeons.
                        </p>
                    )}
                    {epics.map((id) => {
                        const ready = attuneStatus(game, id, cost).enabled;
                        const school = schoolLabel(attuneSchool(id) ?? "");
                        return (
                            <button
                                key={id}
                                type="button"
                                role="option"
                                aria-selected={id === preview}
                                className={styles.pickerRow}
                                onClick={() => setPreviewed(id)}
                            >
                                <PassiveScrollIcon tier="epic" selected={id === preview} />
                                <span className={styles.pickerText}>
                                    <span className={styles.pickerName}>
                                        {formatPassive(id).name} ×{passiveScrolls[id]}
                                    </span>
                                    <span className={ready ? styles.ready : styles.short}>
                                        {ready ? "Ready" : "Missing parts"} · {school} legendary
                                    </span>
                                </span>
                            </button>
                        );
                    })}
                </section>

                <section className={styles.pickerDetail} data-testid="attune-picker-detail">
                    {preview ? (
                        <EpicCard id={preview} />
                    ) : (
                        <p className={styles.muted}>
                            Choose an epic scroll to see what it attunes.
                        </p>
                    )}
                </section>

                <section className={styles.pickerActions}>
                    <Button
                        text="Use scroll"
                        disabled={!preview}
                        onClick={() => {
                            if (!preview) return;
                            setSlotted(preview);
                            setView("forge");
                        }}
                    />
                    <Button text="Back" onClick={() => setView("forge")} />
                </section>
            </div>
        );
    }

    // --- Forge --------------------------------------------------------------
    const text = epic ? formatPassive(epic) : null;
    const school = epic ? attuneSchool(epic) : null;
    const pool = epic ? attunePool(learnedPassives, epic) : null;

    return (
        <div className={styles.blacksmith} style={STAT_VARS} data-testid="attune-forge">
            <section className={styles.forgeLine}>
                {/* Inputs scroll on a short screen; the button stays pinned. */}
                <div className={styles.forgeInputs}>
                    <button
                        type="button"
                        className={styles.recipeCard}
                        data-testid="attune-epic-card"
                        onClick={() => (epic ? setSlotted(null) : setView("picker"))}
                    >
                        {epic ? (
                            <ForgeSlot quality="epic">
                                <PassiveScrollIcon bare tier="epic" />
                            </ForgeSlot>
                        ) : (
                            <ForgeSlot empty="+" />
                        )}
                        <span className={styles.recipeCardText}>
                            <span className={styles.sectionLabel}>Epic passive scroll</span>
                            <span className={styles.recipeName}>{text?.name ?? "No scroll"}</span>
                            <span className={styles.muted}>
                                {school && (
                                    <>
                                        <SchoolBadge school={school} />
                                        {" · "}
                                    </>
                                )}
                                {epic ? "Tap to remove" : "Tap to choose an epic scroll"}
                            </span>
                        </span>
                        <span
                            className={epic ? styles.removeBadge : styles.chevron}
                            aria-hidden="true"
                        >
                            {epic ? "✕" : "›"}
                        </span>
                    </button>

                    <div className={styles.parts}>
                        <div>
                            <h4 className={styles.sectionLabel}>
                                Any {PASSIVE_ATTUNE_COST.specials} specials
                            </h4>
                            <ul className={styles.componentRow}>
                                {Array.from({ length: PASSIVE_ATTUNE_COST.specials }, (_, i) => {
                                    const item = cost[i] ? specialById(cost[i]) : undefined;
                                    return (
                                        <li key={i}>
                                            <button
                                                type="button"
                                                className={styles.specialSlot}
                                                data-testid="attune-special-slot"
                                                disabled={!item}
                                                onClick={() =>
                                                    setPicks(cycleAttuneSpecial(specials, cost, i))
                                                }
                                            >
                                                <ForgeSlot
                                                    quality={item?.quality}
                                                    category={item ? "misc" : undefined}
                                                    icon={item?.icon}
                                                    empty="+"
                                                    emptyTint={EMPTY_SPECIAL_TINT}
                                                />
                                                <span className={styles.componentName}>
                                                    {item?.name ?? "Special"}
                                                </span>
                                                <span
                                                    className={item ? styles.muted : styles.short}
                                                >
                                                    {item ? "Tap to change" : "None left"}
                                                </span>
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>

                        <span className={styles.partsPlus} aria-hidden="true">
                            +
                        </span>

                        <div className={styles.componentSlot} data-testid="attune-coin-slot">
                            <h4 className={styles.sectionLabel}>Coins</h4>
                            <ForgeSlot emptyTint={COIN_TINT}>
                                <img className={own.coin} src="./UI/icons/coin.gif" alt="" />
                            </ForgeSlot>
                            <span className={styles.componentName}>
                                {PASSIVE_ATTUNE_COST.coins}
                            </span>
                            <span
                                className={
                                    coins >= PASSIVE_ATTUNE_COST.coins ? styles.ready : styles.short
                                }
                            >
                                {coins}/{PASSIVE_ATTUNE_COST.coins}
                            </span>
                        </div>
                    </div>
                </div>
                <Button
                    text={
                        epic
                            ? `${status?.enabled ? "Attune" : "Can't attune"} · ${PASSIVE_ATTUNE_COST.coins} coins`
                            : "Choose a scroll"
                    }
                    disabled={!status?.enabled}
                    onClick={onAttune}
                />
            </section>

            {/* The toast sits in the result card (no controls there), as on Craft. */}
            <section
                className={`${styles.resultCard} ${arcanumStyles.craftResult}`}
                data-testid="attune-result"
                style={{ "--rarity": epic ? LEGENDARY : "transparent" } as React.CSSProperties}
            >
                {epic && school && pool ? (
                    <>
                        <h4 className={styles.sectionLabel}>You will attune</h4>
                        <h3 className={styles.resultName}>
                            Random {schoolLabel(school)} legendary
                        </h3>
                        <p className={`${styles.resultMeta} ${own.meta}`}>
                            Legendary passive · <SchoolBadge school={school} />
                        </p>
                        <h4 className={styles.sectionLabel}>
                            {pool.unlearned.length > 0
                                ? `One of · unlearned first (${pool.unlearned.length} left)`
                                : "One of · all known"}
                        </h4>
                        <ul className={own.outcomes} data-testid="attune-outcomes">
                            {pool.all.map((id) => {
                                const { name, ability } = formatPassive(id);
                                const known = learnedPassives.includes(id);
                                return (
                                    <li key={id} className={known ? own.known : undefined}>
                                        <span>{name}</span>
                                        <span className={styles.muted}>
                                            {known ? "known" : ability && SPELL_DEFS[ability].name}
                                        </span>
                                    </li>
                                );
                            })}
                        </ul>
                        {status && !status.enabled && (
                            <p className={styles.short} data-testid="attune-shortfall">
                                {status.hint}
                            </p>
                        )}
                    </>
                ) : (
                    <p className={styles.muted}>
                        Choose an epic passive scroll to see the legendaries it can become.
                    </p>
                )}
                {toast && (
                    <Toast
                        key={toast.id}
                        message={toast.message}
                        onDone={clearToast}
                        placement="bottom"
                    />
                )}
            </section>
        </div>
    );
};

// An epic scroll in the picker: the shared passive formatter's card text plus
// what attuning it costs and gives.
const EpicCard: React.FC<{ id: PassiveType }> = ({ id }) => {
    const text = formatPassive(id);
    return (
        <section className={styles.resultCard} style={{ "--rarity": EPIC } as React.CSSProperties}>
            <h3 className={styles.resultName}>{text.name}</h3>
            <p className={`${styles.resultMeta} ${own.meta}`}>
                {text.tierLabel}
                {text.school && (
                    <>
                        {" · "}
                        <SchoolBadge school={text.school} />
                    </>
                )}
            </p>
            <ul className={own.stats}>
                {text.statLines.map((line) => (
                    <li key={line}>{line}</li>
                ))}
            </ul>
            {text.augment && <p className={own.augment}>{text.augment}</p>}
            <p className={own.attuneLine}>
                Attune: any {PASSIVE_ATTUNE_COST.specials} specials + {PASSIVE_ATTUNE_COST.coins}{" "}
                coins → a random {schoolLabel(text.school ?? "")} legendary.
            </p>
        </section>
    );
};

export default ArcanumAttune;
