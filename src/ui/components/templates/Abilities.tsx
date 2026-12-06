import React, { useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { equipAbility, equipPassive } from "@store/gameReducer";
import { markPassiveSeen, setPassiveShowAll } from "@store/runtimeReducer";
import Button from "@components/Button";
import Switch from "@components/Switch";
import AbilitySlot, { LockedSlot } from "@components/AbilitySlot";
import AbilityCard from "@components/AbilityCard";
import PassiveCard from "@components/PassiveCard";
import PassiveIcon from "@components/PassiveIcon";
import SpellIcon from "@components/SpellIcon";
import { ABILITY_SLOTS, PASSIVE_DEFS, PASSIVE_TYPES, SPELL_DEFS } from "@/types/game";
import type { PassiveType, SpellType } from "@/types/game";
import { canLearn } from "@/lib/classKits";
import {
    hasPassiveSchool,
    passiveInactiveReason,
    passiveShownInPicker,
    passiveSlotLevel,
    unlockedPassiveSlots,
} from "@/lib/passiveStatus";
import { passivePickerOrder } from "@/lib/passiveFormat";
import { costResource } from "@/lib/spellCost";
import { schoolLabel } from "@/config/classes";
import type { RootState } from "@store";
import styles from "./Abilities.module.css";

// Picker order (spec open question 4, issue default): equipped first in slot
// order, then the rest by name.
const pickerOrder = (spells: SpellType[], loadout: (SpellType | null)[]): SpellType[] => {
    const rank = (s: SpellType) => {
        const i = loadout.indexOf(s);
        return i === -1 ? ABILITY_SLOTS : i;
    };
    return [...spells].sort(
        (a, b) => rank(a) - rank(b) || SPELL_DEFS[a].name.localeCompare(SPELL_DEFS[b].name)
    );
};

const NO_PASSIVES: readonly PassiveType[] = [];

// Which slot is selected: one of the 5 active slots or one of the 5 passive
// slots.
interface Selection {
    row: "active" | "passive";
    index: number;
}

// Abilities tab (spec: docs/specs/abilities-ui.md → Abilities (main), Ability
// picker; docs/specs/passives.md → Screens). Active and passive slots | ability
// or passive card | action column. Change/Choose swaps the slots area for the
// picker view (like the Blacksmith recipe picker), not a separate menu.
const Abilities: React.FC = () => {
    const dispatch = useDispatch();
    const loadout = useSelector((state: RootState) => state.game.abilityLoadout);
    const abilityStates = useSelector((state: RootState) => state.runtime?.abilityStates);
    const liveDefinition = (s: SpellType) =>
        abilityStates?.[s] === "alternate"
            ? (SPELL_DEFS[s].alternate ?? SPELL_DEFS[s])
            : SPELL_DEFS[s];
    const learned = useSelector((state: RootState) => state.game.learnedSpells);
    const character = useSelector((state: RootState) => state.game.character);
    const ascension = useSelector((state: RootState) => state.game.ascension);
    const resourceType = useSelector((state: RootState) => state.game.stats.resource_type);
    // Loadout changes are town-only (equipAbility refuses them elsewhere).
    const inTown = useSelector((state: RootState) => state.game.currentArea === "town");

    const passiveLoadout = useSelector((state: RootState) => state.game.passiveLoadout);
    const learnedPassives = useSelector((state: RootState) => state.game.learnedPassives);
    // Passive slots open with player level (derived, never saved).
    const openPassiveSlots = useSelector((state: RootState) =>
        unlockedPassiveSlots(state.game.level.currentLevel)
    );
    const newPassives = useSelector(
        (state: RootState) => state.runtime?.newPassives ?? NO_PASSIVES
    );
    const showAll = useSelector((state: RootState) => state.runtime?.passiveShowAll ?? false);

    const [selection, setSelection] = useState<Selection>({ row: "active", index: 0 });
    const selected = selection.index;
    const passiveRow = selection.row === "passive";
    const spell = passiveRow ? null : (loadout[selected] ?? null);
    const passive = passiveRow ? (passiveLoadout[selected] ?? null) : null;
    const [view, setView] = useState<"slots" | "picker">("slots");
    // The spell (or passive) highlighted inside the picker.
    const [previewed, setPreviewed] = useState<SpellType | null>(null);
    const [previewedPassiveId, setPreviewedPassive] = useState<PassiveType | null>(null);

    // Inactive passives (docs/specs/passives.md → Rules): derived from the
    // active loadout and the character's schools, never saved.
    const inactiveReason = (id: PassiveType | null) =>
        id ? passiveInactiveReason(id, { character, ascension, abilityLoadout: loadout }) : null;
    const offSchool = (id: PassiveType | null) =>
        id !== null && !hasPassiveSchool({ character, ascension }, id);
    const abilityLevelFor = (id: PassiveType | null) => {
        const def = id ? PASSIVE_DEFS[id] : null;
        return def?.tier === "legendary" ? (learned[def.ability] ?? 1) : 1;
    };
    // Every passive in picker order; the filter below decides what is listed.
    const passiveChoices = useMemo(() => passivePickerOrder(PASSIVE_TYPES), []);
    // Off-school passives never; "Show all" adds in-school passives not yet
    // learned. `listable` is what Show all would list.
    const { shownPassives, listable } = useMemo(() => {
        const ctx = {
            character,
            ascension,
            abilityLoadout: loadout,
            passiveLoadout,
            learnedPassives,
        };
        return {
            shownPassives: passiveChoices.filter((id) => passiveShownInPicker(id, ctx, showAll)),
            listable: passiveChoices.filter((id) => passiveShownInPicker(id, ctx, true)).length,
        };
    }, [passiveChoices, character, ascension, loadout, passiveLoadout, learnedPassives, showAll]);
    const unlearned = (id: PassiveType | null) => id !== null && !learnedPassives.includes(id);

    // Learned spells the character can use, then the dormant ones (school lost
    // on ascension/respec): listed greyed after the rest, never equippable.
    const { choices, dormant } = useMemo(() => {
        const known = (Object.keys(learned) as SpellType[]).filter((s) => learned[s]);
        const usable = (s: SpellType) => canLearn(character, ascension, s);
        return {
            choices: pickerOrder(known.filter(usable), loadout),
            dormant: pickerOrder(
                known.filter((s) => !usable(s)),
                loadout
            ),
        };
    }, [learned, loadout, character, ascension]);
    const isDormant = (s: SpellType | null) => s !== null && dormant.includes(s);
    const dormantHint = (s: SpellType) => `Needs the ${schoolLabel(SPELL_DEFS[s].school)} school`;

    const levelOf = (s: SpellType | null) => (s ? (learned[s] ?? 1) : 1);
    const resource = costResource(resourceType);

    const openPicker = () => {
        if (passiveRow) setPreviewedPassive(passive);
        else setPreviewed(spell && choices.includes(spell) ? spell : null);
        setView("picker");
    };

    // Passive picker: the ability picker's grid | card | actions, listing the
    // learned passives legendary → common. Inactive ones can still be equipped
    // (docs/specs/passives.md → Decisions: Missing ability).
    const passivePickerView = () => {
        // Turning Show all off clears the card if it hides the previewed passive.
        const previewedPassive =
            previewedPassiveId && shownPassives.includes(previewedPassiveId)
                ? previewedPassiveId
                : null;
        const hidden = listable - shownPassives.length;
        const from = previewedPassive ? passiveLoadout.indexOf(previewedPassive) : -1;
        const swap = from !== -1 && from !== selected;
        const notLearned = unlearned(previewedPassive);
        const onEquip = () => {
            if (!previewedPassive || notLearned) return;
            dispatch(equipPassive(selected, previewedPassive));
            setView("slots");
        };
        const onPreview = (id: PassiveType) => {
            setPreviewedPassive(id);
            if (newPassives.includes(id)) dispatch(markPassiveSeen(id));
        };
        return (
            <div className={styles.abilitiesContainer} data-testid="passive-picker">
                <section className={styles.slotsSection}>
                    <h3 className={styles.sectionLabel} id="abilities-picker">
                        Choose for passive slot {selected + 1}
                        {hidden > 0 && ` · ${shownPassives.length} of ${listable}`}
                    </h3>
                    {shownPassives.length === 0 ? (
                        <p className={styles.emptyNote}>Read passive scrolls to learn passives.</p>
                    ) : (
                        <div
                            className={styles.pickerGrid}
                            role="group"
                            aria-labelledby="abilities-picker"
                        >
                            {shownPassives.map((id) => {
                                const at = passiveLoadout.indexOf(id);
                                const isNew = newPassives.includes(id);
                                // Unlearned (Show all): greyed like a dormant
                                // spell; previewable, never equippable.
                                const dormant = unlearned(id);
                                const inactive = !dormant && inactiveReason(id) !== null;
                                const label = [
                                    PASSIVE_DEFS[id].name,
                                    at !== -1 && `in slot ${at + 1}`,
                                    dormant && "not learned",
                                    inactive && "inactive",
                                    isNew && "new",
                                ]
                                    .filter(Boolean)
                                    .join(", ");
                                return (
                                    <AbilitySlot
                                        key={id}
                                        label={label}
                                        selected={id === previewedPassive}
                                        badge={at !== -1 ? `${at + 1}` : undefined}
                                        inactive={inactive}
                                        dormant={dormant}
                                        isNew={isNew}
                                        onClick={() => onPreview(id)}
                                    >
                                        <PassiveIcon passive={id} />
                                    </AbilitySlot>
                                );
                            })}
                        </div>
                    )}
                </section>
                <PassiveCard
                    passive={previewedPassive}
                    inactiveReason={inactiveReason(previewedPassive)}
                    offSchool={offSchool(previewedPassive)}
                    abilityLevel={abilityLevelFor(previewedPassive)}
                    emptyText="Tap a passive to see it."
                    note={
                        notLearned
                            ? "Not learned. Read its scroll to learn it."
                            : from !== -1
                              ? `Equipped in slot ${from + 1}`
                              : undefined
                    }
                />
                <section className={styles.actionsSection}>
                    <div className={styles.filterRow}>
                        <span className={styles.filterLabel} aria-hidden="true">
                            Show all
                        </span>
                        <Switch
                            on={showAll}
                            label="Show all"
                            onChange={(on) => dispatch(setPassiveShowAll(on))}
                        />
                    </div>
                    {!inTown && <p className={styles.townNote}>Change in town</p>}
                    <Button
                        text={swap ? "Swap" : "Equip"}
                        disabled={!inTown || !previewedPassive || notLearned || from === selected}
                        onClick={onEquip}
                    />
                    <Button text="Back" onClick={() => setView("slots")} />
                </section>
            </div>
        );
    };

    if (view === "picker" && passiveRow) return passivePickerView();

    if (view === "picker") {
        const from = previewed ? loadout.indexOf(previewed) : -1;
        const swap = from !== -1 && from !== selected;
        const blocked = isDormant(previewed);
        const onEquip = () => {
            if (!previewed || blocked) return;
            dispatch(equipAbility(selected, previewed));
            setView("slots");
        };
        return (
            <div className={styles.abilitiesContainer} data-testid="ability-picker">
                <section className={styles.slotsSection}>
                    <h3 className={styles.sectionLabel} id="abilities-picker">
                        Choose for slot {selected + 1}
                    </h3>
                    {choices.length + dormant.length === 0 ? (
                        <p className={styles.emptyNote}>Read scrolls to learn new abilities.</p>
                    ) : (
                        <div
                            className={styles.pickerGrid}
                            role="group"
                            aria-labelledby="abilities-picker"
                        >
                            {choices.map((s) => {
                                const at = loadout.indexOf(s);
                                const label =
                                    at !== -1
                                        ? `${liveDefinition(s).name}, in slot ${at + 1}`
                                        : liveDefinition(s).name;
                                return (
                                    <AbilitySlot
                                        key={s}
                                        label={label}
                                        selected={s === previewed}
                                        badge={at !== -1 ? `${at + 1}` : undefined}
                                        onClick={() => setPreviewed(s)}
                                    >
                                        <SpellIcon icon={liveDefinition(s).icon_name} />
                                    </AbilitySlot>
                                );
                            })}
                            {dormant.map((s) => (
                                <AbilitySlot
                                    key={s}
                                    label={`${liveDefinition(s).name}, ${dormantHint(s).toLowerCase()}`}
                                    selected={s === previewed}
                                    dormant
                                    onClick={() => setPreviewed(s)}
                                >
                                    <SpellIcon icon={liveDefinition(s).icon_name} />
                                </AbilitySlot>
                            ))}
                        </div>
                    )}
                </section>
                <AbilityCard
                    spell={previewed}
                    state={previewed ? abilityStates?.[previewed] : undefined}
                    level={levelOf(previewed)}
                    resourceType={resource}
                    emptyText="Tap an ability to see it."
                    note={
                        previewed && blocked
                            ? `${dormantHint(previewed)}.`
                            : from !== -1
                              ? `Equipped in slot ${from + 1}`
                              : undefined
                    }
                />
                <section className={styles.actionsSection}>
                    {!inTown && <p className={styles.townNote}>Change in town</p>}
                    <Button
                        text={swap ? "Swap" : "Equip"}
                        disabled={!inTown || !previewed || blocked || from === selected}
                        onClick={onEquip}
                    />
                    <Button text="Back" onClick={() => setView("slots")} />
                </section>
            </div>
        );
    }

    return (
        <div className={styles.abilitiesContainer}>
            <section className={styles.slotsSection}>
                <h3 className={styles.sectionLabel} id="abilities-active">
                    Active
                </h3>
                <div className={styles.slotRow} role="group" aria-labelledby="abilities-active">
                    {Array.from({ length: ABILITY_SLOTS }, (_, i) => {
                        const slotted = loadout[i] ?? null;
                        const name = slotted ? liveDefinition(slotted).name : "empty";
                        return (
                            <AbilitySlot
                                key={i}
                                label={`Slot ${i + 1}: ${name}`}
                                selected={!passiveRow && i === selected}
                                onClick={() => setSelection({ row: "active", index: i })}
                            >
                                {slotted ? (
                                    <SpellIcon icon={liveDefinition(slotted).icon_name} />
                                ) : null}
                            </AbilitySlot>
                        );
                    })}
                </div>
                <h3 className={styles.sectionLabel} id="abilities-passive">
                    Passive
                </h3>
                <div className={styles.slotRow} role="group" aria-labelledby="abilities-passive">
                    {Array.from({ length: ABILITY_SLOTS }, (_, i) => {
                        if (i >= openPassiveSlots) {
                            const level = passiveSlotLevel(i);
                            return (
                                <LockedSlot
                                    key={i}
                                    label={`Passive slot ${i + 1}: locked until level ${level}`}
                                    level={level}
                                    next={i === openPassiveSlots}
                                />
                            );
                        }
                        const slotted = passiveLoadout[i] ?? null;
                        const inactive = inactiveReason(slotted) !== null;
                        const name = slotted ? PASSIVE_DEFS[slotted].name : "empty";
                        return (
                            <AbilitySlot
                                key={i}
                                label={`Passive slot ${i + 1}: ${name}${inactive ? ", inactive" : ""}`}
                                selected={passiveRow && i === selected}
                                inactive={inactive}
                                onClick={() => setSelection({ row: "passive", index: i })}
                            >
                                {slotted ? <PassiveIcon passive={slotted} /> : null}
                            </AbilitySlot>
                        );
                    })}
                </div>
            </section>
            {passiveRow ? (
                <PassiveCard
                    passive={passive}
                    inactiveReason={inactiveReason(passive)}
                    offSchool={offSchool(passive)}
                    abilityLevel={abilityLevelFor(passive)}
                />
            ) : (
                <AbilityCard
                    spell={spell}
                    state={spell ? abilityStates?.[spell] : undefined}
                    level={levelOf(spell)}
                    resourceType={resource}
                />
            )}
            <section className={styles.actionsSection}>
                {!inTown && <p className={styles.townNote}>Change in town</p>}
                <Button
                    text={(passiveRow ? passive : spell) ? "Change" : "Choose"}
                    // A passive slot that re-locked under the selection (god mode
                    // lowering the level) can't be filled.
                    disabled={!inTown || (passiveRow && selected >= openPassiveSlots)}
                    onClick={openPicker}
                />
                <Button
                    text="Remove"
                    disabled={!inTown || !(passiveRow ? passive : spell)}
                    onClick={() =>
                        dispatch(
                            passiveRow ? equipPassive(selected, null) : equipAbility(selected, null)
                        )
                    }
                />
            </section>
        </div>
    );
};

export default Abilities;
