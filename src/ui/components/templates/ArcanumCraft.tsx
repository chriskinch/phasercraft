import SpellPreviewDetails from "../molecules/SpellPreviewDetails";
import React, { useCallback, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { craftSpecial, craftSpell } from "@store/gameReducer";
import Button from "@components/Button";
import ForgeSlot from "@components/ForgeSlot";
import LootIcon from "@components/LootIcon";
import SchoolBadge from "@components/SchoolBadge";
import ScrollIcon from "@components/ScrollIcon";
import Toast from "@components/Toast";
import { colorForQuality } from "@/lib/armoryClient";
import {
    COMPONENT_DEFS,
    SPECIAL_RECIPES,
    SPELL_DEFS,
    SPELL_RECIPES,
    SPELL_TYPES,
    isSpecialCraftId,
    specialById,
} from "@/types/game";
import type { ComponentType, SpecialCraftId, SpellType } from "@/types/game";
import { componentTotal } from "@/lib/materials";
import { craftStatus, recipeNeedsAscension, specialCraftStatus } from "@/lib/spellCraft";
import { pixelEmbossVars, STAT_POSITIVE, STAT_NEGATIVE } from "@ui/themes";
import type { RootState } from "@store";
// Same forge-line layout as the Blacksmith (docs/specs/blacksmith-crafting-ui.md).
import styles from "./Blacksmith.module.css";
import arcanumStyles from "./Arcanum.module.css";

// Arcanum → Craft (#582): a learnt spell recipe turns components + coins + its
// one mandatory special item into 1 L1 scroll. The recipe card opens a picker of
// learnt recipes only (Trade a found scroll on the Merge tab to learn one).
// `craftStatus` is the reducer's own guard, so the button can't disagree with it.
// Special-item recipes (the Soul Prism, SPECIAL_RECIPES) sit above the spells in
// the picker, always available: they take specials + coins and need no Trade.

const STAT_VARS = {
    "--stat-positive": STAT_POSITIVE,
    "--stat-negative": STAT_NEGATIVE,
} as React.CSSProperties;

const SLOT_COUNT = 4;
const EMPTY_SPECIAL_TINT = pixelEmbossVars({ rgb: "153,0,255", a: 0.08 });
// The scroll card reads in the Arcanum's purple.
const SCROLL_RARITY = "#c9a3ff";

const materialEntries = (spell: SpellType) =>
    Object.entries(SPELL_RECIPES[spell].materials) as Array<[ComponentType, number]>;

const SPECIAL_CRAFTS = Object.keys(SPECIAL_RECIPES) as SpecialCraftId[];

// What the forge line can hold: a learnt spell recipe or a special-item recipe.
type CraftTarget = SpellType | SpecialCraftId;

const ArcanumCraft: React.FC = () => {
    const dispatch = useDispatch();
    const game = useSelector((state: RootState) => state.game);
    const { components, specials, spellRecipes } = game;

    const [view, setView] = useState<"forge" | "picker">("forge");
    const [slotted, setSlotted] = useState<CraftTarget | null>(null);
    const [previewed, setPreviewed] = useState<CraftTarget | null>(null);
    const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
    const clearToast = useCallback(() => setToast(null), []);

    // Only learnt spell recipes exist on this screen, in roster order; special
    // recipes are always there.
    const known = SPELL_TYPES.filter((s) => spellRecipes.includes(s));
    const available = (t: CraftTarget | null): t is CraftTarget =>
        !!t && (isSpecialCraftId(t) || known.includes(t));
    const target = available(slotted) ? slotted : null;
    const preview = available(previewed) ? previewed : null;
    const prism = target && isSpecialCraftId(target) ? target : null;
    const spell = target && !isSpecialCraftId(target) ? target : null;
    const status = prism
        ? specialCraftStatus(game, prism)
        : spell
          ? craftStatus(game, spell)
          : null;

    const onCraft = () => {
        if (!status?.enabled) return;
        let message: string;
        if (prism) {
            dispatch(craftSpecial(prism));
            message = `Crafted 1 ${specialById(prism)?.name ?? prism}`;
        } else if (spell) {
            dispatch(craftSpell(spell));
            message = `Crafted 1 ${SPELL_DEFS[spell].name} L1`;
        } else return;
        setToast((t) => ({ id: (t?.id ?? 0) + 1, message }));
    };

    // --- Recipe picker ------------------------------------------------------
    if (view === "picker") {
        return (
            <div className={styles.blacksmith} style={STAT_VARS} data-testid="spell-recipe-picker">
                <section
                    className={styles.pickerList}
                    role="listbox"
                    aria-label="Your spell recipes"
                >
                    {SPECIAL_CRAFTS.map((id) => {
                        const item = specialById(id);
                        const ready = specialCraftStatus(game, id).enabled;
                        return (
                            <button
                                key={id}
                                type="button"
                                role="option"
                                aria-selected={id === preview}
                                className={styles.pickerRow}
                                onClick={() => setPreviewed(id)}
                            >
                                <LootIcon
                                    category="misc"
                                    color={colorForQuality(item?.quality ?? "common")}
                                    icon={item?.icon ?? "default"}
                                />
                                <span className={styles.pickerText}>
                                    <span className={styles.pickerName}>{item?.name ?? id}</span>
                                    <span className={ready ? styles.ready : styles.short}>
                                        {ready ? "Ready" : "Missing parts"}
                                    </span>
                                </span>
                            </button>
                        );
                    })}
                    {known.length === 0 && (
                        <p className={styles.muted}>
                            No recipes yet. Trade a found scroll on the Merge tab to learn its
                            recipe.
                        </p>
                    )}
                    {known.map((s) => {
                        const status = craftStatus(game, s);
                        const ready = status.enabled;
                        return (
                            <button
                                key={s}
                                type="button"
                                role="option"
                                aria-selected={s === preview}
                                className={styles.pickerRow}
                                onClick={() => setPreviewed(s)}
                            >
                                <ScrollIcon spell={s} level={1} />
                                <span className={styles.pickerText}>
                                    <span className={styles.pickerName}>{SPELL_DEFS[s].name}</span>
                                    <span className={ready ? styles.ready : styles.short}>
                                        {ready
                                            ? "Ready"
                                            : recipeNeedsAscension(game, s)
                                              ? status.hint
                                              : "Missing parts"}
                                    </span>
                                </span>
                            </button>
                        );
                    })}
                </section>

                <section className={styles.pickerDetail} data-testid="spell-picker-detail">
                    {preview && isSpecialCraftId(preview) ? (
                        <SpecialCard id={preview} />
                    ) : preview ? (
                        <ScrollCard spell={preview} />
                    ) : (
                        <p className={styles.muted}>Choose a recipe to see what it makes.</p>
                    )}
                </section>

                <section className={styles.pickerActions}>
                    <Button
                        text="Use recipe"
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
    const recipe = spell ? SPELL_RECIPES[spell] : null;
    const special = recipe ? specialById(recipe.special) : undefined;
    const specialHave = recipe ? (specials[recipe.special] ?? 0) : 0;
    const prismItem = prism ? specialById(prism) : undefined;
    const coins = prism ? SPECIAL_RECIPES[prism].coins : recipe?.coins;

    // One forge-line slot per input: a spell's components, or a special
    // recipe's specials (which fill the same row in place of components).
    const inputs: Array<{
        key: string;
        name: string;
        quality: string;
        category: string;
        icon: string;
        have: number;
        need: number;
    }> = prism
        ? (Object.entries(SPECIAL_RECIPES[prism].specials) as Array<[string, number]>).map(
              ([id, need]) => {
                  const item = specialById(id);
                  return {
                      key: id,
                      name: item?.name ?? id,
                      quality: item?.quality ?? "common",
                      category: "misc",
                      icon: item?.icon ?? "",
                      have: specials[id] ?? 0,
                      need,
                  };
              }
          )
        : spell
          ? materialEntries(spell).map(([type, need]) => ({
                key: type,
                name: COMPONENT_DEFS[type].name,
                quality: "common",
                category: "crafting",
                icon: COMPONENT_DEFS[type].icon,
                have: componentTotal(components, type),
                need,
            }))
          : [];

    return (
        <div className={styles.blacksmith} style={STAT_VARS} data-testid="spell-forge">
            <section className={styles.forgeLine}>
                {/* Inputs scroll on a short screen; the craft button stays pinned. */}
                <div className={styles.forgeInputs}>
                    <button
                        type="button"
                        className={styles.recipeCard}
                        data-testid="spell-recipe-card"
                        onClick={() => (target ? setSlotted(null) : setView("picker"))}
                    >
                        {prismItem ? (
                            <ForgeSlot
                                quality={prismItem.quality}
                                category="misc"
                                icon={prismItem.icon}
                            />
                        ) : (
                            <ForgeSlot empty="+">
                                {spell ? <ScrollIcon bare spell={spell} level={1} /> : undefined}
                            </ForgeSlot>
                        )}
                        <span className={styles.recipeCardText}>
                            <span className={styles.sectionLabel}>Recipe</span>
                            <span className={styles.recipeName}>
                                {prismItem
                                    ? prismItem.name
                                    : spell
                                      ? SPELL_DEFS[spell].name
                                      : "No recipe"}
                            </span>
                            <span className={styles.muted}>
                                {target ? "Tap to remove" : "Tap to choose from your recipes"}
                            </span>
                        </span>
                        <span
                            className={target ? styles.removeBadge : styles.chevron}
                            aria-hidden="true"
                        >
                            {target ? "✕" : "›"}
                        </span>
                    </button>

                    <div className={styles.parts}>
                        <div>
                            <h4 className={styles.sectionLabel}>
                                {prism ? "Specials" : "Components"}
                            </h4>
                            <ul className={styles.componentRow} data-testid="spell-component-slots">
                                {Array.from({ length: SLOT_COUNT }, (_, i) => {
                                    const input = inputs[i];
                                    if (!input) {
                                        return (
                                            <li key={i} className={styles.componentSlot}>
                                                <ForgeSlot />
                                                <span className={styles.muted}>Not needed</span>
                                            </li>
                                        );
                                    }
                                    return (
                                        <li key={input.key} className={styles.componentSlot}>
                                            <ForgeSlot
                                                quality={input.quality}
                                                category={input.category}
                                                icon={input.icon}
                                            />
                                            <span className={styles.componentName}>
                                                {input.name}
                                            </span>
                                            <span
                                                className={
                                                    input.have >= input.need
                                                        ? styles.ready
                                                        : styles.short
                                                }
                                            >
                                                {input.have}/{input.need}
                                            </span>
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>

                        {/* A special recipe's specials are its inputs (above), so it
                        has no separate special slot. */}
                        {!prism && (
                            <>
                                <span className={styles.partsPlus} aria-hidden="true">
                                    +
                                </span>

                                {/* Required, fixed by the recipe: not a picker like the
                                Blacksmith's optional special slot. */}
                                <div
                                    className={styles.componentSlot}
                                    data-testid="spell-special-slot"
                                >
                                    <h4 className={styles.sectionLabel}>Special</h4>
                                    <ForgeSlot
                                        quality={special?.quality}
                                        category={special ? "misc" : undefined}
                                        icon={special?.icon}
                                        empty="+"
                                        emptyTint={EMPTY_SPECIAL_TINT}
                                    />
                                    <span className={styles.componentName}>
                                        {special ? special.name : "Required"}
                                    </span>
                                    {special && (
                                        <span
                                            className={
                                                specialHave >= 1 ? styles.ready : styles.short
                                            }
                                        >
                                            {specialHave}/1
                                        </span>
                                    )}
                                </div>
                            </>
                        )}
                    </div>
                </div>
                <Button
                    text={
                        coins !== undefined
                            ? `${status?.enabled ? "Craft" : "Can't craft"} · ${coins} coins`
                            : "Choose a recipe"
                    }
                    disabled={!status?.enabled}
                    onClick={onCraft}
                />
            </section>

            {/* The toast sits in the result card (no controls there), pinned to
                its bottom, so it never covers the recipe card's × or Craft. */}
            <section
                className={`${styles.resultCard} ${arcanumStyles.craftResult}`}
                data-testid="spell-will-craft"
                style={
                    {
                        "--rarity": prismItem
                            ? colorForQuality(prismItem.quality)
                            : spell
                              ? SCROLL_RARITY
                              : "transparent",
                    } as React.CSSProperties
                }
            >
                {target ? (
                    <>
                        {prismItem ? (
                            <ForgeSlot
                                quality={prismItem.quality}
                                category="misc"
                                icon={prismItem.icon}
                            />
                        ) : (
                            spell && (
                                <ForgeSlot>
                                    <ScrollIcon bare spell={spell} level={1} />
                                </ForgeSlot>
                            )
                        )}
                        {prism ? (
                            <SpecialCard id={prism} bare />
                        ) : (
                            spell && <ScrollCard spell={spell} bare />
                        )}
                        {status && !status.enabled && (
                            <p className={styles.short} data-testid="spell-shortfall">
                                {status.hint}
                            </p>
                        )}
                    </>
                ) : (
                    <p className={styles.muted}>Choose a recipe to see the scroll it makes.</p>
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

// A crafted special item's details (Soul Prism): name, quality, description,
// its specials and coins.
const SpecialCard: React.FC<{ id: SpecialCraftId; bare?: boolean }> = ({ id, bare }) => {
    const item = specialById(id);
    const recipe = SPECIAL_RECIPES[id];
    const body = (
        <>
            <h3 className={styles.resultName}>{item?.name ?? id}</h3>
            <p className={styles.resultMeta}>{item?.quality}</p>
            <p>{item?.description}</p>
            {!bare && (
                <>
                    <h4 className={styles.sectionLabel}>Needs</h4>
                    <ul className={styles.rows}>
                        {Object.entries(recipe.specials).map(([sid, need]) => (
                            <li key={sid}>
                                <span className={styles.bonus}>
                                    {specialById(sid)?.name ?? sid}
                                </span>
                                <span className={styles.bonus}>{need}</span>
                            </li>
                        ))}
                    </ul>
                </>
            )}
            <p className={styles.costLine}>{recipe.coins} coins</p>
        </>
    );
    return bare ? (
        body
    ) : (
        <div
            className={styles.resultCard}
            style={
                { "--rarity": colorForQuality(item?.quality ?? "common") } as React.CSSProperties
            }
        >
            {body}
        </div>
    );
};

// A crafted scroll's details: name, level + classes, effect and cost.
const ScrollCard: React.FC<{ spell: SpellType; bare?: boolean }> = ({ spell, bare }) => {
    const def = SPELL_DEFS[spell];
    const recipe = SPELL_RECIPES[spell];
    const body = (
        <>
            <h3 className={styles.resultName}>{def.name} Scroll</h3>
            <p className={styles.resultMeta}>
                L1 · <SchoolBadge school={def.school} />
            </p>
            <SpellPreviewDetails spell={spell} level={1} />
            {!bare && (
                <>
                    <h4 className={styles.sectionLabel}>Needs</h4>
                    <ul className={styles.rows}>
                        {materialEntries(spell).map(([type, need]) => (
                            <li key={type}>
                                <span>{COMPONENT_DEFS[type].name}</span>
                                <span>{need}</span>
                            </li>
                        ))}
                        <li>
                            <span className={styles.bonus}>
                                {specialById(recipe.special)?.name}
                            </span>
                            <span className={styles.bonus}>1</span>
                        </li>
                    </ul>
                </>
            )}
            <p className={styles.costLine}>{recipe.coins} coins</p>
        </>
    );
    return bare ? (
        body
    ) : (
        <div
            className={styles.resultCard}
            style={{ "--rarity": SCROLL_RARITY } as React.CSSProperties}
        >
            {body}
        </div>
    );
};

export default ArcanumCraft;
