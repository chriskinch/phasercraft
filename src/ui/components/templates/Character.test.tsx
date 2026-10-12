import { describe, it, expect } from "vitest";
import { screen, within } from "@testing-library/react";
import { renderWithProviders } from "@ui/test-utils/renderWithProviders";
import Character from "@components/Character";

const schools = () =>
    within(screen.getByRole("list", { name: "Schools" }))
        .getAllByRole("listitem")
        .map((li) => li.textContent);

describe("Character template schools", () => {
    it("lists a Warrior's schools as badges", () => {
        renderWithProviders(<Character />, { preloadedGame: { character: "Warrior" } });
        expect(schools()).toEqual(["Arcane", "Fire"]);
    });

    it("lists every Mage school as a school badge", () => {
        renderWithProviders(<Character />, { preloadedGame: { character: "Mage" } });
        expect(schools()).toEqual(["Fire", "Frost", "Arcane", "Earth"]);
        expect(screen.getByText("Frost")).toHaveAttribute("data-school", "frost");
    });

    it("shows no schools without a character", () => {
        renderWithProviders(<Character />, { preloadedGame: { character: null } });
        expect(screen.queryByRole("list", { name: "Schools" })).toBeNull();
    });
});
