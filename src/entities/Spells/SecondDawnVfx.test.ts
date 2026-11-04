import { describe, expect, it, vi } from "vitest";
import type { Scene } from "phaser";
import type Player from "@entities/Player/Player";
import SecondDawnVfx from "./SecondDawnVfx";

function setup() {
    const graphics = Array.from({ length: 2 }, () => {
        const g = {
            clear: vi.fn(),
            lineStyle: vi.fn(),
            strokeEllipse: vi.fn(),
            lineBetween: vi.fn(),
            fillStyle: vi.fn(),
            fillRect: vi.fn(),
            fillTriangle: vi.fn(),
            destroy: vi.fn(),
        };
        for (const method of [
            g.clear,
            g.lineStyle,
            g.strokeEllipse,
            g.lineBetween,
            g.fillStyle,
            g.fillRect,
            g.fillTriangle,
        ])
            method.mockReturnValue(g);
        return g;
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
        config: { onUpdate(): void; onComplete?(): void };
        remove: ReturnType<typeof vi.fn>;
    }[] = [];
    const scene = {
        depth_group: { UI: 1000 },
        cameras: { main: { worldView: { top: 0, bottom: 412, left: 0, right: 915 } } },
        add: { graphics: () => graphics[index++], bitmapText: () => label },
        tweens: {
            add: (config: { onUpdate(): void; onComplete?(): void }) => {
                const tween = { config, remove: vi.fn() };
                tweens.push(tween);
                return tween;
            },
        },
    } as unknown as Scene;
    const player = { x: 336, y: 187, addAt: vi.fn(), add: vi.fn() } as unknown as Player;
    return { vfx: new SecondDawnVfx(scene, player), graphics, tweens, player, label };
}

describe("Second Dawn visual lifecycle", () => {
    it("keeps the sun behind the hero and releases both layers and the cast tween on expiry", () => {
        const { vfx, graphics, tweens, player, label } = setup();
        expect(player.addAt).toHaveBeenCalledWith(graphics[0], 0);
        expect(player.add).toHaveBeenCalledWith(graphics[1]);
        expect(player.add).not.toHaveBeenCalledWith(label);
        expect(label.setDepth).toHaveBeenCalledWith(999);
        vfx.cleanup();
        vfx.cleanup();
        expect(tweens[0].remove).toHaveBeenCalledOnce();
        for (const g of graphics) expect(g.destroy).toHaveBeenCalledOnce();
        const draws = graphics[0].clear.mock.calls.length;
        tweens[0].config.onUpdate();
        expect(graphics[0].clear).toHaveBeenCalledTimes(draws);
    });
    it("replaces the cast tween on trigger and cleans itself at animation completion", () => {
        const { vfx, graphics, tweens, label } = setup();
        vfx.trigger(0.54);
        expect(label.setText).toHaveBeenCalledWith("+54% HP");
        expect(tweens[0].remove).toHaveBeenCalledOnce();
        expect(tweens).toHaveLength(2);
        tweens[1].config.onComplete?.();
        vfx.cleanup();
        expect(tweens[1].remove).toHaveBeenCalledOnce();
        expect(label.destroy).toHaveBeenCalledOnce();
        for (const g of graphics) expect(g.destroy).toHaveBeenCalledOnce();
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
