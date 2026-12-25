import React, { useState } from "react";
import { useDispatch, useSelector, useStore } from "react-redux";
import Button from "@components/Button";
import { useAppUpdates } from "@ui/AppUpdates";
import { DEFAULT_AREA_TUNING } from "@config/area";
import enemyTypes from "@config/enemies";
import { spawnRadius } from "@helpers/spawnGeometry";
import {
    STARTER_ITEMS,
    godModeAscend,
    godModeLearnAllPassives,
    godModeSetLevel,
    setBiomeUnlocked,
    setBossKilled,
    requestBossTrip,
    requestDebugSpawn,
    toggleUi,
} from "@store/gameReducer";
import { MAX_PLAYER_LEVEL } from "@/lib/playerLevel";
import { CLASS_KITS } from "@/lib/classKits";
import { ASCENSION_LEVEL, ascendedClassFor, ascendedTitle } from "@/config/classes";
import type { RootState } from "@store";
import {
    applyPreset,
    endPlaytest,
    goToAreaLevel,
    isPlaytesting,
    startPlaytest,
} from "@store/playtest";
import { LEVEL_BANDS } from "@helpers/levelBands";
import { PLAYTEST_PRESETS } from "@/lib/playtestPresets";
import { MILESTONES, milestoneState, type MilestoneState } from "@/lib/questBoard";
import { setQuest } from "@store/gameReducer";
import { isUnlocked } from "@/lib/biomeUnlocks";
import { BIOME_IDS, BIOMES, DEFAULT_BIOME, type BiomeId } from "@/scenes/biomes/biomes";
import { pacingLogText } from "@/lib/pacingLog";
import { installProgressionLab } from "@store/progressionLab";
import { clearTestHaul, dropTestHaulAtPlayer } from "@store/haulLab";
import { haulSummary } from "@/lib/haul";
import type { EnemyType } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";
import {
    readSettings,
    withGodModeGate,
    writeSettings,
    type Settings as SettingsData,
    type StartLocation,
} from "@services/settingsStorage";

import CombatLabSettings from "@components/CombatLabSettings";
import { applyLabSettings } from "@/lab/combatLab";

import styles from "./Settings.module.css";

// Settings screen (#379). Reads the persisted settings on mount and lets the
// player tweak them. Only the SFX volume (read on every sound, services/sfx) is
// always shown; everything else sits behind God mode, which reveals it and
// resets it when switched off (see `withGodModeGate`). The spawn tuning is read
// each time an area is entered (`resolveAreaTuning`); `debug` feeds the Phaser
// physics config at boot (PhaserGame.tsx); `starterItems` and `startLocation`
// are read when a new game begins (CharacterCard / SelectScene). Rows share one
// grid (label | control | hint | action) and the two sections sit side by side
// when there is room.

// Coerce a number input to a non-negative integer; empty or invalid becomes 0.
const toNonNegativeInt = (value: string): number => {
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
};

type SpawnNumberField =
    | "spawnRadiusOverride"
    | "liveCapOverride"
    | "despawnDelaySeconds"
    | "minibossChancePerCellOverride";

// The radius has no fixed default: it is derived from the viewport so enemies
// spawn just off screen. Show what that works out to for this window (the game
// camera is unzoomed), so the input starts from the value actually in use.
const autoSpawnRadius = (): number =>
    Math.round(
        spawnRadius({
            viewWidth: window.innerWidth,
            viewHeight: window.innerHeight,
            zoom: 1,
            margin: DEFAULT_AREA_TUNING.radiusMargin,
            override: 0,
        })
    );

