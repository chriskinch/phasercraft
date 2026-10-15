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
    const reloadListener = useRef<(() => void) | null>(null);

    useEffect(
        () => () => {
            if (reloadListener.current) {
                navigator.serviceWorker?.removeEventListener(
                    "controllerchange",
                    reloadListener.current
                );
            }
        },
        []
    );

    const reload = async () => {
        if (reloadListener.current) return;
        if (!navigator.serviceWorker) {
            await updateServiceWorker();
            return;
        }
        const onControllerChange = () => {
            reloadListener.current = null;
            location.reload();
        };
        reloadListener.current = onControllerChange;
        navigator.serviceWorker?.addEventListener("controllerchange", onControllerChange, {
            once: true,
        });
        try {
            const registration = await navigator.serviceWorker.getRegistration(
                import.meta.env.BASE_URL
            );
            if (!registration?.waiting) {
                // Another tab may have activated it before the player clicked Reload.
                navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
                reloadListener.current = null;
                location.reload();
                return;
            }
            await updateServiceWorker();
        } catch {
            navigator.serviceWorker?.removeEventListener("controllerchange", onControllerChange);
            reloadListener.current = null;
            setStatus("error");
        }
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
