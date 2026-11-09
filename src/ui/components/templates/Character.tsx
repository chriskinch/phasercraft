import React from "react";
import { useSelector } from "react-redux";
import Slot from "@components/Slot";
import DetailedLoot from "@components/DetailedLoot";
import GroupedAttributes from "@components/GroupedAttributes";
import SchoolBadge from "@components/SchoolBadge";
import CharacterSummary from "@components/CharacterSummary";
import { playerSchools } from "@/config/classes";
import theme from "@ui/themes.module.css";
import type { RootState } from "@store";
import styles from "./Character.module.css";

const Character: React.FC = () => {
    const {
        character,
        ascension,
        equipment: { amulet, body, helm, weapon },
        stats,
    } = useSelector((state: RootState) => state.game);

    return (
        <div className={styles.characterContainer}>
            <section className={styles.characterData}>
                <CharacterSummary />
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