// One numeric spawn override per row. Each is stored as 0 when it follows its
// codified default, so a change to the default in config/area.ts carries
// through; the input shows the default itself rather than the 0.
const SPAWN_FIELDS: {
    field: SpawnNumberField;
    label: string;
    defaultValue: () => number;
    hint: string;
}[] = [
    {
        field: "spawnRadiusOverride",
        label: "Spawn radius (px)",
        defaultValue: autoSpawnRadius,
        hint: "Default: just off screen",
    },
    {
        field: "liveCapOverride",
        label: "Live cap",
        defaultValue: () => DEFAULT_AREA_TUNING.liveCap,
        hint: `Default: ${DEFAULT_AREA_TUNING.liveCap}`,
    },
    {
        field: "despawnDelaySeconds",
        label: "Despawn delay (s)",
        defaultValue: () => DEFAULT_AREA_TUNING.despawnDelayMs / 1000,
        hint: `Default: ${DEFAULT_AREA_TUNING.despawnDelayMs / 1000}`,
    },
    {
        field: "minibossChancePerCellOverride",
        label: "Miniboss % per cell",
        defaultValue: () => DEFAULT_AREA_TUNING.minibossChancePerCell * 100,
        hint: `Default: ${DEFAULT_AREA_TUNING.minibossChancePerCell * 100}`,
    },
];

interface SpawnOverrideRowProps {
    field: SpawnNumberField;
    label: string;
    hint: string;
    // The stored override; 0 means "use the default".
    value: number;
    defaultValue: number;
    onChange: (value: number) => void;
}

/**
 * One override: shows the value in effect (the override, or the default when
 * there is none), and a Reset that returns it to the codified default.
 *
 * While the field is being edited it shows exactly what was typed, so clearing
 * it to type a new number does not snap back to the default mid-edit. An empty
 * or non-positive entry, or the default itself, is stored as 0 (follow the
 * default).
 */
const SpawnOverrideRow: React.FC<SpawnOverrideRowProps> = ({
    field,
    label,
    hint,
    value,
    defaultValue,
    onChange,
}) => {
    const [draft, setDraft] = useState<string | null>(null);
    const effective = value > 0 ? value : defaultValue;

    const onInput = (event: React.ChangeEvent<HTMLInputElement>) => {
        setDraft(event.target.value);
        const parsed = toNonNegativeInt(event.target.value);
        onChange(parsed === defaultValue ? 0 : parsed);
    };

    const reset = () => {
        setDraft(null);
        onChange(0);
    };

    return (
        <div role="group" aria-label={`${label} setting`} className={styles.row}>
            <label htmlFor={field} className={styles.label}>
                {label}
            </label>
            <input
                id={field}
                type="number"
                min={0}
                className={styles.input}
                value={draft ?? effective}
                onChange={onInput}
                onBlur={() => setDraft(null)}
            />
            <span className={styles.hint}>{hint}</span>
            <Button text="Reset" size={1} disabled={value === 0} onClick={reset} />
        </div>
    );
};

// Every species the game can spawn: each creature defined in config/enemies/, so
// the list grows as species are added there.
const DEBUG_SPAWN_SPECIES = Object.keys(enemyTypes) as EnemyType[];

/**
 * God-mode spawn picker (#623): pick a species and spawn it beside the player in
 * the current area, optionally as a miniboss. Writes a request into the store,
 * which the biome scene acts on; there is no area to spawn into in town.
 */
const DebugSpawnPicker: React.FC = () => {
    const dispatch = useDispatch();
    const inTown = useSelector((state: RootState) => state.game.currentArea === "town");
    const [species, setSpecies] = useState<EnemyType>(DEBUG_SPAWN_SPECIES[0]!);
    const [miniboss, setMiniboss] = useState(false);

    return (
        <>
            <div role="group" aria-label="Spawn creature setting" className={styles.row}>
                <label htmlFor="debug-spawn-species" className={styles.label}>
                    Spawn creature
                </label>
                <select
                    id="debug-spawn-species"
                    className={styles.input}
                    value={species}
                    onChange={(event) => setSpecies(event.target.value as EnemyType)}
                >
                    {DEBUG_SPAWN_SPECIES.map((id) => (
                        <option key={id} value={id}>
                            {id}
                        </option>
                    ))}
                </select>
                <span className={styles.hint}>
                    {inTown ? "Enter an area to spawn." : "Beside the player."}
                </span>
                <Button
                    text="Spawn"
                    size={1}
                    disabled={inTown}
                    onClick={() => dispatch(requestDebugSpawn(species, miniboss))}
                />
            </div>
            <div className={`${styles.row} ${styles.nested}`}>
                <span className={styles.label}>As miniboss</span>
                <Button
                    text={miniboss ? "On" : "Off"}
                    on={miniboss}
                    onClick={() => setMiniboss(!miniboss)}
                />
            </div>
        </>
    );
};

