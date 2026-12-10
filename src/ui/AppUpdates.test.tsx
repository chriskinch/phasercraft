import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Settings from "@components/Settings";
import UpdateBanner from "@components/UpdateBanner";
import { renderWithProviders } from "@ui/test-utils/renderWithProviders";
import { RELOAD_TIMEOUT_MS, useAppUpdates } from "@ui/AppUpdates";

const updateServiceWorker = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock("virtual:pwa-register/react", async () => {
    const { useState } = await import("react");
    return {
        useRegisterSW: function useRegisterSW() {
            return {
                needRefresh: useState(false),
                offlineReady: useState(false),
                updateServiceWorker,
            };
        },
    };
});

const update = vi.fn();
const registration = {
    update,
    waiting: null as ServiceWorker | null,
    installing: null as ServiceWorker | null,
};
const getRegistration = vi.fn();

beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    registration.waiting = null;
    registration.installing = null;
    update.mockResolvedValue(registration);
    getRegistration.mockResolvedValue(registration);
    vi.stubGlobal("navigator", {
        onLine: true,
        userAgent: navigator.userAgent,
        serviceWorker: Object.assign(new EventTarget(), { getRegistration }),
    });
});

afterEach(() => vi.unstubAllGlobals());

const UpdateStatus = () => {
    const { status } = useAppUpdates();
    return <span data-testid="update-status">{status}</span>;
};

const renderUpdates = () =>
    renderWithProviders(
        <>
            <Settings />
            <UpdateBanner />
            <UpdateStatus />
        </>
    );
const checkButton = () => screen.getByRole("button", { name: "Check for updates" });

