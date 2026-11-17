// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { Scene } from "phaser";
import type Player from "@entities/Player/Player";
import SecondDawnVfx from "./SecondDawnVfx";

function setup() {
    const images = Array.from({ length: 2 }, () => {
        const image = {
            setFrame: vi.fn(),
            setDisplayOrigin: vi.fn(),
            destroy: vi.fn(),
        };
        image.setFrame.mockReturnValue(image);
        image.setDisplayOrigin.mockReturnValue(image);
        return image;
    });
    const label = {
        width: 80,
        height: 16,
        setOrigin: vi.fn(),
        setTint: vi.fn(),
        setVisible: vi.fn(),
        setText: vi.fn(),
        setAlpha: vi.fn(),
        setY: vi.fn(),
        setX: vi.fn(),
        setDepth: vi.fn(),
        destroy: vi.fn(),
    };
    for (const method of [
        label.setOrigin,
        label.setTint,
        label.setVisible,
        label.setText,
        label.setAlpha,
        label.setY,
        label.setX,
        label.setDepth,
        label.destroy,
    ])
        method.mockReturnValue(label);
    let index = 0;
    const tweens: {
        config: { targets: { cast: number; burst: number }; onUpdate(): void; onComplete?(): void };
        remove: ReturnType<typeof vi.fn>;
    }[] = [];
    const scene = {
        depth_group: { UI: 1000 },
        cameras: { main: { worldView: { top: 0, bottom: 412, left: 0, right: 915 } } },
        add: { image: () => images[index++], bitmapText: () => label },
        tweens: {
            add: (config: {
                targets: { cast: number; burst: number };
                onUpdate(): void;
                onComplete?(): void;
            }) => {
                const tween = { config, remove: vi.fn() };
                tweens.push(tween);
                return tween;
            },
        },
    } as unknown as Scene;
    const player = { x: 336, y: 187, addAt: vi.fn(), add: vi.fn() } as unknown as Player;
    return { vfx: new SecondDawnVfx(scene, player), images, tweens, player, label };
}

describe("Second Dawn visual lifecycle", () => {
    it("keeps the sun behind the hero and releases both layers and the cast tween on expiry", () => {
        const { vfx, images, tweens, player, label } = setup();
        expect(player.addAt).toHaveBeenCalledWith(images[0], 0);
        expect(player.add).toHaveBeenCalledWith(images[1]);
        expect(player.add).not.toHaveBeenCalledWith(label);
        expect(label.setDepth).toHaveBeenCalledWith(999);
        vfx.cleanup();
        vfx.cleanup();
        expect(tweens[0]!.remove).toHaveBeenCalledOnce();
        for (const g of images) expect(g.destroy).toHaveBeenCalledOnce();
        const draws = images[0]!.setFrame.mock.calls.length;
        tweens[0]!.config.targets.cast = 0.8;
        tweens[0]!.config.onUpdate();
        expect(images[0]!.setFrame).toHaveBeenCalledTimes(draws);
    });
    it("replaces the cast tween on trigger and cleans itself at animation completion", () => {
        const { vfx, images, tweens, label } = setup();
        vfx.trigger(0.54);
        expect(label.setText).toHaveBeenCalledWith("+54% HP");
        expect(tweens[0]!.remove).toHaveBeenCalledOnce();
        expect(tweens).toHaveLength(2);
        tweens[1]!.config.onComplete?.();
        vfx.cleanup();
        expect(tweens[1]!.remove).toHaveBeenCalledOnce();
        expect(label.destroy).toHaveBeenCalledOnce();
        for (const g of images) expect(g.destroy).toHaveBeenCalledOnce();
    });
});

it("keeps a top-edge healing cue visible below the player instead of clipping above the screen", () => {
    const { vfx, player, label } = setup();
    player.y = 32;
    vfx.trigger();
    const y = label.setY.mock.lastCall![0];
    expect(y - label.height / 2).toBeGreaterThanOrEqual(8);
    expect(y + label.height / 2).toBeLessThanOrEqual(412 - 8);
    expect(y).toBeGreaterThan(player.y + 40);
});

it.each([16, 899])("keeps the complete healing label onscreen at horizontal edge x=%s", (x) => {
    const { vfx, player, label } = setup();
    player.x = x;
    vfx.trigger();
    const centre = label.setX.mock.lastCall![0];
    expect(centre - label.width / 2).toBeGreaterThanOrEqual(8);
    expect(centre + label.width / 2).toBeLessThanOrEqual(915 - 8);
});

it("holds the armed pose, then plays all five trigger poses without wrapping or leaving text on the clear frame", () => {
    const { vfx, images, tweens, label } = setup();
    const cast = tweens[0]!.config;
    for (const progress of [0, 0.2, 0.4, 0.6, 0.8, 1, 1]) {
        cast.targets.cast = progress;
        cast.onUpdate();
    }
    for (const image of images)
        expect(image.setFrame.mock.calls.map(([frame]) => frame)).toEqual([0, 1, 2, 3, 4]);
    vfx.trigger();
    expect(label.setVisible).toHaveBeenLastCalledWith(false);
    const burst = tweens[1]!.config;
    burst.targets.burst = 0.25;
    burst.onUpdate();
    expect(label.setVisible).toHaveBeenLastCalledWith(true);
    for (const progress of [0.4, 0.7, 0.9, 1]) {
        burst.targets.burst = progress;
        burst.onUpdate();
    }
    for (const image of images)
        expect(image.setFrame.mock.calls.map(([frame]) => frame)).toEqual([
            0, 1, 2, 3, 4, 5, 6, 7, 8, 9,
        ]);
    expect(label.setVisible).toHaveBeenLastCalledWith(false);
});
