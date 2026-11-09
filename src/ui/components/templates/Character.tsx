import React from "react";
import { useSelector } from "react-redux";
import Slot from "@components/Slot";
import DetailedLoot from "@components/DetailedLoot";
import GroupedAttributes from "@components/GroupedAttributes";
import SchoolBadge from "@components/SchoolBadge";
import StatBar from "@components/StatBar";
import { ASCENDED_CLASS_DEFS, ascendedTitle, playerSchools } from "@/config/classes";
import theme from "@ui/themes.module.css";
import type { RootState } from "@store";
import styles from "./Character.module.css";

// Mid grey so the bars' white text reads on the XP fill too.
const XP_COLOUR = "#8a8a8a";

const Character: React.FC = () => {
    const {
        character,
        ascension,
        equipment: { amulet, body, helm, weapon },
        stats,
        stats: { resource_type },
        level,
    } = useSelector((state: RootState) => state.game);
    // Ascended: the ascended class's portrait (same name as its sprite sheet).
    const portrait = ascension
        ? ASCENDED_CLASS_DEFS[ascension.class].texture
        : character?.toLowerCase();

    return (
        <div className={styles.characterContainer}>
            <section className={styles.characterData}>
                {/* One line: level, then class (ascended title, else base class). */}
                <div className={styles.characterTop}>
                    <h2
                        className={styles.characterLevel}
                        aria-label={`Level ${level.currentLevel}`}
                    >
                        Lv {level.currentLevel}
                    </h2>
                    {ascension ? (
                        <h3 className={styles.characterTitle}>{ascendedTitle(ascension.class)}</h3>
                    ) : (
                        character && <span className={styles.characterTitle}>{character}</span>
                    )}
                </div>
                {/* Compact XP, HP and RP bars stacked beside the sprite. */}
                <div className={styles.characterBars}>
                    <img
                        className={styles.portrait}
                        src={`UI/player/${portrait}.gif`}
                        alt="This is you!"
                    />
                    <StatBar
                        type="experience"
                        colour={XP_COLOUR}
                        label={"XP"}
                        value={level.xpRemaining}
                        max={level.toNextLevel}
                    />
                    <StatBar type={"health"} label={"HP"} value={stats.health_max || 0} />
                    <StatBar
                        type={resource_type || "mana"}
                        label={"RP"}
                        value={stats.resource_max || 0}
                    />
                </div>
                {character && (
                    <ul className={styles.characterSchools} aria-label="Schools">
                        {playerSchools(character, ascension).map((school) => (
                            <li key={school}>
                                <SchoolBadge school={school} />
                            </li>
                        ))}
                    </ul>
                )}
                {/* Only the stats scroll when the column outgrows the screen. */}
                <div className={styles.characterStats}>
                    <GroupedAttributes stats={stats} />
                </div>
            </section>
            <section className={`${theme.pixelEmboss} ${styles.equipmentDisplay}`}>
                <Slot
                    loot={helm}
                    component={({ loot, compare }) => (
                        <DetailedLoot id="helm" loot={loot} compare={compare} />
                    )}
                />
                <Slot
                    loot={body}
                    component={({ loot, compare }) => (
                        <DetailedLoot id="body" loot={loot} compare={compare} />
                    )}
                />
                <Slot
                    loot={weapon}
                    component={({ loot, compare }) => (
                        <DetailedLoot id="weapon" loot={loot} compare={compare} />
                    )}
                />
                <Slot
                    loot={amulet}
                    component={({ loot, compare }) => (
                        <DetailedLoot id="amulet" loot={loot} compare={compare} />
                    )}
                />
            </section>
        </div>
    );
};

export default Character;
