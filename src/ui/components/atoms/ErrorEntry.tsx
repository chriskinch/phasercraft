import React from "react";
import type { CapturedError } from "@services/errorCapture";
import styles from "./ErrorEntry.module.css";

export const STACK_LINES = 8;

const pad = (n: number) => String(n).padStart(2, "0");
const formatTime = (ms: number) => {
    const d = new Date(ms);
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

// One captured error: time, message, and the first few stack lines.
const ErrorEntry: React.FC<{ error: CapturedError }> = ({ error }) => {
    // The first stack line repeats the message in V8; skip lines that do.
    const lines = error.stack
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line && !error.message.includes(line))
        .slice(0, STACK_LINES);

    return (
        <li className={styles.entry} data-testid="error-entry">
            <time className={styles.time}>{formatTime(error.time)}</time>
            <div className={styles.message}>{error.message}</div>
            {lines.length > 0 && <pre className={styles.stack}>{lines.join("\n")}</pre>}
        </li>
    );
};

export default ErrorEntry;
