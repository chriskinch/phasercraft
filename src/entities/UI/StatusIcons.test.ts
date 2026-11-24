import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import StatusIcons, { STATUS_ATLAS, baneIcon, boonIcon } from "./StatusIcons";
import type { ActiveBane } from "./baneDefs";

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

    it("draws every bane and control kind from its own 16px frame, boons at half size", () => {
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
            expect(frames.get(baneIcon(kind).frame)).toMatchObject({ w: 16, h: 16 });
        }
        expect(boonIcon("icon_0030_focus")).toEqual({
            key: "icon",
            frame: "icon_0030_focus",
            scale: 0.5,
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