// The start-location button cycles Default → Combat → Cave.
const NEXT_START_LOCATION: Record<StartLocation, StartLocation> = {
    default: "combat",
    combat: "cave",
    cave: "default",
};
const START_LOCATION_LABELS: Record<StartLocation, string> = {
    default: "Default",
    combat: "Combat",
    cave: "Cave",
};

const BASE_CLASSES = Object.keys(CLASS_KITS) as PlayerName[];

const CharacterLevelRow: React.FC = () => {
    const dispatch = useDispatch();
    const character = useSelector((state: RootState) => state.game.character);
    const currentLevel = useSelector((state: RootState) => state.game.level.currentLevel);
    const [enabled, setEnabled] = useState(false);
    const [draft, setDraft] = useState(String(currentLevel));
    if (!character) return null;

    const level = Number(draft);
    const valid = Number.isInteger(level) && level >= 1 && level <= MAX_PLAYER_LEVEL;

    return (
        <>
            <div className={styles.row}>
                <span className={styles.label}>Set character level</span>
                <Button
                    text={enabled ? "On" : "Off"}
                    on={enabled}
                    onClick={() => {
                        setDraft(String(currentLevel));
                        setEnabled(!enabled);
                    }}
                />
            </div>
            {enabled && (
                <div className={`${styles.row} ${styles.nested}`}>
                    <label htmlFor="character-level" className={styles.label}>
                        Character level
                    </label>
                    <input
                        id="character-level"
                        type="number"
                        min={1}
                        max={MAX_PLAYER_LEVEL}
                        step={1}
                        className={styles.input}
                        value={draft}
                        onChange={(event) => setDraft(event.target.value)}
                    />
                    <span className={styles.hint}>Level 1–{MAX_PLAYER_LEVEL}. Applies now.</span>
                    <Button
                        text="Set"
                        size={1}
                        disabled={!valid}
                        onClick={() => {
                            if (valid) dispatch(godModeSetLevel(level));
                        }}
                    />
                </div>
            )}
        </>
    );
};

// Playtest sandbox (#1151): test on a copy of the character in a slot of its
// own; ending it puts the real game back exactly as it was. Shown only with a
// character, as the other character rows are.
const PlaytestRow: React.FC = () => {
    const store = useStore<RootState>();
    const character = useSelector((state: RootState) => state.game.character);
    const active = useSelector(isPlaytesting);
    if (!character) return null;

    return (
        <div className={styles.row}>
            <span className={styles.label}>Playtest</span>
            <Button
                text={active ? "End playtest" : "Start playtest"}
                on={active}
                onClick={() => (active ? endPlaytest(store) : startPlaytest(store))}
            />
            <span className={styles.hint}>
                {active
                    ? "Saves go to the playtest slot. End to restore your character."
                    : "Test on a copy; your real save is never written."}
            </span>
        </div>
    );
};

// Playtest presets (#1152): jump the sandbox character to a point in
// progression. Applying one starts a playtest if none is running.
const PresetRow: React.FC = () => {
    const store = useStore<RootState>();
    const character = useSelector((state: RootState) => state.game.character);
    const [id, setId] = useState(PLAYTEST_PRESETS[0]!.id);
    if (!character) return null;
    const preset = PLAYTEST_PRESETS.find((p) => p.id === id)!;

    return (
        <div className={styles.row}>
            <label htmlFor="playtest-preset" className={styles.label}>
                Jump to
            </label>
            <select
                id="playtest-preset"
                className={styles.input}
                value={id}
                onChange={(event) => setId(event.target.value)}
            >
                {PLAYTEST_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                        {p.label}
                    </option>
                ))}
            </select>
            <span className={styles.hint}>
                Lv {preset.level}, {preset.gear === "none" ? "no" : preset.gear} gear,{" "}
                {preset.coins} coins. Starts a playtest.
            </span>
            <Button text="Apply" size={1} onClick={() => applyPreset(store, preset)} />
        </div>
    );
};

