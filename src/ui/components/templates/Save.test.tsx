import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { renderWithProviders } from "@ui/test-utils/renderWithProviders";
import { SAVE_SLOTS, writeSave, type SaveData } from "@services/saveStorage";
import { DIALOG_ROOT_ID } from "@components/Dialog";
import Save from "@components/Save";

// Build a minimal persisted save (root state shape: `{ game: {...} }`) for a slot.
function makeSave(overrides: Partial<SaveData["game"]> = {}): SaveData {
    return {
        game: {
            character: "Warrior",
            coins: 250,
            level: { currentLevel: 7, xpRemaining: 0, toNextLevel: 100 },
            saveSlot: "slot_a",
            ...overrides,
        },
    } as unknown as SaveData;
}

beforeEach(() => {
    localStorage.clear();
});

afterEach(() => {
    localStorage.clear();
    // Dialog owns its portal root; drop it so each test starts from a bare
    // document. Never create it here — hand-building the mount point is what
    // masked the dialogs failing to render in the real app.
    document.getElementById(DIALOG_ROOT_ID)?.remove();
});

describe("Save template (save slots)", () => {
    it("renders one slot per SAVE_SLOTS entry in the shared picker", () => {
        const { container } = renderWithProviders(<Save />);
        expect(container.querySelectorAll("ol > li")).toHaveLength(SAVE_SLOTS.length);
    });

    it("shows save metadata and a Load action for a populated slot", () => {
        writeSave(
            SAVE_SLOTS[0],
            makeSave({
                character: "Mage",
                coins: 500,
                level: { currentLevel: 12, xpRemaining: 0, toNextLevel: 100 },
            })
        );

        renderWithProviders(<Save />);

        expect(screen.getByText("Level: 12")).toBeInTheDocument();
        expect(screen.getByText("Gold: 500")).toBeInTheDocument();
        // A populated slot offers Load; an empty slot offers Select instead.
        expect(screen.getAllByRole("button", { name: "Load" }).length).toBeGreaterThanOrEqual(1);
    });

    it("offers Select (not Load) for empty slots and dispatches slot selection", () => {
        const { store } = renderWithProviders(<Save />);

        const selectButtons = screen.getAllByRole("button", { name: "Select" });
        expect(selectButtons).toHaveLength(SAVE_SLOTS.length);

        fireEvent.click(selectButtons[0]);

        const state = store.getState().game;
        expect(state.saveSlot).toBe(SAVE_SLOTS[0]);
        // switchUi("select") swaps the visible menu.
        expect(state.menu).toBe("select");
    });

    it.each([false, true])("shows each saved character's portrait (load=%s)", (load) => {
        writeSave(
            SAVE_SLOTS[0],
            makeSave({ ascension: { class: "death knight", second: "Occultist" } })
        );
        writeSave(
            SAVE_SLOTS[1],
            makeSave({ character: "Mage", ascension: null, saveSlot: SAVE_SLOTS[1] })
        );
        writeSave(SAVE_SLOTS[2], makeSave({ character: "Ranger", saveSlot: SAVE_SLOTS[2] }));

        renderWithProviders(<Save load={load} />, {
            preloadedGame: {
                character: "Cleric",
                ascension: { class: "priest", second: "Cleric" },
            },
        });

        expect(
            screen.getAllByAltText("Load this save game.").map((img) => img.getAttribute("src"))
        ).toEqual(["UI/player/death-knight.gif", "UI/player/mage.gif", "UI/player/ranger.gif"]);
    });

    it("dispatches loadGame and selectCharacter when loading a populated slot", () => {
        writeSave(SAVE_SLOTS[0], makeSave({ character: "Ranger", coins: 99, xp: 3 }));

        const { store } = renderWithProviders(<Save />);

        fireEvent.click(screen.getByRole("button", { name: "Load" }));

        const state = store.getState().game;
        expect(state.coins).toBe(99);
        expect(state.xp).toBe(3);
        expect(state.character).toBe("Ranger");
    });

    it("keeps populated and empty slots in their original positions", () => {
        writeSave(
            SAVE_SLOTS[1],
            makeSave({ character: "Cleric", coins: 10, saveSlot: SAVE_SLOTS[1] })
        );

        renderWithProviders(<Save />);

        const slots = screen.getAllByRole("listitem");
        expect(slots).toHaveLength(SAVE_SLOTS.length);
        expect(within(slots[0]).getByRole("button", { name: "Select" })).toBeEnabled();
        expect(within(slots[1]).getByRole("heading", { name: "Slot 2" })).toBeInTheDocument();
        expect(within(slots[1]).getByText("Gold: 10")).toBeInTheDocument();
        expect(within(slots[1]).getByRole("button", { name: "Load" })).toBeEnabled();
        expect(within(slots[2]).getByRole("button", { name: "Select" })).toBeEnabled();
    });

    it("disables Delete on empty slots and confirms removal via the dialog", () => {
        writeSave(SAVE_SLOTS[0], makeSave({ character: "Mage", saveSlot: SAVE_SLOTS[0] }));

        renderWithProviders(<Save />);

        const deleteButtons = screen.getAllByRole("button", { name: "Delete" });
        // First slot is populated (enabled); the other two are empty (disabled).
        expect(deleteButtons[0]).toBeEnabled();
        expect(deleteButtons[1]).toBeDisabled();
        expect(deleteButtons[2]).toBeDisabled();

        fireEvent.click(deleteButtons[0]);

        // The confirmation dialog appears in the portal root Dialog owns.
        const dialogRoot = document.getElementById(DIALOG_ROOT_ID) as HTMLElement;
        expect(dialogRoot).not.toBeNull();
        const dialog = within(dialogRoot);
        expect(dialog.getByText(/Are you sure/i)).toBeInTheDocument();

        fireEvent.click(dialog.getByRole("button", { name: "Confirm" }));

        // The slot is cleared from storage after confirmation.
        expect(localStorage.getItem(SAVE_SLOTS[0])).toBeNull();
    });

    it("cancels deletion and leaves the save intact", () => {
        writeSave(SAVE_SLOTS[0], makeSave({ saveSlot: SAVE_SLOTS[0] }));

        renderWithProviders(<Save />);

        fireEvent.click(screen.getAllByRole("button", { name: "Delete" })[0]);
        const dialogRoot = document.getElementById(DIALOG_ROOT_ID) as HTMLElement;
        fireEvent.click(within(dialogRoot).getByRole("button", { name: "Cancel" }));

        expect(localStorage.getItem(SAVE_SLOTS[0])).not.toBeNull();
    });
});
