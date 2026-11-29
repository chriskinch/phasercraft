import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import StatusIcons, { STATUS_ATLAS, baneIcon, boonIcon, stackIcon } from "./StatusIcons";
import { SCHOOL_ICON_FRAMES } from "@ui/components/atoms/PassiveIcon";
import type { ActiveBane, ActiveBoon, ActiveStack } from "./baneDefs";

// Constructor-free fake on the real prototype; the scene factory is stubbed.
function makeRow() {
    const row = Object.create(StatusIcons.prototype) as StatusIcons<ActiveBane>;
    const icons: Array<{ x: number; frame: string; setScale: ReturnType<typeof vi.fn> }> = [];
    const image = vi.fn((x: number, _y: number, _key: string, frame: string) => {
        const icon = {
            x,
            frame,
            setOrigin: () => icon,
            setScale: vi.fn(() => icon),
        };
        icons.push(icon);
        return icon;
    });
    Object.assign(row, {
        scene: { add: { image } },
        subscriptions: [],
        iconFor: ({ kind }: ActiveBane) => baneIcon(kind),
        removeAll: vi.fn(),
        add: vi.fn(),
    });
    return { row, icons, image };
}

// The boon row: boons, then Devotion's icon with its stack badge.
function makeBoonRow() {
    const row = Object.create(StatusIcons.prototype) as StatusIcons<ActiveBoon | ActiveStack>;
    const images: Array<{ x: number; key: string; frame: string; scale?: number }> = [];
    const texts: Array<{ x: number; y: number; text: string; tint?: number; size: number }> = [];
    Object.assign(row, {
        scene: {
            add: {
                image: (x: number, _y: number, key: string, frame: string) => {
                    const image = { x, key, frame, scale: undefined as number | undefined };
                    images.push(image);
                    const chain = {
                        setOrigin: () => chain,
                        setScale: (scale: number) => ((image.scale = scale), chain),
                    };
                    return chain;
                },
                bitmapText: (x: number, y: number, _font: string, text: string, size: number) => {
                    const label = { x, y, text, size, tint: undefined as number | undefined };
                    texts.push(label);
                    const chain = {
                        setOrigin: () => chain,
                        setTint: (tint: number) => ((label.tint = tint), chain),
                    };
                    return chain;
                },
            },
        },
        subscriptions: [],
        iconFor: (entry: ActiveBoon | ActiveStack) =>
            "stacks" in entry ? stackIcon(entry) : boonIcon(entry.icon),
        removeAll: vi.fn(),
        add: vi.fn(),
    });
    return { row, images, texts };
}

describe("StatusIcons stack badge", () => {
    it("draws Devotion after the boons with the light school frame at 24px", () => {
        const { row, images } = makeBoonRow();
        row.render([
            { icon: "icon_0030_focus", durationMs: 1, expiresAt: 1 },
            { passive: "Devotion", stacks: 2 },
        ]);
        expect(images.map((i) => i.key)).toEqual(["icon", "crafting"]);
        expect(images[1]).toMatchObject({ frame: SCHOOL_ICON_FRAMES.light.frame, scale: 1.5 });
        expect(images[1]!.x).toBeGreaterThan(images[0]!.x);
    });

    it("badges the count: four black offset copies under one white, bottom-right", () => {
        const { row, texts } = makeBoonRow();
        row.render([{ passive: "Devotion", stacks: 3 }]);
        expect(texts.map((t) => t.text)).toEqual(["3", "3", "3", "3", "3"]);
        expect(texts.map((t) => t.tint)).toEqual([0, 0, 0, 0, 0xffffff]);
        expect(
            new Set(texts.slice(0, 4).map((t) => `${t.x - texts[4]!.x},${t.y - texts[4]!.y}`))
        ).toEqual(new Set(["-1,0", "1,0", "0,-1", "0,1"]));
        // Anchored at the icon's bottom-right corner (24px icon, centred on y 0).
        expect(texts[4]).toMatchObject({ x: 24, y: 12, size: 16 });
    });

    it("has no icon or badge at 0 stacks (an empty mirror)", () => {
        const { row, images, texts } = makeBoonRow();
        row.render([]);
        expect(images).toEqual([]);
        expect(texts).toEqual([]);
    });

    it("puts the badge in the row so removeAll(true) releases it", () => {
        const { row } = makeBoonRow();
        row.render([{ passive: "Devotion", stacks: 1 }]);
        // 1 icon + 4 outline copies + 1 white count.
        expect(row.add).toHaveBeenCalledTimes(6);
        expect(row.removeAll).toHaveBeenCalledWith(true);
    });
});

describe("StatusIcons.render", () => {
    it("draws one atlas icon per entry, left to right", () => {
        const { row, icons, image } = makeRow();
        row.render([
            { kind: "poison", durationMs: 1, expiresAt: 1 },
            { kind: "stun", durationMs: 1, expiresAt: 1 },
        ]);
        expect(row.removeAll).toHaveBeenCalledWith(true);
        expect(image).toHaveBeenCalledWith(0, 0, STATUS_ATLAS, "poison");
        expect(icons.map((i) => i.frame)).toEqual(["poison", "stun"]);
        expect(icons[1]!.x).toBeGreaterThan(0);
        expect(icons[0]!.setScale).toHaveBeenCalledWith(1);
    });

    it("draws every bane and control kind from its own 24px frame, boons at 24px too", () => {
        const atlas = JSON.parse(
            readFileSync("public/graphics/atlas/atlas-status.json", "utf8")
        ) as { frames: { filename: string; frame: { w: number; h: number } }[] };
        const frames = new Map(atlas.frames.map((f) => [f.filename, f.frame]));
        for (const kind of [
            "poison",
            "burn",
            "slow",
            "weaken",
            "stun",
            "root",
            "frozen",
        ] as const) {
            expect(frames.get(baneIcon(kind).frame)).toMatchObject({ w: 24, h: 24 });
        }
        expect(boonIcon("icon_0030_focus")).toEqual({
            key: "icon",
            frame: "icon_0030_focus",
            scale: 0.75,
        });
    });

    it("clears the row when nothing is active", () => {
        const { row, icons } = makeRow();
        row.render([]);
        expect(row.removeAll).toHaveBeenCalledWith(true);
        expect(icons).toEqual([]);
    });

    it("cleanup releases its store subscription, idempotently", () => {
        const { row } = makeRow();
        const unsubscribe = vi.fn();
        row.subscriptions = [unsubscribe];
        row.cleanup();
        row.cleanup();
        expect(unsubscribe).toHaveBeenCalledTimes(1);
    });
});
