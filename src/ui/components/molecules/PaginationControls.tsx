import React, { createContext, useContext } from "react";
import { createPortal } from "react-dom";
import Button from "@components/Button";
import styles from "./PaginationControls.module.css";

interface PaginationControlsProps {
    // 0-based current page (as returned by usePagination).
    page: number;
    pageCount: number;
    hasPrev: boolean;
    hasNext: boolean;
    onPrev: () => void;
    onNext: () => void;
}

// A screen can hand its grids a spot to render their pager in (e.g. the top of
// the actions column), so the grid gets the full height of its list area.
// Without a provider the pager renders inline under the grid.
export const PagerSlotContext = createContext<HTMLElement | null>(null);

// Prev / Next + a "Page X of Y" indicator. Renders nothing for a single page so
// callers can hand it any pagination result without guarding themselves.
const PaginationControls: React.FC<PaginationControlsProps> = ({
    page,
    pageCount,
    hasPrev,
    hasNext,
    onPrev,
    onNext,
}) => {
    const slot = useContext(PagerSlotContext);
    if (pageCount <= 1) return null;

    const controls = (
        <div
            className={`${styles.controls} ${slot ? styles.slotted : ""}`}
            data-testid="pagination-controls"
        >
            <Button text="‹" size={1} disabled={!hasPrev} onClick={onPrev} />
            <span className={styles.indicator} aria-live="polite">
                Page {page + 1} of {pageCount}
            </span>
            <Button text="›" size={1} disabled={!hasNext} onClick={onNext} />
        </div>
    );
    return slot ? createPortal(controls, slot) : controls;
};

export default PaginationControls;
