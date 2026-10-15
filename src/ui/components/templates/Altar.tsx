import React, { useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import Button from "@components/Button";
import SchoolBadge from "@components/SchoolBadge";
import { requestTrial, toggleUi } from "@store/gameReducer";
import { ascensionPreviews } from "@/lib/ascensionAltar";
import type { PlayerName } from "@entities/Player/AssignClass";
import type { RootState } from "@store";
import styles from "./Altar.module.css";

// The Altar of Ascension's path picker (docs/specs/ascension.md, step 6). Each
// path shows the ascended class it makes, its portrait and the schools it adds.
// Confirming starts the trial — it does not ascend; only a win does. No
// loadout editing here: the overlay has no navigation tabs.
const Altar: React.FC = () => {
    const dispatch = useDispatch();
    const character = useSelector((state: RootState) => state.game.character);
    const [picked, setPicked] = useState<PlayerName | null>(null);
    if (!character) return null;

    const previews = ascensionPreviews(character);
    const chosen = previews.find((preview) => preview.second === picked);

    return (
        <div className={styles.altar}>
            <ol className={styles.paths} aria-label="Ascension paths">
                {previews.map((preview) => (
                    <li
                        key={preview.second}
                        className={`${styles.path} ${picked === preview.second ? styles.picked : ""}`}
                    >
                        <button
                            type="button"
                            className={styles.pick}
                            aria-pressed={picked === preview.second}
                            onClick={() => setPicked(preview.second)}
                        >
                            <img
                                className={styles.portrait}
                                src={`UI/player/${preview.texture}.gif`}
                                alt=""
                            />
                            <span className={styles.title}>{preview.title}</span>
                            <span className={styles.second}>+ {preview.second}</span>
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
        </div>
    );
};

export default Altar;
