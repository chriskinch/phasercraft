import React from "react";
import styles from "./ListTabs.module.css";

export interface ListTab<T extends string> {
    id: T;
    label: string;
}

interface ListTabsProps<T extends string> {
    tabs: ListTab<T>[];
    active: T;
    onSelect: (id: T) => void;
    label?: string;
}

// Folder tabs for a list: they sit on top of the indent (pixelEmboss) below,
// and the active tab opens down into it.
const ListTabs = <T extends string>({ tabs, active, onSelect, label }: ListTabsProps<T>) => (
    <div className={styles.tabs} role="tablist" aria-label={label}>
        {tabs.map((tab) => (
            <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={tab.id === active}
                className={styles.tab}
                onClick={() => onSelect(tab.id)}
            >
                {tab.label}
            </button>
        ))}
    </div>
);

export default ListTabs;
