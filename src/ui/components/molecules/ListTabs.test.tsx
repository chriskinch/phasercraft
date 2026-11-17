import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import ListTabs from "./ListTabs";

const tabs = [
    { id: "gear", label: "Gear" },
    { id: "parts", label: "Parts" },
] as const;

describe("ListTabs", () => {
    it("marks the active tab selected and reports clicks", () => {
        const onSelect = vi.fn();
        render(<ListTabs tabs={[...tabs]} active="gear" onSelect={onSelect} label="Lists" />);
        expect(screen.getByRole("tablist", { name: "Lists" })).toBeInTheDocument();
        expect(screen.getByRole("tab", { name: "Gear" })).toHaveAttribute("aria-selected", "true");
        expect(screen.getByRole("tab", { name: "Parts" })).toHaveAttribute(
            "aria-selected",
            "false"
        );
        fireEvent.click(screen.getByRole("tab", { name: "Parts" }));
        expect(onSelect).toHaveBeenCalledWith("parts");
    });
});
