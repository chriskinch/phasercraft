// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { renderWithProviders } from "@ui/test-utils/renderWithProviders";
import Stock from "./Stock";
import type { LootItem } from "@/types/game";

const item = (i: number): LootItem => ({
    __typename: "Item",
    id: `item-${i}`,
    uuid: `item-${i}`,
    category: "sword",
    color: "#ffffff",
    icon: "sword_1",
    set: "weapon",
    stats: [],
    cost: 30,
    name: `Sword ${i}`,
});

describe("Stock", () => {
    it("shows one page of a large stock and pages through the rest", () => {
        const items = Array.from({ length: 40 }, (_, i) => item(i));
        renderWithProviders(<Stock items={items} />);

        const grid = screen.getByTestId("armory-stock");
        expect(grid.children.length).toBeLessThan(items.length);

        const controls = screen.getByTestId("pagination-controls");
        const before = controls.textContent;
        fireEvent.click(within(controls).getByText("›"));
        expect(controls.textContent).not.toEqual(before);
    });

    it("shows no page controls when everything fits", () => {
        renderWithProviders(<Stock items={[item(0), item(1)]} />);
        expect(screen.getByTestId("armory-stock").children).toHaveLength(2);
        expect(screen.queryByTestId("pagination-controls")).toBeNull();
    });
});
