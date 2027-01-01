import { readSettings } from "@services/settingsStorage";
import { PLAYTEST_PRESETS } from "@/lib/playtestPresets";
import { pacingLogText } from "@/lib/pacingLog";
import { applyPreset, endPlaytest, goToAreaLevel, isPlaytesting, startPlaytest } from "./playtest";
import { areaLevelHere, retuneLab, type RetuneLabApi } from "./retuneLab";
import { writeSave } from "@services/saveStorage";
import { BIOMES, type BiomeId } from "@/scenes/biomes/biomes";
import { isTownReady, townBridge } from "@/lib/townPresence";
import { hudButtonAt, type HudButtonName } from "@/lib/hudPresence";
import { MILESTONES, milestoneState, type MilestoneState } from "@/lib/questBoard";
import { qualityOfColor } from "@/lib/armoryClient";
import { setQuest } from "./game/quests";
import { switchUi, toggleUi } from "./game/session";
import { dropsApi, type DropsApi } from "./dropLab";
import { bossHost } from "@/lib/bossPresence";
import { entryName } from "@/lib/bestiary";
import { PLAYER_CREDIT } from "@entities/Enemy/death";
import type { RootState } from "./index";
import { haulLab, type HaulLabApi } from "./haulLab";

// In-page test seam for the goals epic (#1150), like the combat epic's
// `window.__combatLab`: acceptance specs and the Progression tools drive the
// same functions. Exists only when God mode is on at load. Each goals feature
// adds its own methods here (haul #1164, quests #1165, ...).

export interface ProgressionLabApi extends HaulLabApi {
    startPlaytest(): void;
    endPlaytest(): void;
    isPlaytesting(): boolean;
    /** Applies a preset by id (see PLAYTEST_PRESETS); throws on an unknown id. */
    applyPreset(id: string): void;
    presetIds(): string[];
    /** Difficulty retune (#1153): area levels, creature numbers, XP. */
    retune: RetuneLabApi;
    // Biome unlocks (#1155): the town's canvas-only steps, done as a player would.
    /** True once TownScene is running with the player in it. */
    inTown(): boolean;
    /** The biome the player is in, or null in town or elsewhere. */
    currentBiome(): string | null;
    /** Steps into the town gate: opens the biome picker, as the gate does. */
    enterGate(): void;
    /** Opens Settings in-game, through the System menu as its button does. */
    openSettings(): void;
    /** Saves to the current slot, as the System menu's Save does. */
    saveGame(): void;
    /** The running playtest's pacing log as copied text; null without one. */
    pacingLog(): string | null;
    /** Drops chosen loot at the player's feet (first-time hints, #1163). */
    drops: DropsApi;
    /**
     * Go to Area Lv (#1152): travel to `biome` at `level` (clamped to its
     * band), starting a playtest. False for a locked biome.
     */
    goToAreaLevel(biome: BiomeId, level: number): boolean;
    /** The area level where the player stands, rounded; null outside a biome. */
    areaLevelHere(): number | null;
    // Biome bosses (#1156): the boss fight happens on the canvas, so these
    // report it and act on it the way the fight would.
    /** The current biome's boss while alive, or null. */
    boss(): BossState | null;
    /** True while the player stands inside the current biome's boss arena. */
    inArena(): boolean;
    /** True while the arena's entrance is closed. */
    arenaSealed(): boolean;
    /** The arena's distance from the biome's entry, over the farthest walkable distance. */
    arenaDepth(): number;
    /** True when the minimap shows the current biome's arena. */
    minimapShowsArena(): boolean;
    /** The tile under the current biome's arena centre, or null outside a biome (#1157). */
    arenaTile(): { x: number; y: number } | null;
    /** Share (0–1) of tiles inside the arena's seal a player can stand on (#1157). */
    arenaOpenGround(): number;
    /** Sets the boss's health (0–1), as the Combat lab's phase tools do. */
    setBossHealth(fraction: number): void;
    /** Kills the boss as if the player landed the killing blow. */
    killBoss(): void;
    /** Names of everything the last boss kill dropped, one per drop. */
    lastBossDrops(): string[];
    /** Every banner shown since the biome was entered, oldest first. */
    banners(): string[];
    /** Walks the player towards the arena's way out for `seconds`. */
    walkToArenaExit(seconds: number): Promise<void>;
    /** Sends the player back to town, as Esc in a biome does. */
    returnToTown(): void;
    /** Opens the character menu (Equipment, Bestiary…), as the HUD's bag button does. */
    openCharacterMenu(): void;
    // Quest board (#1165).
    /** Every milestone's state, by ladder number 1–14. */
    quests(): Record<number, MilestoneState>;
    /** Sets one milestone, as the Progression group's milestone rows do. */
    setQuest(milestone: number, state: MilestoneState): void;
    /** What the player is carrying: coins, unequipped gear, sealed scrolls. */
    carrying(): {
        coins: number;
        inventory: { slot: string; rarity: string }[];
        sealedScrolls: number;
    };
    /** Puts the player on a town building's spot ("quest board", "merchant", "gate"). */
    standAt(building: string): void;
    /** A town building's spot in world px; throws outside town or for an unknown one. */
    buildingAt(building: string): { x: number; y: number };
    /** A HUD canvas button's centre, in page px; throws if it isn't showing. */
    hudButton(name: HudButtonName): { x: number; y: number };
}

