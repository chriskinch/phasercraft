// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import AnchorPacks, {
    DEFAULT_ANCHOR_RADIUS,
    readAnchors,
    rollPack,
    type AnchorHost,
    type AnchorPack,
} from "./anchorPacks";

const SPECIES = new Set(["golem", "ogre", "fairy", "fairy-queen"]);
const isSpecies = (id: string): id is string => SPECIES.has(id);

const anchor = (overrides: Partial<AnchorPack> = {}): AnchorPack => ({
    id: 1,
    centre: { x: 1000, y: 1000 },
    radius: 320,
    species: ["ogre"],
    count: 3,
    minibossBoost: 0,
    leaderChance: 0,
    ...overrides,
});

// A fixed sequence of rolls; throws if more are drawn than given.
const rolls = (...values: number[]) => {
    const random = vi.fn(() => {
        if (values.length === 0) throw Error("unexpected roll");
        return values.shift()!;
    });
    return random;
};

describe("readAnchors", () => {
    const prop = (name: string, value: unknown) => ({ name, type: "string", value });

    it("reads anchor objects into world px, ignoring other POI objects", () => {
        const anchors = readAnchors(
            [
                { id: 3, name: "dungeon-entrance", x: 0, y: 0 },
                {
                    id: 9,
                    name: "anchor",
                    x: 100,
                    y: 60,
                    width: 32,
                    height: 16,
                    properties: [
                        prop("species", "golem, ogre"),
                        prop("count", 4),
                        prop("radius", 6),
                        prop("minibossBoost", 0.5),
                        prop("leader", "fairy-queen"),
                        prop("leaderChance", 0.2),
                    ],
                },
            ],
            { scale: 2, tileSize: 16, isSpecies }
        );
        expect(anchors).toEqual([
            {
                id: 9,
                centre: { x: 232, y: 136 },
                radius: 6 * 16 * 2,
                species: ["golem", "ogre"],
                count: 4,
                minibossBoost: 0.5,
                leader: "fairy-queen",
                leaderChance: 0.2,
            },
        ]);
    });

    it("defaults the radius to 10 tiles and the chances to 0", () => {
        const [a] = readAnchors(
            [
                {
                    id: 1,
                    name: "anchor",
                    x: 0,
                    y: 0,
                    properties: [prop("species", "ogre"), prop("count", 2)],
                },
            ],
            { scale: 2, tileSize: 16, isSpecies }
        );
        expect(a).toMatchObject({
            radius: DEFAULT_ANCHOR_RADIUS * 32,
            minibossBoost: 0,
            leaderChance: 0,
        });
        expect(a?.leader).toBeUndefined();
    });

    it("skips an anchor with no known species or no count, and drops unknown ones", () => {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const anchors = readAnchors(
            [
                {
                    id: 1,
                    name: "anchor",
                    properties: [prop("species", "dragon"), prop("count", 2)],
                },
                { id: 2, name: "anchor", properties: [prop("species", "ogre")] },
                {
                    id: 3,
                    name: "anchor",
                    properties: [
                        prop("species", "ogre,dragon"),
                        prop("count", 1),
                        prop("leader", "lich"),
                    ],
                },
            ],
            { scale: 1, tileSize: 16, isSpecies }
        );
        expect(anchors.map((a) => [a.id, a.species, a.leader])).toEqual([[3, ["ogre"], undefined]]);
        expect(warn).toHaveBeenCalled();
        warn.mockRestore();
    });
});

