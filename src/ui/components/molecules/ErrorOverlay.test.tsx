import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import ErrorOverlay from "./ErrorOverlay";
import {
    installErrorCapture,
    recordError,
    resetCapturedErrorsForTest,
} from "@services/errorCapture";
import { DEFAULT_SETTINGS, writeSettings } from "@services/settingsStorage";

let uninstall: () => void;
beforeEach(() => {
    localStorage.clear();
    resetCapturedErrorsForTest();
    uninstall = installErrorCapture();
});
afterEach(() => {
    uninstall();
    localStorage.clear();
});

const enable = (showErrors: boolean) => writeSettings({ ...DEFAULT_SETTINGS, showErrors });

describe("ErrorOverlay", () => {
    it("is hidden when disabled, even with captured errors", () => {
        recordError(new Error("boom"));
        render(<ErrorOverlay />);
        expect(screen.queryByRole("alert")).toBeNull();
    });

    it("shows errors captured before it was enabled, once enabled", () => {
        recordError(new Error("early"));
        render(<ErrorOverlay />);
        act(() => {
            enable(true);
        });
        expect(screen.getByRole("alert")).toHaveTextContent("Error: early");
    });

    it("shows a live window error, with at most 8 stack lines", () => {
        enable(true);
        render(<ErrorOverlay />);
        const error = new Error("live");
        error.stack = ["Error: live", ...Array.from({ length: 12 }, (_, i) => `at fn${i}`)].join(
            "\n"
        );
        act(() => {
            window.dispatchEvent(new ErrorEvent("error", { message: "live", error }));
        });
        expect(screen.getByText("Error: live")).toBeInTheDocument();
        expect(screen.getByText(/at fn7/)).toBeInTheDocument();
        expect(screen.queryByText(/at fn8/)).toBeNull();
    });

    it("shows the newest error in full and a count of earlier ones", () => {
        enable(true);
        recordError(new Error("older"));
        recordError(new Error("newer"));
        render(<ErrorOverlay />);
        expect(screen.getByText("Error: newer")).toBeInTheDocument();
        expect(screen.queryByText("Error: older")).toBeNull();
        expect(screen.getByText(/\+1 earlier/)).toBeInTheDocument();
    });

    it("hides when the setting is turned off again", () => {
        enable(true);
        recordError(new Error("boom"));
        render(<ErrorOverlay />);
        expect(screen.getByRole("alert")).toBeInTheDocument();
        act(() => {
            enable(false);
        });
        expect(screen.queryByRole("alert")).toBeNull();
    });

    it("Clear dismisses the errors", () => {
        enable(true);
        recordError(new Error("boom"));
        render(<ErrorOverlay />);
        fireEvent.click(screen.getByRole("button", { name: "Clear" }));
        expect(screen.queryByRole("alert")).toBeNull();
    });
});
