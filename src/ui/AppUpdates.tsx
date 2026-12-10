import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";

type CheckStatus =
    | "idle"
    | "checking"
    | "current"
    | "downloading"
    | "ready"
    | "offline"
    | "unavailable"
    | "error";

interface AppUpdates {
    needRefresh: boolean;
    dismiss: () => void;
    reload: () => Promise<void>;
    check: () => Promise<void>;
    status: CheckStatus;
}

const AppUpdatesContext = createContext<AppUpdates | null>(null);

// How long Reload waits for the new worker to take control before reloading anyway.
export const RELOAD_TIMEOUT_MS = 10_000;

// One registration owns both the automatic banner and the manual Settings check.
export const AppUpdatesProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const {
        needRefresh: [needRefresh, setNeedRefresh],
        updateServiceWorker,
    } = useRegisterSW({
        // Workbox can classify a manual check as external and omit its reload
        // callback. This provider reloads on controllerchange after player consent.
        onNeedReload: () => {},
    });
    const [status, setStatus] = useState<CheckStatus>("idle");
    const [installingWorker, setInstallingWorker] = useState<ServiceWorker | null>(null);
    const checking = useRef(false);
    // Detaches a pending Reload's listeners and timer; null when none is pending.
    const pendingReload = useRef<(() => void) | null>(null);

    useEffect(() => () => pendingReload.current?.(), []);

    const reload = async () => {
        if (pendingReload.current) return;
        const sw = navigator.serviceWorker;
        if (!sw) {
            await updateServiceWorker();
            return;
        }
        // Claim the click before the first await so a double tap is ignored; an
        // unmount during the lookup cancels it.
        let cancelled = false;
        const cancelLookup = () => {
            cancelled = true;
            pendingReload.current = null;
        };
        pendingReload.current = cancelLookup;
        let registration: ServiceWorkerRegistration | undefined;
        try {
            registration = await sw.getRegistration(import.meta.env.BASE_URL);
        } catch {
            if (cancelled) return;
            pendingReload.current = null;
            setStatus("error");
            return;
        }
        if (cancelled) return;
        const waiting = registration?.waiting;
        if (!waiting) {
            // Another tab may have activated it before the player clicked Reload.
            pendingReload.current = null;
            location.reload();
            return;
        }
        // Every path ends in a reload, so the button can never go dead: the new
        // worker takes control (controllerchange / activated), a newer build
        // supersedes it (redundant: the reloaded page prompts for that one), or
        // activation stalls behind the old worker's in-flight requests (timeout).
        const finish = () => {
            pendingReload.current?.();
            location.reload();
        };
        const onStateChange = () => {
            if (waiting.state === "activated" || waiting.state === "redundant") finish();
        };
        const timer = window.setTimeout(finish, RELOAD_TIMEOUT_MS);
        sw.addEventListener("controllerchange", finish);
        waiting.addEventListener("statechange", onStateChange);
        pendingReload.current = () => {
            pendingReload.current = null;
            window.clearTimeout(timer);
            sw.removeEventListener("controllerchange", finish);
            waiting.removeEventListener("statechange", onStateChange);
        };
        // Message the waiting worker directly: Workbox's messageSkipWaiting()
        // silently does nothing until its own register() call has resolved.
        waiting.postMessage({ type: "SKIP_WAITING" });
        onStateChange();
    };

    useEffect(() => {
        if (!installingWorker) return;
        const onStateChange = () => {
            if (installingWorker.state === "redundant") {
                setStatus("error");
                setInstallingWorker(null);
            } else if (
                installingWorker.state === "installed" ||
                installingWorker.state === "activated"
            ) {
                // The first install makes offline play ready, not an update prompt.
                if (!navigator.serviceWorker.controller || installingWorker.state === "activated") {
                    setStatus("current");
                } else {
                    // Workbox can stop observing updatefound after an external update.
                    setNeedRefresh(true);
                }
                setInstallingWorker(null);
            }
        };
        installingWorker.addEventListener("statechange", onStateChange);
        onStateChange();
        return () => installingWorker.removeEventListener("statechange", onStateChange);
    }, [installingWorker, setNeedRefresh]);

    const check = async () => {
        if (checking.current) return;
        if (!("serviceWorker" in navigator)) {
            setStatus("unavailable");
            return;
        }
        if (!navigator.onLine) {
            setStatus("offline");
            return;
        }
        checking.current = true;
        setStatus("checking");
        try {
            const registration = await navigator.serviceWorker.getRegistration(
                import.meta.env.BASE_URL
            );
            if (!registration) {
                setStatus("unavailable");
                return;
            }
            await registration.update();
            if (registration.waiting) {
                // An explicit check also brings back a previously dismissed update.
                setNeedRefresh(true);
                setStatus("ready");
            } else {
                // update() can resolve before the new worker finishes installing.
                setInstallingWorker(registration.installing);
                setStatus(registration.installing ? "downloading" : "current");
            }
        } catch {
            setStatus("error");
        } finally {
            checking.current = false;
        }
    };

    return (
        <AppUpdatesContext.Provider
            value={{
                needRefresh,
                dismiss: () => {
                    setNeedRefresh(false);
                    setStatus("idle");
                },
                reload,
                check,
                status:
                    needRefresh && ["idle", "current", "downloading"].includes(status)
                        ? "ready"
                        : status,
            }}
        >
            {children}
        </AppUpdatesContext.Provider>
    );
};

export const useAppUpdates = (): AppUpdates => {
    const updates = useContext(AppUpdatesContext);
    if (!updates) throw new Error("useAppUpdates requires AppUpdatesProvider");
    return updates;
};
