import { describe, it, expect, vi } from "vitest";
import { Display, type Scene } from "phaser";
import SpellButton, { BUTTON_SCALE, SWAP_POP_MS, SWAP_POP_SCALE } from "./SpellButton";
import { HUD_LAYOUT } from "./HUD";

// SpellButton owns the spell's HUD input bindings (pointer events on its
// sprite + the hotkey on the scene keyboard). Like the other lifecycle tests,
// it is exercised against the real prototype with a constructor-free fake so
// no Phaser boot is needed.

interface ButtonUnderTest {
    sprite: {
        on: ReturnType<typeof vi.fn>;
        off: ReturnType<typeof vi.fn>;
        setTint: ReturnType<typeof vi.fn>;
        setAlpha: ReturnType<typeof vi.fn>;
    };
    text: {
        setVisible: ReturnType<typeof vi.fn>;
        setText: ReturnType<typeof vi.fn>;
    };
    scene: { input: { keyboard: { on: ReturnType<typeof vi.fn>; off: ReturnType<typeof vi.fn> } } };
    hud: { on: ReturnType<typeof vi.fn>; off: ReturnType<typeof vi.fn> };
    hotkey: string;
    onPress: ReturnType<typeof vi.fn>;
    handlePress(): void;
    setEvents(state: "on" | "off"): void;
    setEnabled(enabled: boolean): void;
    over(): void;
    out(): void;
    primedTint(): void;
    clearPrimed(): void;
    showCooldown(): void;
    setCooldownText(seconds: number): void;
    hideCooldown(): void;
    cleanup(): void;
    destroy(): void;
    align(): void;
}

function makeButton(): ButtonUnderTest {
    const button = Object.create(SpellButton.prototype) as ButtonUnderTest;
    button.sprite = {
        on: vi.fn(),
        off: vi.fn(),
        setTint: vi.fn(),
        setAlpha: vi.fn(),
    };
    button.text = {
        setVisible: vi.fn(),
        setText: vi.fn(),
    };
    button.scene = { input: { keyboard: { on: vi.fn(), off: vi.fn() } } };
    button.hud = { on: vi.fn(), off: vi.fn() };
    button.hotkey = "ONE";
    button.onPress = vi.fn();
    return button;
}

describe("SpellButton.setEvents", () => {
    it("registers pointer and hotkey listeners when turned on", () => {
        const button = makeButton();

        button.setEvents("on");

        expect(button.sprite.on).toHaveBeenCalledWith(
            "pointerover",
            SpellButton.prototype.over,
            button
        );
        expect(button.sprite.on).toHaveBeenCalledWith(
            "pointerout",
            SpellButton.prototype.out,
            button
        );
        expect(button.sprite.on).toHaveBeenCalledWith(
            "pointerdown",
            SpellButton.prototype.handlePress,
            button
        );
        expect(button.scene.input.keyboard.on).toHaveBeenCalledWith(
            "keydown-ONE",
            SpellButton.prototype.handlePress,
            button
        );
    });

    it("removes the same listeners when turned off", () => {
        const button = makeButton();

        button.setEvents("off");

        expect(button.sprite.off).toHaveBeenCalledWith(
            "pointerdown",
            SpellButton.prototype.handlePress,
            button
        );
        expect(button.scene.input.keyboard.off).toHaveBeenCalledWith(
            "keydown-ONE",
            SpellButton.prototype.handlePress,
            button
        );
    });
});

describe("SpellButton.cleanup", () => {
    it("removes all input listeners", () => {
        const button = makeButton();

        button.cleanup();

        expect(button.sprite.off).toHaveBeenCalledWith(
            "pointerover",
            SpellButton.prototype.over,
            button
        );
        expect(button.sprite.off).toHaveBeenCalledWith(
            "pointerout",
            SpellButton.prototype.out,
            button
        );
        expect(button.sprite.off).toHaveBeenCalledWith(
            "pointerdown",
            SpellButton.prototype.handlePress,
            button
        );
        expect(button.scene.input.keyboard.off).toHaveBeenCalledWith(
            "keydown-ONE",
            SpellButton.prototype.handlePress,
            button
        );
    });

    it("stops following HUD re-layouts", () => {
        const button = makeButton();

        button.cleanup();
        button.cleanup();

        expect(button.hud.off).toHaveBeenCalledWith(
            HUD_LAYOUT,
            SpellButton.prototype.align,
            button
        );
    });
});

