import React from "react";
import { PASSIVE_DEFS, SPELL_DEFS, passiveIcon } from "@/types/game";
import type { PassiveStat, PassiveTier, PassiveType } from "@/types/game";
import type { SchoolType } from "@/config/classes";
import { PASSIVE_TIER_COLOR } from "@/lib/passiveFormat";
import SpellIcon from "./SpellIcon";
import styles from "./PassiveIcon.module.css";

// A 16px frame of the crafting atlas (public/graphics/atlas/crafting.png),
// drawn at 2×. Offsets are copied from crafting.json (a test keeps them in
// step) so the 368 KB atlas JSON stays out of the bundle.
export interface CraftFrame {
    frame: string;
    x: number;
    y: number;
}

const CRAFTING_URL = "graphics/atlas/crafting.png";
export const CRAFTING_SIZE = { w: 256, h: 1104 };
const CRAFT_SCALE = 2;

// A stat passive shows its first stat's icon (passiveIcon).
export const STAT_ICON_FRAMES: Record<PassiveStat, CraftFrame> = {
    attack_power: { frame: "33", x: 240, y: 16 },
    magic_power: { frame: "34", x: 0, y: 32 },
    health_max: { frame: "35", x: 16, y: 32 },
    resource_max: { frame: "36", x: 32, y: 32 },
    defence: { frame: "37", x: 48, y: 32 },
    shield_strength: { frame: "38", x: 64, y: 32 },
    speed: { frame: "39", x: 80, y: 32 },
    critical_chance: { frame: "40", x: 96, y: 32 },
    attack_speed: { frame: "41", x: 112, y: 32 },
    health_regen_value: { frame: "43", x: 144, y: 32 },
    health_regen_rate: { frame: "43", x: 144, y: 32 },
    resource_regen: { frame: "44", x: 160, y: 32 },
    damage_reduction: { frame: "45", x: 176, y: 32 },
    crit_damage: { frame: "48", x: 224, y: 32 },
    healing_done: { frame: "51", x: 16, y: 48 },
    cost_reduction: { frame: "60", x: 160, y: 48 },
    cc_reduction: { frame: "92", x: 160, y: 80 },
    lifesteal: { frame: "157", x: 176, y: 144 },
    thorns: { frame: "198", x: 64, y: 192 },
    effect_duration: { frame: "219", x: 144, y: 208 },
    cooldown_reduction: { frame: "235", x: 144, y: 224 },
};

// An epic shows its school's icon.
export const SCHOOL_ICON_FRAMES: Record<SchoolType, CraftFrame> = {
    fire: { frame: "158", x: 192, y: 144 },
    frost: { frame: "110", x: 192, y: 96 },
    light: { frame: "142", x: 192, y: 128 },
    earth: { frame: "126", x: 192, y: 112 },
    arcane: { frame: "174", x: 192, y: 160 },
    dark: { frame: "190", x: 192, y: 176 },
};

// The frame's dark face, tinted towards the tier colour.
const TIER_FACE: Record<PassiveTier, string> = {
    common: "#3a3a44",
    fine: "#123a1c",
    rare: "#0f2a52",
    epic: "#2c0f4a",
    legendary: "#4a2406",
};

const CraftIcon: React.FC<{ art: CraftFrame }> = ({ art }) => (
    <span
        className={styles.art}
        data-frame={art.frame}
        style={{
            backgroundImage: `url(${CRAFTING_URL})`,
            backgroundSize: `${CRAFTING_SIZE.w * CRAFT_SCALE}px ${CRAFTING_SIZE.h * CRAFT_SCALE}px`,
            backgroundPosition: `-${art.x * CRAFT_SCALE}px -${art.y * CRAFT_SCALE}px`,
        }}
    />
);

// The legendary corner gem: a 5×5 pixel diamond in the legendary orange.
const Gem: React.FC = () => (
    <svg
        className={styles.gem}
        width="10"
        height="10"
        viewBox="0 0 5 5"
        shapeRendering="crispEdges"
        aria-hidden="true"
        data-testid="passive-gem"
    >
        <path fill="#4a2008" d="M2 0h1v1h1v1h1v1h-1v1h-1v1h-1v-1h-1v-1h-1v-1h1v-1h1z" />
        <path fill="#ff9900" d="M2 1h1v1h1v1h-1v1h-1v-1h-1v-1h1z" />
        <path fill="#ffe9b0" d="M2 1h1v1h-1z" />
    </svg>
);

interface PassiveIconProps {
    passive: PassiveType;
}

// A passive's icon in its tier frame (docs/specs/passives.md → Icons): a 40px
// dark-edged ring in the tier colour on a tinted face. A stat passive shows its
// stat icon, an epic its school's, a legendary its named ability's HUD icon
// plus a corner gem. Decorative: the slot carries the accessible name.
const PassiveIcon: React.FC<PassiveIconProps> = ({ passive }) => {
    const tier = PASSIVE_DEFS[passive].tier;
    const icon = passiveIcon(passive);
    return (
        <span
            className={styles.frame}
            data-passive={passive}
            data-tier={tier}
            aria-hidden="true"
            style={
                {
                    "--tier-color": PASSIVE_TIER_COLOR[tier],
                    "--tier-face": TIER_FACE[tier],
                } as React.CSSProperties
            }
        >
            {icon.kind === "ability" ? (
                <SpellIcon icon={SPELL_DEFS[icon.spell].icon_name} />
            ) : (
                <CraftIcon
                    art={
                        icon.kind === "stat"
                            ? STAT_ICON_FRAMES[icon.stat]
                            : SCHOOL_ICON_FRAMES[icon.school]
                    }
                />
            )}
            {icon.kind === "ability" && <Gem />}
        </span>
    );
};

export default PassiveIcon;
