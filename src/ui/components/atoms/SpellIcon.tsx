import React from "react";
import iconAtlas from "../../../../public/graphics/atlas/atlas-icons.json";
import styles from "./SpellIcon.module.css";

interface AtlasFrame {
    filename: string;
    frame: { x: number; y: number; w: number; h: number };
}

// Frame rects of the `atlas-icons` sheet the HUD draws spell buttons from
// (LoadScene loads the same PNG + JSON into Phaser). Use atlas offsets so the
// renderer stays independent of the packing order.
const FRAMES: ReadonlyMap<string, AtlasFrame["frame"]> = new Map(
    (iconAtlas.frames as AtlasFrame[]).map((f) => [f.filename, f.frame])
);

// Relative, like LootIcon's image paths, so it follows the deploy base path.
const ATLAS_URL = "graphics/atlas/atlas-icons.png";
const ATLAS_SIZE = iconAtlas.meta.size;

interface SpellIconProps {
    // An `atlas-icons` frame name (SPELL_DEFS[spell].icon_name).
    icon: string;
    // Accessible name; omit for a decorative icon.
    label?: string;
    // Draw at this multiple of the native 32px (0.5 = a 16px inline icon).
    scale?: number;
}

// A bare spell icon: the spell's HUD art at its native 32px — no face, border
// or numbers — drawn as a CSS sprite off the shared icon atlas.
const SpellIcon: React.FC<SpellIconProps> = ({ icon, label, scale = 1 }) => {
    const frame = FRAMES.get(icon);
    if (!frame) return null;
    return (
        <span
            className={styles.spellIcon}
            role={label ? "img" : undefined}
            aria-label={label}
            aria-hidden={label ? undefined : true}
            data-icon={icon}
            style={{
                width: `${frame.w * scale}px`,
                height: `${frame.h * scale}px`,
                backgroundImage: `url(${ATLAS_URL})`,
                backgroundPosition: `-${frame.x * scale}px -${frame.y * scale}px`,
                backgroundSize:
                    scale === 1 ? undefined : `${ATLAS_SIZE.w * scale}px ${ATLAS_SIZE.h * scale}px`,
            }}
        />
    );
};

export default SpellIcon;