describe("SpellButton.destroy", () => {
    it("releases its listeners and destroys the icon and countdown text", () => {
        const button = makeButton();
        const spriteDestroy = vi.fn();
        const textDestroy = vi.fn();
        Object.assign(button.sprite, { destroy: spriteDestroy });
        Object.assign(button.text, { destroy: textDestroy });

        button.destroy();

        expect(button.scene.input.keyboard.off).toHaveBeenCalledWith(
            "keydown-ONE",
            SpellButton.prototype.handlePress,
            button
        );
        expect(button.hud.off).toHaveBeenCalledWith(
            HUD_LAYOUT,
            SpellButton.prototype.align,
            button
        );
        expect(spriteDestroy).toHaveBeenCalled();
        expect(textDestroy).toHaveBeenCalled();
    });
});

describe("SpellButton presentation", () => {
    it("invokes the owner's onPress callback when pressed", () => {
        const button = makeButton();

        button.handlePress();

        expect(button.onPress).toHaveBeenCalledTimes(1);
    });

    it("dims and brightens the sprite with enabled state", () => {
        const button = makeButton();

        button.setEnabled(true);
        expect(button.sprite.setAlpha).toHaveBeenCalledWith(1);

        button.setEnabled(false);
        expect(button.sprite.setAlpha).toHaveBeenCalledWith(0.4);
    });

    it("keeps the primed tint green through hover exit until the prime is cleared", () => {
        const button = makeButton();

        button.primedTint();
        button.out();

        expect(button.sprite.setTint).toHaveBeenNthCalledWith(1, 0x55ff55);
        expect(button.sprite.setTint).toHaveBeenCalledTimes(1);

        button.clearPrimed();

        expect(button.sprite.setTint).toHaveBeenNthCalledWith(2);
    });

    it("clears a normal hover tint on pointer exit when not primed", () => {
        const button = makeButton();

        button.over();
        button.out();

        expect(button.sprite.setTint).toHaveBeenNthCalledWith(1, 0x55ff55);
        expect(button.sprite.setTint).toHaveBeenNthCalledWith(2);
    });

    it("shows, updates and hides the cooldown text", () => {
        const button = makeButton();

        button.showCooldown();
        expect(button.text.setVisible).toHaveBeenCalledWith(true);

        button.setCooldownText(3);
        expect(button.text.setText).toHaveBeenCalledWith("3");

        button.hideCooldown();
        expect(button.text.setVisible).toHaveBeenCalledWith(false);
    });
});

// A chainable stand-in for a Phaser game object: every setter records its
// call and returns the object so the constructor's fluent chains work.
function makeChainable() {
    const obj = {
        setInteractive: vi.fn(),
        setDepth: vi.fn(),
        setAlpha: vi.fn(),
        setScale: vi.fn(),
        setScrollFactor: vi.fn(),
        setOrigin: vi.fn(),
        setVisible: vi.fn(),
    };
    for (const fn of Object.values(obj)) fn.mockReturnValue(obj);
    return obj;
}

