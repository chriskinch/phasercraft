import React from "react";
import { useDispatch, useSelector } from "react-redux";
import { requestPoi } from "@store/runtimeReducer";
import { pixelBackgroundVars } from "@ui/themes";
import theme from "@ui/themes.module.css";
import type { RootState } from "@store";
import styles from "./PoiActionButton.module.css";

export const POI_ACTION_COLOR = "#ff5fa2";

// Keeps a press on the button from also reaching the game canvas: Phaser
// listens on window for presses outside the canvas, which would become a
// move-to command under the button.
const stop = (event: React.SyntheticEvent) => event.stopPropagation();

// The town POI action button (#771): shown above the POI the player stands on
// (TownScene publishes which one and where), hidden while a menu is open.
// A tap asks the scene to interact with that POI.
const PoiActionButton: React.FC = () => {
    const dispatch = useDispatch();
    const prompt = useSelector((state: RootState) => state.runtime?.poiPrompt ?? null);
    const showUi = useSelector((state: RootState) => state.game.showUi);

    if (!prompt || showUi) return null;

    return (
        <div
            className={styles.anchor}
            style={{ left: prompt.x, top: prompt.y }}
            data-testid="poi-action"
        >
            <button
                type="button"
                className={`${theme.pixelBackground} ${styles.button}`}
                style={pixelBackgroundVars({ bg_color: POI_ACTION_COLOR })}
                onPointerDown={stop}
                onPointerUp={stop}
                onMouseDown={stop}
                onMouseUp={stop}
                onTouchStart={stop}
                onTouchEnd={stop}
                onClick={(event) => {
                    event.stopPropagation();
                    dispatch(requestPoi(prompt.poi));
                }}
            >
                {prompt.label}
            </button>
        </div>
    );
};

export default PoiActionButton;
