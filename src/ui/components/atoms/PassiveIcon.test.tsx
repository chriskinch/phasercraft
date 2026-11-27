import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import crafting from "../../../../public/graphics/atlas/crafting.json";
import { PASSIVE_TYPES } from "@/types/game";
import PassiveIcon, {
    CRAFTING_SIZE,
    SCHOOL_ICON_FRAMES,
    STAT_ICON_FRAMES,
    type CraftFrame,
} from "./PassiveIcon";

const atlasFrame = (name: string) => crafting.frames.find((f) => f.filename === name)?.frame;

describe("PassiveIcon art table", () => {
    it.each([...Object.entries(STAT_ICON_FRAMES), ...Object.entries(SCHOOL_ICON_FRAMES)] as [
        string,
        CraftFrame,
    ][])("%s matches its crafting.json frame", (_, art) => {
        const frame = atlasFrame(art.frame);
        expect(frame).toBeDefined();
        expect({ x: frame!.x, y: frame!.y }).toEqual({ x: art.x, y: art.y });
    });

    it("knows the crafting atlas size", () => {
        expect(crafting.meta.size).toEqual(CRAFTING_SIZE);
    });
});

describe("PassiveIcon", () => {
    it("stat passive: its first stat's crafting icon at 2× in a common frame", () => {
        const { container } = render(<PassiveIcon passive="Brawn" />);
        const frame = container.querySelector<HTMLElement>('[data-passive="Brawn"]')!;
        expect(frame).toHaveAttribute("data-tier", "common");
        expect(frame.style.getPropertyValue("--tier-color")).toBe("#bbbbbb");
        const art = frame.querySelector<HTMLElement>("[data-frame]")!;
        expect(art).toHaveAttribute("data-frame", STAT_ICON_FRAMES.attack_power.frame);
        expect(art.style.backgroundSize).toBe("512px 2208px");
        const [x, y] = art.style.backgroundPosition.split(" ").map(parseFloat);
        expect([x, y]).toEqual([
            -STAT_ICON_FRAMES.attack_power.x * 2,
            -STAT_ICON_FRAMES.attack_power.y * 2,
        ]);
        expect(screen.queryByTestId("passive-gem")).toBeNull();
    });

    it("epic: its school's icon in a purple frame", () => {
        const { container } = render(<PassiveIcon passive="Kindling" />);
        const frame = container.querySelector<HTMLElement>('[data-passive="Kindling"]')!;
        expect(frame.style.getPropertyValue("--tier-color")).toBe("#9900ff");
        expect(frame.querySelector("[data-frame]")).toHaveAttribute(
            "data-frame",
            SCHOOL_ICON_FRAMES.fire.frame
        );
    });

    it("legendary: the named ability's HUD icon, an orange frame and a corner gem", () => {
        const { container } = render(<PassiveIcon passive="Explosive" />);
        const frame = container.querySelector<HTMLElement>('[data-passive="Explosive"]')!;
        expect(frame.style.getPropertyValue("--tier-color")).toBe("#ff9900");
        expect(frame.querySelector('[data-icon="icon_0017_fire-ball"]')).not.toBeNull();
        expect(screen.getByTestId("passive-gem")).toBeInTheDocument();
    });

    it("renders art for every passive", () => {
        for (const id of PASSIVE_TYPES) {
            const { container, unmount } = render(<PassiveIcon passive={id} />);
            expect(container.querySelector("[data-frame], [data-icon]"), id).not.toBeNull();
            unmount();
        }
    });
});
