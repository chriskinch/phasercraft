import { createReducer } from "@reduxjs/toolkit";
import { initState } from "./game/state";
import { addEconomyCases } from "./game/economy";
import { addGearCases } from "./game/gear";
import { addBestiaryCases } from "./game/bestiary";
import { addCharacterCases } from "./game/character";
import { addSaveCases } from "./game/save";
import { addSessionCases } from "./game/session";
import { addProgressCases } from "./game/progress";
import { addScrollsCases } from "./game/scrolls";
import { addPassivesCases } from "./game/passives";
import { addHaulCases } from "./game/haul";
import { addQuestCases, trackQuests } from "./game/quests";
import type { UnknownAction } from "@reduxjs/toolkit";
import type { GameState } from "./game/state";

// State, actions and case reducers live per domain in ./game/; this module
// assembles the reducer and keeps the public exports in one place.
export {
    ARCANUM_TABS,
    seedAbilities,
    starterScrolls,
    migrateAbilities,
    migratePassives,
    migrateAscension,
    STARTER_ITEMS,
    starterSchematics,
    rollSealOffer,
    rollPassiveDispelSpecials,
    craftedStats,
    componentTotal,
    missingMaterials,
} from "./game/state";
export type {
    TravelDestination,
    DebugSpawnRequest,
    MerchantMode,
    MerchantState,
    ArcanumTab,
    GameState,
    ScrollStock,
} from "./game/state";
export {
    addCoins,
    setCoins,
    grantStarterItems,
    addComponent,
    buyComponent,
    refreshMerchant,
    buySpecial,
    buyGear,
    setArcanumTab,
    setMerchantMode,
    sellComponent,
    craftItem,
    buySchematic,
    learnSchematic,
    addSchematic,
    sellSchematic,
    learnRecipe,
    addSpecial,
    sellComponentStack,
    payArmoryRestock,
    buyLoot,
    sellLoot,
    craftSpecial,
} from "./game/economy";
export { equipLoot, selectLoot, unequipLoot } from "./game/gear";
export { recordKill, recordDrop, addLoot } from "./game/bestiary";
export {
    addXP,
    selectCharacter,
    ascend,
    respecAscension,
    godModeLearnAllPassives,
    godModeAscend,
    setBaseStats,
    setLevel,
    godModeSetLevel,
    setStats,
    updateBaseStats,
    updateStats,
} from "./game/character";
export { loadGame, restoreGame, setSaveSlot } from "./game/save";
export { dropHaul, collectHaul, dropTestHaul, clearHaul } from "./game/haul";
export {
    clearBossTripRequest,
    markArenaFound,
    recordBossKill,
    requestBossTrip,
    setBiomeUnlocked,
    setBossKilled,
} from "./game/progress";
export {
    switchUi,
    toggleFilter,
    toggleHUD,
    toggleUi,
    requestTravel,
    clearTravelRequest,
    requestTrial,
    clearTrialRequest,
    requestDebugSpawn,
    clearDebugSpawnRequest,
    setPlayerBanes,
    setPlayerBoons,
    setPlayerStacks,
    setExplored,
    setCurrentArea,
    setPlayerPosition,
    markHintsSeen,
} from "./game/session";
export {
    readScroll,
    addScroll,
    equipAbility,
    sellScroll,
    combineScrolls,
    tradeScroll,
    craftSpell,
    dispelScroll,
} from "./game/scrolls";
export {
    addPassiveScroll,
    advancePassivePity,
    readPassiveScroll,
    equipPassive,
    sellPassiveScroll,
    addSealedScroll,
    openSeal,
    unseal,
    sellSealedScroll,
    dispelPassiveScroll,
    attunePassiveScroll,
} from "./game/passives";
export { setQuest, markQuestsPaid, grantQuestItem, reachLandmark } from "./game/quests";

const baseReducer = createReducer(initState, (builder) => {
    addEconomyCases(builder);
    addGearCases(builder);
    addBestiaryCases(builder);
    addCharacterCases(builder);
    addSaveCases(builder);
    addSessionCases(builder);
    addProgressCases(builder);
    addScrollsCases(builder);
    addPassivesCases(builder);
    addHaulCases(builder);
    addQuestCases(builder);
});

// Every action's own case runs first; then the quest board (#1165) marks what
// it met.
export const gameReducer = (state: GameState | undefined, action: UnknownAction): GameState => {
    const next = baseReducer(state, action);
    return state ? trackQuests(state, next, action) : next;
};
gameReducer.getInitialState = baseReducer.getInitialState;
