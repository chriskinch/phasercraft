import React from "react";
import type { SchoolType } from "@/config/classes";
import { SCROLL_FRAME } from "@helpers/scrollSprites";
import {
    SEALED_ATLAS_IMAGE,
    sealedFrameX,
    type SealedIconSchool,
} from "@helpers/sealedScrollIcons";
import { ICON_TILE } from "@ui/themes";
// Same tile and sprite framing as the spell scroll.
import styles from "./ScrollIcon.module.css";

interface SealedScrollIconProps {
    school: SchoolType;
    selected?: boolean;
}

// A sealed scroll (#1062) in the standard item tile: the parchment scroll with a
// wax seal in the school's SchoolBadge colour; red ring when selected.
const SealedScrollIcon: React.FC<SealedScrollIconProps> = ({ school, selected }) => (
    <span
        className={styles.scrollIcon}
        data-school={school}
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
            data-testid="sealed-scroll-sprite"
            style={{
                width: `${SCROLL_FRAME}px`,
                height: `${SCROLL_FRAME}px`,
                backgroundImage: `url(graphics/atlas/${SEALED_ATLAS_IMAGE})`,
                backgroundPosition: `${-sealedFrameX(school as SealedIconSchool)}px 0px`,
            }}
        />
    </span>
);

export default SealedScrollIcon;
