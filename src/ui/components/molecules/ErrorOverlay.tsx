import React, { useEffect, useState, useSyncExternalStore } from "react";
import { clearCapturedErrors, getCapturedErrors, subscribeErrors } from "@services/errorCapture";
import { readSettings, subscribeSettings } from "@services/settingsStorage";
import ErrorEntry from "@components/ErrorEntry";
import styles from "./ErrorOverlay.module.css";

// Debug overlay (Settings > "Show errors on screen"): lists the latest captured
// uncaught errors so a crash on a phone can be screenshotted. Click-through
// except for the Clear button, so gameplay is never blocked. Mounted in UI
// outside the menu layer, so it also shows on the game-over screen.
const ErrorOverlay: React.FC = () => {
    const [enabled, setEnabled] = useState(() => readSettings().showErrors);
    const errors = useSyncExternalStore(subscribeErrors, getCapturedErrors);

    useEffect(() => {
        const sync = () => setEnabled(readSettings().showErrors);
        sync();
        return subscribeSettings(sync);
    }, []);

    if (!enabled || errors.length === 0) return null;

    return (
        <div className={styles.overlay} role="alert" aria-label="Captured errors">
            <button type="button" className={styles.clear} onClick={clearCapturedErrors}>
                Clear
            </button>
            <ul className={styles.list}>
                {errors.map((error) => (
                    <ErrorEntry key={error.id} error={error} />
                ))}
            </ul>
        </div>
    );
};

export default ErrorOverlay;
