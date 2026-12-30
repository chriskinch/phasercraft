import React from "react";
import { useDispatch, useSelector } from "react-redux";
import Button from "@components/Button";
import { requestTravel, toggleUi } from "@store/gameReducer";
import { BIOMES, BIOME_IDS } from "@/scenes/biomes/biomes";
import { bossName, isUnlocked, lockHint } from "@/lib/biomeUnlocks";
import { haulWaitingLine } from "@/lib/haul";
import type { RootState } from "@store";
import styles from "./BiomeSelect.module.css";

// Temporary destination picker shown when the player leaves town, to be
// replaced by the dedicated portal travel screen. Picking a biome only records
// the request in the store; TownScene subscribes, clears it and starts the
// scene — the store is the sole bridge to the Phaser side. A locked biome
// (#1155) shows how to open it instead of Travel; an open one whose boss arena
// has been reached names its boss (#1156). A biome whose boss has died shows a
// tick (#1162). No level or level range is shown: players learn how dangerous
// a biome is through play.
const BiomeSelect: React.FC = () => {
    const dispatch = useDispatch();
    const unlocked = useSelector((state: RootState) => state.game.unlockedBiomes);
    // The death haul's satchel (#1164), shown on its biome's row.
    const haul = useSelector((state: RootState) => state.game.haul);
    const found = useSelector((state: RootState) => state.game.foundArenas ?? []);
    const bossKills = useSelector((state: RootState) => state.game.bossKills);

    return (
        <ol className={styles.biomeList}>
            {BIOME_IDS.map((id) => {
                const biome = BIOMES[id];
                const open = isUnlocked(unlocked, id);
                const bossDefeated = (bossKills[id] ?? 0) > 0;
                return (
                    <li key={id} className={`${styles.biome} ${open ? "" : styles.locked}`}>
                        <span
                            className={styles.swatch}
                            style={{ background: biome.backgroundColor }}
                            // The swatch is the biome's actual background colour,
                            // so it is decorative — the name below is the label.
                            aria-hidden="true"
                        />
                        <h2 className={styles.name}>{biome.name}</h2>
                        {haul?.biome === id && (
                            <span className={styles.hint}>{haulWaitingLine(haul)}</span>
                        )}
                        {bossDefeated && (
                            <span className={styles.bossDefeated}>✓ Boss defeated</span>
                        )}
                        {!open && (
                            <>
                                <span className={styles.lockLabel}>Locked</span>
                                <span className={styles.hint}>{lockHint(id)}</span>
                            </>
                        )}
                        {open && found.includes(id) && (
                            // Its boss arena has been reached (#1156).
                            <span className={styles.hint}>Lair of the {bossName(id)}</span>
                        )}
                        {open && (
                            // Pinned to the bottom of the entry so every Travel
                            // button sits on one line, tick or no tick.
                            <div className={styles.travel}>
                                <Button
                                    text="Travel"
                                    onClick={() => {
                                        // Close the overlay FIRST. The HUD's showUi
                                        // subscription resumes this scene, and resuming
                                        // after the travel request has already queued
                                        // scene.start() re-activates a scene that is on
                                        // its way out — it then gets stepped once more
                                        // with a destroyed player.
                                        dispatch(toggleUi("biomeSelect"));
                                        dispatch(requestTravel(id));
                                    }}
                                />
                            </div>
                        )}
                    </li>
                );
            })}
        </ol>
    );
};

export default BiomeSelect;
