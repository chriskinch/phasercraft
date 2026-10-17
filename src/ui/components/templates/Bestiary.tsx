import React, { useState } from "react";
import { useSelector } from "react-redux";
import CreaturePortrait from "@components/CreaturePortrait";
import {
    BESTIARY_MINIBOSSES,
    BESTIARY_SPECIES,
    dropIcon,
    dropName,
    entryBiomes,
    entryDrops,
    entryName,
    entrySpecies,
    isMiniboss,
} from "@/lib/bestiary";
import type { BestiaryId } from "@/lib/bestiary";
import { BIOMES } from "@/scenes/biomes/biomes";
import type { RootState } from "@store";
import styles from "./Bestiary.module.css";

const SECTIONS: { label: string; ids: BestiaryId[] }[] = [
    { label: "Creatures", ids: BESTIARY_SPECIES },
    { label: "Minibosses", ids: BESTIARY_MINIBOSSES },
];

// The bestiary (#636): every creature, and every creature's miniboss as its own
// entry, as a silhouette until its first kill; then its name, biomes, kill
// count and each drop the player has picked up from it. Universal drops
// (coins, gems, …) are left out: they say nothing about one creature.
const Bestiary: React.FC = () => {
    const bestiary = useSelector((state: RootState) => state.game.bestiary);
    const [picked, setPicked] = useState<BestiaryId>(BESTIARY_SPECIES[0]);
    const unlocked = (id: BestiaryId) => (bestiary[id]?.kills ?? 0) > 0;
    const entry = bestiary[picked];
    const known = unlocked(picked);

    return (
        <div className={styles.bestiary}>
            <div className={styles.lists}>
                {SECTIONS.map(({ label, ids }) => (
                    <section key={label}>
                        <h3 className={styles.heading}>{label}</h3>
                        <ol className={styles.species} aria-label={label}>
                            {ids.map((id) => (
                                <li key={id}>
                                    <button
                                        type="button"
                                        className={`${styles.tile} ${isMiniboss(id) ? styles.boss : ""} ${id === picked ? styles.picked : ""}`}
                                        aria-pressed={id === picked}
                                        aria-label={
                                            unlocked(id)
                                                ? entryName(id)
                                                : isMiniboss(id)
                                                  ? "Unknown miniboss"
                                                  : "Unknown creature"
                                        }
                                        onClick={() => setPicked(id)}
                                    >
                                        <CreaturePortrait
                                            id={entrySpecies(id)}
                                            silhouette={!unlocked(id)}
                                        />
                                    </button>
                                </li>
                            ))}
                        </ol>
                    </section>
                ))}
            </div>
            <section className={styles.detail} aria-label="Creature details">
                <CreaturePortrait id={entrySpecies(picked)} silhouette={!known} scale={2} />
                <h2 className={styles.name}>{known ? entryName(picked) : "???"}</h2>
                <p className={styles.line}>
                    {entryBiomes(picked)
                        .map((biome) => BIOMES[biome].name)
                        .join(", ")}
                </p>
                <p className={styles.line}>{known ? `Slain: ${entry.kills}` : "Not yet slain"}</p>
                {known && entryDrops(picked).length === 0 && (
                    <p className={styles.line}>No drops of its own</p>
                )}
                {known && entryDrops(picked).length > 0 && (
                    <ul className={styles.drops} aria-label="Drops">
                        {entryDrops(picked).map((drop) => {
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
