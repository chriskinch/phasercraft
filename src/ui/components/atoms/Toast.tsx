import React, { useEffect } from "react";
import styles from "./Toast.module.css";

export const TOAST_MS = 2500;

interface ToastProps {
    message: string;
    // Called once the toast has been up for TOAST_MS; the parent clears it.
    onDone: () => void;
    // Edge of the positioned parent to pin to; "bottom" keeps it off controls
    // along the top (e.g. the Arcanum recipe card's ×).
    placement?: "top" | "bottom";
}

// Short-lived status card (same white card language as the tooltips), pinned to
// the top (or bottom) of a positioned parent. Never takes clicks. A new message restarts the
// timer, so the parent should key it by message instance.
const Toast: React.FC<ToastProps> = ({ message, onDone, placement = "top" }) => {
    useEffect(() => {
        const timer = setTimeout(onDone, TOAST_MS);
        return () => clearTimeout(timer);
    }, [onDone]);

    return (
        <div
            className={`${styles.toast} ${placement === "bottom" ? styles.bottom : ""}`}
            role="status"
        >
            {message}
        </div>
    );
};

export default Toast;
