import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import atlas from "../../../../public/graphics/atlas/passive-scrolls.json";
import PassiveScrollIcon from "./PassiveScrollIcon";

describe("PassiveScrollIcon", () => {
    it("shows the tier's frame of the committed passive scroll atlas", () => {
        const { container } = render(<PassiveScrollIcon tier="epic" />);
        const tile = container.firstElementChild as HTMLElement;
        const { x, y } = atlas.frames.passive_epic.frame;

        expect(tile).toHaveAttribute("data-frame", "passive_epic");
        const sprite = screen.getByTestId("passive-scroll-sprite");
        expect(sprite.style.backgroundImage).toContain("graphics/atlas/passive-scrolls.png");
        expect(sprite.style.backgroundPosition.split(" ").map(parseFloat)).toEqual(
            [-x, -y].map((n) => n + 0)
        );
        expect(sprite.style.width).toBe("45px");
        expect(tile.style.width).toBe("56px");
    });

    it("has no border colour, red when selected", () => {
        const { container, rerender } = render(<PassiveScrollIcon tier="common" />);
        const border = () =>
            (container.firstElementChild as HTMLElement).style.getPropertyValue("--loot-border");
        expect(border()).toBe("transparent");
        rerender(<PassiveScrollIcon tier="common" selected />);
        expect(border()).toBe("red");
    });
});
