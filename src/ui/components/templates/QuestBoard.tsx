import React, { useEffect, useState } from "react";
import { useSelector, useStore } from "react-redux";
import { milestone, milestoneProgress, milestoneState, shownMilestones } from "@/lib/questBoard";
import { visitQuestBoard } from "@store/quests";
import type { RootState } from "@store";
import styles from "./QuestBoard.module.css";

// The town quest board (#1165, docs/specs/quest-board.md). Opening it is the
// visit that pays every shown milestone already done; the list then shows the
// next three, each with its reward and, for counted ones, progress.
const QuestBoard: React.FC = () => {
    const store = useStore<RootState>();
    const quests = useSelector((state: RootState) => state.game.quests);
    const [paid, setPaid] = useState<number[]>([]);

    useEffect(() => {
        const now = visitQuestBoard(store);
        // The visit is a store side effect (it pays and saves); the note only
        // echoes what it paid, so it has to follow it.
        // eslint-disable-next-line react-hooks/set-state-in-effect -- see above
        if (now.length) setPaid((before) => [...before, ...now]);
    }, [store]);

    const shown = shownMilestones(quests);

    return (
        <div className={styles.board}>
            {paid.length > 0 && (
                <p className={styles.paid} role="status">
                    Rewards collected: {paid.map((n) => milestone(n)?.rewardText).join(", ")}
                </p>
            )}
            {shown.length === 0 ? (
                <p className={styles.complete}>All milestones complete. Bounties are coming.</p>
            ) : (
                <ol className={styles.list} aria-label="Milestones">
                    {shown.map((n) => {
                        const m = milestone(n)!;
                        const progress = milestoneProgress(quests, n);
                        const done = milestoneState(quests, n) === "done";
                        return (
                            <li key={n} className={styles.row}>
                                <span className={styles.number}>{n}</span>
                                <span className={styles.name}>{m.name}</span>
                                {progress && <span className={styles.progress}>{progress}</span>}
                                {done && <span className={styles.progress}>Done</span>}
                                <span className={styles.reward}>{m.rewardText}</span>
                            </li>
                        );
                    })}
                </ol>
            )}
        </div>
    );
};

export default QuestBoard;
