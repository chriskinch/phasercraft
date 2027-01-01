import React, { useCallback } from "react";
import { useDispatch, useSelector } from "react-redux";
import Toast from "@components/Toast";
import { HINT_COPY } from "@/lib/firstHints";
import { hintDone } from "@store/runtimeReducer";
import type { RootState } from "@store";
import styles from "./HintToast.module.css";

// First-time hints (#1163): shows the oldest queued hint as a one-line toast,
// one at a time, over play and menus alike. Never takes clicks.
const HintToast: React.FC = () => {
    const dispatch = useDispatch();
    const hint = useSelector((state: RootState) => state.runtime?.hintQueue[0] ?? null);
    const id = hint?.id;
    const onDone = useCallback(() => {
        if (id !== undefined) dispatch(hintDone(id));
    }, [dispatch, id]);

    if (!hint) return null;
    return (
        <div className={styles.hintArea}>
            <Toast key={hint.id} message={HINT_COPY[hint.kind]} onDone={onDone} />
        </div>
    );
};

export default HintToast;
