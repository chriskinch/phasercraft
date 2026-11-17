import React, { useEffect, useMemo, useState } from "react";
import { useSelector, useDispatch } from "react-redux";
import {
    buySchematic,
    craftItem,
    learnSchematic,
    componentTotal,
    missingMaterials,
} from "@store/gameReducer";
import Button from "@components/Button";
import ForgeSlot from "@components/ForgeSlot";
import LootIcon from "@components/LootIcon";
import {
    COMPONENT_DEFS,
    RECIPES,
    SPECIAL_ITEMS,
    isSlottableSpecial,
    recipeById,
    schematicPrice,
    schematicRestockRemaining,
    schematicStock,
    schematicWindow,
} from "@/types/game";
import type { ComponentType, Recipe, RecipeResult, SlottableSpecial } from "@/types/game";
import { colorForQuality } from "@/lib/armoryClient";
import { appliedStatValue, conversionFor, formatStatValue } from "@/lib/statConversion";
import { specialBonusRow } from "@/lib/specialBonus";
import { playSfx } from "@services/sfx";
import { SCHEMATIC_ICON_CATEGORY } from "@helpers/schematicSprites";
import { pixelEmbossVars, STAT_POSITIVE, STAT_NEGATIVE } from "@ui/themes";
import type { RootState } from "@store";
import theme from "@ui/themes.module.css";
import styles from "./Blacksmith.module.css";

// The town Blacksmith, built to docs/specs/blacksmith-crafting-ui.md.
//
// The screen is a *forge line*: the player slots a recipe, the recipe fills the
// component slots, and a card beside the line shows the item they will get. The
// data model underneath is unchanged from Step 4a — `craftItem`,
// `componentTotal` and `missingMaterials` are still the single source of truth,
// so the button can never disagree with what the reducer will allow.
//
// After the four component slots comes one optional SPECIAL slot (Step 4d): a
// special item adds a bonus stat to the crafted gear. It opens its own picker,
// and tapping it when filled clears it — the picker has no "None" entry.
// The overlay's hammer-on-anvil animation is drawn in CSS (no sprite assets):
// see the craft success overlay section of Blacksmith.module.css.
// Unlearnt recipes are not shown at all — finding them is the discovery, so
// there are no locked silhouettes.
//
// There is deliberately no <h2> heading in here either: the menu registry in
// `UI.tsx` supplies the panel title ("Blacksmith"), exactly as it does for the
// Merchant, so rendering one locally would print it twice.

// The four component slots are fixed; a recipe fills them in catalog order and
// any it does not use stays empty.
// The have/need and stat colours come from the shared constants rather than
// being written into the stylesheet, so this screen tracks the Stat atom.
const STAT_VARS = {
    "--stat-positive": STAT_POSITIVE,
    "--stat-negative": STAT_NEGATIVE,
} as React.CSSProperties;

const SLOT_COUNT = 4;

// Special items read in purple throughout (spec: bonus rows #6a22b0, the Use
// item button #c9a3ff, the empty slot a faint purple emboss).
const SPECIAL_BUTTON = "#c9a3ff";
const EMPTY_SPECIAL_TINT = pixelEmbossVars({ rgb: "153,0,255", a: 0.08 });

// When the hammer lands in the success animation: the `animation-delay` of
// the flash and sparks in Blacksmith.module.css. The craft sound plays on this frame.
const HAMMER_IMPACT_MS = 300;

const materialEntries = (recipe: Recipe) =>
    Object.entries(recipe.materials) as Array<[ComponentType, number]>;

/** A stat row as the "You will craft" card and the success overlay show it. */
const statRows = (result: RecipeResult) =>
    result.stats.map((stat) => {
        // Recipe statlines are in pool units, like a generated armory item, so they
        // go through the same conversion the tooltip applies before formatting.
        const applied = appliedStatValue(stat.name, stat.value);
        return {
            name: stat.name,
            label: conversionFor(stat.name).label,
            display: formatStatValue(stat.name, applied, { signed: true }),
        };
    });

// hh:mm:ss for the schematic shop's "new stock in" countdown.
const formatCountdown = (ms: number): string => {
    const total = Math.max(0, Math.ceil(ms / 1000));
    const pad = (n: number) => n.toString().padStart(2, "0");
    return `${pad(Math.floor(total / 3600))}:${pad(Math.floor(total / 60) % 60)}:${pad(total % 60)}`;
};

