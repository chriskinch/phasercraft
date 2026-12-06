import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import Switch from "./Switch";

describe("Switch", () => {
    it("is a named switch reflecting its state and reports the flipped value", () => {
        const onChange = vi.fn();
        const { rerender } = render(<Switch on={false} label="Show all" onChange={onChange} />);
        const toggle = screen.getByRole("switch", { name: "Show all" });
        expect(toggle).toHaveAttribute("aria-checked", "false");
        fireEvent.click(toggle);
        expect(onChange).toHaveBeenCalledWith(true);

        rerender(<Switch on label="Show all" onChange={onChange} />);
        expect(toggle).toHaveAttribute("aria-checked", "true");
        fireEvent.click(toggle);
        expect(onChange).toHaveBeenLastCalledWith(false);
    });
});
