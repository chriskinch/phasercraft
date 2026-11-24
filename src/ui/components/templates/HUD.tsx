import React from "react";
import { useSelector } from "react-redux";
import StatBar from "@components/StatBar";
import Coins from "@components/Coins";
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
    // The town is a non-combat hub: no coin purse there.
    const inTown = useSelector((state: RootState) => state.game.currentArea === "town");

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
            {!inTown && (
                <div className={styles.coins}>
                    <Coins data-testid="hud-coins" />
                </div>
            )}
        </div>
    );
};

export default HUD;
