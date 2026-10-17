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

    it("names each species it has been picked up from", () => {
        renderWithProviders(<DropsFrom drop="bone" />, {
            preloadedGame: {
                bestiary: {
                    skeleton: { kills: 2, seenDrops: ["bone"] },
                    "baby-ghoul": { kills: 1, seenDrops: ["coin", "bone"] },
                    "miniboss:satyr": { kills: 1, seenDrops: ["bone"] },
                },
            },
        });
        expect(screen.getByTestId("drops-from")).toHaveTextContent(
            "Drops from: Baby Ghoul, Skeleton, Satyr Miniboss"
        );
    });
});
