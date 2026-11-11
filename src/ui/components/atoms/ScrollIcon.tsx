import React from "react";
import type { SpellType } from "@entities/Spells/AssignSpell";
import type { SpellLevel } from "@/types/game";
import {
    ATLAS_GUTTER,
    ATLAS_IMAGE,
    SCROLL_FRAME,
    SCROLL_SPELLS,
    scrollFrameKey,
} from "@helpers/scrollSprites";
import { ICON_TILE } from "@ui/themes";
import styles from "./ScrollIcon.module.css";

// The atlas is one column per spell (sorted) and one row per level, with a gutter
// between frames: the layout `buildScrollAtlas` writes and its test pins against
// the committed scrolls.json, so the frame offset is derived rather than fetched.
const STEP = SCROLL_FRAME + ATLAS_GUTTER;
interface ScrollIconProps {
    spell: SpellType;
    level: SpellLevel;
    selected?: boolean;
    // The sprite alone (no face/border), for a slot that carries its own tint.
    bare?: boolean;
}

// A scroll item in the standard item tile: white face, the spell × level sprite
// centred. No border colour (the sprite's own colour shows the level); red when
// selected.
const ScrollIcon: React.FC<ScrollIconProps> = ({ spell, level, selected, bare }) => {
    const x = SCROLL_SPELLS.indexOf(spell) * STEP;
    const y = (level - 1) * STEP;
    return (
        <span
            className={`${styles.scrollIcon} ${bare ? styles.bare : ""}`}
            data-frame={scrollFrameKey(spell, level)}
            style={
                {
                    width: `${ICON_TILE}px`,
                    height: `${ICON_TILE}px`,
                    "--loot-border": selected ? "red" : "transparent",
                } as React.CSSProperties
            }
        >
            {/* Clipped to the 45px frame so the 2px-gutter neighbours never show. */}
            <span
                className={styles.sprite}
                data-testid="scroll-sprite"
                style={{
                    width: `${SCROLL_FRAME}px`,
                    height: `${SCROLL_FRAME}px`,
                    backgroundImage: `url(graphics/atlas/${ATLAS_IMAGE})`,
                    backgroundPosition: `${-x}px ${-y}px`,
                }}
            />
        </span>
    );
};

export default ScrollIcon;
