import React from "react";
import { shallowEqual, useDispatch, useSelector } from "react-redux";
import { minimiseGoal, openGoal } from "@store/runtimeReducer";
import type { RootState } from "@store";
import { topGoal } from "@/lib/goalLine";
import styles from "./GoalLine.module.css";

// Keeps a press on the line from also reaching the game canvas (Phaser
// listens on window for presses outside the canvas: it would become a move).
const stop = (event: React.SyntheticEvent) => event.stopPropagation();

// The player's top goal, under the level (#1160, docs/specs/goal-line.md). A
// tap minimises it to a "!" tab; a tap on the tab opens it again. The tab
// turns solid gold once a different goal has come up.
const GoalLine: React.FC = () => {
    const dispatch = useDispatch();
    const goal = useSelector((state: RootState) => topGoal(state.game), shallowEqual);
    const minimisedAt = useSelector((state: RootState) => state.runtime?.minimisedGoal ?? null);

    if (!goal) return null;

    const open = minimisedAt === null;
    const isNew = !open && minimisedAt !== goal.id;

    return (
        <button
            type="button"
            data-testid="goal-line"
            className={styles.line}
            aria-expanded={open}
            aria-label={open ? undefined : isNew ? "Show new goal" : "Show goal"}
            data-new={isNew}
            onPointerDown={stop}
            onPointerUp={stop}
            onMouseDown={stop}
            onMouseUp={stop}
            onTouchStart={stop}
            onTouchEnd={stop}
            onClick={(event) => {
                event.stopPropagation();
                // After a tap, don't keep focus: Space (dash) would press it again.
                if (event.detail > 0) event.currentTarget.blur();
                dispatch(open ? minimiseGoal(goal.id) : openGoal());
            }}
        >
            {open ? goal.text : "!"}
        </button>
    );
};

export default GoalLine;
