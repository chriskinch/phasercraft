// @vitest-environment node
import { describe, it, expect } from "vitest";
import LootTable from "./LootTable";

// Gear quality rolls must not move when loot rarities change (#894 adds a
// `legendary` LootRarity for passive scrolls; gear never reads LootRarity).
// Bands: legendary < 1%, epic < 10%, rare < 30%, fine < 60%, else common.
describe("LootTable.qualityRoll", () => {
    const table = new LootTable(0);

    it.each([
        [0, "legendary"],
        [0.0099, "legendary"],
        [0.01, "epic"],
        [0.0999, "epic"],
        [0.1, "rare"],
        [0.2999, "rare"],
        [0.3, "fine"],
        [0.5999, "fine"],
        [0.6, "common"],
        [0.9999, "common"],
    ])("rolls %s as %s gear", (roll, quality) => {
        // `quality` is copied from the tier's config by Item's Object.assign.
        const item = table.qualityRoll(roll) as unknown as { quality: string };
        expect(item.quality).toBe(quality);
    });
});