describe("manual update checks", () => {
    it("checks only on click and reports an unchanged version without reloading", async () => {
        renderUpdates();
        expect(update).not.toHaveBeenCalled();
        fireEvent.click(checkButton());
        await waitFor(() =>
            expect(screen.getByTestId("update-status")).toHaveTextContent("current")
        );
        expect(getRegistration).toHaveBeenCalledWith(import.meta.env.BASE_URL);
        expect(update).toHaveBeenCalledTimes(1);
        expect(updateServiceWorker).not.toHaveBeenCalled();
    });

    it("prevents duplicate checks while a request is pending", async () => {
        let finish!: (value: typeof registration) => void;
        update.mockImplementationOnce(
            () =>
                new Promise((resolve) => {
                    finish = resolve;
                })
        );
        renderUpdates();
        fireEvent.click(checkButton());
        await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
        expect(checkButton()).toBeDisabled();
        fireEvent.click(checkButton());
        await act(async () => finish(registration));
        expect(checkButton()).toBeEnabled();
        expect(update).toHaveBeenCalledTimes(1);
    });

    const waitingWorker = () =>
        Object.assign(new EventTarget(), { state: "installed", postMessage: vi.fn() });

    const openBanner = async (worker: ReturnType<typeof waitingWorker>) => {
        registration.waiting = worker as unknown as ServiceWorker;
        const reloadPage = vi.fn();
        vi.stubGlobal("location", { reload: reloadPage });
        const view = renderUpdates();
        fireEvent.click(checkButton());
        await screen.findByTestId("update-banner");
        return { reloadPage, view };
    };
    const clickReload = () => fireEvent.click(screen.getByRole("button", { name: "Reload" }));

    it("shows a waiting update, restores it after dismissal, and activates only on request", async () => {
        const worker = waitingWorker();
        const { reloadPage } = await openBanner(worker);
        expect(worker.postMessage).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Dismiss update banner" }));
        expect(screen.queryByTestId("update-banner")).toBeNull();
        expect(screen.getByTestId("update-status")).toHaveTextContent("idle");
        fireEvent.click(checkButton());
        await screen.findByTestId("update-banner");
        clickReload();
        await waitFor(() =>
            expect(worker.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" })
        );
        expect(reloadPage).not.toHaveBeenCalled();
        navigator.serviceWorker.dispatchEvent(new Event("controllerchange"));
        expect(reloadPage).toHaveBeenCalledTimes(1);
    });

    it("ignores repeat taps while activation is pending", async () => {
        const worker = waitingWorker();
        await openBanner(worker);
        clickReload();
        clickReload();
        await waitFor(() => expect(worker.postMessage).toHaveBeenCalledTimes(1));
        clickReload();
        await act(async () => {});
        expect(worker.postMessage).toHaveBeenCalledTimes(1);
    });

    it.each(["activated", "redundant"])(
        "reloads when the waiting worker becomes %s without a controllerchange",
        async (state) => {
            const worker = waitingWorker();
            const { reloadPage } = await openBanner(worker);
            clickReload();
            await waitFor(() => expect(worker.postMessage).toHaveBeenCalled());
            worker.state = state;
            worker.dispatchEvent(new Event("statechange"));
            expect(reloadPage).toHaveBeenCalledTimes(1);
            // Listeners are released, so a late controllerchange cannot reload twice.
            navigator.serviceWorker.dispatchEvent(new Event("controllerchange"));
            expect(reloadPage).toHaveBeenCalledTimes(1);
        }
    );

    it("reloads anyway if activation stalls", async () => {
        const worker = waitingWorker();
        const { reloadPage } = await openBanner(worker);
        vi.useFakeTimers();
        try {
            clickReload();
            // Flush the registration lookup without advancing the fake clock.
            await act(async () => {});
            expect(worker.postMessage).toHaveBeenCalled();
            vi.advanceTimersByTime(RELOAD_TIMEOUT_MS - 1);
            expect(reloadPage).not.toHaveBeenCalled();
            vi.advanceTimersByTime(1);
            expect(reloadPage).toHaveBeenCalledTimes(1);
        } finally {
            vi.useRealTimers();
        }
    });

    it("reloads when another tab has already activated the update", async () => {
        const worker = waitingWorker();
        const { reloadPage } = await openBanner(worker);
        registration.waiting = null;
        clickReload();
        await waitFor(() => expect(reloadPage).toHaveBeenCalledTimes(1));
        expect(worker.postMessage).not.toHaveBeenCalled();
    });

    it("reports a failed lookup and allows retry", async () => {
        const worker = waitingWorker();
        await openBanner(worker);
        getRegistration.mockRejectedValueOnce(new Error("Lookup failed"));
        clickReload();
        await waitFor(() => expect(screen.getByTestId("update-status")).toHaveTextContent("error"));
        clickReload();
        await waitFor(() => expect(worker.postMessage).toHaveBeenCalledTimes(1));
    });

    it("cancels a reload whose registration lookup outlives the UI", async () => {
        const worker = waitingWorker();
        const addListener = vi.spyOn(navigator.serviceWorker, "addEventListener");
        const { reloadPage, view } = await openBanner(worker);
        let resolveLookup!: (value: typeof registration) => void;
        getRegistration.mockImplementationOnce(
            () =>
                new Promise((resolve) => {
                    resolveLookup = resolve;
                })
        );
        clickReload();
        view.unmount();
        await act(async () => resolveLookup(registration));
        expect(worker.postMessage).not.toHaveBeenCalled();
        expect(addListener).not.toHaveBeenCalledWith("controllerchange", expect.any(Function));
        expect(reloadPage).not.toHaveBeenCalled();
    });

    it("removes a pending reload's listeners when the UI unmounts", async () => {
        const worker = waitingWorker();
        const removeListener = vi.spyOn(navigator.serviceWorker, "removeEventListener");
        const removeWorkerListener = vi.spyOn(worker, "removeEventListener");
        const { reloadPage, view } = await openBanner(worker);
        clickReload();
        await waitFor(() => expect(worker.postMessage).toHaveBeenCalled());
        view.unmount();
        expect(removeListener).toHaveBeenCalledWith("controllerchange", expect.any(Function));
        expect(removeWorkerListener).toHaveBeenCalledWith("statechange", expect.any(Function));
        navigator.serviceWorker.dispatchEvent(new Event("controllerchange"));
        expect(reloadPage).not.toHaveBeenCalled();
    });

    it("does not report up to date while the worker is still installing", async () => {
        registration.installing = Object.assign(new EventTarget(), {
            state: "installing",
        }) as ServiceWorker;
        renderUpdates();
        fireEvent.click(checkButton());
        await waitFor(() =>
            expect(screen.getByTestId("update-status")).toHaveTextContent("downloading")
        );
        expect(updateServiceWorker).not.toHaveBeenCalled();
    });

    it("reports an installation failure and removes the worker listener", async () => {
        const worker = Object.assign(new EventTarget(), { state: "installing" });
        const removeListener = vi.spyOn(worker, "removeEventListener");
        registration.installing = worker as ServiceWorker;
        renderUpdates();
        fireEvent.click(checkButton());
        await waitFor(() =>
            expect(screen.getByTestId("update-status")).toHaveTextContent("downloading")
        );
        act(() => {
            worker.state = "redundant";
            worker.dispatchEvent(new Event("statechange"));
        });
        await waitFor(() => expect(screen.getByTestId("update-status")).toHaveTextContent("error"));
        expect(checkButton()).toBeEnabled();
        expect(removeListener).toHaveBeenCalledWith("statechange", expect.any(Function));
    });

    it("settles a first installation without showing an update banner", async () => {
        const worker = Object.assign(new EventTarget(), { state: "installing" });
        registration.installing = worker as ServiceWorker;
        renderUpdates();
        fireEvent.click(checkButton());
        await waitFor(() =>
            expect(screen.getByTestId("update-status")).toHaveTextContent("downloading")
        );
        act(() => {
            worker.state = "installed";
            worker.dispatchEvent(new Event("statechange"));
        });
        // The worker effect may not have attached its listener yet; it reads the
        // state on mount, so wait for it rather than assert synchronously.
        await waitFor(() =>
            expect(screen.getByTestId("update-status")).toHaveTextContent("current")
        );
        expect(screen.queryByTestId("update-banner")).toBeNull();
    });

    it("reports a failed check and allows retry", async () => {
        update.mockRejectedValueOnce(new Error("Network failure"));
        renderUpdates();
        fireEvent.click(checkButton());
        await waitFor(() => expect(screen.getByTestId("update-status")).toHaveTextContent("error"));
        expect(checkButton()).toBeEnabled();
        fireEvent.click(checkButton());
        await waitFor(() =>
            expect(screen.getByTestId("update-status")).toHaveTextContent("current")
        );
    });

    it("explains offline checks without making a request", async () => {
        vi.stubGlobal("navigator", { onLine: false, serviceWorker: { getRegistration } });
        renderUpdates();
        fireEvent.click(checkButton());
        expect(screen.getByTestId("update-status")).toHaveTextContent("offline");
        expect(getRegistration).not.toHaveBeenCalled();
    });

    it.each(["unsupported", "unregistered"])("handles %s service workers", async (mode) => {
        if (mode === "unsupported") vi.stubGlobal("navigator", { onLine: true });
        else getRegistration.mockResolvedValueOnce(undefined);
        renderUpdates();
        fireEvent.click(checkButton());
        await waitFor(() =>
            expect(screen.getByTestId("update-status")).toHaveTextContent("unavailable")
        );
        expect(update).not.toHaveBeenCalled();
    });
});
