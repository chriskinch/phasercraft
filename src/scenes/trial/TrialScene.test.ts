import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { Events } from "phaser";
import TrialScene, { TRIAL_END_DELAY_MS } from "./TrialScene";
import store from "@store";
import { ascend, setCurrentArea } from "@store/gameReducer";

vi.mock("@scenes/pixelFonts", () => ({ addBanner: vi.fn(() => ({})) }));

// Win / death / leave flow and the shutdown release, on a constructor-free
// scene (the Phase 2 entity-seam convention) rather than a booted Phaser.

interface SceneUnderTest {
    config: { type?: string };
    second: string;
    outcome: string | null;
    boss?: object;
    player: { cleanup: ReturnType<typeof vi.fn> };
    UI: { cleanup: ReturnType<typeof vi.fn> };
    events: Events.EventEmitter;
    input: { off: ReturnType<typeof vi.fn> };
    physics: { pause: ReturnType<typeof vi.fn> };
    enemies: { runChildUpdate: boolean };
    scene: { start: ReturnType<typeof vi.fn> };
    time: { delayedCall: ReturnType<typeof vi.fn> };
    add: { container: ReturnType<typeof vi.fn> };
    zone: object;
    depth_group: Record<string, number>;
    end_timer?: { remove: ReturnType<typeof vi.fn> };
    travel_subscription?: ReturnType<typeof vi.fn>;
    release_safe_zone?: ReturnType<typeof vi.fn>;
    init(config: object): void;
    onEnemyDead(enemy: object): void;
    onPlayerDead(): void;
    leave(outcome: string): void;
    shutdown(): void;
}

function makeScene() {
    const scene = Object.create(TrialScene.prototype) as SceneUnderTest;
    const timer = { remove: vi.fn() };
    const delayed: (() => void)[] = [];
    const container = {
        setDepth: vi.fn().mockReturnThis(),
        setScrollFactor: vi.fn().mockReturnThis(),
        add: vi.fn(),
    };
    Object.assign(scene, {
        config: { type: "Warrior" },
        second: "Cleric",
        outcome: null,
        boss: { id: "boss" },
        player: { cleanup: vi.fn() },
        UI: { cleanup: vi.fn() },
        events: new Events.EventEmitter(),
        input: { off: vi.fn() },
        physics: { pause: vi.fn() },
        enemies: { runChildUpdate: true },
        scene: { start: vi.fn() },
        time: {
            delayedCall: vi.fn((_ms: number, fn: () => void) => {
                delayed.push(fn);
                return timer;
            }),
        },
        add: { container: vi.fn(() => container) },
        zone: { x: 0, y: 0, width: 100, height: 100 },
        depth_group: { TOP: 99999 },
    });
    return { scene, timer, delayed };
}

let dispatched: { type: string; payload?: unknown }[];

beforeEach(() => {
    dispatched = [];
    vi.spyOn(store, "dispatch").mockImplementation((action) => {
        dispatched.push(action as { type: string });
        return action;
    });
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe("TrialScene.init", () => {
    it("keeps the pick and does not forward it (or arrival) to the town", () => {
        const { scene } = makeScene();
        scene.init({ type: "Mage", second: "Ranger", arrival: "altar" });

        expect(scene.second).toBe("Ranger");
        expect(scene.config).toEqual({ type: "Mage" });
    });

    it("refuses to start without a pick", () => {
        const { scene } = makeScene();
        expect(() => scene.init({ type: "Mage" })).toThrow();
    });
});

describe("TrialScene win", () => {
    it("dispatches ascend(pick) when the boss dies, then returns to town", () => {
        const { scene, delayed } = makeScene();

        scene.onEnemyDead(scene.boss!);

        expect(dispatched).toContainEqual(ascend("Cleric"));
        expect(scene.time.delayedCall).toHaveBeenCalledWith(
            TRIAL_END_DELAY_MS,
            expect.any(Function)
        );
        expect(scene.scene.start).not.toHaveBeenCalled();

        delayed[0]!();
        expect(dispatched).toContainEqual(setCurrentArea("town"));
        expect(scene.scene.start).toHaveBeenCalledWith("TownScene", {
            type: "Warrior",
            arrival: "altar",
        });
    });

    it("ignores any other enemy's death and a second boss death", () => {
        const { scene } = makeScene();

        scene.onEnemyDead({});
        expect(dispatched).toEqual([]);

        scene.onEnemyDead(scene.boss!);
        scene.onEnemyDead(scene.boss!);
        expect(dispatched.filter((a) => a.type === ascend.type)).toHaveLength(1);
    });
});

describe("TrialScene death", () => {
    it("returns to town without ascending", () => {
        const { scene, delayed } = makeScene();

        scene.onPlayerDead();
        delayed[0]!();

        expect(dispatched.some((a) => a.type === ascend.type)).toBe(false);
        expect(scene.physics.pause).toHaveBeenCalled();
        expect(scene.scene.start).toHaveBeenCalledWith("TownScene", {
            type: "Warrior",
            arrival: "altar",
        });
    });

    it("a boss death after the player died does not ascend", () => {
        const { scene } = makeScene();

        scene.onPlayerDead();
        scene.onEnemyDead(scene.boss!);

        expect(dispatched.some((a) => a.type === ascend.type)).toBe(false);
    });
});

describe("TrialScene leave (forfeit)", () => {
    it("returns to town at once without ascending", () => {
        const { scene } = makeScene();

        scene.leave("left");

        expect(dispatched.some((a) => a.type === ascend.type)).toBe(false);
        expect(scene.scene.start).toHaveBeenCalledTimes(1);
    });
});

describe("TrialScene.shutdown", () => {
    it("skips a construct group already destroyed by Phaser", () => {
        const { scene } = makeScene();
        const getChildren = vi.fn(() => {
            throw new Error("destroyed group");
        });
        Object.assign(scene, { constructs: { scene: undefined, getChildren } });
        expect(() => scene.shutdown()).not.toThrow();
        expect(getChildren).not.toHaveBeenCalled();
    });

    it("releases listeners, the end timer and the travel subscription", () => {
        const { scene, timer } = makeScene();
        const unsubscribe = vi.fn();
        const release = vi.fn();
        scene.travel_subscription = unsubscribe;
        scene.release_safe_zone = release;
        scene.events.on("enemy:dead", scene.onEnemyDead, scene);
        scene.events.once("player:dead", scene.onPlayerDead, scene);
        scene.end_timer = timer;

        scene.shutdown();

        expect(scene.events.listenerCount("enemy:dead")).toBe(0);
        expect(scene.events.listenerCount("player:dead")).toBe(0);
        expect(timer.remove).toHaveBeenCalledTimes(1);
        expect(unsubscribe).toHaveBeenCalledTimes(1);
        expect(release).toHaveBeenCalledTimes(1);
        expect(scene.UI.cleanup).toHaveBeenCalled();
        expect(scene.player.cleanup).toHaveBeenCalled();
        expect(scene.input.off).toHaveBeenCalledWith("pointerdown");
    });

    it("is idempotent", () => {
        const { scene, timer } = makeScene();
        const unsubscribe = vi.fn();
        scene.travel_subscription = unsubscribe;
        scene.end_timer = timer;

        scene.shutdown();
        scene.shutdown();

        expect(unsubscribe).toHaveBeenCalledTimes(1);
        expect(timer.remove).toHaveBeenCalledTimes(1);
    });
});
