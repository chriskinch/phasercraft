import React from "react";
import { useSelector } from "react-redux";
import GoalLine from "@components/GoalLine";
import StatBar from "@components/StatBar";
import type { RootState } from "@store";
import { MAX_PLAYER_LEVEL } from "@/lib/playerLevel";
import styles from "./HUD.module.css";

interface Level {
    currentLevel: number;
    xpRemaining: number;
    toNextLevel: number;
}

const HUD: React.FC = () => {
    const level = useSelector((state: RootState) => state.game.level);
    // God-mode playtest (#1151): say plainly that this isn't the real save.
    const playtest = useSelector((state: RootState) => Boolean(state.runtime?.playtest));

    return (
        <div className={styles.hudContainer}>
            <div className={styles.levelInfo}>
                <label>LV {level?.currentLevel}</label>
                {level.currentLevel >= MAX_PLAYER_LEVEL ? (
                    <span>MAX</span>
                ) : (
                    <StatBar
                        type="experience"
                        colour={"#eee"}
                        value={level.xpRemaining}
                        max={level.toNextLevel}
                    />
                )}
            </div>
            <GoalLine />
            {playtest && <span className={styles.playtest}>Playtest</span>}
        </div>
    );
};

export default HUD;
