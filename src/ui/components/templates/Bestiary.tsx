import React, { useState } from "react";
import { useSelector } from "react-redux";
import CreaturePortrait from "@components/CreaturePortrait";
import SchoolBadge from "@components/SchoolBadge";
import {
    BESTIARY_MINIBOSSES,
    BESTIARY_SPECIES,
    dropIcon,
    dropName,
    entryBiomes,
    entryDrops,
    entryName,
    entryScrollSchools,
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
// count, its scroll schools ("?" until a seal of that school is looted from it)
// and each drop the player has picked up from it, bar coins and gems.
const Bestiary: React.FC = () => {
    const bestiary = useSelector((state: RootState) => state.game.bestiary);
    const [picked, setPicked] = useState<BestiaryId>(BESTIARY_SPECIES[0]!);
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
                <p className={styles.line}>
                    {known ? `Slain: ${entry?.kills ?? 0}` : "Not yet slain"}
                </p>
                {known && (
                    <div className={styles.schools}>
                        <span>Scrolls:</span>
                        <ul aria-label="Scroll schools">
                            {entryScrollSchools(picked, entry).map(({ school, revealed }) => (
                                <li key={school} data-revealed={revealed}>
                                    {revealed ? (
                                        <SchoolBadge school={school} />
                                    ) : (
                                        <span
                                            className={styles.unknownSchool}
                                            aria-label="Unknown school"
                                        >
                                            ?
                                        </span>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </div>
                )}
                {known && (
                    <ul className={styles.drops} aria-label="Drops">
                        {entryDrops(picked).map((drop) => {
                            const seen = entry?.seenDrops.includes(drop) ?? false;
                            const icon = seen ? dropIcon(drop) : null;
                            return (
                                <li key={drop} className={styles.drop} data-seen={seen}>
                                    <span className={styles.dropIcon}>
                                        {icon ? (
                                            <img src={icon} alt="" />
                                        ) : seen ? (
                                            // The random special has no one sprite.
                                            <span
                                                className={styles.mysteryIcon}
                                                data-testid="mystery-icon"
                                            >
                                                ?
                                            </span>
                                        ) : (
                                            "?"
                                        )}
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
