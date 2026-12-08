import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import FilterPanel from "@components/FilterPanel";

const options = [
    { key: "a", label: "Alpha" },
    { key: "b", label: "Beta" },
];

describe("FilterPanel", () => {
    it("shows every option, opening on the applied selection", () => {
        render(
            <FilterPanel options={options} selected={["b"]} onApply={vi.fn()} onCancel={vi.fn()} />
        );
        expect(screen.getByRole("button", { name: "Alpha" })).toHaveAttribute(
            "aria-pressed",
            "false"
        );
        expect(screen.getByRole("button", { name: "Beta" })).toHaveAttribute(
            "aria-pressed",
            "true"
        );
    });

    it("applies the pending selection only on Apply", () => {
        const onApply = vi.fn();
        render(
            <FilterPanel options={options} selected={["b"]} onApply={onApply} onCancel={vi.fn()} />
        );

        fireEvent.click(screen.getByRole("button", { name: "Alpha" }));
        fireEvent.click(screen.getByRole("button", { name: "Beta" }));
        expect(onApply).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Apply" }));
        expect(onApply).toHaveBeenCalledWith(["a"]);
    });

    it("clears the pending selection, and cancels without applying", () => {
        const onApply = vi.fn();
        const onCancel = vi.fn();
        render(
            <FilterPanel
                options={options}
                selected={["a", "b"]}
                onApply={onApply}
                onCancel={onCancel}
            />
        );

        fireEvent.click(screen.getByRole("button", { name: "Clear" }));
        expect(screen.getByRole("button", { name: "Alpha" })).toHaveAttribute(
            "aria-pressed",
            "false"
        );
        fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
        expect(onCancel).toHaveBeenCalled();
        expect(onApply).not.toHaveBeenCalled();
    });
});
