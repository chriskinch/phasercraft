import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import StatBar from "./StatBar";

describe("StatBar", () => {
    it.each([
        [12.49, 20.49, "12", "20"],
        [12.5, 20.5, "13", "21"],
        [99.9, 100, "100", "100"],
        [0, 100, "0", "100"],
        [100, 100, "100", "100"],
    ])("rounds XP text for %s / %s without changing fill", (value, max, current, maximum) => {
        const { container } = render(
            <StatBar type="experience" label="XP" value={value} max={max} />
        );
        expect(Array.from(container.querySelectorAll("span"), (span) => span.textContent)).toEqual([
            current,
            maximum,
        ]);
        expect(
            (container.firstElementChild as HTMLElement).style.getPropertyValue("--bar-pct")
        ).toBe(String(value / max));
    });

    it("preserves fractional text for non-XP bars", () => {
        const { container } = render(<StatBar type="health" label="HP" value={12.49} max={20.5} />);
        expect(Array.from(container.querySelectorAll("span"), (span) => span.textContent)).toEqual([
            "12.49",
            "20.5",
        ]);
    });

    it("keeps unlabeled XP bars text-free with the original fill", () => {
        const { container } = render(<StatBar type="experience" value={12.5} max={100} />);
        expect(container.textContent).toBe("");
        expect(
            (container.firstElementChild as HTMLElement).style.getPropertyValue("--bar-pct")
        ).toBe("0.125");
    });
});
