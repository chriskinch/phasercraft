import React, { useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import Button from "@components/Button";
import SchoolBadge from "@components/SchoolBadge";
import { requestTrial, respecAscension, toggleUi } from "@store/gameReducer";
import {
    RESPEC_COST,
    ascensionPreviews,
    respecShortfall,
    type AscensionPreview,
} from "@/lib/ascensionAltar";
import { specialById } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";
import type { RootState } from "@store";
import styles from "./Altar.module.css";

// The Altar of Ascension's path picker (docs/specs/ascension.md, step 6). Each
// path shows the ascended class it makes, its portrait and the schools it adds.
// Confirming starts the trial — it does not ascend; only a win does. No
// loadout editing here: the overlay has no navigation tabs.
//
// Once ascended it opens in respec mode (step 7b): the current path is marked
// and can't be picked, and confirming pays RESPEC_COST and applies the new path
// at once, with no trial.
const Altar: React.FC = () => {
    const dispatch = useDispatch();
    const character = useSelector((state: RootState) => state.game.character);
    const ascension = useSelector((state: RootState) => state.game.ascension);
    const coins = useSelector((state: RootState) => state.game.coins);
    const specials = useSelector((state: RootState) => state.game.specials);
    const [picked, setPicked] = useState<PlayerName | null>(null);
    if (!character) return null;

    const current = ascension?.second ?? null;
    const previews = ascensionPreviews(character);
    const chosen = previews.find(
        (preview) => preview.second === picked && preview.second !== current
    );

    return (
        <div className={styles.altar}>
            <ol className={styles.paths} aria-label="Ascension paths">
                {previews.map((preview) => (
                    <li
                        key={preview.second}
                        className={`${styles.path} ${chosen?.second === preview.second ? styles.picked : ""}`}
                    >
                        <button
                            type="button"
                            className={styles.pick}
                            aria-pressed={chosen?.second === preview.second}
                            disabled={preview.second === current}
                            onClick={() => setPicked(preview.second)}
                        >
                            <img
                                className={styles.portrait}
                                src={`UI/player/${preview.texture}.gif`}
                                alt=""
                            />
                            <span className={styles.title}>{preview.title}</span>
                            <span className={styles.second}>+ {preview.second}</span>
                            {preview.second === current && (
                                <span className={styles.current}>Current</span>
                            )}
                        </button>
                        <ul
                            className={styles.schools}
                            aria-label={`${preview.title} schools gained`}
                        >
                            {preview.gained.map((school) => (
                                <li key={school}>
                                    <SchoolBadge school={school} />
                                </li>
                            ))}
                        </ul>
                    </li>
                ))}
            </ol>
            {ascension ? (
                <RespecConfirm
                    chosen={chosen}
                    coins={coins}
                    prisms={specials[RESPEC_COST.special] ?? 0}
                    short={respecShortfall({ coins, specials })}
                    onConfirm={(second) => {
                        dispatch(respecAscension(second));
                        dispatch(toggleUi("altar"));
                    }}
                />
            ) : (
                <div className={styles.confirm}>
                    <p className={styles.note}>
                        {chosen
                            ? `Defeat the trial to ascend as ${chosen.title}. Falling costs nothing.`
                            : "Choose a path."}
                    </p>
                    <Button
                        text="Begin Trial"
                        disabled={!chosen}
                        onClick={() => {
                            if (!chosen) return;
                            // Close the overlay first (see BiomeSelect): resuming the
                            // town after the trial has been queued would step a
                            // scene on its way out.
                            dispatch(toggleUi("altar"));
                            dispatch(requestTrial(chosen.second));
                        }}
                    />
                </div>
            )}
        </div>
    );
};

interface RespecConfirmProps {
    chosen: AscensionPreview | undefined;
    coins: number;
    prisms: number;
    // What the player is short of; empty when the respec is affordable.
    short: string[];
    onConfirm: (second: PlayerName) => void;
}

// Respec mode's footer: the cost with have/need, and a confirm that stays
// disabled (with a "Need ..." hint) until a new path is picked and paid for.
const RespecConfirm: React.FC<RespecConfirmProps> = ({
    chosen,
    coins,
    prisms,
    short,
    onConfirm,
}) => {
    const prismName = specialById(RESPEC_COST.special)?.name ?? RESPEC_COST.special;
    const affordable = short.length === 0;
    let note = "Choose a new path.";
    if (!affordable) note = `Need ${short.join(", ")}.`;
    else if (chosen) note = `Respec to ${chosen.title} now. Applies instantly, no trial.`;
    return (
        <div className={styles.confirm}>
            <ul className={styles.cost} aria-label="Respec cost">
                <li className={coins < RESPEC_COST.coins ? styles.short : ""}>
                    Coins: {coins} / {RESPEC_COST.coins}
                </li>
                <li className={prisms < RESPEC_COST.specials ? styles.short : ""}>
                    {prismName}: {prisms} / {RESPEC_COST.specials}
                </li>
            </ul>
            <p className={styles.note}>{note}</p>
            <Button
                text="Respec"
                disabled={!chosen || !affordable}
                onClick={() => {
                    if (chosen && affordable) onConfirm(chosen.second);
                }}
            />
        </div>
    );
};

export default Altar;