// Biome unlocks (#1155): during a playtest only, so a real save can't change.
// Each biome after the Forest can be locked or unlocked, and each boss marked
// killed or not; the two are independent, unlike a real first kill.
const BiomeProgressRows: React.FC = () => {
    const dispatch = useDispatch();
    const active = useSelector(isPlaytesting);
    const unlocked = useSelector((state: RootState) => state.game.unlockedBiomes);
    const kills = useSelector((state: RootState) => state.game.bossKills);
    if (!active) return null;

    const checkbox = (
        id: string,
        label: string,
        checked: boolean,
        onChange: (on: boolean) => void
    ) => (
        <div key={id} className={styles.row}>
            <label htmlFor={id} className={styles.label}>
                {label}
            </label>
            <input
                id={id}
                type="checkbox"
                checked={checked}
                onChange={(event) => onChange(event.target.checked)}
            />
        </div>
    );

    return (
        <>
            {BIOME_IDS.filter((id) => id !== DEFAULT_BIOME).map((id) =>
                checkbox(
                    `unlock-${id}`,
                    `${BIOMES[id].name} unlocked`,
                    isUnlocked(unlocked, id),
                    (on) => dispatch(setBiomeUnlocked(id, on))
                )
            )}
            {BIOME_IDS.map((id) =>
                checkbox(
                    `boss-${id}`,
                    `${BIOMES[id].name} boss killed`,
                    (kills[id] ?? 0) > 0,
                    (on) => dispatch(setBossKilled(id, on))
                )
            )}
        </>
    );
};

// Biome bosses (#1156): during a playtest, travel straight into any biome's
// boss arena, locked or not, as that biome's boss preset character (its level
// and gear; unlocks and kills stay as they are).
const GoToBossRows: React.FC = () => {
    const store = useStore<RootState>();
    const dispatch = useDispatch();
    const active = useSelector(isPlaytesting);
    if (!active) return null;

    const go = (id: BiomeId) => {
        const preset = PLAYTEST_PRESETS.find((p) => p.id === `${id}-boss`);
        if (preset) applyPreset(store, preset, { keepProgress: true });
        // Close the overlay first, as the biome picker does before travelling.
        dispatch(toggleUi("settings"));
        dispatch(requestBossTrip(id));
    };

    return (
        <div className={styles.row}>
            <span className={styles.label}>Boss arenas</span>
            {BIOME_IDS.map((id) => (
                <Button
                    key={id}
                    text={`Go to ${BIOMES[id].name} boss`}
                    size={1}
                    onClick={() => go(id)}
                />
            ))}
            <span className={styles.hint}>As the biome&apos;s boss preset character.</span>
        </div>
    );
};

