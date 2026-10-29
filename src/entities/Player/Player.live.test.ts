import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import Player from "./Player";
import store from "@store";
import AssignResource from "@entities/Resources/AssignResource";
import { godModeAscend, loadGame, selectCharacter } from "@store/gameReducer";
import type { SpellProjectileConfig } from "@/types/game";
import type { Ascension } from "@/config/classes";

// Ascension changes apply live (maintainer, 2026-10-16): the Player follows
// `ascension` in the store and swaps its sheet and resource bar in place.
// Mocked at the entity seam: a constructor-free Player on the real prototype,
// with resource construction stubbed at the AssignResource factory.
vi.mock("@entities/Resources/AssignResource", () => ({ default: vi.fn() }));

interface FakeResource {
    name: string;
    x: number;
    y: number;
    bars: { background: { destroy: () => void }; current: { destroy: () => void } };
    cleanup: ReturnType<typeof vi.fn>;
    destroy: ReturnType<typeof vi.fn>;
}

const fakeResource = (name: string): FakeResource => ({
    name,
    x: -14,
    y: -40,
    bars: { background: { destroy: vi.fn() }, current: { destroy: vi.fn() } },
    cleanup: vi.fn(),
    destroy: vi.fn(),
});

interface PlayerUnderTest {
    scene: unknown;
    alive: boolean;
    classification: string;
    base_resource_type: string;
    base_attack_projectile?: SpellProjectileConfig;
    attack_projectile?: SpellProjectileConfig;
    resource_options: Record<string, unknown>;
    subscriptions: (() => void)[];
    slotted: unknown[];
    hero: { anims: { currentAnim: { key: string } | null; play: ReturnType<typeof vi.fn> } };
    resource: FakeResource;
    add: ReturnType<typeof vi.fn>;
    createAnimations: ReturnType<typeof vi.fn>;
    applyAscension(ascension: Ascension | null): void;
    watchAscension(): void;
}

function makePlayer(): PlayerUnderTest {
    const player = Object.create(Player.prototype) as PlayerUnderTest;
    player.scene = {};
    player.alive = true;
    player.classification = "warrior";
    player.base_resource_type = "Rage";
    player.resource_options = { health_max: 1300 };
    player.subscriptions = [];
    player.slotted = [];
    player.hero = { anims: { currentAnim: { key: "player-right-up" }, play: vi.fn() } };
    player.resource = fakeResource("rage");
    player.add = vi.fn();
    // The real re-key is covered in Player.ascension.test.ts.
    player.createAnimations = vi.fn();
    return player;
}

beforeEach(() => {
    vi.mocked(AssignResource).mockReset();
    vi.mocked(AssignResource).mockImplementation(
        (type) => fakeResource(type.toLowerCase()) as unknown as ReturnType<typeof AssignResource>
    );
});

describe("Player.applyAscension", () => {
    it("rebuilds the animations from the ascended sheet and replays the current one", () => {
        const player = makePlayer();
        player.applyAscension({ class: "paladin", second: "Cleric" });

        expect(player.createAnimations).toHaveBeenCalledWith("paladin");
        expect(player.hero.anims.play).toHaveBeenCalledWith("player-right-up");
    });

    it("keeps a same-resource bar (Knight uses Rage like Warrior)", () => {
        const player = makePlayer();
        const rage = player.resource;
        player.applyAscension({ class: "knight", second: "Warrior" });

        expect(AssignResource).not.toHaveBeenCalled();
        expect(player.resource).toBe(rage);
    });

    it("swaps the resource bar, releasing the old one, at the same spot", () => {
        const player = makePlayer();
        const rage = player.resource;
        const rebind = vi.fn();
        player.slotted = [{ type: "Whirlwind", spell: { rebindResource: rebind } }, null];

        // Paladin (warrior × cleric) switches from Rage to Mana.
        player.applyAscension({ class: "paladin", second: "Cleric" });

        expect(AssignResource).toHaveBeenCalledWith(
            "Mana",
            expect.objectContaining({ container: player, x: -14, y: -40, health_max: 1300 })
        );
        expect(player.resource.name).toBe("mana");
        expect(player.add).toHaveBeenCalledWith(player.resource);
        expect(rage.cleanup).toHaveBeenCalled();
        expect(rage.destroy).toHaveBeenCalled();
        expect(rage.bars.background.destroy).toHaveBeenCalled();
        expect(rage.bars.current.destroy).toHaveBeenCalled();
        // Slotted spells move their cost + listener to the new bar.
        expect(rebind).toHaveBeenCalledWith(rage);
    });

    it("returns to the base sheet and resource when no longer ascended", () => {
        const player = makePlayer();
        player.resource = fakeResource("mana");
        player.applyAscension(null);

        expect(player.createAnimations).toHaveBeenCalledWith("warrior");
        expect(AssignResource).toHaveBeenCalledWith("Rage", expect.anything());
    });

    it("replaces inherited delivery on ascend and live respec", () => {
        const player = makePlayer();
        // Warrior -> Warden must acquire a projectile.
        player.applyAscension({ class: "warden", second: "Ranger" });
        expect(player.attack_projectile).toMatchObject({ key: "multishot-effect", speed: 500 });
        // Warden -> Knight must clear it.
        player.applyAscension({ class: "knight", second: "Warrior" });
        expect(player.attack_projectile).toBeUndefined();
        player.applyAscension({ class: "enchanter", second: "Mage" });
        expect(player.attack_projectile).toBeDefined();
    });

    it("clears a Ranger's arrow for Assassin and restores the base attack on reset", () => {
        const player = makePlayer();
        const arrow = { key: "multishot-effect", frame: 0, speed: 500 };
        player.classification = "ranger";
        player.base_resource_type = "Energy";
        player.base_attack_projectile = arrow;
        player.attack_projectile = arrow;
        player.applyAscension({ class: "assassin", second: "Occultist" });
        expect(player.attack_projectile).toBeUndefined();
        player.applyAscension(null);
        expect(player.attack_projectile).toBe(arrow);
    });

    it("does nothing on a destroyed player", () => {
        const player = makePlayer();
        player.scene = undefined;
        player.applyAscension({ class: "enchanter", second: "Mage" });

        expect(player.createAnimations).not.toHaveBeenCalled();
        expect(AssignResource).not.toHaveBeenCalled();
    });
});

describe("Player ascension subscription", () => {
    let player: PlayerUnderTest;
    let apply: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        store.dispatch(selectCharacter("Mage"));
        store.dispatch(
            loadGame({
                character: "Warrior",
                level: { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 },
                ascension: null,
            })
        );
        player = makePlayer();
        apply = vi.spyOn(player, "applyAscension");
        player.watchAscension();
    });

    afterEach(() => {
        player.subscriptions.forEach((unsubscribe) => unsubscribe());
        store.dispatch(selectCharacter("Mage"));
    });

    it("applies an ascension change straight away (texture key + resource type)", () => {
        expect(apply).not.toHaveBeenCalled();

        store.dispatch(godModeAscend("Ranger"));

        expect(apply).toHaveBeenCalledWith({ class: "warden", second: "Ranger" });
        expect(player.createAnimations).toHaveBeenCalledWith("warden");
        expect(player.resource.name).toBe("energy");
    });

    it("cleanup releases the subscription", () => {
        // cleanup() runs every stored unsubscribe; the ascension one is among them.
        expect(player.subscriptions).toHaveLength(1);
        player.subscriptions.forEach((unsubscribe) => unsubscribe());

        store.dispatch(godModeAscend("Ranger"));

        expect(apply).not.toHaveBeenCalled();
    });
});
