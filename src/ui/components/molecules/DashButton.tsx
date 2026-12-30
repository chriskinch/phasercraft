import React, { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { requestDash } from "@store/runtimeReducer";
import type { RootState } from "@store";
import styles from "./DashButton.module.css";

// Keeps a press on the button from also reaching the game canvas (Phaser
// listens on window for presses outside the canvas: it would become a move).
const stop = (event: React.SyntheticEvent) => event.stopPropagation();

/** Seconds left on the dash cooldown, ticking while it runs. */
function useCooldownLeft(readyAt: number | null): number {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        if (readyAt === null || readyAt <= Date.now()) return;
        const id = window.setInterval(() => {
            setNow(Date.now());
            if (Date.now() >= readyAt) window.clearInterval(id);
        }, 100);
        return () => window.clearInterval(id);
    }, [readyAt]);
    return readyAt === null ? 0 : Math.max(0, (readyAt - now) / 1000);
}

/** Two pixel chevrons, 14×10 art pixels, drawn as runs of 3. */
const CHEVRON_RUNS = [0, 1, 2, 3, 4, 4, 3, 2, 1, 0];

const Chevrons: React.FC = () => (
    <svg viewBox="0 0 14 10" className={styles.chevrons} aria-hidden="true">
        {CHEVRON_RUNS.flatMap((x, y) => [
            <rect key={`a${y}`} x={x} y={y} width={3} height={1} />,
            <rect key={`b${y}`} x={x + 7} y={y} width={3} height={1} />,
        ])}
    </svg>
);

// The dash (#1168, look #1207): a pixel chip bottom-right, above the spell bar, near the thumb on
// touch. A tap dashes along the current move; on desktop Space dashes toward
// the pointer and this shows its cooldown. Hidden while a menu is open.
const DashButton: React.FC = () => {
    const dispatch = useDispatch();
    const showUi = useSelector((state: RootState) => state.game.showUi);
    const cooldown = useSelector((state: RootState) => state.runtime?.dashCooldown ?? null);
    const left = useCooldownLeft(cooldown?.readyAt ?? null);

    if (showUi) return null;

    const fraction = cooldown && cooldown.cooldownMs > 0 ? (left * 1000) / cooldown.cooldownMs : 0;

    return (
        <div className={styles.anchor} data-testid="dash">
            <button
                type="button"
                aria-label="Dash"
                className={styles.button}
                data-ready={left === 0}
                style={{ "--cooldown": Math.min(1, fraction) } as React.CSSProperties}
                onPointerDown={stop}
                onPointerUp={stop}
                onMouseDown={stop}
                onMouseUp={stop}
                onTouchStart={stop}
                onTouchEnd={stop}
                onClick={(event) => {
                    event.stopPropagation();
                    dispatch(requestDash());
                }}
            >
                <span className={styles.face}>
                    <Chevrons />
                </span>
                {left > 0 && (
                    <>
                        <span className={styles.shade} />
                        <span className={styles.seconds}>{Math.ceil(left)}</span>
                    </>
                )}
            </button>
        </div>
    );
};

export default DashButton;