describe("rollPack", () => {
    it("cycles the species and draws no rolls without a leader or boost", () => {
        const random = rolls();
        expect(rollPack(anchor({ species: ["golem", "ogre"], count: 3 }), random)).toEqual([
            { id: "golem", miniboss: false, leader: false },
            { id: "ogre", miniboss: false, leader: false },
            { id: "golem", miniboss: false, leader: false },
        ]);
        expect(random).not.toHaveBeenCalled();
    });

    it("adds the leader first when its roll is under leaderChance", () => {
        const a = anchor({
            species: ["fairy"],
            count: 2,
            leader: "fairy-queen",
            leaderChance: 0.2,
        });
        expect(rollPack(a, rolls(0.19)).map((m) => m.id)).toEqual([
            "fairy-queen",
            "fairy",
            "fairy",
        ]);
        expect(rollPack(a, rolls(0.2)).map((m) => m.id)).toEqual(["fairy", "fairy"]);
        expect(rollPack(a, rolls(0.19))[0]).toEqual({
            id: "fairy-queen",
            miniboss: false,
            leader: true,
        });
    });

    it("promotes the first member to miniboss when the boost roll hits", () => {
        expect(rollPack(anchor({ minibossBoost: 0.5 }), rolls(0.4)).map((m) => m.miniboss)).toEqual(
            [true, false, false]
        );
        expect(rollPack(anchor({ minibossBoost: 0.5 }), rolls(0.5)).some((m) => m.miniboss)).toBe(
            false
        );
    });
});

describe("AnchorPacks", () => {
    const make = (anchors: AnchorPack[], random = rolls()) => {
        const player = { x: 0, y: 0 };
        let n = 0;
        const host: AnchorHost<{ n: number }> = {
            playerPosition: () => player,
            spawnPack: vi.fn((_a, members) => members.map(() => ({ n: n++ }))),
            onCleared: vi.fn(),
            random,
        };
        return { packs: new AnchorPacks(anchors, host), host, player };
    };

    it("triggers once, the first time the player comes within the radius", () => {
        const { packs, host, player } = make([anchor()]);
        packs.update();
        expect(host.spawnPack).not.toHaveBeenCalled();

        Object.assign(player, { x: 1000, y: 681 });
        packs.update();
        packs.update();
        Object.assign(player, { x: 0, y: 0 });
        packs.update();
        Object.assign(player, { x: 1000, y: 1000 });
        packs.update();

        expect(host.spawnPack).toHaveBeenCalledTimes(1);
        expect(packs.isTriggered(1)).toBe(true);
    });

    it("never respawns a cleared pack", () => {
        const { packs, host, player } = make([anchor({ count: 2 })]);
        Object.assign(player, { x: 1000, y: 1000 });
        packs.update();
        const members = vi.mocked(host.spawnPack).mock.results[0]!.value as { n: number }[];

        packs.onEnemyDead(members[0]!);
        expect(packs.isCleared(1)).toBe(false);
        packs.onEnemyDead({ n: 99 });
        packs.onEnemyDead(members[1]!);
        expect(packs.isCleared(1)).toBe(true);
        expect(host.onCleared).toHaveBeenCalledTimes(1);

        packs.update();
        expect(host.spawnPack).toHaveBeenCalledTimes(1);
    });

    it("rolls the leader through the host's random", () => {
        const random = rolls(0.1);
        const { packs, host, player } = make(
            [anchor({ species: ["fairy"], count: 1, leader: "fairy-queen", leaderChance: 0.2 })],
            random
        );
        Object.assign(player, { x: 1000, y: 1000 });
        packs.update();
        const members = vi.mocked(host.spawnPack).mock.calls[0]![1];
        expect(members.map((m) => m.id)).toEqual(["fairy-queen", "fairy"]);
        expect(random).toHaveBeenCalledTimes(1);
    });

    it("tracks each anchor on its own, and triggers nothing once stopped", () => {
        const { packs, host, player } = make([
            anchor({ id: 1 }),
            anchor({ id: 2, centre: { x: 5000, y: 5000 } }),
        ]);
        Object.assign(player, { x: 1000, y: 1000 });
        packs.update();
        expect(packs.isTriggered(2)).toBe(false);

        packs.stop();
        Object.assign(player, { x: 5000, y: 5000 });
        packs.update();
        expect(host.spawnPack).toHaveBeenCalledTimes(1);
    });

    it("counts a pack that found no room as cleared", () => {
        const { packs, host, player } = make([anchor()]);
        vi.mocked(host.spawnPack).mockReturnValue([]);
        Object.assign(player, { x: 1000, y: 1000 });
        packs.update();
        expect(packs.isCleared(1)).toBe(true);
    });
});
