import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { renderWithProviders } from "@ui/test-utils/renderWithProviders";
import { readSettings, writeSettings, DEFAULT_SETTINGS } from "@services/settingsStorage";
import Settings from "@components/Settings";
import { DEFAULT_AREA_TUNING } from "@config/area";
import enemyTypes from "@config/enemies";
import { xpToReachLevel } from "@/lib/playerLevel";
import { gameReducer, selectCharacter, setCoins, toggleUi } from "@store/gameReducer";
import { runtimeReducer } from "@store/runtimeReducer";
import { configureStore, type Store } from "@reduxjs/toolkit";
import type { RootState } from "@store";
import { PASSIVE_TYPES } from "@/types/game";

// Template tests for the Settings screen (#379). Verify it reflects the
// persisted settings on mount and that changing a control persists the new
// value: God mode revealing the debug settings, the debug toggles, starter
// items, start location, and the always-visible spawn tuning.

beforeEach(() => {
    localStorage.clear();
});

afterEach(() => {
    localStorage.clear();
});

// The toggle button in the row labelled `label`.
const toggleFor = (label: string) => {
    const row = screen.getByText(label).parentElement as HTMLElement;
    return within(row).getByRole("button");
};
const debugGroup = () => screen.queryByRole("group", { name: "Debug settings" });

