import { darken } from "polished";
import type { CSSProperties } from "react";
import type { SchoolType } from "@/config/classes";

/*
 * These helpers used to return CSS strings that were interpolated into
 * styled-jsx blocks. The styling itself now lives in themes.module.css; what
 * remains here is the *dynamic* part — the per-render colour values — which we
 * hand to CSS as custom properties via an inline `style` object. Colour maths
 * (polished's darken) still runs in JS; only its result travels through a var.
 */

interface PixelBackgroundOptions {
    bg_color?: string;
}

export const pixelBackgroundVars = ({
    bg_color = "#e4f6f7",
}: PixelBackgroundOptions = {}): CSSProperties =>
    ({
        "--pb-bg": bg_color,
        "--pb-bg-dark": darken(0.3, bg_color),
    }) as CSSProperties;

interface PixelEmbossOptions {
    rgb?: string;
    a?: number;
}

export const pixelEmbossVars = ({ rgb, a }: PixelEmbossOptions = {}): CSSProperties => {
    // Omitting both leaves the CSS Module's defaults (rgba(0,0,0,0.1) /
    // rgba(0,0,0,0.3)) in place, matching the old pixel_emboss() call.
    if (rgb === undefined && a === undefined) return {};
    const r = rgb ?? "0,0,0";
    const alpha = a ?? 0.1;
    return {
        "--pe-fill": `rgba(${r},${alpha})`,
        "--pe-shadow": `rgba(${r},${alpha * 3})`,
    } as CSSProperties;
};

// Equipment-screen icon tile: the full visual size of an equipment slot (the
// 56px slot column, including the emboss' 6px side walls), so an equipped item
// covers its slot and inventory gear renders at the same size. The gap matches
// the visual gap between stacked slots and keeps the inventory grid dense.
// Spell level colours: L1 grey, L2 green (fine), L3 blue (rare), the item
// rarity colours. Ability cards and scroll tiles use them for their border.
export const LEVEL_COLORS: Record<1 | 2 | 3, string> = {
    1: "#bbbbbb",
    2: "#00dd00",
    3: "#0077ff",
};

export const ICON_TILE = 56;
export const ICON_TILE_GAP = 6;

// Stat gain/loss colours (Stat and Attribute atoms). Darker than the old
// #10b981/#ef4444 so values clear 4.5:1 contrast on the pale #e4f6f7 panel and
// white tooltips — agreed in the Blacksmith UI spec (decision 5).
export const STAT_POSITIVE = "#047857";
export const STAT_NEGATIVE = "#b91c1c";

// Spell-school badge colours (SchoolBadge atom): 700-weight hues so the white
// badge text clears 4.5:1 contrast.
export const SCHOOL_COLORS: Record<SchoolType, string> = {
    arcane: "#6d28d9",
    fire: "#c2410c",
    light: "#a16207",
    frost: "#0369a1",
    earth: "#4d7c0f",
    dark: "#374151",
};