// Go to Area Lv (#1152): travel to a biome and stand where it reaches a
// chosen area level. God mode only; players never see the area level.
// Starts a playtest if none is running. Lists only unlocked biomes.
const GoToRow: React.FC = () => {
    const store = useStore<RootState>();
    const character = useSelector((state: RootState) => state.game.character);
    const unlocked = useSelector((state: RootState) => state.game.unlockedBiomes);
    const biomes = BIOME_IDS.filter((id) => isUnlocked(unlocked ?? [], id));
    const [picked, setPicked] = useState<BiomeId>(DEFAULT_BIOME);
    const [draft, setDraft] = useState("1");
    if (!character || biomes.length === 0) return null;
    const biome = biomes.includes(picked) ? picked : biomes[0]!;
    const [start, end] = LEVEL_BANDS[biome];
    const level = Number(draft);
    const valid = Number.isInteger(level) && level >= start && level <= end;

    return (
        <div className={styles.row}>
            <label htmlFor="goto-biome" className={styles.label}>
                Go to
            </label>
            <select
                id="goto-biome"
                className={styles.input}
                value={biome}
                onChange={(event) => setPicked(event.target.value as BiomeId)}
            >
                {biomes.map((id) => (
                    <option key={id} value={id}>
                        {BIOMES[id].name}
                    </option>
                ))}
            </select>
            <input
                aria-label="Area level"
                className={styles.input}
                type="number"
                min={start}
                max={end}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
            />
            <span className={styles.hint}>
                Area Lv {start}–{end}. Starts a playtest.
            </span>
            <Button
                text="Go"
                size={1}
                disabled={!valid}
                onClick={() => {
                    // Close the overlay so the player lands in the biome,
                    // as the biome picker does on travel.
                    if (valid && goToAreaLevel(store, biome, level) && store.getState().game.showUi)
                        store.dispatch(toggleUi("settings"));
                }}
            />
        </div>
    );
};

// Death haul tools (#1164): a satchel at the player's feet in the current
// biome, or clear the waiting one.
const HaulRow: React.FC = () => {
    const store = useStore<RootState>();
    const haul = useSelector((state: RootState) => state.game.haul);
    const [coins, setCoins] = useState(200);
    const [items, setItems] = useState(5);
    const count = (value: string) => Math.max(0, Math.floor(Number(value) || 0));

    return (
        <div className={styles.row}>
            <span className={styles.label}>Test haul</span>
            <input
                type="number"
                min={0}
                className={styles.input}
                aria-label="Test haul coins"
                value={coins}
                onChange={(e) => setCoins(count(e.target.value))}
            />
            <input
                type="number"
                min={0}
                className={styles.input}
                aria-label="Test haul items"
                value={items}
                onChange={(e) => setItems(count(e.target.value))}
            />
            <Button
                text="Drop test haul"
                size={1}
                onClick={() => dropTestHaulAtPlayer(store, coins, items)}
            />
            <Button
                text="Clear haul"
                size={1}
                disabled={!haul}
                onClick={() => clearTestHaul(store)}
            />
            <span className={styles.hint}>
                {haul ? `Waiting: ${haulSummary(haul)}.` : "Drops at the player, in a biome."}
            </span>
        </div>
    );
};

// Quest board milestones (#1165): one row each, not done / done / paid. Shown
// with a character, like the other god-mode tools that edit it.
const QuestRows: React.FC = () => {
    const dispatch = useDispatch();
    const character = useSelector((state: RootState) => state.game.character);
    const quests = useSelector((state: RootState) => state.game.quests);
    if (!character) return null;

    return (
        <>
            {MILESTONES.map((m) => (
                <div key={m.n} className={styles.row}>
                    <label htmlFor={`milestone-${m.n}`} className={styles.label}>
                        Milestone {m.n}
                    </label>
                    <select
                        id={`milestone-${m.n}`}
                        className={styles.input}
                        value={milestoneState(quests, m.n)}
                        onChange={(event) =>
                            dispatch(setQuest(m.n, event.target.value as MilestoneState))
                        }
                    >
                        <option value="open">Not done</option>
                        <option value="done">Done</option>
                        <option value="paid">Paid</option>
                    </select>
                    <span className={styles.hint}>{m.name}</span>
                </div>
            ))}
        </>
    );
};

// Playtest pacing log (#1152): play time, levels reached and deaths since the
// playtest (or its last preset) began, to check against the spec's targets.
const PacingRow: React.FC = () => {
    const pacing = useSelector((state: RootState) => state.runtime?.pacing ?? null);
    if (!pacing) return null;
    const text = pacingLogText(pacing);

    return (
        <div className={styles.row}>
            <span className={styles.label}>Pacing log</span>
            <pre className={`${styles.hint} ${styles.wide}`} aria-label="Pacing log">
                {text}
            </pre>
            <Button
                text="Copy"
                size={1}
                onClick={() => void navigator.clipboard?.writeText(text)}
            />
        </div>
    );
};

