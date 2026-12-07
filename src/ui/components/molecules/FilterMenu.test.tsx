import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import FilterMenu from "@components/FilterMenu";

const options = [
    { key: "a", label: "Alpha" },
    { key: "b", label: "Beta" },
];

describe("FilterMenu", () => {
    it("opens a panel of toggles reflecting the selection", () => {
        const onToggle = vi.fn();
        render(
            <FilterMenu options={options} selected={["b"]} onToggle={onToggle} onClear={vi.fn()} />
        );

        expect(screen.queryByRole("group", { name: "Filters" })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Filter (1)" }));

        expect(screen.getByRole("button", { name: "Alpha" })).toHaveAttribute(
            "aria-pressed",
            "false"
        );
        expect(screen.getByRole("button", { name: "Beta" })).toHaveAttribute(
            "aria-pressed",
            "true"
        );
        fireEvent.click(screen.getByRole("button", { name: "Alpha" }));
        expect(onToggle).toHaveBeenCalledWith("a");
    });

    it("clears, and closes on Escape or a tap outside", () => {
        const onClear = vi.fn();
        render(
            <FilterMenu options={options} selected={["a"]} onToggle={vi.fn()} onClear={onClear} />
        );

        fireEvent.click(screen.getByRole("button", { name: "Filter (1)" }));
        fireEvent.click(screen.getByRole("button", { name: "Clear" }));
        expect(onClear).toHaveBeenCalled();

        fireEvent.keyDown(document, { key: "Escape" });
        expect(screen.queryByRole("group", { name: "Filters" })).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: "Filter (1)" }));
        fireEvent.pointerDown(document.body);
        expect(screen.queryByRole("group", { name: "Filters" })).toBeNull();
    });

    it("hides Clear with nothing selected and says when there are no options", () => {
        render(
            <FilterMenu
                options={[]}
                selected={[]}
                onToggle={vi.fn()}
                onClear={vi.fn()}
                emptyText="None yet"
            />
        );
        fireEvent.click(screen.getByRole("button", { name: "Filter" }));
        expect(screen.getByText("None yet")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Clear" })).toBeNull();
    });
});
