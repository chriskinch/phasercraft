import React from "react";
import { useSelector } from "react-redux";
import Slot from "@components/Slot";
import DetailedLoot from "@components/DetailedLoot";
import GroupedAttributes from "@components/GroupedAttributes";
import SchoolBadge from "@components/SchoolBadge";
import CharacterSummary from "@components/CharacterSummary";
import PassiveTotals from "@components/PassiveTotals";
import { usePassiveTotals } from "@ui/hooks/usePassiveTotals";
import { playerSchools } from "@/config/classes";
import type { RootState } from "@store";
import styles from "./Character.module.css";

const Character: React.FC = () => {
    const {
        character,
        ascension,
        equipment: { amulet, body, helm, weapon },
        stats,
    } = useSelector((state: RootState) => state.game);
    const passiveTotals = usePassiveTotals();
    const hasPassiveTotals = passiveTotals.length > 0;

    return (
        <div
            className={`${styles.characterContainer} ${hasPassiveTotals ? styles.withPassives : ""}`}
        >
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
            {/* Own column (F9 option B); hidden while every passive total is zero. */}
            {hasPassiveTotals && (
                <section className={styles.characterData} aria-label="From passives">
                    <PassiveTotals totals={passiveTotals} />
                </section>
            )}
            <section className={styles.equipmentDisplay}>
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
