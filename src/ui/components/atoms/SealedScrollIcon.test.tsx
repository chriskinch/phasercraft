import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { sealedFrameX } from "@helpers/sealedScrollIcons";
import SealedScrollIcon from "./SealedScrollIcon";

describe("SealedScrollIcon", () => {
    it("shows the school's frame of the sealed scroll atlas", () => {
        const { container } = render(<SealedScrollIcon school="fire" />);
        const tile = container.firstElementChild as HTMLElement;
        expect(tile).toHaveAttribute("data-school", "fire");
        const sprite = screen.getByTestId("sealed-scroll-sprite");
        expect(sprite.style.backgroundImage).toContain("graphics/atlas/sealed-scrolls.png");
        expect(parseFloat(sprite.style.backgroundPosition)).toBe(-sealedFrameX("fire"));
        expect(sprite.style.width).toBe("45px");
        expect(tile.style.width).toBe("56px");
    });

    it("has no border colour, red when selected", () => {
        const { container, rerender } = render(<SealedScrollIcon school="dark" />);
        const border = () =>
            (container.firstElementChild as HTMLElement).style.getPropertyValue("--loot-border");
        expect(border()).toBe("transparent");
        rerender(<SealedScrollIcon school="dark" selected />);
        expect(border()).toBe("red");
    });
});
