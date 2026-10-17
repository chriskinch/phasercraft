import React, { useState } from "react";
import { useSelector } from "react-redux";
import CreaturePortrait from "@components/CreaturePortrait";
import {
    BESTIARY_SPECIES,
    dropIcon,
    dropName,
    speciesBiomes,
    speciesDrops,
    speciesName,
} from "@/lib/bestiary";
import { BIOMES } from "@/scenes/biomes/biomes";
import type { EnemyType } from "@/types/game";
import type { RootState } from "@store";
import styles from "./Bestiary.module.css";

// The bestiary (#636): every species as a silhouette until its first kill, then
// its name, biomes, kill count and each drop the player has picked up from it.
const Bestiary: React.FC = () => {
    const bestiary = useSelector((state: RootState) => state.game.bestiary);
    const [picked, setPicked] = useState<EnemyType>(BESTIARY_SPECIES[0]);
    const unlocked = (id: EnemyType) => (bestiary[id]?.kills ?? 0) > 0;
    const entry = bestiary[picked];
    const known = unlocked(picked);

    return (
        <div className={styles.bestiary}>
            <ol className={styles.species} aria-label="Creatures">
                {BESTIARY_SPECIES.map((id) => (
                    <li key={id}>
                        <button
                            type="button"
                            className={`${styles.tile} ${id === picked ? styles.picked : ""}`}
                            aria-pressed={id === picked}
                            aria-label={unlocked(id) ? speciesName(id) : "Unknown creature"}
                            onClick={() => setPicked(id)}
                        >
                            <CreaturePortrait id={id} silhouette={!unlocked(id)} />
                        </button>
                    </li>
                ))}
            </ol>
            <section className={styles.detail} aria-label="Creature details">
                <CreaturePortrait id={picked} silhouette={!known} scale={2} />
                <h2 className={styles.name}>{known ? speciesName(picked) : "???"}</h2>
                <p className={styles.line}>
                    {speciesBiomes(picked)
                        .map((biome) => BIOMES[biome].name)
                        .join(", ")}
                </p>
                <p className={styles.line}>{known ? `Slain: ${entry.kills}` : "Not yet slain"}</p>
                {known && (
                    <ul className={styles.drops} aria-label="Drops">
                        {speciesDrops(picked).map((drop) => {
                            const seen = entry.seenDrops.includes(drop);
                            const icon = seen ? dropIcon(drop) : null;
                            return (
                                <li key={drop} className={styles.drop} data-seen={seen}>
                                    <span className={styles.dropIcon}>
                                        {icon ? <img src={icon} alt="" /> : seen ? "" : "?"}
                                    </span>
                                    {seen ? dropName(drop) : "???"}
                                </li>
                            );
                        })}
                    </ul>
                )}
            </section>
        </div>
    );
};

export default Bestiary;
