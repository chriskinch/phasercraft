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
        setOrigin: vi.fn(),
        setTint: vi.fn(),
        setVisible: vi.fn(),
        setText: vi.fn(),
        setAlpha: vi.fn(),
        setY: vi.fn(),
        destroy: vi.fn(),
    };
    for (const method of Object.values(label)) method.mockReturnValue(label);
    let index = 0;
    const tweens: {
        config: { onUpdate(): void; onComplete?(): void };
        remove: ReturnType<typeof vi.fn>;
    }[] = [];
    const scene = {
        add: { graphics: () => graphics[index++], bitmapText: () => label },
        tweens: {
            add: (config: { onUpdate(): void; onComplete?(): void }) => {
                const tween = { config, remove: vi.fn() };
                tweens.push(tween);
                return tween;
            },
        },
    } as unknown as Scene;
    const player = { addAt: vi.fn(), add: vi.fn() } as unknown as Player;
    return { vfx: new SecondDawnVfx(scene, player), graphics, tweens, player, label };
}

describe("Second Dawn visual lifecycle", () => {
    it("keeps the sun behind the hero and releases both layers and the cast tween on expiry", () => {
        const { vfx, graphics, tweens, player } = setup();
        expect(player.addAt).toHaveBeenCalledWith(graphics[0], 0);
        expect(player.add).toHaveBeenCalledWith(graphics[1]);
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
