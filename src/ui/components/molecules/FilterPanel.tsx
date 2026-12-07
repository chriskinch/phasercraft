import React, { useState } from "react";
import Button from "@components/Button";
import styles from "./FilterPanel.module.css";

export interface FilterOption {
    key: string;
    label: string;
    // Shown before the label (an item icon, a school badge…).
    icon?: React.ReactNode;
    // Accessible name, when label and icon together don't read as one.
    ariaLabel?: string;
}

interface FilterPanelProps {
    options: FilterOption[];
    // The applied selection the panel opens with.
    selected: readonly string[];
    onApply: (selected: string[]) => void;
    onCancel: () => void;
}

// Every filter option at once, filling its parent: toggles edit a pending
// selection that only takes effect on Apply. Cancel leaves the applied one.
const FilterPanel: React.FC<FilterPanelProps> = ({ options, selected, onApply, onCancel }) => {
    const [pending, setPending] = useState<string[]>([...selected]);
    const toggle = (key: string) =>
        setPending((was) => (was.includes(key) ? was.filter((k) => k !== key) : [...was, key]));

    return (
        <section className={styles.panel} aria-label="Filters">
            <ul className={styles.options}>
                {options.map(({ key, label, icon, ariaLabel }) => {
                    const on = pending.includes(key);
                    return (
                        <li key={key}>
                            <button
                                type="button"
                                className={`${styles.option} ${on ? styles.on : ""}`}
                                aria-pressed={on}
                                aria-label={ariaLabel}
                                onClick={() => toggle(key)}
                            >
                                {icon && <span className={styles.icon}>{icon}</span>}
                                {label}
                            </button>
                        </li>
                    );
                })}
            </ul>
            <div className={styles.actions}>
                <Button text="Clear" size={1} onClick={() => setPending([])} />
                <Button text="Cancel" size={1} onClick={onCancel} />
                <Button text="Apply" size={1} onClick={() => onApply(pending)} />
            </div>
        </section>
    );
};

export default FilterPanel;
