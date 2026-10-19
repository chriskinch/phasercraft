import React, { useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { equipAbility } from "@store/gameReducer";
import Button from "@components/Button";
import AbilitySlot, { LockedSlot } from "@components/AbilitySlot";
import AbilityCard from "@components/AbilityCard";
import SpellIcon from "@components/SpellIcon";
import { ABILITY_SLOTS, SPELL_DEFS } from "@/types/game";
import type { SpellType } from "@/types/game";
import { canLearn } from "@/lib/classKits";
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

// Abilities tab (spec: docs/specs/abilities-ui.md → Abilities (main), Ability
// picker). Active slots | ability card | action column; the passive row is
// shown locked. Change/Choose swaps the slots area for the picker view (like
// the Blacksmith recipe picker), not a separate menu.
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

    const [selected, setSelected] = useState(0);
    const spell = loadout[selected] ?? null;
    const [view, setView] = useState<"slots" | "picker">("slots");
    // The spell highlighted inside the picker.
    const [previewed, setPreviewed] = useState<SpellType | null>(null);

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
        setPreviewed(spell && choices.includes(spell) ? spell : null);
        setView("picker");
    };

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
                                selected={i === selected}
                                onClick={() => setSelected(i)}
                            >
                                {slotted ? (
                                    <SpellIcon icon={liveDefinition(slotted).icon_name} />
                                ) : null}
                            </AbilitySlot>
                        );
                    })}
                </div>
                <h3 className={styles.sectionLabel} id="abilities-passive">
                    Passive · coming soon
                </h3>
                <div className={styles.slotRow} role="group" aria-labelledby="abilities-passive">
                    {Array.from({ length: ABILITY_SLOTS }, (_, i) => (
                        <LockedSlot key={i} />
                    ))}
                </div>
            </section>
            <AbilityCard
                spell={spell}
                state={spell ? abilityStates?.[spell] : undefined}
                level={levelOf(spell)}
                resourceType={resource}
            />
            <section className={styles.actionsSection}>
                {!inTown && <p className={styles.townNote}>Change in town</p>}
                <Button
                    text={spell ? "Change" : "Choose"}
                    disabled={!inTown}
                    onClick={openPicker}
                />
                <Button
                    text="Remove"
                    disabled={!inTown || !spell}
                    onClick={() => dispatch(equipAbility(selected, null))}
                />
            </section>
        </div>
    );
};

export default Abilities;
