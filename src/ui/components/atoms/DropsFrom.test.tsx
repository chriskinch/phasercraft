import { describe, it, expect } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@ui/test-utils/renderWithProviders";
import DropsFrom from "@components/DropsFrom";

// Part tooltips' "drops from …" line (#636): only revealed sources.
describe("DropsFrom", () => {
    it("is absent until the drop has been picked up from a species", () => {
        renderWithProviders(<DropsFrom drop="bone" />, {
            preloadedGame: { bestiary: { skeleton: { kills: 2, seenDrops: [] } } },
        });
        expect(screen.queryByTestId("drops-from")).toBeNull();
    });

    it("is absent for a universal drop", () => {
        renderWithProviders(<DropsFrom drop="scrap" />, {
            preloadedGame: { bestiary: { skeleton: { kills: 2, seenDrops: ["scrap"] } } },
        });
        expect(screen.queryByTestId("drops-from")).toBeNull();
    });

    it("names each entry it has been picked up from", () => {
        renderWithProviders(<DropsFrom drop="bone" />, {
            preloadedGame: {
                bestiary: {
                    skeleton: { kills: 2, seenDrops: ["bone"] },
                    "miniboss:skeleton": { kills: 1, seenDrops: ["coin", "bone"] },
                },
            },
        });
        expect(screen.getByTestId("drops-from")).toHaveTextContent(
            "Drops from: Skeleton, Skeleton Miniboss"
        );
    });
});
