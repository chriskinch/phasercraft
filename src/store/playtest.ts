import { PLAYTEST_SLOT } from "@services/saveStorage";
import { beginPlaytest, finishPlaytest, resetPacing, setGoTo } from "./runtimeReducer";
import {
    setBiomeUnlocked,
    setBossKilled,
    equipLoot,
    godModeSetLevel,
    restoreGame,
    sellLoot,
    setCoins,
    setSaveSlot,
    unequipLoot,
} from "./gameReducer";
import { presetGear, type PlaytestPreset } from "@/lib/playtestPresets";
import type { LootItem } from "@/types/game";
import { isUnlocked, opensNext } from "@/lib/biomeUnlocks";
import { LEVEL_BANDS } from "@helpers/levelBands";
import { requestTravel } from "./game/session";
import { BIOME_IDS, type BiomeId } from "@/scenes/biomes/biomes";
import { MILESTONE_COUNT } from "@/lib/questBoard";
import { setQuest } from "./game/quests";
import type { RootState } from "./index";

// God-mode playtest sandbox (#1151). Starting one keeps the real game in
// memory and points saving at the playtest slot, so the character can be
// changed freely; ending it puts the real game back exactly as it was. Shared
// by the Progression group and the combat epic's Combat lab.

interface StoreLike {
    getState(): RootState;
    dispatch(action: { type: string }): unknown;
}

export const isPlaytesting = (state: RootState): boolean => Boolean(state.runtime?.playtest);

/** Copies the current character into the sandbox. No-op if one is running. */
export function startPlaytest(store: StoreLike): void {
    const state = store.getState();
    if (isPlaytesting(state)) return;
    store.dispatch(beginPlaytest(state.game));
    store.dispatch(setSaveSlot(PLAYTEST_SLOT));
}

/** Restores the real game held at start. No-op if none is running. */
export function endPlaytest(store: StoreLike): void {
    const real = store.getState().runtime?.playtest;
    if (!real) return;
    store.dispatch(restoreGame(real));
    store.dispatch(finishPlaytest());
}

/**
 * Jumps the sandbox character to a preset (#1152): its level, a full gear set
 * of its tier in place of whatever was equipped, and its coins. Starts a
 * playtest first if none is running, so a preset never touches a real save.
 * With `keepProgress` (the "Go to boss" tools, #1156) biome unlocks, boss
 * kills and the pacing clock are left as they are: only the character changes.
 */
export function applyPreset(
    store: StoreLike,
    preset: PlaytestPreset,
    { keepProgress = false }: { keepProgress?: boolean } = {}
): void {
    startPlaytest(store);
    store.dispatch(godModeSetLevel(preset.level));
    const equipped = Object.values(store.getState().game.equipment).filter(
        (item): item is LootItem => Boolean(item)
    );
    for (const item of equipped) {
        // Through the normal reducers, so base stats come off exactly as added.
        store.dispatch(unequipLoot(item));
        store.dispatch(sellLoot(item));
    }
    for (const item of presetGear(preset.gear)) store.dispatch(equipLoot(item));
    store.dispatch(setCoins(preset.coins));
    if (keepProgress) return;
    // A biome is open exactly when the preset says, and the bosses that open
    // its biomes count as killed once.
    for (const id of BIOME_IDS) {
        store.dispatch(setBiomeUnlocked(id, preset.unlocked.includes(id)));
        const next = opensNext(id);
        store.dispatch(setBossKilled(id, next !== null && preset.unlocked.includes(next)));
    }
    // Quest progress last, so the gear swap above doesn't count as play.
    for (let n = 1; n <= MILESTONE_COUNT; n++) {
        store.dispatch(setQuest(n, n <= preset.questsPaid ? "paid" : "open"));
    }
    // Pacing is measured from the preset's starting point, not from level 1.
    store.dispatch(resetPacing(Date.now()));
}

/**
 * Go to Area Lv (#1152): travel to `biome` and stand where it reaches `level`
 * (clamped to its band). Starts a playtest if none is running. Refused (false)
 * for a locked biome, as the picker refuses it.
 */
export function goToAreaLevel(store: StoreLike, biome: BiomeId, level: number): boolean {
    if (!isUnlocked(store.getState().game.unlockedBiomes ?? [], biome)) return false;
    startPlaytest(store);
    const [start, end] = LEVEL_BANDS[biome];
    const areaLevel = Math.min(end, Math.max(start, Math.round(level)));
    store.dispatch(setGoTo({ biome, areaLevel }));
    store.dispatch(requestTravel(biome));
    return true;
}
