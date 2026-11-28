import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Settings from "@components/Settings";
import UpdateBanner from "@components/UpdateBanner";
import { renderWithProviders } from "@ui/test-utils/renderWithProviders";
import { useAppUpdates } from "@ui/AppUpdates";

const reload = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock("virtual:pwa-register/react", async () => {
    const { useState } = await import("react");
    return {
        useRegisterSW: function useRegisterSW() {
            return {
                needRefresh: useState(false),
                offlineReady: useState(false),
                updateServiceWorker: reload,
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
        expect(reload).not.toHaveBeenCalled();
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

    it("shows a waiting update, restores it after dismissal, and reloads only on request", async () => {
        registration.waiting = {} as ServiceWorker;
        renderUpdates();
        fireEvent.click(checkButton());
        await screen.findByTestId("update-banner");
        expect(reload).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Dismiss update banner" }));
        expect(screen.queryByTestId("update-banner")).toBeNull();
        expect(screen.getByTestId("update-status")).toHaveTextContent("idle");
        fireEvent.click(checkButton());
        await screen.findByTestId("update-banner");
        fireEvent.click(screen.getByRole("button", { name: "Reload" }));
        await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    });

    it("reloads when another tab has already activated the update", async () => {
        registration.waiting = {} as ServiceWorker;
        const reloadPage = vi.fn();
        vi.stubGlobal("location", { reload: reloadPage });
        renderUpdates();
        fireEvent.click(checkButton());
        await screen.findByTestId("update-banner");
        registration.waiting = null;
        fireEvent.click(screen.getByRole("button", { name: "Reload" }));
        await waitFor(() => expect(reloadPage).toHaveBeenCalledTimes(1));
        expect(reload).not.toHaveBeenCalled();
    });

    it("allows retry and removes the listener if activation fails", async () => {
        registration.waiting = {} as ServiceWorker;
        reload.mockRejectedValueOnce(new Error("Activation failed"));
        const removeListener = vi.spyOn(navigator.serviceWorker, "removeEventListener");
        renderUpdates();
        fireEvent.click(checkButton());
        await screen.findByTestId("update-banner");
        fireEvent.click(screen.getByRole("button", { name: "Reload" }));
        await waitFor(() => expect(screen.getByTestId("update-status")).toHaveTextContent("error"));
        expect(removeListener).toHaveBeenCalledWith("controllerchange", expect.any(Function));
        fireEvent.click(screen.getByRole("button", { name: "Reload" }));
        await waitFor(() => expect(reload).toHaveBeenCalledTimes(2));
    });

    it("removes a pending reload listener when the UI unmounts", async () => {
        registration.waiting = {} as ServiceWorker;
        const addListener = vi.spyOn(navigator.serviceWorker, "addEventListener");
        const removeListener = vi.spyOn(navigator.serviceWorker, "removeEventListener");
        const { unmount } = renderUpdates();
        fireEvent.click(checkButton());
        await screen.findByTestId("update-banner");
        fireEvent.click(screen.getByRole("button", { name: "Reload" }));
        expect(addListener).toHaveBeenCalledWith("controllerchange", expect.any(Function), {
            once: true,
        });
        unmount();
        expect(removeListener).toHaveBeenCalledWith("controllerchange", expect.any(Function));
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
        expect(reload).not.toHaveBeenCalled();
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