// God-mode ascension (docs/specs/ascension.md, step 5): ascend the current
// character with a chosen second class, skipping the level gate. Shown only with
// a character; once ascended it shows the result instead.
const AscendRow: React.FC = () => {
    const dispatch = useDispatch();
    const character = useSelector((state: RootState) => state.game.character);
    const ascension = useSelector((state: RootState) => state.game.ascension);
    const [second, setSecond] = useState<PlayerName>(BASE_CLASSES[0]!);
    if (!character) return null;

    return (
        <div className={styles.row}>
            <label htmlFor="ascend-second" className={styles.label}>
                Ascend
            </label>
            {ascension ? (
                <span className={`${styles.hint} ${styles.wide}`}>
                    Ascended: {ascendedTitle(ascension.class)}
                </span>
            ) : (
                <>
                    <select
                        id="ascend-second"
                        className={styles.input}
                        value={second}
                        onChange={(event) => setSecond(event.target.value as PlayerName)}
                    >
                        {BASE_CLASSES.map((name) => (
                            <option key={name} value={name}>
                                {name}
                            </option>
                        ))}
                    </select>
                    <span className={styles.hint}>
                        {ascendedTitle(ascendedClassFor(character, second))}. Skips the level{" "}
                        {ASCENSION_LEVEL} gate; sprite and resource apply at once.
                    </span>
                    <Button
                        text="Ascend"
                        size={1}
                        onClick={() => dispatch(godModeAscend(second))}
                    />
                </>
            )}
        </div>
    );
};

