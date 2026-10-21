import React from "react";
import { useDispatch } from "react-redux";
import { switchUi } from "@store/gameReducer";
import Button from "@components/Button";
import styles from "./MainMenu.module.css";

// Landing screen for the game startup flow (#382). Start opens the shared
// save picker for both new games and existing saves, even when every slot is full.
const MainMenu: React.FC = () => {
    const dispatch = useDispatch();

    return (
        <div className={styles.menu}>
            <div className={styles.logo}>
                <h1 className={styles.title}>Phasercraft</h1>
                <img className={styles.sprite} src="UI/player/warrior.gif" alt="" />
            </div>
            <div className={styles.actions}>
                <Button text="Start" onClick={() => dispatch(switchUi("save"))} />
                <Button text="Settings" onClick={() => dispatch(switchUi("settings"))} />
                <Button
                    text="Quit"
                    onClick={() => {
                        // Browsers only honour close() for script-opened windows, so
                        // in a normal tab it is a no-op and the reload runs instead.
                        window.close();
                        window.location.reload();
                    }}
                />
            </div>
        </div>
    );
};

export default MainMenu;
