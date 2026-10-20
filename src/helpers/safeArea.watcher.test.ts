import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

type SafeArea = typeof import("./safeArea");

// Fake probe sizes; the first probe in the body is top/left, the second bottom/right.
let sizes = { top: 0, left: 0, bottom: 0, right: 0 };
let resizeCallback: (() => void) | null = null;
let observed: Element[] = [];

class FakeResizeObserver {
    constructor(cb: () => void) {
        resizeCallback = cb;
    }
    observe(el: Element) {
        observed.push(el);
    }
    disconnect() {}
    unobserve() {}
}

const mockRects = () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
        this: HTMLElement
    ) {
        const isTopLeft = document.body.children[0] === this;
        return (
            isTopLeft
                ? { width: sizes.left, height: sizes.top }
                : { width: sizes.right, height: sizes.bottom }
        ) as DOMRect;
    });
};

describe("safe-area watcher (live probes)", () => {
    let mod: SafeArea;

    beforeEach(async () => {
        vi.resetModules();
        sizes = { top: 0, left: 0, bottom: 0, right: 0 };
        resizeCallback = null;
        observed = [];
        document.body.innerHTML = "";
        document.documentElement.removeAttribute("style");
        vi.stubGlobal("ResizeObserver", FakeResizeObserver);
        vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
            cb(0);
            return 0;
        });
        mockRects();
        mod = await import("./safeArea");
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it("observes both probes and reads insets present at start", () => {
        sizes = { top: 30, left: 47, bottom: 21, right: 0 };
        expect(mod.getHudInsets()).toEqual({ top: 30, right: 47, bottom: 21, left: 47 });
        expect(observed).toHaveLength(2);
        expect(document.documentElement.style.getPropertyValue("--hud-inset-x")).toBe("47px");
        expect(document.documentElement.style.getPropertyValue("--hud-inset-top")).toBe("30px");
        expect(document.documentElement.style.getPropertyValue("--hud-inset-bottom")).toBe("21px");
    });

    it("notifies listeners when a resize reports larger insets, not after unsubscribe", () => {
        const listener = vi.fn();
        const unwatch = mod.watchHudInsets(listener);
        expect(listener).not.toHaveBeenCalled();

        sizes = { top: 10, left: 0, bottom: 0, right: 0 };
        resizeCallback?.();
        expect(listener).toHaveBeenCalledTimes(1);
        expect(mod.getHudInsets().top).toBe(10);

        // Unchanged insets do not re-notify.
        resizeCallback?.();
        expect(listener).toHaveBeenCalledTimes(1);

        unwatch();
        sizes = { top: 20, left: 0, bottom: 0, right: 0 };
        resizeCallback?.();
        expect(listener).toHaveBeenCalledTimes(1);
    });

    it("keeps the larger insets when probes transiently read 0", () => {
        sizes = { top: 10, left: 0, bottom: 0, right: 0 };
        mod.getHudInsets();
        sizes = { top: 0, left: 0, bottom: 0, right: 0 };
        resizeCallback?.();
        expect(mod.getHudInsets().top).toBe(10);
    });

    it("re-reads on pageshow and focus, and on visibilitychange only when visible", () => {
        const listener = vi.fn();
        mod.watchHudInsets(listener);

        sizes = { top: 5, left: 0, bottom: 0, right: 0 };
        window.dispatchEvent(new Event("pageshow"));
        expect(listener).toHaveBeenCalledTimes(1);

        sizes = { top: 6, left: 0, bottom: 0, right: 0 };
        const state = vi.spyOn(document, "visibilityState", "get");
        state.mockReturnValue("hidden");
        document.dispatchEvent(new Event("visibilitychange"));
        expect(listener).toHaveBeenCalledTimes(1);

        state.mockReturnValue("visible");
        document.dispatchEvent(new Event("visibilitychange"));
        expect(listener).toHaveBeenCalledTimes(2);

        sizes = { top: 7, left: 0, bottom: 0, right: 0 };
        window.dispatchEvent(new Event("focus"));
        expect(listener).toHaveBeenCalledTimes(3);
        expect(mod.getHudInsets().top).toBe(7);
    });
});