describe("SpellButton construction", () => {
    it("pins the cooldown text to the camera like its icon", () => {
        // The biome camera follows the player, so HUD elements must use
        // scroll factor 0 — otherwise the cooldown text renders in world
        // space and scrolls off-screen while the icon stays put.
        const sprite = makeChainable();
        const text = makeChainable();
        const scene = {
            add: { sprite: vi.fn(() => sprite), bitmapText: vi.fn(() => text) },
            depth_group: { UI: 10 },
            UI: { frames: [{}], on: vi.fn(), off: vi.fn() },
        } as unknown as Scene;
        const bottomLeft = vi
            .spyOn(Display.Align.In, "BottomLeft")
            .mockImplementation(() => sprite as never);
        const center = vi.spyOn(Display.Align.In, "Center").mockImplementation(() => text as never);

        const button = new SpellButton({
            scene,
            icon_name: "fireball",
            slot: 0,
            hotkey: "ONE",
            cooldown: 5,
            onPress: vi.fn(),
        });

        expect(button.text).toBe(text);
        expect(text.setScrollFactor).toHaveBeenCalledWith(0);
        expect(sprite.setScrollFactor).toHaveBeenCalledWith(0);
        expect(text.setDepth).toHaveBeenCalledWith(10);
        expect(text.setVisible).toHaveBeenCalledWith(false);

        bottomLeft.mockRestore();
        center.mockRestore();
    });

    it("re-aligns to its frame slot on every HUD layout", () => {
        const sprite = makeChainable();
        const text = makeChainable();
        const frames = [{}, {}];
        const hud = { frames, on: vi.fn(), off: vi.fn() };
        const scene = {
            add: { sprite: vi.fn(() => sprite), bitmapText: vi.fn(() => text) },
            depth_group: { UI: 10 },
            UI: hud,
        } as unknown as Scene;
        const bottomLeft = vi
            .spyOn(Display.Align.In, "BottomLeft")
            .mockImplementation(() => sprite as never);
        const center = vi.spyOn(Display.Align.In, "Center").mockImplementation(() => text as never);

        const button = new SpellButton({
            scene,
            icon_name: "fireball",
            slot: 1,
            hotkey: "TWO",
            cooldown: 5,
            onPress: vi.fn(),
        });

        expect(hud.on).toHaveBeenCalledWith(HUD_LAYOUT, SpellButton.prototype.align, button);
        bottomLeft.mockClear();
        const [, relayout, context] = hud.on.mock.calls[0]!;
        relayout.call(context);
        expect(bottomLeft).toHaveBeenCalledWith(sprite, frames[1]);

        bottomLeft.mockRestore();
        center.mockRestore();
    });
});

// Two-state slot switch (#739): the icon swaps with a 0.3 s pop — grow, swap
// the frame at full size, settle back to the resting scale.
describe("SpellButton.swapIcon", () => {
    interface PopConfig {
        targets: unknown;
        scale: number;
        duration: number;
        yoyo: boolean;
        onYoyo(): void;
        onComplete(): void;
    }

    function makeSwappable() {
        const button = Object.create(SpellButton.prototype) as SpellButton;
        const sprite = { setFrame: vi.fn(), setScale: vi.fn(), off: vi.fn() };
        const pops: { config: PopConfig; stop: ReturnType<typeof vi.fn> }[] = [];
        const align = vi.fn();
        Object.assign(button, {
            sprite,
            align,
            hud: { off: vi.fn() },
            hotkey: "ONE",
            scene: {
                input: { keyboard: { off: vi.fn() } },
                tweens: {
                    add: vi.fn((config: PopConfig) => {
                        const pop = { config, stop: vi.fn() };
                        pops.push(pop);
                        return pop;
                    }),
                },
            },
        });
        return { button, sprite, pops, align };
    }

    it("pops up and back in 0.3 s, swapping the frame at full size", () => {
        const { button, sprite, pops, align } = makeSwappable();

        button.swapIcon("icon-b");

        expect(pops).toHaveLength(1);
        expect(pops[0]!.config).toMatchObject({
            targets: sprite,
            scale: BUTTON_SCALE * SWAP_POP_SCALE,
            yoyo: true,
        });
        // Half up, half back: 0.3 s in all.
        expect(pops[0]!.config.duration * 2).toBe(SWAP_POP_MS);
        expect(SWAP_POP_MS).toBe(300);
        expect(sprite.setFrame).not.toHaveBeenCalled();

        pops[0]!.config.onYoyo();
        expect(sprite.setFrame).toHaveBeenCalledWith("icon-b");

        pops[0]!.config.onComplete();
        expect(sprite.setScale).toHaveBeenLastCalledWith(BUTTON_SCALE);
        expect(align).toHaveBeenCalled();
    });

    it("settles a running pop on its icon before starting the next", () => {
        const { button, sprite, pops } = makeSwappable();
        button.swapIcon("icon-b");

        button.swapIcon("icon-a");

        expect(pops[0]!.stop).toHaveBeenCalled();
        expect(sprite.setFrame).toHaveBeenCalledWith("icon-b");
        expect(sprite.setScale).toHaveBeenLastCalledWith(BUTTON_SCALE);
        expect(pops).toHaveLength(2);
    });

    it("stops a running pop in cleanup(), idempotently", () => {
        const { button, pops } = makeSwappable();
        button.swapIcon("icon-b");

        button.cleanup();
        button.cleanup();

        expect(pops[0]!.stop).toHaveBeenCalledTimes(1);
    });
});