const Settings: React.FC = () => {
    const [settings, setSettings] = useState<SettingsData>(() => readSettings());
    const { check, status } = useAppUpdates();
    const dispatch = useDispatch();
    const store = useStore<RootState>();

    // Persist and reflect a single-field change in one place.
    const update = (patch: Partial<SettingsData>) => {
        const next: SettingsData = { ...settings, ...patch };
        writeSettings(next);
        setSettings(next);
        // Combat lab values (dash tuning, Freeze AI) apply live, in a fight too.
        applyLabSettings(next);
    };

    const toggle =
        (
            field:
                | "debug"
                | "showErrors"
                | "spawnDebugOverlay"
                | "minibossDebugReadout"
                | "coordinatesReadout"
                | "starterItems"
        ) =>
        () =>
            update({ [field]: !settings[field] });

    // Switching God mode off also switches off everything behind it, so no hidden
    // debug setting keeps taking effect. Anything a game already received (e.g.
    // starter items, now in a save) is untouched.
    // Off also ends a running playtest, putting the real character back.
    const toggleGodMode = () => {
        if (settings.godMode) endPlaytest(store);
        update(withGodModeGate({ ...settings, godMode: !settings.godMode }));
        installProgressionLab(store);
    };

    // Switching it on learns every passive in the current game straight away;
    // a new game also gets them (CharacterCard). Off keeps what was learned.
    const toggleAllPassives = () => {
        const on = !settings.allPassives;
        update({ allPassives: on });
        if (on) dispatch(godModeLearnAllPassives());
    };

    const toggleStartLocation = () =>
        update({ startLocation: NEXT_START_LOCATION[settings.startLocation] });

    const onSfxVolumeChange = (event: React.ChangeEvent<HTMLInputElement>) =>
        update({ sfxVolume: Math.min(100, toNonNegativeInt(event.target.value)) });

    // A labelled On/Off toggle row, with an optional hint beside it.
    const toggleRow = (
        label: string,
        on: boolean,
        onClick: () => void,
        hint?: string,
        className = styles.row
    ) => (
        <div className={className}>
            <span className={styles.label}>{label}</span>
            <Button text={on ? "On" : "Off"} on={on} onClick={onClick} />
            {hint && <span className={styles.hint}>{hint}</span>}
        </div>
    );

    return (
        <div className={styles.settings}>
            <div className={styles.row}>
                <span className={styles.label}>App updates</span>
                <div className={`${styles.wide} ${styles.updateControls}`}>
                    <Button
                        text="Check for updates"
                        size={1}
                        disabled={status === "checking"}
                        onClick={() => void check()}
                    />
                </div>
            </div>
            <div className={styles.row}>
                <label htmlFor="sfx-volume" className={styles.label}>
                    Sound effects
                </label>
                <div className={styles.wide}>
                    <input
                        id="sfx-volume"
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={settings.sfxVolume}
                        onChange={onSfxVolumeChange}
                    />
                    <span className={styles.hint}>
                        {settings.sfxVolume === 0 ? "Muted" : `${settings.sfxVolume}%`}
                    </span>
                </div>
            </div>
            {toggleRow(
                "Show errors on screen",
                settings.showErrors,
                toggle("showErrors"),
                "Crash messages on screen, for screenshots."
            )}
            {toggleRow(
                "God mode",
                settings.godMode,
                toggleGodMode,
                "Shows the testing settings; off resets them."
            )}
            {settings.godMode && (
                <div className={styles.sections}>
                    <div role="group" aria-label="Enemy spawning" className={styles.section}>
                        <h3 className={styles.heading}>Enemy spawning</h3>
                        <span className={styles.hint}>
                            Applies the next time you enter an area.
                        </span>
                        {SPAWN_FIELDS.map(({ field, label, hint, defaultValue }) => (
                            <SpawnOverrideRow
                                key={field}
                                field={field}
                                label={label}
                                hint={hint}
                                value={settings[field]}
                                defaultValue={defaultValue()}
                                onChange={(value) => update({ [field]: value })}
                            />
                        ))}
                    </div>
                    <div role="group" aria-label="Progression" className={styles.section}>
                        <h3 className={styles.heading}>Progression</h3>
                        <PlaytestRow />
                        <PresetRow />
                        <BiomeProgressRows />
                        <HaulRow />
                        <GoToRow />
                        <GoToBossRows />
                        <QuestRows />
                        <PacingRow />
                    </div>
                    <div role="group" aria-label="Debug settings" className={styles.section}>
                        <h3 className={styles.heading}>Debug</h3>
                        {toggleRow(
                            "Debug mode",
                            settings.debug,
                            toggle("debug"),
                            "Physics debug; applies on next launch."
                        )}
                        {settings.debug &&
                            toggleRow(
                                "Spawn overlay",
                                settings.spawnDebugOverlay,
                                toggle("spawnDebugOverlay"),
                                undefined,
                                `${styles.row} ${styles.nested}`
                            )}
                        {settings.debug &&
                            toggleRow(
                                "Miniboss chance",
                                settings.minibossDebugReadout,
                                toggle("minibossDebugReadout"),
                                undefined,
                                `${styles.row} ${styles.nested}`
                            )}
                        {toggleRow(
                            "Coordinates",
                            settings.coordinatesReadout,
                            toggle("coordinatesReadout")
                        )}
                        <DebugSpawnPicker />
                        {toggleRow(
                            "Starter items",
                            settings.starterItems,
                            toggle("starterItems"),
                            `${STARTER_ITEMS.coins} coins, ${STARTER_ITEMS.componentsEach} of each part, ${STARTER_ITEMS.specialsEach} of each special, ${STARTER_ITEMS.schematics} schematics`
                        )}
                        {toggleRow(
                            "All passives",
                            settings.allPassives,
                            toggleAllPassives,
                            "Learns every passive now and in new games; off keeps them."
                        )}
                        <div className={styles.row}>
                            <span className={styles.label}>Start location</span>
                            <Button
                                text={START_LOCATION_LABELS[settings.startLocation]}
                                on={settings.startLocation !== "default"}
                                onClick={toggleStartLocation}
                            />
                        </div>
                        <CharacterLevelRow />
                        <AscendRow />
                    </div>
                    <CombatLabSettings settings={settings} update={update} />
                </div>
            )}
        </div>
    );
};

export default Settings;