/** A biome boss as the player sees it (#1156). */
export interface BossState {
    name: string;
    level: number;
    /** Health left, 0–1. */
    health: number;
    phase: number;
}

// Seam building names → town POI names.
const TOWN_POIS: Record<string, string> = { "quest board": "questboard", gate: "entrance" };
const townPoi = (building: string): string =>
    TOWN_POIS[building.toLowerCase()] ?? building.toLowerCase().replace(/\s+/g, "");

function buildingAt(building: string): { x: number; y: number } {
    const at = townBridge()?.poiPosition(townPoi(building));
    if (!at) throw new Error(`No town building "${building}" here`);
    return at;
}

declare global {
    interface Window {
        __progressionLab?: ProgressionLabApi;
    }
}

interface StoreLike {
    getState(): RootState;
    dispatch(action: { type: string }): unknown;
}

// Shows `menu` in the overlay, opening it if closed (toggleUi flips it).
function openMenu(store: StoreLike, menu: string): void {
    store.dispatch(switchUi(menu));
    if (!store.getState().game.showUi) store.dispatch(toggleUi(menu));
}

export function progressionLab(store: StoreLike): ProgressionLabApi {
    return {
        ...haulLab(store, (menu) => openMenu(store, menu)),
        startPlaytest: () => startPlaytest(store),
        endPlaytest: () => endPlaytest(store),
        isPlaytesting: () => isPlaytesting(store.getState()),
        applyPreset: (id) => {
            const preset = PLAYTEST_PRESETS.find((p) => p.id === id);
            if (!preset) throw new Error(`Unknown playtest preset "${id}"`);
            applyPreset(store, preset);
        },
        presetIds: () => PLAYTEST_PRESETS.map((p) => p.id),
        retune: retuneLab(store),
        inTown: () => isTownReady(),
        currentBiome: () => {
            const area = store.getState().game.currentArea;
            return area in BIOMES ? area : null;
        },
        enterGate: () => openMenu(store, "biomeSelect"),
        openSettings: () => {
            openMenu(store, "system");
            store.dispatch(switchUi("settings"));
        },
        saveGame: () => {
            const state = store.getState();
            // Saves only in town (#1164), like the System menu.
            if (state.game.saveSlot && state.game.currentArea === "town") {
                writeSave(state.game.saveSlot, state);
            }
        },
        quests: () => {
            const q = store.getState().game.quests;
            return Object.fromEntries(MILESTONES.map((m) => [m.n, milestoneState(q, m.n)]));
        },
        setQuest: (n, state) => {
            store.dispatch(setQuest(n, state));
        },
        carrying: () => {
            const game = store.getState().game;
            return {
                coins: game.coins,
                inventory: game.inventory.map((item) => ({
                    slot: item.set,
                    rarity: qualityOfColor(item.color),
                })),
                sealedScrolls: Object.values(game.sealedScrolls).reduce(
                    (sum: number, n) => sum + (n ?? 0),
                    0
                ),
            };
        },
        standAt: (building) => townBridge()?.placePlayer(buildingAt(building)),
        buildingAt,
        hudButton: (name) => {
            const at = hudButtonAt(name);
            if (!at) throw new Error(`HUD button "${name}" isn't showing`);
            return at;
        },
        pacingLog: () => {
            const pacing = store.getState().runtime?.pacing;
            return pacing ? pacingLogText(pacing) : null;
        },
        drops: dropsApi,
        goToAreaLevel: (biome, level) => goToAreaLevel(store, biome, level),
        areaLevelHere: () => areaLevelHere(),
        boss: () => {
            const boss = bossHost()?.arena.boss;
            if (!boss) return null;
            return {
                name: entryName(boss.key),
                level: boss.level,
                health: boss.healthFraction,
                phase: boss.phase,
            };
        },
        inArena: () => bossHost()?.arena.playerInside() ?? false,
        arenaSealed: () => bossHost()?.arena.sealed ?? false,
        arenaDepth: () => bossHost()?.arenaDepth() ?? 0,
        minimapShowsArena: () => bossHost()?.arena.minimapShows() ?? false,
        arenaTile: () => bossHost()?.arenaTile() ?? null,
        arenaOpenGround: () => bossHost()?.arenaOpenGround() ?? 0,
        setBossHealth: (fraction) => bossHost()?.arena.boss?.setHealthFraction(fraction),
        killBoss: () => {
            const boss = bossHost()?.arena.boss;
            if (!boss) return;
            boss.hit({ power: boss.health.getValue(), by: PLAYER_CREDIT });
            // Whatever the hit left (a defence, a phase hold) goes too.
            if (boss.health.getValue() > 0) boss.setHealthFraction(0);
        },
        lastBossDrops: () => bossHost()?.arena.lastDrops() ?? [],
        banners: () => bossHost()?.arena.banners() ?? [],
        walkToArenaExit: (seconds) => bossHost()?.arena.walkToExit(seconds) ?? Promise.resolve(),
        returnToTown: () => bossHost()?.returnToTown(),
        openCharacterMenu: () => openMenu(store, "equipment"),
    };
}

/** Exposes the seam on `window` when God mode is on; removes it otherwise. */
export function installProgressionLab(store: StoreLike): void {
    if (typeof window === "undefined") return;
    if (readSettings().godMode) window.__progressionLab = progressionLab(store);
    else delete window.__progressionLab;
}