// Forge-line slot, shared with the Arcanum's Craft tab.
const Slot = ForgeSlot;

const Blacksmith: React.FC = () => {
    const dispatch = useDispatch();
    const { coins, components, recipes, specials, schematics } = useSelector(
        (state: RootState) => state.game
    );

    const [view, setView] = useState<"forge" | "picker" | "specials" | "shop">("forge");
    // The recipe on the forge line, and the one highlighted inside the picker.
    const [slotted, setSlotted] = useState<string | null>(null);
    const [previewed, setPreviewed] = useState<string | null>(null);
    // The same pair for the special slot and its picker.
    const [slottedSpecial, setSlottedSpecial] = useState<string | null>(null);
    const [previewedSpecial, setPreviewedSpecial] = useState<string | null>(null);
    // Set from the item `craftItem` actually added, so the overlay can only ever
    // appear after a craft the reducer accepted.
    const [crafted, setCrafted] = useState<{
        result: RecipeResult;
        special: SlottableSpecial | null;
    } | null>(null);

    // The schematic shop (Step 4c): this 24h window's stock, minus what is known.
    // Ticks once a second while open, for the countdown and the rollover.
    const [shopPreviewed, setShopPreviewed] = useState<string | null>(null);
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        if (view !== "shop") return;
        const id = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(id);
    }, [view]);
    const shopWindow = schematicWindow(now);
    const shopStock = schematicStock(shopWindow)
        .filter((id) => !recipes.includes(id))
        .map((id) => recipeById(id)!);
    const shopPreview = shopStock.find((r) => r.id === shopPreviewed) ?? null;
    // Held schematics (inventory → Schematics), learnt here like a scroll is
    // traded at the Arcanum: one is consumed, the recipe is known for good.
    const [heldPreviewed, setHeldPreviewed] = useState<string | null>(null);
    const held = RECIPES.filter((r) => (schematics[r.id] ?? 0) > 0);
    const heldPreview = held.find((r) => r.id === heldPreviewed) ?? null;
    const heldKnown = !!heldPreview && recipes.includes(heldPreview.id);
    const restock = `New stock in ${formatCountdown(schematicRestockRemaining(now))}`;

    // One craft sound per accepted craft, on the hammer's impact frame. Keyed
    // on `crafted`, which only turns non-null after a craft the reducer took,
    // so a refused craft is silent. Under reduced motion the animation is
    // static but the sound still plays (the SFX volume setting mutes it). The
    // timer is cleared if the overlay closes or the screen unmounts first.
    useEffect(() => {
        if (!crafted) return;
        const timer = setTimeout(() => playSfx("power-up"), HAMMER_IMPACT_MS);
        return () => clearTimeout(timer);
    }, [crafted]);

    // Only recipes the player has learnt exist on this screen at all.
    const known = useMemo(() => RECIPES.filter((r) => recipes.includes(r.id)), [recipes]);
    const recipe = known.find((r) => r.id === slotted) ?? null;
    const preview = known.find((r) => r.id === previewed) ?? null;

    // Only specials the player owns can be picked, and a slotted one the player
    // no longer owns drops off the slot on its own. Specials with no bonus (the
    // Soul Prism) are not Blacksmith modifiers and never appear here.
    const owned = SPECIAL_ITEMS.filter(isSlottableSpecial).filter((s) => (specials[s.id] ?? 0) > 0);
    const special = owned.find((s) => s.id === slottedSpecial) ?? null;
    const previewSpecial = owned.find((s) => s.id === previewedSpecial) ?? null;

    const missing = recipe ? missingMaterials(components, recipe) : {};
    const shortOnMaterials = Object.keys(missing).length > 0;
    const shortOnCoins = !!recipe && coins < recipe.coins;

    // The button's label and enabled state, per the spec's table. Materials win
    // when both are short.
    const craftState = !recipe
        ? { label: "Choose a recipe", enabled: false }
        : shortOnMaterials
          ? { label: `Missing parts · ${recipe.coins} coins`, enabled: false }
          : shortOnCoins
            ? { label: `Not enough coins · ${recipe.coins} coins`, enabled: false }
            : { label: `Craft · ${recipe.coins} coins`, enabled: true };

    // The shortfall line on the card: the first missing material, else coins.
    const shortfall = (() => {
        if (!recipe) return null;
        const [first] = Object.entries(missing) as Array<[ComponentType, number]>;
        if (first) return `Need ${first[1]} more ${COMPONENT_DEFS[first[0]].name} to craft`;
        if (shortOnCoins) return `Need ${recipe.coins - coins} more coins`;
        return null;
    })();

    const clearForge = () => {
        setSlotted(null);
        setSlottedSpecial(null);
        setCrafted(null);
    };

    const onCraft = () => {
        // `craftState.enabled` is computed from the same missingMaterials/coins
        // check `craftItem` guards on, so a craft that passes here is one the
        // reducer accepts. Re-checking rather than trusting the disabled button
        // keeps the overlay off a refused craft even if called directly.
        if (!recipe || !craftState.enabled) return;
        dispatch(craftItem(recipe.id, special?.id));
        setCrafted({ result: recipe.result, special });
        // The special is used up by the craft, so it leaves the slot.
        setSlottedSpecial(null);
    };

    // A recipe's details: what it needs, what it makes and its craft cost. Shared
    // by the recipe picker and the schematic shop, which labels the craft cost so it
    // is not mistaken for the schematic's price.
    const recipeDetail = (r: Recipe, costLabel = "") => (
        <div
            className={styles.resultCard}
            style={
                {
                    "--rarity": colorForQuality(r.result.quality),
                } as React.CSSProperties
            }
        >
            <h3 className={styles.resultName}>{r.result.name}</h3>
            <p className={styles.resultMeta}>
                {r.result.quality} · {r.result.set}
            </p>
            <h4 className={styles.sectionLabel}>Needs</h4>
            <ul className={styles.rows}>
                {materialEntries(r).map(([type, need]) => {
                    const have = componentTotal(components, type);
                    return (
                        <li key={type}>
                            <span>{COMPONENT_DEFS[type].name}</span>
                            <span className={have >= need ? styles.ready : styles.short}>
                                {have}/{need}
                            </span>
                        </li>
                    );
                })}
            </ul>
            <h4 className={styles.sectionLabel}>Stats</h4>
            <ul className={styles.rows}>
                {statRows(r.result).map((s) => (
                    <li key={s.name}>
                        <span>{s.label}</span>
                        <span className={styles.ready}>{s.display}</span>
                    </li>
                ))}
            </ul>
            <p className={styles.costLine}>
                {costLabel}
                {r.coins} coins
            </p>
        </div>
    );

    // --- Schematic shop -----------------------------------------------------
    if (view === "shop") {
        const price = shopPreview ? schematicPrice(shopPreview) : 0;
        const buyLabel = !shopPreview
            ? "Buy"
            : coins < price
              ? `Not enough coins · ${price} coins`
              : `Buy · ${price} coins`;
        return (
            <div className={styles.blacksmith} style={STAT_VARS} data-testid="schematic-shop">
                <section className={styles.pickerList} role="listbox" aria-label="Schematics">
                    {held.length > 0 && (
                        <h4 className={`${styles.sectionLabel} ${styles.listHeading}`}>
                            Your schematics
                        </h4>
                    )}
                    {held.map((r) => (
                        <button
                            key={`held-${r.id}`}
                            type="button"
                            role="option"
                            aria-selected={r.id === heldPreviewed}
                            className={styles.pickerRow}
                            data-testid="held-schematic"
                            onClick={() => {
                                setHeldPreviewed(r.id);
                                setShopPreviewed(null);
                            }}
                        >
                            <Slot
                                quality={r.result.quality}
                                category={SCHEMATIC_ICON_CATEGORY}
                                icon={r.result.quality}
                            />
                            <span className={styles.pickerText}>
                                <span className={styles.pickerName}>{r.result.name}</span>
                                <span className={styles.muted}>
                                    x{schematics[r.id]}
                                    {recipes.includes(r.id) ? " · Known" : ""}
                                </span>
                            </span>
                        </button>
                    ))}
                    {held.length > 0 && (
                        <h4 className={`${styles.sectionLabel} ${styles.listHeading}`}>For sale</h4>
                    )}
                    <p className={`${styles.muted} ${styles.restock}`} data-testid="restock">
                        {shopStock.length === 0 ? `Sold out. ${restock}` : restock}
                    </p>
                    {shopStock.map((r) => (
                        <button
                            key={r.id}
                            type="button"
                            role="option"
                            aria-selected={r.id === shopPreviewed}
                            className={styles.pickerRow}
                            onClick={() => {
                                setShopPreviewed(r.id);
                                setHeldPreviewed(null);
                            }}
                        >
                            <LootIcon
                                category={SCHEMATIC_ICON_CATEGORY}
                                color={colorForQuality(r.result.quality)}
                                icon={r.result.quality}
                            />
                            <span className={styles.pickerText}>
                                <span className={styles.pickerName}>{r.result.name}</span>
                                <span
                                    className={
                                        coins >= schematicPrice(r) ? styles.ready : styles.short
                                    }
                                >
                                    {schematicPrice(r)} coins
                                </span>
                            </span>
                        </button>
                    ))}
                </section>

                <section className={styles.pickerDetail} data-testid="shop-detail">
                    {heldPreview ? (
                        recipeDetail(heldPreview, "Craft cost: ")
                    ) : shopPreview ? (
                        recipeDetail(shopPreview, "Craft cost: ")
                    ) : (
                        <p className={styles.muted}>
                            Choose a schematic to see the recipe it teaches.
                        </p>
                    )}
                </section>

                <section className={styles.pickerActions}>
                    {heldPreview && (
                        <Button
                            text={heldKnown ? "Already known" : "Learn"}
                            bg_color={heldKnown ? undefined : SPECIAL_BUTTON}
                            disabled={heldKnown}
                            onClick={() => {
                                dispatch(learnSchematic(heldPreview.id));
                                setHeldPreviewed(null);
                            }}
                        />
                    )}
                    {!heldPreview && (
                        <Button
                            text={buyLabel}
                            disabled={!shopPreview || coins < price}
                            onClick={() => {
                                if (!shopPreview) return;
                                dispatch(buySchematic(shopPreview.id, shopWindow));
                                setShopPreviewed(null);
                            }}
                        />
                    )}
                    <Button text="Back" onClick={() => setView("picker")} />
                </section>
            </div>
        );
    }

    // --- Special item picker -----------------------------------------------
    if (view === "specials") {
        return (
            <div className={styles.blacksmith} style={STAT_VARS} data-testid="special-picker">
                <section
                    className={styles.pickerList}
                    role="listbox"
                    aria-label="Your special items"
                >
                    {owned.length === 0 && (
                        <p className={styles.muted}>
                            No special items yet. Monsters rarely drop them, and every miniboss
                            drops one.
                        </p>
                    )}
                    {owned.map((s) => (
                        <button
                            key={s.id}
                            type="button"
                            role="option"
                            aria-selected={s.id === previewedSpecial}
                            className={styles.pickerRow}
                            onClick={() => setPreviewedSpecial(s.id)}
                        >
                            <LootIcon
                                category="misc"
                                color={colorForQuality(s.quality)}
                                icon={s.icon}
                            />
                            <span className={styles.pickerText}>
                                <span className={styles.pickerName}>{s.name}</span>
                                <span className={styles.muted}>x{specials[s.id]}</span>
                                <span className={`${styles.bonus} ${styles.pickerBonus}`}>
                                    {specialBonusRow(s).display} {specialBonusRow(s).label}
                                </span>
                            </span>
                        </button>
                    ))}
                </section>

                <section className={styles.pickerDetail} data-testid="special-detail">
                    {previewSpecial ? (
                        <div
                            className={styles.resultCard}
                            style={
                                {
                                    "--rarity": colorForQuality(previewSpecial.quality),
                                } as React.CSSProperties
                            }
                        >
                            <h3 className={styles.resultName}>{previewSpecial.name}</h3>
                            <p className={styles.resultMeta}>{previewSpecial.quality}</p>
                            <p>{previewSpecial.description}</p>
                            <h4 className={styles.sectionLabel}>Adds to item</h4>
                            <ul className={styles.rows}>
                                <li>
                                    <span className={styles.bonus}>
                                        {specialBonusRow(previewSpecial).label}
                                    </span>
                                    <span className={styles.bonus}>
                                        {specialBonusRow(previewSpecial).display}
                                    </span>
                                </li>
                            </ul>
                        </div>
                    ) : (
                        <p className={styles.muted}>Choose an item to see what it adds.</p>
                    )}
                </section>

                <section className={styles.pickerActions}>
                    <Button
                        text="Use item"
                        bg_color={SPECIAL_BUTTON}
                        disabled={!previewSpecial}
                        onClick={() => {
                            if (!previewSpecial) return;
                            setSlottedSpecial(previewSpecial.id);
                            setView("forge");
                        }}
                    />
                    <Button text="Back" onClick={() => setView("forge")} />
                </section>
            </div>
        );
    }

    // --- Recipe picker ------------------------------------------------------
    if (view === "picker") {
        return (
            <div className={styles.blacksmith} style={STAT_VARS} data-testid="recipe-picker">
                <section className={styles.pickerList} role="listbox" aria-label="Your recipes">
                    {known.map((r) => {
                        const short = Object.keys(missingMaterials(components, r)).length > 0;
                        return (
                            <button
                                key={r.id}
                                type="button"
                                role="option"
                                aria-selected={r.id === previewed}
                                className={styles.pickerRow}
                                onClick={() => setPreviewed(r.id)}
                            >
                                <LootIcon
                                    category={r.result.category}
                                    color={colorForQuality(r.result.quality)}
                                    icon={r.result.icon}
                                />
                                <span className={styles.pickerText}>
                                    <span className={styles.pickerName}>{r.result.name}</span>
                                    <span className={short ? styles.short : styles.ready}>
                                        {short ? "Missing parts" : "Ready"}
                                    </span>
                                </span>
                            </button>
                        );
                    })}
                </section>

                <section className={styles.pickerDetail} data-testid="picker-detail">
                    {preview ? (
                        recipeDetail(preview)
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
                            setSlotted(preview.id);
                            setView("forge");
                        }}
                    />
                    <Button
                        text="Schematics"
                        onClick={() => {
                            // The clock only ticks while the shop is open: catch it up.
                            setNow(Date.now());
                            setView("shop");
                        }}
                    />
                    <Button text="Back" onClick={() => setView("forge")} />
                </section>
            </div>
        );
    }

    // --- Forge --------------------------------------------------------------
    return (
        <div className={styles.blacksmith} style={STAT_VARS} data-testid="forge">
            <section className={styles.forgeLine}>
                {/* Inputs scroll on a short screen; the craft button stays pinned. */}
                <div className={styles.forgeInputs}>
                    <button
                        type="button"
                        className={styles.recipeCard}
                        data-testid="recipe-card"
                        onClick={() => (recipe ? clearForge() : setView("picker"))}
                    >
                        <Slot
                            quality={recipe?.result.quality}
                            category={recipe?.result.category}
                            icon={recipe?.result.icon}
                            empty="+"
                        />
                        <span className={styles.recipeCardText}>
                            <span className={styles.sectionLabel}>Recipe</span>
                            <span className={styles.recipeName}>
                                {recipe ? recipe.result.name : "No recipe"}
                            </span>
                            <span className={styles.muted}>
                                {recipe ? "Tap to remove" : "Tap to choose from your recipes"}
                            </span>
                        </span>
                        <span
                            className={recipe ? styles.removeBadge : styles.chevron}
                            aria-hidden="true"
                        >
                            {recipe ? "✕" : "›"}
                        </span>
                    </button>

                    <div className={styles.parts}>
                        <div>
                            <h4 className={styles.sectionLabel}>Components</h4>
                            <ul className={styles.componentRow} data-testid="component-slots">
                                {Array.from({ length: SLOT_COUNT }, (_, i) => {
                                    const entry = recipe ? materialEntries(recipe)[i] : undefined;
                                    if (!entry) {
                                        return (
                                            <li key={i} className={styles.componentSlot}>
                                                <Slot />
                                                <span className={styles.muted}>Not needed</span>
                                            </li>
                                        );
                                    }
                                    const [type, need] = entry;
                                    const have = componentTotal(components, type);
                                    return (
                                        <li key={i} className={styles.componentSlot}>
                                            <Slot
                                                quality="common"
                                                category="crafting"
                                                icon={COMPONENT_DEFS[type].icon}
                                            />
                                            <span className={styles.componentName}>
                                                {COMPONENT_DEFS[type].name}
                                            </span>
                                            <span
                                                className={
                                                    have >= need ? styles.ready : styles.short
                                                }
                                            >
                                                {have}/{need}
                                            </span>
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>

                        <span className={styles.partsPlus} aria-hidden="true">
                            +
                        </span>

                        <div>
                            <h4 className={styles.sectionLabel}>Special</h4>
                            <button
                                type="button"
                                className={styles.specialSlot}
                                data-testid="special-slot"
                                onClick={() => {
                                    if (special) setSlottedSpecial(null);
                                    else setView("specials");
                                }}
                            >
                                <span className={styles.specialSlotIcon}>
                                    <Slot
                                        quality={special?.quality}
                                        category={special ? "misc" : undefined}
                                        icon={special?.icon}
                                        empty="+"
                                        emptyTint={EMPTY_SPECIAL_TINT}
                                    />
                                    {special && (
                                        <span className={styles.removeBadge} aria-hidden="true">
                                            ✕
                                        </span>
                                    )}
                                </span>
                                <span className={styles.specialText}>
                                    <span className={styles.componentName}>
                                        {special ? special.name : "Optional"}
                                    </span>
                                    <span className={styles.muted}>
                                        {special ? "Tap to remove" : "Tap to add"}
                                    </span>
                                </span>
                            </button>
                        </div>
                    </div>
                </div>
                <Button text={craftState.label} disabled={!craftState.enabled} onClick={onCraft} />
            </section>

            <section
                className={styles.resultCard}
                data-testid="will-craft"
                style={
                    {
                        "--rarity": recipe ? colorForQuality(recipe.result.quality) : "transparent",
                    } as React.CSSProperties
                }
            >
                {recipe ? (
                    <>
                        <Slot
                            quality={recipe.result.quality}
                            category={recipe.result.category}
                            icon={recipe.result.icon}
                        />
                        <h3 className={styles.resultName}>{recipe.result.name}</h3>
                        <p className={styles.resultMeta}>
                            {recipe.result.quality} · {recipe.result.set}
                        </p>
                        <ul className={styles.rows}>
                            {statRows(recipe.result).map((s) => (
                                <li key={s.name}>
                                    <span>{s.label}</span>
                                    <span className={styles.ready}>{s.display}</span>
                                </li>
                            ))}
                        </ul>
                        {special && (
                            <>
                                <h4 className={`${styles.sectionLabel} ${styles.bonus}`}>
                                    From {special.name}
                                </h4>
                                <ul className={styles.rows} data-testid="special-bonus">
                                    <li>
                                        <span className={styles.bonus}>
                                            {specialBonusRow(special).label}
                                        </span>
                                        <span className={styles.bonus}>
                                            {specialBonusRow(special).display}
                                        </span>
                                    </li>
                                </ul>
                            </>
                        )}
                        {shortfall && (
                            <p className={styles.short} data-testid="shortfall">
                                {shortfall}
                            </p>
                        )}
                    </>
                ) : (
                    <p className={styles.muted}>Choose a recipe to see the item and its stats.</p>
                )}
            </section>

            {crafted && (
                <div
                    className={`${theme.dialogOverlay} ${styles.successOverlay}`}
                    role="status"
                    data-testid="craft-success"
                >
                    <div className={styles.anvilScene} aria-hidden="true">
                        <span className={styles.anvil} />
                        <span className={styles.tang} />
                        <span className={styles.blade} />
                        <span className={styles.flash} />
                        <span className={styles.hammer}>
                            <i className={styles.handle} />
                            <i className={styles.head} />
                        </span>
                        {Array.from({ length: 14 }, (_, i) => (
                            <span key={i} className={styles.spark} data-spark={i} />
                        ))}
                    </div>
                    <h3>Crafted!</h3>
                    <p className={styles.resultName}>{crafted.result.name}</p>
                    <ul className={styles.rows}>
                        {statRows(crafted.result).map((s) => (
                            <li key={s.name}>
                                <span>{s.label}</span>
                                <span className={styles.ready}>{s.display}</span>
                            </li>
                        ))}
                    </ul>
                    {crafted.special && (
                        <p className={styles.overlayBonus} data-testid="success-bonus">
                            {`${specialBonusRow(crafted.special).label} ${specialBonusRow(crafted.special).display} (${crafted.special.name})`}
                        </p>
                    )}
                    <div className={styles.overlayActions}>
                        <Button text="Craft another" onClick={clearForge} />
                        <Button text="Done" bg_color="#44bff7" onClick={() => setCrafted(null)} />
                    </div>
                </div>
            )}
        </div>
    );
};

export default Blacksmith;
