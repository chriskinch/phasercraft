import { GameObjects, Scene } from "phaser";
import mapStateToData from "@helpers/mapStateToData";
import { FONTS, pixelFontSize } from "@config/fonts";
import { passiveIcon } from "@/types/game";
import { SCHOOL_ICON_FRAMES } from "@ui/components/atoms/PassiveIcon";
import type { ActiveBane, ActiveBoon, ActiveStack, BaneKind, ControlKind } from "./baneDefs";

/** Texture key of the 24px status icon atlas (atlas-status), framed by kind. */
export const STATUS_ATLAS = "status";

/** Every icon in the status rows is drawn at 24×24. */
export const STATUS_ICON_SIZE = 24;
const GAP = 3;

/** An icon to draw: its texture, frame and the scale that brings it to 24px. */
export interface StatusIcon {
    key: string;
    frame: string;
    scale: number;
    /** A stack count drawn white with a black outline at the icon's bottom-right. */
    badge?: number;
}

/** A bane or control state: its own 24px icon (atlas-status frames are named by kind). */
export const baneIcon = (kind: BaneKind | ControlKind): StatusIcon => ({
    key: STATUS_ATLAS,
    frame: kind,
    scale: 1,
});

/** A boon: its spell's 32px `atlas-icons` art, drawn at 24px. */
export const boonIcon = (frame: string): StatusIcon => ({ key: "icon", frame, scale: 0.75 });

/** Texture key of the 16px crafting atlas (the passive-card icons). */
const CRAFTING_ATLAS = "crafting";
const CRAFTING_FRAME_SIZE = 16;

/** A stacking passive buff: its passive-card icon (16px) at 24px, with the stack count. */
export const stackIcon = ({ passive, stacks }: ActiveStack): StatusIcon => {
    const art = passiveIcon(passive);
    // Only epics (school icons) stack today; any other kind falls back to the light frame.
    const { frame } = SCHOOL_ICON_FRAMES[art.kind === "school" ? art.school : "light"];
    return {
        key: CRAFTING_ATLAS,
        frame,
        scale: STATUS_ICON_SIZE / CRAFTING_FRAME_SIZE,
        badge: stacks,
    };
};

/** One boon-row entry: an active boon, or a stacking passive buff after them. */
type BoonRowEntry = ActiveBoon | ActiveStack;
const iconForBoonRow = (entry: BoonRowEntry): StatusIcon =>
    "stacks" in entry ? stackIcon(entry) : boonIcon(entry.icon);

/**
 * A row of 24px icons, one per entry of a read-only Redux mirror
 * (`game.playerBoons` or `game.playerBanes`), left to right. Lives in the HUD.
 */
class StatusIcons<T> extends GameObjects.Container {
    public subscriptions: Array<() => void> = [];

    constructor(
        scene: Scene,
        paths: Array<"playerBoons" | "playerBanes" | "playerStacks">,
        private readonly iconFor: (entry: T) => StatusIcon
    ) {
        super(scene, 0, 0);
        // Several mirrors share one row: their entries concatenate in `paths` order.
        const latest: T[][] = paths.map(() => []);
        paths.forEach((path, i) =>
            this.subscriptions.push(
                mapStateToData(path, (entries) => {
                    latest[i] = (entries as T[] | undefined) ?? [];
                    this.render(latest.flat());
                })
            )
        );
    }

    render(entries: T[] = []): void {
        this.removeAll(true);
        entries.forEach((entry, i) => {
            const { key, frame, scale, badge } = this.iconFor(entry);
            const x = i * (STATUS_ICON_SIZE + GAP);
            const icon = this.scene.add.image(x, 0, key, frame).setOrigin(0, 0.5).setScale(scale);
            this.add(icon);
            if (badge) this.addBadge(x + STATUS_ICON_SIZE, STATUS_ICON_SIZE / 2, badge);
        });
    }

    // A white count over a black copy at each of four 1px offsets (an outline),
    // bottom-right anchored to the icon. Children of the row, so removeAll(true)
    // and cleanup() release them with the icons.
    private addBadge(right: number, bottom: number, count: number): void {
        const text = (dx: number, dy: number, tint: number) =>
            this.scene.add
                .bitmapText(right + dx, bottom + dy, FONTS.plain, String(count), pixelFontSize(2))
                .setOrigin(1, 1)
                .setTint(tint);
        for (const [dx, dy] of [
            [-1, 0],
            [1, 0],
            [0, -1],
            [0, 1],
        ] as const)
            this.add(text(dx, dy, 0x000000));
        this.add(text(0, 0, 0xffffff));
    }

    // Idempotent; the store unsubscribes are scene-independent.
    cleanup(): void {
        this.subscriptions.forEach((unsubscribe) => unsubscribe());
        this.subscriptions = [];
    }
}

/** The buff row: each active boon's spell icon, then stacking passive buffs (Devotion). */
export const boonIcons = (scene: Scene) =>
    new StatusIcons<BoonRowEntry>(scene, ["playerBoons", "playerStacks"], iconForBoonRow);

/** The debuff row: one icon per active bane or control kind. */
export const baneIcons = (scene: Scene) =>
    new StatusIcons<ActiveBane>(scene, ["playerBanes"], ({ kind }) => baneIcon(kind));

export default StatusIcons;
