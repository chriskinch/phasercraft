import React from "react";
import type { PassiveTier } from "@/types/game";
import { SCROLL_FRAME } from "@helpers/scrollSprites";
import { PASSIVE_ATLAS_IMAGE, passiveFrameKey, passiveFrameX } from "@helpers/passiveScrollSprites";
import { ICON_TILE } from "@ui/themes";
// Same tile and sprite framing as the spell scroll.
import styles from "./ScrollIcon.module.css";

interface PassiveScrollIconProps {
    tier: PassiveTier;
    selected?: boolean;
    // The sprite alone (no face/border), for a slot that carries its own tint.
    bare?: boolean;
}

// A passive scroll item in the standard item tile: the tier's sealed charter
// (#893), centred like a spell scroll; red ring when selected.
const PassiveScrollIcon: React.FC<PassiveScrollIconProps> = ({ tier, selected, bare }) => (
    <span
        className={`${styles.scrollIcon} ${bare ? styles.bare : ""}`}
        data-frame={passiveFrameKey(tier)}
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
            data-testid="passive-scroll-sprite"
            style={{
                width: `${SCROLL_FRAME}px`,
                height: `${SCROLL_FRAME}px`,
                backgroundImage: `url(graphics/atlas/${PASSIVE_ATLAS_IMAGE})`,
                backgroundPosition: `${-passiveFrameX(tier)}px 0px`,
            }}
        />
    </span>
);

export default PassiveScrollIcon;