describe("Settings template", () => {
    it("toggles Show errors on screen with God mode off, persists it, and keeps it when God mode flips", () => {
        renderWithProviders(<Settings />);
        expect(toggleFor("Show errors on screen")).toHaveTextContent("Off");
        fireEvent.click(toggleFor("Show errors on screen"));
        expect(readSettings().showErrors).toBe(true);
        fireEvent.click(toggleFor("God mode"));
        fireEvent.click(toggleFor("God mode"));
        expect(readSettings().showErrors).toBe(true);
    });

    describe("God mode", () => {
        it("hides the debug settings by default", () => {
            renderWithProviders(<Settings />);

            expect(toggleFor("God mode")).toHaveTextContent("Off");
            expect(debugGroup()).toBeNull();
            expect(screen.queryByText("Debug mode")).toBeNull();
            expect(screen.queryByText("Starter items")).toBeNull();
            expect(screen.queryByText("Start location")).toBeNull();
        });

        it("reveals the debug settings when toggled on, persists it, and hides them again", () => {
            renderWithProviders(<Settings />);

            fireEvent.click(toggleFor("God mode"));
            expect(readSettings().godMode).toBe(true);
            expect(debugGroup()).toBeInTheDocument();

            fireEvent.click(toggleFor("God mode"));
            expect(readSettings().godMode).toBe(false);
            expect(debugGroup()).toBeNull();
        });

        it("resets every setting behind it when switched off, leaving the volume", () => {
            writeSettings({
                ...DEFAULT_SETTINGS,
                godMode: true,
                debug: true,
                spawnDebugOverlay: true,
                minibossDebugReadout: true,
                coordinatesReadout: true,
                starterItems: true,
                startLocation: "combat",
                liveCapOverride: 2,
                sfxVolume: 40,
            });
            renderWithProviders(<Settings />);

            fireEvent.click(toggleFor("God mode"));

            expect(readSettings()).toEqual({ ...DEFAULT_SETTINGS, sfxVolume: 40 });

            // Revealed again, every setting reads Off.
            fireEvent.click(toggleFor("God mode"));
            expect(toggleFor("Debug mode")).toHaveTextContent("Off");
            expect(toggleFor("Starter items")).toHaveTextContent("Off");
            expect(screen.getByRole("button", { name: "Default" })).toBeInTheDocument();
        });
    });

    describe("debug settings (under God mode)", () => {
        beforeEach(() => {
            writeSettings({ ...DEFAULT_SETTINGS, godMode: true });
        });

        it("toggles and persists Debug mode", () => {
            renderWithProviders(<Settings />);
            expect(toggleFor("Debug mode")).toHaveTextContent("Off");

            fireEvent.click(toggleFor("Debug mode"));
            expect(readSettings().debug).toBe(true);
            expect(toggleFor("Debug mode")).toHaveTextContent("On");

            fireEvent.click(toggleFor("Debug mode"));
            expect(readSettings().debug).toBe(false);
        });

        it("shows the spawn debug overlay only while Debug mode is on, and persists it", () => {
            renderWithProviders(<Settings />);
            expect(screen.queryByText("Spawn overlay")).toBeNull();

            fireEvent.click(toggleFor("Debug mode"));
            fireEvent.click(toggleFor("Spawn overlay"));

            expect(readSettings().spawnDebugOverlay).toBe(true);
            expect(toggleFor("Spawn overlay")).toHaveTextContent("On");
        });

        it("shows the miniboss chance readout only while Debug mode is on, and persists it", () => {
            renderWithProviders(<Settings />);
            expect(screen.queryByText("Miniboss chance")).toBeNull();

            fireEvent.click(toggleFor("Debug mode"));
            fireEvent.click(toggleFor("Miniboss chance"));

            expect(readSettings().minibossDebugReadout).toBe(true);
            expect(toggleFor("Miniboss chance")).toHaveTextContent("On");
        });

        it("shows the coordinates readout without Debug mode, and persists it", () => {
            renderWithProviders(<Settings />);
            expect(toggleFor("Debug mode")).toHaveTextContent("Off");

            fireEvent.click(toggleFor("Coordinates"));

            expect(readSettings().coordinatesReadout).toBe(true);
            expect(toggleFor("Coordinates")).toHaveTextContent("On");
        });

        it("toggles and persists Starter items", () => {
            renderWithProviders(<Settings />);
            expect(toggleFor("Starter items")).toHaveTextContent("Off");

            fireEvent.click(toggleFor("Starter items"));

            expect(readSettings().starterItems).toBe(true);
            expect(toggleFor("Starter items")).toHaveTextContent("On");
        });

        it("All passives learns every passive now; off keeps them", () => {
            const { store } = renderWithProviders(<Settings />);
            store.dispatch(selectCharacter("Mage"));
            expect(toggleFor("All passives")).toHaveTextContent("Off");

            fireEvent.click(toggleFor("All passives"));

            expect(readSettings().allPassives).toBe(true);
            expect([...store.getState().game.learnedPassives].sort()).toEqual(
                [...PASSIVE_TYPES].sort()
            );

            fireEvent.click(toggleFor("All passives"));

            expect(readSettings().allPassives).toBe(false);
            expect(store.getState().game.learnedPassives).toHaveLength(PASSIVE_TYPES.length);
        });

        it("defaults the start-location control to Default and toggles to Combat", () => {
            renderWithProviders(<Settings />);

            expect(screen.getByRole("button", { name: "Default" })).toBeInTheDocument();

            fireEvent.click(screen.getByRole("button", { name: "Default" }));

            expect(readSettings().startLocation).toBe("combat");
            expect(screen.getByRole("button", { name: "Combat" })).toBeInTheDocument();
        });

        it("cycles a persisted combat start location on to cave, then back to default", () => {
            writeSettings({ ...DEFAULT_SETTINGS, godMode: true, startLocation: "combat" });

            renderWithProviders(<Settings />);

            fireEvent.click(screen.getByRole("button", { name: "Combat" }));
            expect(readSettings().startLocation).toBe("cave");

            fireEvent.click(screen.getByRole("button", { name: "Cave" }));
            expect(readSettings().startLocation).toBe("default");
            expect(screen.getByRole("button", { name: "Default" })).toBeInTheDocument();
        });
    });

    describe("spawn tuning (under God mode, independent of Debug mode)", () => {
        it("is hidden while God mode is off", () => {
            renderWithProviders(<Settings />);

            expect(screen.queryByRole("group", { name: "Enemy spawning" })).toBeNull();
            expect(screen.queryByLabelText("Live cap")).toBeNull();
        });

        it("is shown with God mode on and Debug mode off", () => {
            writeSettings({ ...DEFAULT_SETTINGS, godMode: true });
            renderWithProviders(<Settings />);

            expect(screen.getByRole("group", { name: "Enemy spawning" })).toBeInTheDocument();
            expect(screen.getByLabelText("Live cap")).toBeInTheDocument();
        });

        // jsdom's default window is 1024x768: half its 1280px diagonal plus the
        // 64px margin is what the auto spawn radius works out to.
        const AUTO_RADIUS = 704;

        it("shows each override's codified default, not 0", () => {
            writeSettings({ ...DEFAULT_SETTINGS, godMode: true });

            renderWithProviders(<Settings />);

            expect(screen.getByLabelText("Spawn radius (px)")).toHaveValue(AUTO_RADIUS);
            expect(screen.getByLabelText("Live cap")).toHaveValue(DEFAULT_AREA_TUNING.liveCap);
            expect(screen.getByLabelText("Despawn delay (s)")).toHaveValue(
                DEFAULT_AREA_TUNING.despawnDelayMs / 1000
            );
            expect(screen.getByLabelText("Miniboss % per cell")).toHaveValue(
                DEFAULT_AREA_TUNING.minibossChancePerCell * 100
            );
        });

        it("styles every number input the same (one grid column width)", () => {
            writeSettings({ ...DEFAULT_SETTINGS, godMode: true });

            renderWithProviders(<Settings />);

            const classes = screen.getAllByRole("spinbutton").map((input) => input.className);
            // Four spawn-tuning inputs plus the test haul's coins and items (#1164).
            expect(classes).toHaveLength(6);
            expect(new Set(classes).size).toBe(1);
        });

        it("shows a stored override instead of the default", () => {
            writeSettings({ ...DEFAULT_SETTINGS, godMode: true, liveCapOverride: 2 });

            renderWithProviders(<Settings />);

            expect(screen.getByLabelText("Live cap")).toHaveValue(2);
        });

        it("persists each numeric override", () => {
            writeSettings({ ...DEFAULT_SETTINGS, godMode: true });
            renderWithProviders(<Settings />);

            fireEvent.change(screen.getByLabelText("Spawn radius (px)"), {
                target: { value: "200" },
            });
            fireEvent.change(screen.getByLabelText("Live cap"), { target: { value: "2" } });
            fireEvent.change(screen.getByLabelText("Despawn delay (s)"), {
                target: { value: "5" },
            });
            fireEvent.change(screen.getByLabelText("Miniboss % per cell"), {
                target: { value: "10" },
            });

            expect(readSettings()).toMatchObject({
                spawnRadiusOverride: 200,
                liveCapOverride: 2,
                despawnDelaySeconds: 5,
                minibossChancePerCellOverride: 10,
            });
            expect(screen.getByLabelText("Live cap")).toHaveValue(2);
        });

        it("stores entering the default value itself as following the default", () => {
            writeSettings({ ...DEFAULT_SETTINGS, godMode: true, liveCapOverride: 2 });
            renderWithProviders(<Settings />);

            fireEvent.change(screen.getByLabelText("Live cap"), {
                target: { value: String(DEFAULT_AREA_TUNING.liveCap) },
            });

            expect(readSettings().liveCapOverride).toBe(0);
        });

        it("lets a field be cleared while typing, and shows the default again on blur", () => {
            writeSettings({ ...DEFAULT_SETTINGS, godMode: true, liveCapOverride: 4 });
            renderWithProviders(<Settings />);
            const input = screen.getByLabelText("Live cap");

            // Cleared mid-edit: the field stays empty rather than snapping back.
            fireEvent.change(input, { target: { value: "" } });
            expect(input).toHaveValue(null);
            expect(readSettings().liveCapOverride).toBe(0);

            fireEvent.blur(input);
            expect(input).toHaveValue(DEFAULT_AREA_TUNING.liveCap);
        });

        it("stores a negative entry as following the default", () => {
            writeSettings({ ...DEFAULT_SETTINGS, godMode: true });
            renderWithProviders(<Settings />);

            fireEvent.change(screen.getByLabelText("Despawn delay (s)"), {
                target: { value: "-5" },
            });

            expect(readSettings().despawnDelaySeconds).toBe(0);
        });

        describe("Reset", () => {
            const resetFor = (label: string) =>
                within(screen.getByRole("group", { name: `${label} setting` })).getByRole(
                    "button",
                    { name: "Reset" }
                );

            it("is disabled while the field already follows its default", () => {
                writeSettings({ ...DEFAULT_SETTINGS, godMode: true });
                renderWithProviders(<Settings />);

                for (const label of ["Spawn radius (px)", "Live cap", "Despawn delay (s)"]) {
                    expect(resetFor(label)).toBeDisabled();
                }
            });

            it("returns an overridden field to its codified default", () => {
                writeSettings({ ...DEFAULT_SETTINGS, godMode: true, despawnDelaySeconds: 5 });
                renderWithProviders(<Settings />);

                fireEvent.click(resetFor("Despawn delay (s)"));

                expect(readSettings().despawnDelaySeconds).toBe(0);
                expect(screen.getByLabelText("Despawn delay (s)")).toHaveValue(
                    DEFAULT_AREA_TUNING.despawnDelayMs / 1000
                );
                expect(resetFor("Despawn delay (s)")).toBeDisabled();
            });

            it("returns the radius to automatic, showing the value auto works out to", () => {
                writeSettings({ ...DEFAULT_SETTINGS, godMode: true, spawnRadiusOverride: 200 });
                renderWithProviders(<Settings />);

                fireEvent.click(resetFor("Spawn radius (px)"));

                expect(readSettings().spawnRadiusOverride).toBe(0);
                expect(screen.getByLabelText("Spawn radius (px)")).toHaveValue(AUTO_RADIUS);
            });

            it("only resets its own field", () => {
                writeSettings({
                    ...DEFAULT_SETTINGS,
                    godMode: true,
                    liveCapOverride: 2,
                    despawnDelaySeconds: 5,
                });
                renderWithProviders(<Settings />);

                fireEvent.click(resetFor("Live cap"));

                expect(readSettings().liveCapOverride).toBe(0);
                expect(readSettings().despawnDelaySeconds).toBe(5);
            });
        });
    });

    describe("spawn-species picker (#623)", () => {
        const godMode = () => writeSettings({ ...DEFAULT_SETTINGS, godMode: true });
        const picker = () => screen.getByRole("group", { name: "Spawn creature setting" });
        const select = () => screen.getByLabelText("Spawn creature") as HTMLSelectElement;
        const spawnButton = () => within(picker()).getByRole("button", { name: "Spawn" });

        it("is hidden without God mode", () => {
            renderWithProviders(<Settings />);
            expect(screen.queryByLabelText("Spawn creature")).toBeNull();
        });

        it("lists every species in config/enemies/", () => {
            godMode();
            renderWithProviders(<Settings />);

            const options = Array.from(select().options).map((o) => o.value);
            expect(options).toEqual(Object.keys(enemyTypes));
        });

        it("requests the chosen species, as a regular by default", () => {
            godMode();
            const { store } = renderWithProviders(<Settings />, {
                preloadedGame: { currentArea: "forest" },
            });

            fireEvent.change(select(), { target: { value: "satyr" } });
            fireEvent.click(spawnButton());

            expect(store.getState().game.debugSpawnRequest).toEqual({
                id: "satyr",
                miniboss: false,
            });
        });

        it("requests a miniboss when that toggle is on", () => {
            godMode();
            const { store } = renderWithProviders(<Settings />, {
                preloadedGame: { currentArea: "desert" },
            });

            fireEvent.change(select(), { target: { value: "imp" } });
            fireEvent.click(toggleFor("As miniboss"));
            expect(toggleFor("As miniboss")).toHaveTextContent("On");
            fireEvent.click(spawnButton());

            expect(store.getState().game.debugSpawnRequest).toEqual({
                id: "imp",
                miniboss: true,
            });
        });

        it("cannot spawn in town", () => {
            godMode();
            const { store } = renderWithProviders(<Settings />, {
                preloadedGame: { currentArea: "town" },
            });

            expect(spawnButton()).toBeDisabled();
            expect(screen.getByText("Enter an area to spawn.")).toBeInTheDocument();
            fireEvent.click(spawnButton());
            expect(store.getState().game.debugSpawnRequest).toBeNull();
        });
    });

    describe("playtest sandbox (#1151)", () => {
        const playtestStore = () =>
            configureStore({
                reducer: { game: gameReducer, runtime: runtimeReducer },
                preloadedState: {
                    game: {
                        ...gameReducer(undefined, { type: "@@INIT" }),
                        character: "Warrior" as const,
                        saveSlot: "slot_a",
                        coins: 50,
                    },
                },
            }) as unknown as Store<RootState>;
        const progression = () => screen.queryByRole("group", { name: "Progression" });

        it("is hidden without God mode", () => {
            renderWithProviders(<Settings />, { store: playtestStore() });
            expect(progression()).toBeNull();
        });

        it("starts on a copy and ends by restoring the real character", () => {
            writeSettings({ ...DEFAULT_SETTINGS, godMode: true });
            const store = playtestStore();
            renderWithProviders(<Settings />, { store });
            fireEvent.click(screen.getByRole("button", { name: "Start playtest" }));
            expect(store.getState().game.saveSlot).toBe("playtest");
            store.dispatch(setCoins(9000));

            fireEvent.click(screen.getByRole("button", { name: "End playtest" }));
            expect(store.getState().game.saveSlot).toBe("slot_a");
            expect(store.getState().game.coins).toBe(50);
        });

        it("applies a preset in a new playtest (#1152)", () => {
            writeSettings({ ...DEFAULT_SETTINGS, godMode: true });
            const store = playtestStore();
            renderWithProviders(<Settings />, { store });
            fireEvent.change(screen.getByLabelText("Jump to"), {
                target: { value: "desert-boss" },
            });
            expect(screen.getByText(/Lv 35, epic gear, 8000 coins/)).toBeInTheDocument();
            fireEvent.click(screen.getByRole("button", { name: "Apply" }));

            expect(store.getState().runtime?.playtest).not.toBeNull();
            expect(store.getState().game.level.currentLevel).toBe(35);
            expect(store.getState().game.coins).toBe(8000);
        });

        it("shows biome and boss controls only in a playtest (#1155)", () => {
            writeSettings({ ...DEFAULT_SETTINGS, godMode: true });
            const store = playtestStore();
            renderWithProviders(<Settings />, { store });
            expect(screen.queryByRole("checkbox", { name: "Desert unlocked" })).toBeNull();
            fireEvent.click(screen.getByRole("button", { name: "Start playtest" }));

            expect(screen.queryByRole("checkbox", { name: "Forest unlocked" })).toBeNull();
            fireEvent.click(screen.getByRole("checkbox", { name: "Desert unlocked" }));
            fireEvent.click(screen.getByRole("checkbox", { name: "Forest boss killed" }));
            expect(store.getState().game.unlockedBiomes).toEqual(["forest", "desert"]);
            expect(store.getState().game.bossKills).toEqual({ forest: 1 });
            expect(screen.getByRole("checkbox", { name: "Desert unlocked" })).toBeChecked();
            expect(screen.getByRole("checkbox", { name: "Tundra boss killed" })).not.toBeChecked();

            fireEvent.click(screen.getByRole("button", { name: "End playtest" }));
            expect(store.getState().game.unlockedBiomes).toEqual(["forest"]);
            expect(store.getState().game.bossKills).toEqual({});
        });

        it("a preset sets which biomes are open and which bosses fell (#1155)", () => {
            writeSettings({ ...DEFAULT_SETTINGS, godMode: true });
            const store = playtestStore();
            renderWithProviders(<Settings />, { store });
            fireEvent.change(screen.getByLabelText("Jump to"), {
                target: { value: "tundra-start" },
            });
            fireEvent.click(screen.getByRole("button", { name: "Apply" }));
            expect(store.getState().game.unlockedBiomes).toEqual(["forest", "desert", "tundra"]);
            expect(store.getState().game.bossKills).toEqual({ forest: 1, desert: 1 });

            fireEvent.change(screen.getByLabelText("Jump to"), {
                target: { value: "forest-boss" },
            });
            fireEvent.click(screen.getByRole("button", { name: "Apply" }));
            expect(store.getState().game.unlockedBiomes).toEqual(["forest"]);
            expect(store.getState().game.bossKills).toEqual({});
        });

        it("goes to a boss as its preset character, keeping unlocks and kills (#1156)", () => {
            writeSettings({ ...DEFAULT_SETTINGS, godMode: true });
            const store = playtestStore();
            renderWithProviders(<Settings />, { store });
            expect(screen.queryByRole("button", { name: "Go to Forest boss" })).toBeNull();
            fireEvent.click(screen.getByRole("button", { name: "Start playtest" }));
            fireEvent.click(screen.getByRole("checkbox", { name: "Desert unlocked" }));
            for (const name of ["Forest", "Desert", "Tundra"]) {
                expect(screen.getByRole("button", { name: `Go to ${name} boss` })).toBeVisible();
            }

            fireEvent.click(screen.getByRole("button", { name: "Go to Tundra boss" }));
            const game = store.getState().game;
            expect(game.bossTripRequest).toBe("tundra");
            expect(game.level.currentLevel).toBe(50);
            expect(game.unlockedBiomes).toEqual(["forest", "desert"]);
        });

        it("goes to a chosen area level in an unlocked biome (#1152)", () => {
            writeSettings({ ...DEFAULT_SETTINGS, godMode: true });
            const store = playtestStore();
            renderWithProviders(<Settings />, { store });
            fireEvent.change(screen.getByLabelText("Area level"), { target: { value: "14" } });
            fireEvent.click(screen.getByRole("button", { name: "Go" }));
            expect(store.getState().game.saveSlot).toBe("playtest");
            expect(store.getState().runtime?.goTo).toEqual({ biome: "forest", areaLevel: 14 });
            expect(store.getState().game.travelRequest).toBe("forest");
        });

        it("closes the open menu after Go, so the player lands in the biome (#1152)", () => {
            writeSettings({ ...DEFAULT_SETTINGS, godMode: true });
            const store = playtestStore();
            store.dispatch(toggleUi("settings"));
            expect(store.getState().game.showUi).toBe(true);
            renderWithProviders(<Settings />, { store });
            fireEvent.change(screen.getByLabelText("Area level"), { target: { value: "8" } });
            fireEvent.click(screen.getByRole("button", { name: "Go" }));
            expect(store.getState().game.showUi).toBe(false);
        });

        it("won't go to an area level outside the biome's band (#1152)", () => {
            writeSettings({ ...DEFAULT_SETTINGS, godMode: true });
            renderWithProviders(<Settings />, { store: playtestStore() });
            fireEvent.change(screen.getByLabelText("Area level"), { target: { value: "30" } });
            expect(screen.getByRole("button", { name: "Go" })).toBeDisabled();
        });

        it("shows the pacing log only while a playtest runs (#1152)", () => {
            writeSettings({ ...DEFAULT_SETTINGS, godMode: true });
            renderWithProviders(<Settings />, { store: playtestStore() });
            expect(screen.queryByLabelText("Pacing log")).toBeNull();
            fireEvent.click(screen.getByRole("button", { name: "Start playtest" }));
            expect(screen.getByLabelText("Pacing log")).toHaveTextContent("Play time: 0h 00m");
            expect(screen.getByRole("button", { name: "Copy" })).toBeInTheDocument();
        });

        it("ends a running playtest when God mode is switched off", () => {
            writeSettings({ ...DEFAULT_SETTINGS, godMode: true });
            const store = playtestStore();
            renderWithProviders(<Settings />, { store });
            fireEvent.click(screen.getByRole("button", { name: "Start playtest" }));
            store.dispatch(setCoins(9000));

            fireEvent.click(toggleFor("God mode"));
            expect(store.getState().runtime?.playtest).toBeNull();
            expect(store.getState().game.coins).toBe(50);
        });
    });

    describe("god-mode character level", () => {
        const godMode = () => writeSettings({ ...DEFAULT_SETTINGS, godMode: true });

        it("is hidden without God mode or a character", () => {
            const first = renderWithProviders(<Settings />, {
                preloadedGame: { character: "Warrior" },
            });
            expect(screen.queryByText("Set character level")).toBeNull();
            first.unmount();
            godMode();
            renderWithProviders(<Settings />);
            expect(screen.queryByText("Set character level")).toBeNull();
        });

        it("reveals the level input with the toggle and sets level 50 without ascending", () => {
            godMode();
            const { store } = renderWithProviders(<Settings />, {
                preloadedGame: { character: "Warrior" },
            });
            expect(screen.queryByLabelText("Character level")).toBeNull();
            fireEvent.click(toggleFor("Set character level"));
            expect(screen.getByLabelText("Character level")).toHaveValue(1);
            fireEvent.change(screen.getByLabelText("Character level"), {
                target: { value: "50" },
            });
            fireEvent.click(screen.getByRole("button", { name: "Set" }));
            expect(store.getState().game.level.currentLevel).toBe(50);
            expect(store.getState().game.xp).toBe(xpToReachLevel(50));
            expect(store.getState().game.ascension).toBeNull();

            fireEvent.click(toggleFor("Set character level"));
            expect(screen.queryByLabelText("Character level")).toBeNull();
            expect(store.getState().game.level.currentLevel).toBe(50);
        });

        it.each(["", "0", "101", "1.5"])("cannot apply invalid level '%s'", (value) => {
            godMode();
            renderWithProviders(<Settings />, { preloadedGame: { character: "Warrior" } });
            fireEvent.click(toggleFor("Set character level"));
            fireEvent.change(screen.getByLabelText("Character level"), { target: { value } });
            expect(screen.getByRole("button", { name: "Set" })).toBeDisabled();
        });
    });

    describe("god-mode ascend", () => {
        const godMode = () => writeSettings({ ...DEFAULT_SETTINGS, godMode: true });

        it("is hidden without God mode", () => {
            renderWithProviders(<Settings />, { preloadedGame: { character: "Warrior" } });
            expect(screen.queryByLabelText("Ascend")).toBeNull();
        });

        it("is hidden without a character", () => {
            godMode();
            renderWithProviders(<Settings />, { preloadedGame: { character: null } });
            expect(screen.queryByLabelText("Ascend")).toBeNull();
        });

        it("ascends with the chosen second class below level 50", () => {
            godMode();
            const { store } = renderWithProviders(<Settings />, {
                preloadedGame: { character: "Warrior" },
            });

            fireEvent.change(screen.getByLabelText("Ascend"), { target: { value: "Cleric" } });
            expect(screen.getByText(/^Paladin\./)).toBeInTheDocument();
            fireEvent.click(screen.getByRole("button", { name: "Ascend" }));

            expect(store.getState().game.ascension).toEqual({ class: "paladin", second: "Cleric" });
            expect(screen.getByText("Ascended: Paladin")).toBeInTheDocument();
        });
    });

    describe("sound effects volume", () => {
        const slider = () => screen.getByLabelText("Sound effects");

        it("defaults to 70%", () => {
            renderWithProviders(<Settings />);

            expect(slider()).toHaveValue("70");
            expect(screen.getByText("70%")).toBeInTheDocument();
        });

        it("persists a new volume", () => {
            renderWithProviders(<Settings />);

            fireEvent.change(slider(), { target: { value: "35" } });

            expect(readSettings().sfxVolume).toBe(35);
            expect(screen.getByText("35%")).toBeInTheDocument();
        });

        it("shows Muted at 0", () => {
            writeSettings({ ...DEFAULT_SETTINGS, sfxVolume: 0 });
            renderWithProviders(<Settings />);

            expect(slider()).toHaveValue("0");
            expect(screen.getByText("Muted")).toBeInTheDocument();
        });
    });
});

