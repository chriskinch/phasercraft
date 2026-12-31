// Death haul (#1164) side of the goals test seam and the Progression tools.
// `window.__progressionLab` spreads these in; the Progression group's "Drop
// test haul" / "Clear haul" buttons call the same functions.
import { v4 as uuid } from "uuid";
import { COMPONENT_TYPES, type LootItem } from "@/types/game";
import { BIOMES, type BiomeId } from "@/scenes/biomes/biomes";
import { emptyHaul, haulItemCount, type Satchel as SavedSatchel } from "@/lib/haul";
import { gameOverScreen, haulWorld, type Point } from "@/lib/haulWorld";
import { isTownReady } from "@/lib/townPresence";
import { presetGear } from "@/lib/playtestPresets";
import { addCoins, addComponent, addXP, buyLoot, equipLoot, requestTravel } from "./gameReducer";
import { clearHaul, dropTestHaul } from "./game/haul";
import { requestTrial } from "./game/session";
import { godModeSetLevel } from "./game/character";
import { ASCENSION_LEVEL } from "@/config/classes";
import { CLASS_KITS } from "@/lib/classKits";
import type { PlayerName } from "@entities/Player/AssignClass";
import type { RootState } from "./index";
import { MAX_PLAYER_LEVEL, xpToReachLevel } from "@/lib/playerLevel";

function levelForXp(xp: number): number {
    let level = 1;
    while (level < MAX_PLAYER_LEVEL && xpToReachLevel(level + 1) <= xp) level++;
    return level;
}

interface StoreLike {
    getState(): RootState;
    dispatch(action: { type: string }): unknown;
}

export type Area = BiomeId | "town" | "trial";

export interface Belongings {
    coins: number;
    bagGear: string[];
    equippedGear: string[];
    otherItems: number;
    level: number;
    xp: number;
}

export interface SatchelView extends Point {
    biome: BiomeId;
    coins: number;
    items: number;
}

export interface HaulLabApi {
    ready(): boolean;
    area(): Area;
    belongings(): Belongings;
    travel(to: BiomeId | "town"): void;
    enterTrial(): void;
    pickUp(loot: { coins?: number; gear?: number; parts?: number }): string[];
    equip(id: string): void;
    gainXp(xp: number): void;
    killPlayer(): void;
    restart(): void;
    gameOverHaulLine(): string | null;
    openBiomePicker(): void;
    moveTo(point: Point): Point;
    player(): Point;
    satchel(): SatchelView | null;
    minimapShowsSatchel(): boolean;
    dropTestHaul(haul: { coins: number; items: number }): void;
    clearHaul(): void;
}

// The part a test haul is filled with.
const TEST_PART = COMPONENT_TYPES[0]!;

const isBiome = (area: string): area is BiomeId => area in BIOMES;

/** Drops a test satchel at the player's feet in the current biome. */
export function dropTestHaulAtPlayer(store: StoreLike, coins: number, items: number): void {
    const at = haulWorld()?.player();
    if (!at || !isBiome(store.getState().game.currentArea)) return;
    const contents = { ...emptyHaul(), coins, components: items > 0 ? { [TEST_PART]: items } : {} };
    store.dispatch(dropTestHaul(at.x, at.y, contents));
}

export function clearTestHaul(store: StoreLike): void {
    store.dispatch(clearHaul());
}

function view(haul: SavedSatchel | null): SatchelView | null {
    if (!haul) return null;
    return {
        biome: haul.biome,
        x: haul.x,
        y: haul.y,
        coins: haul.coins,
        items: haulItemCount(haul),
    };
}

export function haulLab(store: StoreLike, openMenu: (menu: string) => void): HaulLabApi {
    const game = () => store.getState().game;
    return {
        ready: () => {
            const area = game().currentArea;
            if (area === "town") return isTownReady();
            return haulWorld() !== null && gameOverScreen() === null;
        },
        area: () => game().currentArea as Area,
        belongings: () => {
            const g = game();
            const sum = (o: Record<string, number | undefined>) =>
                Object.values(o).reduce<number>((t, n) => t + (n ?? 0), 0);
            const scrolls = Object.values(g.scrolls).reduce(
                (t, lv) => t + sum((lv ?? {}) as Record<string, number>),
                0
            );
            return {
                coins: g.coins,
                bagGear: g.inventory.map((l) => l.id),
                equippedGear: Object.values(g.equipment)
                    .filter((l): l is LootItem => !!l)
                    .map((l) => l.id),
                otherItems:
                    g.components.reduce((t, s) => t + s.quantity, 0) +
                    sum(g.specials) +
                    sum(g.schematics) +
                    scrolls +
                    sum(g.passiveScrolls) +
                    sum(g.sealedScrolls),
                // From XP: the store's level catches up only when the scene
                // levels the player up.
                level: levelForXp(g.xp),
                xp: g.xp,
            };
        },
        travel: (to) => store.dispatch(requestTravel(to)),
        // God mode skips the altar's level gate: lift the character to it first.
        enterTrial: () => {
            const { character, level } = game();
            if (!character) return;
            if (level.currentLevel < ASCENSION_LEVEL) {
                store.dispatch(godModeSetLevel(ASCENSION_LEVEL));
            }
            const second = (Object.keys(CLASS_KITS) as PlayerName[]).find((c) => c !== character);
            if (second) store.dispatch(requestTrial(second));
        },
        pickUp: ({ coins = 0, gear = 0, parts = 0 }) => {
            if (coins) store.dispatch(addCoins(coins));
            for (let i = 0; i < parts; i++) store.dispatch(addComponent(TEST_PART));
            const ids: string[] = [];
            for (let i = 0; i < gear; i++) {
                const piece = presetGear("common")[i % 4]!;
                const id = uuid();
                // Free, so buying it only puts it in the bag.
                store.dispatch(buyLoot({ ...piece, cost: 0, id, uuid: id }));
                ids.push(id);
            }
            return ids;
        },
        equip: (id) => {
            const loot = game().inventory.find((l) => l.id === id);
            if (loot) store.dispatch(equipLoot(loot));
        },
        gainXp: (xp) => store.dispatch(addXP(xp)),
        killPlayer: () => haulWorld()?.killPlayer(),
        restart: () => gameOverScreen()?.restart(),
        gameOverHaulLine: () => gameOverScreen()?.haulLine() ?? null,
        openBiomePicker: () => openMenu("biomeSelect"),
        moveTo: (point) => haulWorld()?.moveTo(point) ?? point,
        player: () => haulWorld()?.player() ?? { x: 0, y: 0 },
        satchel: () => view(game().haul),
        minimapShowsSatchel: () => haulWorld()?.minimapShowsSatchel() ?? false,
        dropTestHaul: ({ coins, items }) => dropTestHaulAtPlayer(store, coins, items),
        clearHaul: () => clearTestHaul(store),
    };
}
