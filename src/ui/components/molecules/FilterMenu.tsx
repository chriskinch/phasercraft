import React, { useEffect, useRef, useState } from "react";
import Button from "@components/Button";
import styles from "./FilterMenu.module.css";

export interface FilterOption {
    key: string;
    label: string;
    // Shown before the label (an item icon, a school badge…).
    icon?: React.ReactNode;
    // Accessible name, when label and icon together don't read as one.
    ariaLabel?: string;
}

interface FilterMenuProps {
    options: FilterOption[];
    selected: readonly string[];
    onToggle: (key: string) => void;
    onClear: () => void;
    // Shown in the panel when there is nothing to filter by yet.
    emptyText?: string;
}

// One "Filter" button that opens a panel of toggles; the screen keeps only what
// holds every selected option (see matchesAll). Holds just its open state: the
// selection is the screen's. Closes on a tap outside it or Escape.
const FilterMenu: React.FC<FilterMenuProps> = ({
    options,
    selected,
    onToggle,
    onClear,
    emptyText = "Nothing to filter by yet",
}) => {
    const [open, setOpen] = useState(false);
    const root = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) return;
        const onPointer = (event: PointerEvent) => {
            if (!root.current?.contains(event.target as Node)) setOpen(false);
        };
        const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape") setOpen(false);
        };
        document.addEventListener("pointerdown", onPointer);
        document.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("pointerdown", onPointer);
            document.removeEventListener("keydown", onKey);
        };
    }, [open]);

    return (
        <div ref={root} className={styles.menu}>
            <Button
                text={selected.length ? `Filter (${selected.length})` : "Filter"}
                on={selected.length > 0}
                onClick={() => setOpen((was) => !was)}
            />
            {open && (
                <div className={styles.panel} role="group" aria-label="Filters">
                    {options.length ? (
                        <ul className={styles.options}>
                            {options.map(({ key, label, icon, ariaLabel }) => {
                                const on = selected.includes(key);
                                return (
                                    <li key={key}>
                                        <button
                                            type="button"
                                            className={`${styles.option} ${on ? styles.on : ""}`}
                                            aria-pressed={on}
                                            aria-label={ariaLabel}
                                            onClick={() => onToggle(key)}
                                        >
                                            {icon && <span className={styles.icon}>{icon}</span>}
                                            {label}
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    ) : (
                        <p className={styles.empty}>{emptyText}</p>
                    )}
                    {selected.length > 0 && (
                        <button type="button" className={styles.clear} onClick={onClear}>
                            Clear
                        </button>
                    )}
                </div>
            )}
        </div>
    );
};

export default FilterMenu;
