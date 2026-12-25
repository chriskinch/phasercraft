import React, { useState } from "react";
import Button from "@components/Button";
import { DASH_DEFAULTS, type DashTuning } from "@config/dash";
import { runningCombatLab } from "@/lab/combatLab";
import {
    DASH_SLIDERS,
    DUMMY_WINDUP_SLIDER,
    WINDUP_GLOBAL_SLIDER,
    WINDUP_SPECIES_SLIDER,
    changedDash,
    changedWindups,
    copyPayload,
    snap,
    type SliderSpec,
} from "@/lab/labValues";
import { DUMMY_DEFAULTS } from "@/lab/practiceDummy";
import { MIXED } from "@/lab/packLab";
import enemyTypes from "@config/enemies";
import type { Settings } from "@services/settingsStorage";
import { signatureSpecies } from "@/lab/signatureLab";

import styles from "../templates/Settings.module.css";

// Combat lab (combat epic #1167, #1169): the God-mode playtest tools for fights,
// next to the other debug groups on the Settings screen. Dash sliders and the
// dummy's windup apply live and persist with the other God-mode settings; Copy
// values puts every changed value on the clipboard as JSON; Reset brings the
// defaults back. The practice dummy needs a fight running (from the System
// menu in a biome). The acceptance specs drive the same tools through
// `window.__combatLab` (lab/combatLab.ts).

interface Props {
    settings: Settings;
    update: (patch: Partial<Settings>) => void;
}

// How far from the player the dummy stands: inside its slam, a dash clears it.
const DUMMY_DISTANCE = 40;

const SliderRow: React.FC<{
    spec: SliderSpec<string>;
    id: string;
    value: number;
    changed: boolean;
    onChange: (value: number) => void;
}> = ({ spec, id, value, changed, onChange }) => (
    <div className={styles.row}>
        <label htmlFor={id} className={styles.label}>
            {spec.label} ({spec.unit})
        </label>
        <div className={styles.wide}>
            <input
                id={id}
                type="range"
                min={spec.min}
                max={spec.max}
                step={spec.step}
                value={value}
                onChange={(event) => onChange(snap(Number(event.target.value), spec.step))}
            />
            <span className={styles.hint}>
                {value}
                {spec.unit}
                {changed ? " (changed)" : ""}
            </span>
        </div>
    </div>
);

// Species with a signature move, for the per-species windup picker (#1170).
const MOVE_SPECIES = signatureSpecies();
// Spawn pack (#1175): a sleeping pack a short way off, to test pulls and alerts.
const PACK_SIZE = 5;
const PACK_DISTANCE = 450;
const PACK_SPECIES = Object.keys(enemyTypes);

const SpawnPackRow: React.FC<{ lab: ReturnType<typeof runningCombatLab> }> = ({ lab }) => {
    const [species, setSpecies] = useState<string>(MIXED);
    return (
        <div role="group" aria-label="Spawn pack" className={styles.row}>
            <label htmlFor="lab-spawn-pack" className={styles.label}>
                Spawn pack
            </label>
            <select
                id="lab-spawn-pack"
                className={styles.input}
                value={species}
                onChange={(event) => setSpecies(event.target.value)}
            >
                <option value={MIXED}>Mixed pack</option>
                {PACK_SPECIES.map((id) => (
                    <option key={id} value={id}>
                        {id}
                    </option>
                ))}
            </select>
            <Button
                text="Spawn"
                ariaLabel="Spawn pack"
                size={1}
                disabled={!lab}
                onClick={() =>
                    lab?.spawnPack({ species, size: PACK_SIZE, distance: PACK_DISTANCE })
                }
            />
            <span className={styles.hint}>
                {lab ? "Asleep, a short way off. Plays in the sandbox." : "Start a fight to spawn."}
            </span>
        </div>
    );
};

