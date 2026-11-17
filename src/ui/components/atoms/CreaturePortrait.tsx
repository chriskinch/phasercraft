import React from "react";
import enemyAtlas from "../../../../public/graphics/atlas/atlas-enemy.json";
import bestiaryAtlas from "../../../../public/graphics/atlas/atlas-bestiary.json";
import sheets from "@config/bestiarySheets.json";
import { ENEMY_SHEETS } from "@config/animations";
import { BESTIARY_SPRITE_SCALE } from "@config/creatureSize";
import styles from "./CreaturePortrait.module.css";

interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
}

export interface PortraitFrame extends Rect {
    image: string;
    atlas: { w: number; h: number };
    // Drawn this many times over, as in game: bestiary creatures at 2×.
    scale: number;
}

// Each species' atlas frame is a whole spritesheet; the portrait is the first
// cell of its idle row (#636).
const enemySheets = enemyAtlas.textures[0]!;
const enemyFrames = new Map<string, Rect>(enemySheets.frames.map((f) => [f.filename, f.frame]));
const bestiaryFrames = new Map<string, Rect>(
    bestiaryAtlas.frames.map((f) => [f.filename, f.frame])
);
const IDLE_ROW = 2; // bestiaryAnimations' row order: walk-right, walk-left, idle, death
// The baked bestiary art fills only the bottom of its cell (rows 11–31 at most),
// so the portrait leaves the empty top off.
const BESTIARY_ART_TOP = 10;

export const portraitFrame = (id: string): PortraitFrame | null => {
    const creature = bestiaryFrames.get(id);
    if (creature) {
        return {
            image: bestiaryAtlas.meta.image,
            atlas: bestiaryAtlas.meta.size,
            x: creature.x,
            y: creature.y + IDLE_ROW * sheets.frameHeight + BESTIARY_ART_TOP,
            w: sheets.frameWidth,
            h: sheets.frameHeight - BESTIARY_ART_TOP,
            scale: BESTIARY_SPRITE_SCALE,
        };
    }
    const sheet = ENEMY_SHEETS.types.find((type) => type.frame === id);
    const frame = enemyFrames.get(id);
    if (!sheet || !frame) return null;
    const idle = sheet.animations.find((a) => a.key === `${id}-idle`)?.frames.start ?? 0;
    const columns = Math.floor(frame.w / sheet.frameWidth);
    return {
        image: enemySheets.image,
        atlas: enemySheets.size,
        x: frame.x + (idle % columns) * sheet.frameWidth,
        y: frame.y + Math.floor(idle / columns) * sheet.frameHeight,
        w: sheet.frameWidth,
        h: sheet.frameHeight,
        scale: 1,
    };
};

interface CreaturePortraitProps {
    id: string;
    // Black silhouette, for a species not yet killed.
    silhouette?: boolean;
    // CSS px per pixel of a legacy creature; bestiary ones get their 2× on top.
    scale?: number;
}

// One still frame of a creature, drawn as a CSS sprite off its atlas.
const CreaturePortrait: React.FC<CreaturePortraitProps> = ({
    id,
    silhouette,
    scale: size = 1.5,
}) => {
    const frame = portraitFrame(id);
    if (!frame) return null;
    const scale = size * frame.scale;
    return (
        <span
            className={`${styles.portrait} ${silhouette ? styles.silhouette : ""}`}
            data-testid="creature-portrait"
            data-silhouette={silhouette ? "true" : undefined}
            aria-hidden
            style={{
                width: `${frame.w * scale}px`,
                height: `${frame.h * scale}px`,
                backgroundImage: `url(graphics/atlas/${frame.image})`,
                backgroundSize: `${frame.atlas.w * scale}px ${frame.atlas.h * scale}px`,
                backgroundPosition: `${-frame.x * scale}px ${-frame.y * scale}px`,
            }}
        />
    );
};

export default CreaturePortrait;
