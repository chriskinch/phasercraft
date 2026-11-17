// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import {
    MAX_CAPTURED_ERRORS,
    clearCapturedErrors,
    getCapturedErrors,
    installErrorCapture,
    resetCapturedErrorsForTest,
    subscribeErrors,
} from "./errorCapture";

let uninstall: () => void;
beforeEach(() => {
    resetCapturedErrorsForTest();
    uninstall = installErrorCapture();
});
afterEach(() => uninstall());

const fire = (message: string) =>
    window.dispatchEvent(new ErrorEvent("error", { message, error: new Error(message) }));

describe("errorCapture", () => {
    it("captures window errors with message and stack", () => {
        fire("boom");
        const [first] = getCapturedErrors();
        expect(first!.message).toBe("Error: boom");
        expect(first!.stack).toContain("boom");
    });

    it("captures unhandled rejections", () => {
        const event = new Event("unhandledrejection") as PromiseRejectionEvent;
        Object.assign(event, { reason: new Error("nope") });
        window.dispatchEvent(event);
        expect(getCapturedErrors()[0]!.message).toBe("Unhandled rejection: Error: nope");
    });

    it("keeps only the latest errors, newest first", () => {
        for (let i = 0; i < MAX_CAPTURED_ERRORS + 2; i++) fire(`e${i}`);
        const errors = getCapturedErrors();
        expect(errors).toHaveLength(MAX_CAPTURED_ERRORS);
        expect(errors[0]!.message).toBe(`Error: e${MAX_CAPTURED_ERRORS + 1}`);
    });

    it("notifies subscribers and clears", () => {
        const listener = vi.fn();
        const off = subscribeErrors(listener);
        fire("x");
        expect(listener).toHaveBeenCalledTimes(1);
        clearCapturedErrors();
        expect(getCapturedErrors()).toHaveLength(0);
        off();
        fire("y");
        expect(listener).toHaveBeenCalledTimes(2);
    });

    it("removes its window listeners on uninstall", () => {
        uninstall();
        // Swallow the now-unobserved event so the test runner does not flag it.
        const swallow = (e: Event) => e.preventDefault();
        window.addEventListener("error", swallow);
        fire("late");
        window.removeEventListener("error", swallow);
        expect(getCapturedErrors()).toHaveLength(0);
    });
});
