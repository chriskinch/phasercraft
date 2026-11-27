import React from "react";
import { useSelector } from "react-redux";
import StatBar from "@components/StatBar";
import { ASCENDED_CLASS_DEFS, ascendedTitle } from "@/config/classes";
import { displayStatValue } from "@/lib/statConversion";
import type { RootState } from "@store";
import styles from "./CharacterSummary.module.css";

// Mid grey so the bars' white text reads on the XP fill too.
const XP_COLOUR = "#8a8a8a";

// "Lv N Class" on one line, then the sprite with compact XP, HP and RP bars
// stacked to its height. Shared by the Character and Equipment screens.
const CharacterSummary: React.FC = () => {
    const { character, ascension, stats, level } = useSelector((state: RootState) => state.game);
    // Ascended: the ascended class's portrait (same name as its sprite sheet).
    const portrait = ascension
        ? ASCENDED_CLASS_DEFS[ascension.class].texture
        : character?.toLowerCase();

    return (
        <div className={styles.summary}>
            <div className={styles.top}>
                <h2 className={styles.level} aria-label={`Level ${level.currentLevel}`}>
                    Lv {level.currentLevel}
                </h2>
                {ascension ? (
                    <h3 className={styles.title}>{ascendedTitle(ascension.class)}</h3>
                ) : (
                    character && <span className={styles.title}>{character}</span>
                )}
            </div>
            <div className={styles.bars}>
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
                {/* Passive % (F2, S3) can leave a fractional max; show it whole. */}
                <StatBar
                    type={"health"}
                    label={"HP"}
                    value={displayStatValue("health_max", stats.health_max || 0)}
                />
                <StatBar
                    type={stats.resource_type || "mana"}
                    label={"RP"}
                    value={displayStatValue("resource_max", stats.resource_max || 0)}
                />
            </div>
        </div>
    );
};

export default CharacterSummary;
