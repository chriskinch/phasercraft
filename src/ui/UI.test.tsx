// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "@ui/test-utils/renderWithProviders";
import UI from "./UI";

beforeEach(() => {
    localStorage.clear();
    // Some screens portal dialogs into #app; provide the mount point.
    const app = document.createElement("div");
    app.id = "app";
    document.body.appendChild(app);
});

afterEach(() => {
    localStorage.clear();
    document.getElementById("app")?.remove();
});

describe("UI overlay close/back navigation", () => {
    it("closing Settings returns to the previous screen instead of closing the overlay", () => {
        const { store } = renderWithProviders(<UI />, {
            preloadedGame: { showUi: true, menu: "settings", previousMenu: "menu" },
        });

        fireEvent.click(screen.getByRole("button", { name: "X" }));

        const state = store.getState().game;
        expect(state.menu).toBe("menu");
        expect(state.showUi).toBe(true);
    });

    it("closing Settings falls back to the main menu when no previous screen was recorded", () => {
        const { store } = renderWithProviders(<UI />, {
            preloadedGame: { showUi: true, menu: "settings", previousMenu: undefined },
        });

        fireEvent.click(screen.getByRole("button", { name: "X" }));

        const state = store.getState().game;
        expect(state.menu).toBe("menu");
        expect(state.showUi).toBe(true);
    });

    it("closing the Start (save) page returns to the main menu", () => {
        const { store } = renderWithProviders(<UI />, {
            preloadedGame: { showUi: true, menu: "save", previousMenu: "menu" },
        });

        fireEvent.click(screen.getByRole("button", { name: "X" }));

        const state = store.getState().game;
        expect(state.menu).toBe("menu");
        expect(state.showUi).toBe(true);
    });

    it("closing a non-back screen still closes the whole overlay", () => {
        const { store } = renderWithProviders(<UI />, {
            preloadedGame: { showUi: true, menu: "system", previousMenu: "menu" },
        });

        fireEvent.click(screen.getByRole("button", { name: "X" }));

        expect(store.getState().game.showUi).toBe(false);
    });
});

describe("UI overlay unknown menu", () => {
    it("falls back to Equipment for an unrecognised menu key", () => {
        renderWithProviders(<UI />, {
            preloadedGame: { showUi: true, menu: "no-such-menu" },
        });
        expect(screen.getByTestId("menu-container").id).toBe("equipment");
    });
});

describe("UI overlay scrolling screens", () => {
    it("Settings scrolls inside a container that may shrink to the screen", () => {
        renderWithProviders(<UI />, {
            preloadedGame: { showUi: true, menu: "settings", previousMenu: "menu" },
        });

        const container = screen.getByTestId("menu-container");
        const scroll = screen.getByTestId("menu-scroll");
        expect(container).toContainElement(scroll);
        expect(scroll).toContainElement(screen.getByText("God mode"));
        expect(container.style.minHeight).toBe("0px");
    });

    it("the altar picker fits the screen so its action button stays visible", () => {
        renderWithProviders(<UI />, {
            preloadedGame: {
                showUi: true,
                menu: "altar",
                character: "Warrior",
                level: { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 },
            },
        });

        const container = screen.getByTestId("menu-container");
        const scroll = screen.getByTestId("menu-scroll");
        expect(scroll).toContainElement(screen.getByRole("button", { name: "Begin Trial" }));
        expect(container.style.minHeight).toBe("0px");
    });

    it("screens not flagged `scroll` are unwrapped but still capped at the screen", () => {
        renderWithProviders(<UI />, {
            preloadedGame: { showUi: true, menu: "save", previousMenu: "menu" },
        });

        expect(screen.queryByTestId("menu-scroll")).toBeNull();
        expect(screen.getByTestId("menu-container").style.minHeight).toBe("0px");
    });
});

describe("UI overlay navigation tabs", () => {
    it("lists Abilities after Equipment and opens the Abilities screen", () => {
        const { store } = renderWithProviders(<UI />, {
            preloadedGame: { showUi: true, menu: "character", stats: {} as never },
        });

        const tabs = screen
            .getAllByRole("button")
            .map((b) => b.textContent)
            .filter((t) => ["Character", "Equipment", "Abilities"].includes(t ?? ""));
        expect(tabs).toEqual(["Character", "Equipment", "Abilities"]);

        fireEvent.click(screen.getByRole("button", { name: "Abilities" }));

        expect(store.getState().game.menu).toBe("abilities");
        expect(screen.getByTestId("menu-container")).toHaveAttribute("id", "abilities");
        expect(screen.getByRole("heading", { name: "Passive" })).toBeInTheDocument();
    });
});

describe("UI overlay header coin balance", () => {
    it.each(["merchant", "blacksmith", "armory", "arcanum", "altar", "equipment"])(
        "shows the coin balance on %s",
        (menu) => {
            renderWithProviders(<UI />, {
                preloadedGame: { showUi: true, menu, coins: 42 },
            });

            expect(screen.getByTestId("header-coins")).toHaveTextContent("42");
        }
    );

    it("omits the coin balance on non-trading screens", () => {
        renderWithProviders(<UI />, {
            preloadedGame: { showUi: true, menu: "settings", previousMenu: "menu" },
        });

        expect(screen.queryByTestId("header-coins")).toBeNull();
    });
});
