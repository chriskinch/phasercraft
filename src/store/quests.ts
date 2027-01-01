import { classSchools } from "@/config/classes";
import { isKnownClass } from "@/lib/classKits";
import { rewardGear } from "@/lib/playtestPresets";
import { milestone, payDue, type QuestReward, type QuestState } from "@/lib/questBoard";
import { writeSave } from "@services/saveStorage";
import {
    INITIAL_RECIPES,
    PASSIVE_TYPES,
    RECIPES,
    SPECIAL_DROP_POOL,
    type BaseComponentType,
} from "@/types/game";
import { addComponent, addCoins, addSchematic, addSpecial } from "./game/economy";
import { addPassiveScroll, addSealedScroll } from "./game/passives";
import { grantQuestItem, markQuestsPaid } from "./game/quests";
import type { RootState } from "./index";

// A visit to the town quest board (#1165): pays every shown milestone that is
// done, in ladder order, through the normal reducers, then saves, so a reload
// never pays twice. Rewards are placeholders until playtest tuning.

interface StoreLike {
    getState(): RootState;
    dispatch(action: { type: string }): unknown;
}

const MATERIALS: readonly BaseComponentType[] = ["scrap", "cloth", "ichor", "bone"];
const MATERIALS_EACH = 5;

const pick = <T>(list: readonly T[], random: () => number): T | undefined =>
    list[Math.floor(random() * list.length)];

function grant(store: StoreLike, reward: QuestReward, random: () => number): void {
    const game = store.getState().game;
    switch (reward.kind) {
        case "coins":
            store.dispatch(addCoins(reward.amount));
            return;
        case "gear":
            store.dispatch(grantQuestItem(rewardGear(reward.slot, reward.quality)));
            return;
        case "sealedScroll": {
            const school = isKnownClass(game.character)
                ? classSchools(game.character)[0]
                : undefined;
            if (!school) return;
            for (let i = 0; i < reward.count; i++) store.dispatch(addSealedScroll(school));
            return;
        }
        case "special": {
            const special = pick(SPECIAL_DROP_POOL, random);
            if (special) store.dispatch(addSpecial(special.id));
            return;
        }
        case "materials":
            for (const type of MATERIALS)
                for (let i = 0; i < MATERIALS_EACH; i++) store.dispatch(addComponent(type));
            return;
        case "passive": {
            const unlearned = PASSIVE_TYPES.filter((p) => !game.learnedPassives.includes(p));
            const passive = pick(unlearned.length ? unlearned : PASSIVE_TYPES, random);
            if (passive) store.dispatch(addPassiveScroll(passive));
            return;
        }
        case "schematic": {
            const unknown = RECIPES.filter(
                (r) => !INITIAL_RECIPES.includes(r.id) && !game.recipes.includes(r.id)
            );
            const recipe = pick(unknown.length ? unknown : RECIPES, random);
            if (recipe) store.dispatch(addSchematic(recipe.id));
            return;
        }
        case "soulPrism":
            store.dispatch(addSpecial("soul-prism"));
            return;
    }
}

/** Opens-the-board payout. Returns the milestones paid, in order. */
export function visitQuestBoard(store: StoreLike, random: () => number = Math.random): number[] {
    const quests = store.getState().game.quests;
    const working: QuestState = { ...quests, status: { ...quests.status } };
    const paid = payDue(working);
    if (!paid.length) return paid;
    store.dispatch(markQuestsPaid(paid));
    for (const n of paid) {
        const m = milestone(n);
        if (m) grant(store, m.reward, random);
    }
    const state = store.getState();
    if (state.game.saveSlot) writeSave(state.game.saveSlot, state);
    return paid;
}
