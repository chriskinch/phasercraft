import { describe, expect, it, vi } from "vitest";
import type { GameObjects, Scene } from "phaser";
import { EFFECT_DEFS, type EffectId } from "@entities/Effects/effectDefs";
import { STATUS_FX, STATUS_FX_COLUMNS, STATUS_KINDS, statusFxFrames } from "@/config/statusFx";
import StatusOverlays, { statusKindsOf } from "./StatusOverlays";

const effects = (...ids: EffectId[]) => ids.map((id) => ({ def: EFFECT_DEFS[id] }));

function setup() {
    const made: Array<{ destroy: ReturnType<typeof vi.fn>; play: ReturnType<typeof vi.fn> }> = [];
    const known = new Set<string>();
    const scene = {
        add: {
            sprite: vi.fn(() => {
                const overlay = {
                    destroy: vi.fn(),
                    play: vi.fn(),
                    setScale: vi.fn().mockReturnThis(),
                };
                made.push(overlay);
                return overlay;
            }),
        },
        anims: {
            exists: (key: string) => known.has(key),
            create: vi.fn(({ key }: { key: string }) => known.add(key)),
            generateFrameNumbers: vi.fn(),
        },
    };
    const holder = { addAt: vi.fn(), getIndex: () => 0 };
    const sprite = { x: 0, y: 0, scaleX: 2, scaleY: 2 };
    const overlays = new StatusOverlays(
        scene as unknown as Scene,
        holder as unknown as GameObjects.Container,
        sprite as unknown as GameObjects.Sprite
    );
    return { overlays, scene, holder, made };
}

describe("statusKindsOf", () => {
    it.each<[EffectId, string[]]>([
        ["stun", ["stun"]],
        ["root", ["root"]],
        ["frozen", ["frozen"]],
        ["bane-slow", ["slow"]],
        ["bane-burn", ["burn"]],
        ["bane-poison", ["poison"]],
        ["bane-weaken", ["weaken"]],
        ["bleed", ["bleed"]],
        ["frostbolt", ["slow"]],
        ["thrall-slow", ["slow"]],
        ["haste", []],
        ["boon", []],
        ["doom", []],
        ["taunt", []],
    ])("%s shows %j", (id, kinds) => {
        expect(statusKindsOf(effects(id))).toEqual(kinds);
    });

    it("shows a kind once however many sources it has", () => {
        expect(statusKindsOf(effects("stun", "charge", "stun"))).toEqual(["stun"]);
    });
});

describe("status sheet", () => {
    it("gives every kind its own row of frames", () => {
        const all = STATUS_KINDS.flatMap(statusFxFrames);
        expect(new Set(all).size).toBe(all.length);
        for (const kind of STATUS_KINDS)
            expect(STATUS_FX[kind].frames).toBeLessThanOrEqual(STATUS_FX_COLUMNS);
    });
});

describe("StatusOverlays", () => {
    it("shows an overlay where its kind belongs and drops it when the effect ends", () => {
        const { overlays, holder, made } = setup();
        overlays.sync(effects("stun"));
        expect(overlays.showing()).toEqual([{ kind: "stun", anchor: "head" }]);
        // Just over the hero's own sprite.
        expect(holder.addAt).toHaveBeenCalledWith(made[0], 1);
        overlays.sync([]);
        expect(overlays.showing()).toEqual([]);
        expect(made[0]!.destroy).toHaveBeenCalledOnce();
    });

    it("keeps an overlay playing while others come and go", () => {
        const { overlays, made } = setup();
        overlays.sync(effects("bane-burn"));
        overlays.sync(effects("bane-burn", "root"));
        overlays.sync(effects("bane-burn"));
        expect(overlays.showing()).toEqual([{ kind: "burn", anchor: "body" }]);
        expect(made).toHaveLength(2);
        expect(made[0]!.play).toHaveBeenCalledOnce();
        expect(made[0]!.destroy).not.toHaveBeenCalled();
    });

    it("creates each animation once, and only root plays once and holds", () => {
        const { overlays, scene } = setup();
        overlays.sync(effects("root", "bane-slow"));
        overlays.sync([]);
        overlays.sync(effects("root"));
        expect(scene.anims.create).toHaveBeenCalledTimes(2);
        expect(scene.anims.create).toHaveBeenCalledWith(
            expect.objectContaining({ key: "status-fx-root", repeat: 0 })
        );
        expect(scene.anims.create).toHaveBeenCalledWith(
            expect.objectContaining({ key: "status-fx-slow", repeat: -1 })
        );
    });

    it("cleanup is idempotent and stops later syncs", () => {
        const { overlays, made } = setup();
        overlays.sync(effects("stun"));
        overlays.cleanup();
        overlays.cleanup();
        overlays.sync(effects("root"));
        expect(made).toHaveLength(1);
        expect(made[0]!.destroy).toHaveBeenCalledOnce();
        expect(overlays.showing()).toEqual([]);
    });
});
