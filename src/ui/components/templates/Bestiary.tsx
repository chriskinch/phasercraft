import React, { useState } from "react";
import { useSelector } from "react-redux";
import Button from "@components/Button";
import CreaturePortrait from "@components/CreaturePortrait";
import FilterPanel from "@components/FilterPanel";
import type { FilterOption } from "@components/FilterPanel";
import SchoolBadge from "@components/SchoolBadge";
import {
    BESTIARY_BIOMES,
    BESTIARY_FILTER_KEYS,
    BESTIARY_SPECIES,
    dropIcon,
    dropName,
    entryBiomes,
    entryDrops,
    entryFilterKeys,
    entryName,
    entryScrollSchools,
    entrySpecies,
    isBoss,
    isMiniboss,
    sealedSchool,
} from "@/lib/bestiary";
import type { BestiaryId } from "@/lib/bestiary";
import { matchesAll } from "@/lib/filter";
import { schoolLabel } from "@/config/classes";
import { BIOMES } from "@/scenes/biomes/biomes";
import type { RootState } from "@store";
import styles from "./Bestiary.module.css";

// Filter options: every scroll school and drop any entry can hold.
const FILTER_OPTIONS: FilterOption[] = BESTIARY_FILTER_KEYS.map((key) => {
    const school = sealedSchool(key);
    if (school)
        return {
            key,
            label: "Scroll",
            icon: <SchoolBadge school={school} />,
            ariaLabel: `${schoolLabel(school)} scroll`,
        };
    const icon = dropIcon(key);
    return { key, label: dropName(key), icon: icon ? <img src={icon} alt="" /> : undefined };
});

// The bestiary (#636): every creature, and every creature's miniboss as its own
// entry, by biome, as a silhouette until its first kill; then its name, biomes,
// kill count, its scroll schools ("?" until a seal of that school is looted
// from it) and each drop the player has picked up from it, bar coins and gems.
//
// The filter (every school and drop at once, full pane) keeps the biomes with
// an entry that holds every selected one, as a hint where to look, but shows
// only the entries the player has seen drop them all.
const Bestiary: React.FC = () => {
    const bestiary = useSelector((state: RootState) => state.game.bestiary);
    const [picked, setPicked] = useState<BestiaryId>(BESTIARY_SPECIES[0]!);
    const [filters, setFilters] = useState<string[]>([]);
    const [filtering, setFiltering] = useState(false);
    const unlocked = (id: BestiaryId) => (bestiary[id]?.kills ?? 0) > 0;
    const entry = bestiary[picked];
    const known = unlocked(picked);

    if (filtering) {
        return (
            <div className={styles.bestiary}>
                <FilterPanel
                    options={FILTER_OPTIONS}
                    selected={filters}
                    onApply={(selected) => {
                        setFilters(selected);
                        setFiltering(false);
                    }}
                    onCancel={() => setFiltering(false)}
                />
            </div>
        );
    }

    const biomes = BESTIARY_BIOMES.filter(({ ids }) =>
        ids.some((id) => matchesAll(filters, entryFilterKeys(id)))
    ).map(({ biome, ids }) => ({
        biome,
        ids: ids.filter((id) => matchesAll(filters, bestiary[id]?.seenDrops ?? [])),
    }));

    return (
        <div className={styles.bestiary}>
            <div className={styles.browse}>
                <div className={styles.toolbar}>
                    <Button
                        text={filters.length ? `Filter (${filters.length})` : "Filter"}
                        on={filters.length > 0}
                        size={1}
                        onClick={() => setFiltering(true)}
                    />
                </div>
                <div className={styles.lists} role="region" aria-label="Creature list">
                    {biomes.length === 0 && <p className={styles.line}>No creatures match</p>}
                    {biomes.map(({ biome, ids }) => (
                        <section key={biome}>
                            <h3 className={styles.heading}>{BIOMES[biome].name}</h3>
                            {ids.length === 0 ? (
                                <p className={styles.hint}>Not yet found here</p>
                            ) : (
                                <ol className={styles.species} aria-label={BIOMES[biome].name}>
                                    {ids.map((id) => (
                                        <li key={id}>
                                            <button
                                                type="button"
                                                className={`${styles.tile} ${isMiniboss(id) || isBoss(id) ? styles.boss : ""} ${id === picked ? styles.picked : ""}`}
                                                aria-pressed={id === picked}
                                                aria-label={
                                                    unlocked(id)
                                                        ? entryName(id)
                                                        : isMiniboss(id)
                                                          ? "Unknown miniboss"
                                                          : isBoss(id)
                                                            ? "Unknown boss"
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
                            )}
                        </section>
                    ))}
                </div>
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
