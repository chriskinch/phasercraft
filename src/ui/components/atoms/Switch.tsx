import React from "react";
import styles from "./Switch.module.css";

interface SwitchProps {
    on: boolean;
    // Accessible name; pair with a visible label (`aria-labelledby` or text).
    label: string;
    onChange: (on: boolean) => void;
}

// Pill on/off switch: sunken track (grey off, lime on) with a raised knob.
const Switch: React.FC<SwitchProps> = ({ on, label, onChange }) => (
    <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={label}
        className={styles.switch}
        onClick={() => onChange(!on)}
    />
);

export default Switch;