describe("Combat lab (#1169)", () => {
    const lab = () => screen.queryByRole("group", { name: "Combat lab" });
    const godMode = () => writeSettings({ ...DEFAULT_SETTINGS, godMode: true });

    it("is hidden without God mode", () => {
        renderWithProviders(<Settings />);
        expect(lab()).toBeNull();
    });

    it("stores a dash slider change, as a change from the default only", () => {
        godMode();
        renderWithProviders(<Settings />);
        const slider = within(lab()!).getByRole("slider", { name: /dash cooldown/i });
        fireEvent.change(slider, { target: { value: "2" } });
        expect(readSettings().dashOverrides).toEqual({ cooldown: 2 });
        fireEvent.change(slider, { target: { value: "4" } });
        expect(readSettings().dashOverrides).toEqual({});
    });

    it("toggles Freeze AI and persists it", () => {
        godMode();
        renderWithProviders(<Settings />);
        const freeze = within(lab()!).getByRole("button", { name: "Freeze AI" });
        expect(freeze).toHaveAttribute("aria-pressed", "false");
        fireEvent.click(freeze);
        expect(readSettings().freezeAI).toBe(true);
        expect(freeze).toHaveAttribute("aria-pressed", "true");
    });

    it("can't spawn the practice dummy outside a fight", () => {
        godMode();
        renderWithProviders(<Settings />);
        expect(within(lab()!).getByRole("button", { name: /practice dummy/i })).toBeDisabled();
    });

    it("offers Spawn pack (#1175): Mixed pack or any species, off outside a fight", () => {
        godMode();
        renderWithProviders(<Settings />);
        const tool = within(lab()!).getByRole("group", { name: "Spawn pack" });
        const choice = within(tool).getByRole("combobox");
        expect(within(choice).getByRole("option", { name: "Mixed pack" })).toBeInTheDocument();
        expect(within(choice).getByRole("option", { name: "skeleton" })).toBeInTheDocument();
        expect(within(tool).getByRole("button", { name: "Spawn pack" })).toBeDisabled();
    });

    it("Reset clears the dash tuning and the dummy's windup", () => {
        writeSettings({
            ...DEFAULT_SETTINGS,
            godMode: true,
            dashOverrides: { distance: 200 },
            dummyWindup: 0.8,
        });
        renderWithProviders(<Settings />);
        fireEvent.click(within(lab()!).getByRole("button", { name: "Reset" }));
        expect(readSettings().dashOverrides).toEqual({});
        expect(readSettings().dummyWindup).toBe(0);
    });
});
