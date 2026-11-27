import React from "react";
import { pixelEmbossVars } from "@ui/themes";
import theme from "@ui/themes.module.css";
import styles from "./AbilitySlot.module.css";

// Selected slot: the emboss tinted with the active-tab blue (#44bff7).
const SELECTED_RGB = "68,191,247";

interface AbilitySlotProps {
    // Accessible name, e.g. "Slot 1: Fireball".
    label: string;
    selected?: boolean;
    onClick?: () => void;
    // The slot's content (a bare SpellIcon); empty slots show "+".
    children?: React.ReactNode;
    // Black count-style pill, bottom-right (picker: the slot number a spell
    // already sits in). Decorative; fold its meaning into `label`.
    badge?: string;
    // Greyed out and marked aria-disabled (a dormant spell): still tappable so
    // its card and "Needs the X school" hint can be read, but not equippable.
    dormant?: boolean;
    // A slotted passive with no effect right now: the icon at 40% opacity and a
    // small red "!" pill, top-right. Decorative; fold its meaning into `label`.
    inactive?: boolean;
    // Purple "New" pill, top-left (passive picker: learned, not yet tapped).
    // Decorative; fold its meaning into `label`.
    isNew?: boolean;
}

// An ability slot: the Equipment slot's emboss look (56px footprint, see
// DroppableSlot) as a tappable button.
export const AbilitySlot: React.FC<AbilitySlotProps> = ({
    label,
    selected,
    onClick,
    children,
    badge,
    dormant,
    inactive,
    isNew,
}) => (
    <button
        type="button"
        className={`${theme.pixelEmboss} ${styles.slot} ${dormant ? styles.dormant : ""} ${
            inactive ? styles.inactive : ""
        }`}
        aria-disabled={dormant || undefined}
        style={selected ? pixelEmbossVars({ rgb: SELECTED_RGB, a: 0.3 }) : undefined}
        aria-label={label}
        aria-pressed={selected ?? false}
        onClick={onClick}
    >
        {children ?? <span className={styles.plus}>+</span>}
        {inactive && (
            <span className={styles.warn} aria-hidden="true" data-testid="slot-inactive">
                !
            </span>
        )}
        {isNew && (
            <span className={styles.newPill} aria-hidden="true" data-testid="slot-new">
                New
            </span>
        )}
        {badge && (
            <span className={styles.badge} aria-hidden="true">
                {badge}
            </span>
        )}
    </button>
);

interface LockedSlotProps {
    // Accessible name, e.g. "Passive slot 3: locked until level 30".
    label: string;
    // Player level that unlocks the slot, shown as "Lv 30" under the padlock.
    level: number;
    // The next slot to unlock: drawn darker than the later ones.
    next?: boolean;
}

// A locked slot (a passive slot not yet unlocked): faded emboss with a pixel
// padlock and its unlock level. Not interactive.
export const LockedSlot: React.FC<LockedSlotProps> = ({ label, level, next }) => (
    <div
        className={`${theme.pixelEmboss} ${styles.slot} ${styles.locked} ${next ? styles.next : ""}`}
        role="img"
        aria-label={label}
        data-testid="locked-slot"
    >
        <svg
            width="16"
            height="18"
            viewBox="0 0 8 9"
            fill="currentColor"
            aria-hidden="true"
            shapeRendering="crispEdges"
        >
            <rect x="2" y="0" width="4" height="1" />
            <rect x="1" y="1" width="1" height="3" />
            <rect x="6" y="1" width="1" height="3" />
            <rect x="0" y="4" width="8" height="5" />
        </svg>
        <span className={styles.unlockLevel} aria-hidden="true">
            Lv {level}
        </span>
    </div>
);

export default AbilitySlot;