const CombatLabSettings: React.FC<Props> = ({ settings, update }) => {
    const [copied, setCopied] = useState<"idle" | "copied" | "failed">("idle");
    const [moveSpecies, setMoveSpecies] = useState(MOVE_SPECIES[0] ?? "");
    const windups = settings.windupOverrides ?? {};
    const speciesMult = windups.species?.[moveSpecies] ?? 1;

    const tuneWindups = (change: { global?: number; species?: Record<string, number> }) => {
        setCopied("idle");
        update({
            windupOverrides: changedWindups({
                global: change.global ?? windups.global,
                species: { ...windups.species, ...change.species },
            }),
        });
    };
    const lab = runningCombatLab();
    const overrides = settings.dashOverrides ?? {};
    const windup = settings.dummyWindup > 0 ? settings.dummyWindup : DUMMY_DEFAULTS.windup;

    const tuneDash = (key: keyof DashTuning, value: number) => {
        setCopied("idle");
        update({ dashOverrides: changedDash({ ...overrides, [key]: value }) });
    };

    const tuneWindup = (value: number) => {
        setCopied("idle");
        update({ dummyWindup: value === DUMMY_DEFAULTS.windup ? 0 : value });
    };

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(
                JSON.stringify(copyPayload(overrides, windups), null, 2)
            );
            setCopied("copied");
        } catch {
            setCopied("failed");
        }
    };

    const reset = () => {
        setCopied("idle");
        update({ dashOverrides: {}, dummyWindup: 0, windupOverrides: {} });
    };

    return (
        <div role="group" aria-label="Combat lab" className={styles.section}>
            <h3 className={styles.heading}>Combat lab</h3>
            <span className={styles.hint}>Dash tuning applies to the next dash.</span>
            {DASH_SLIDERS.map((spec) => (
                <SliderRow
                    key={spec.key}
                    spec={spec}
                    id={`lab-dash-${spec.key}`}
                    value={overrides[spec.key] ?? DASH_DEFAULTS[spec.key]}
                    changed={overrides[spec.key] !== undefined}
                    onChange={(value) => tuneDash(spec.key, value)}
                />
            ))}
            <div className={styles.row}>
                <span className={styles.label}>Practice dummy</span>
                <Button
                    text="Spawn"
                    ariaLabel="Spawn practice dummy"
                    size={1}
                    disabled={!lab}
                    onClick={() => lab?.spawnDummy(DUMMY_DISTANCE)}
                />
                <span className={styles.hint}>
                    {lab ? "Slams on a loop beside you." : "Start a fight to spawn."}
                </span>
            </div>
            <SliderRow
                spec={DUMMY_WINDUP_SLIDER}
                id="lab-dummy-windup"
                value={windup}
                changed={settings.dummyWindup > 0}
                onChange={tuneWindup}
            />
            <span className={styles.hint}>
                Signature move windups. In a fight, T makes the nearest enemy use its move.
            </span>
            <SliderRow
                spec={WINDUP_GLOBAL_SLIDER}
                id="lab-windup-global"
                value={windups.global ?? 1}
                changed={windups.global !== undefined}
                onChange={(value) => tuneWindups({ global: value })}
            />
            <div className={styles.row}>
                <label htmlFor="lab-windup-species-pick" className={styles.label}>
                    Windup species
                </label>
                <select
                    id="lab-windup-species-pick"
                    value={moveSpecies}
                    onChange={(event) => setMoveSpecies(event.target.value)}
                >
                    {MOVE_SPECIES.map((id) => (
                        <option key={id} value={id}>
                            {id}
                        </option>
                    ))}
                </select>
            </div>
            <SliderRow
                spec={WINDUP_SPECIES_SLIDER}
                id="lab-windup-species"
                value={speciesMult}
                changed={windups.species?.[moveSpecies] !== undefined}
                onChange={(value) => tuneWindups({ species: { [moveSpecies]: value } })}
            />
            <SpawnPackRow lab={lab} />
            <div className={styles.row}>
                <span className={styles.label}>Freeze AI</span>
                <Button
                    text={settings.freezeAI ? "On" : "Off"}
                    ariaLabel="Freeze AI"
                    pressed={settings.freezeAI}
                    on={settings.freezeAI}
                    onClick={() => update({ freezeAI: !settings.freezeAI })}
                />
                <span className={styles.hint}>Enemies hold still until switched off.</span>
            </div>
            <div className={styles.row}>
                <span className={styles.label}>Telegraph overlay</span>
                <Button
                    text={settings.telegraphOverlay ? "On" : "Off"}
                    ariaLabel="Telegraph overlay"
                    pressed={settings.telegraphOverlay}
                    on={settings.telegraphOverlay}
                    onClick={() => update({ telegraphOverlay: !settings.telegraphOverlay })}
                />
                <span className={styles.hint}>Each enemy's role and what it is doing.</span>
            </div>
            <div className={styles.row}>
                <span className={styles.label}>Tuned values</span>
                <Button text="Copy values" size={1} onClick={() => void copy()} />
                <span className={styles.hint} role="status">
                    {copied === "copied"
                        ? "Copied as JSON."
                        : copied === "failed"
                          ? "Couldn't reach the clipboard."
                          : "Only what changed, as JSON."}
                </span>
                <Button text="Reset" size={1} onClick={reset} />
            </div>
        </div>
    );
};

export default CombatLabSettings;
