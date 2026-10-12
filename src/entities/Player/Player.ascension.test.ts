import { describe, it, expect, vi } from "vitest";
import Player from "./Player";
import store from "@store";
import { godModeAscend, selectCharacter } from "@store/gameReducer";
import { playerLook } from "@/config/classes";

// Ascended sprite + resource (docs/specs/ascension.md, step 5). The constructor
// takes both from playerLook(classification, resource_type, store ascension) and
// builds its animations from that sheet. Mocked at the entity seam: a
// constructor-free Player on the real prototype with a fake animation manager.

interface FakeAnim {
    frames: { textureKey: string }[];
}

function makeAnims(existing: Record<string, string> = {}) {
    const anims = new Map<string, FakeAnim>(
        Object.entries(existing).map(([key, texture]) => [
            key,
            { frames: [{ textureKey: texture }] },
        ])
    );
    return {
        anims,
        get: vi.fn((key: string) => anims.get(key)),
        remove: vi.fn((key: string) => anims.delete(key)),
        generateFrameNumbers: vi.fn((texture: string) => [{ key: texture }]),
        create: vi.fn((config: { key: string; frames: { key: string }[] }) => {
            if (!anims.has(config.key)) {
                anims.set(config.key, { frames: [{ textureKey: config.frames[0].key }] });
            }
        }),
    };
}

function makePlayer(anims: ReturnType<typeof makeAnims>) {
    const player = Object.create(Player.prototype) as Player;
    Object.defineProperty(player, "scene", { value: { anims }, writable: true });
    return player;
}

const ANIM_KEYS = ["player-idle", "player-right-up", "player-left-down", "player-death"];

describe("Player ascended look", () => {
    it("uses the base sheet and resource until ascended, then the ascended ones", () => {
        store.dispatch(selectCharacter("Warrior"));
        const base = playerLook("warrior", "Rage", store.getState().game.ascension);
        expect(base).toEqual({ texture: "warrior", resource_type: "Rage" });

        store.dispatch(godModeAscend("Occultist"));
        const ascended = playerLook("warrior", "Rage", store.getState().game.ascension);
        expect(ascended).toEqual({ texture: "death-knight", resource_type: "Rage" });

        // Reset the shared store for other tests.
        store.dispatch(selectCharacter("Mage"));
    });

    it("builds its animations from the given sheet", () => {
        const anims = makeAnims();
        makePlayer(anims).createAnimations("paladin");
        expect(anims.remove).not.toHaveBeenCalled();
        ANIM_KEYS.forEach((key) =>
            expect(anims.anims.get(key)?.frames[0].textureKey).toBe("paladin")
        );
    });

    it("replaces animations built from another sheet (e.g. before ascending)", () => {
        const anims = makeAnims(Object.fromEntries(ANIM_KEYS.map((key) => [key, "warrior"])));
        makePlayer(anims).createAnimations("paladin");
        expect(anims.remove).toHaveBeenCalledTimes(ANIM_KEYS.length);
        ANIM_KEYS.forEach((key) =>
            expect(anims.anims.get(key)?.frames[0].textureKey).toBe("paladin")
        );
    });

    it("keeps animations already built from the same sheet", () => {
        const anims = makeAnims(Object.fromEntries(ANIM_KEYS.map((key) => [key, "paladin"])));
        makePlayer(anims).createAnimations("paladin");
        expect(anims.remove).not.toHaveBeenCalled();
    });
});
