import { GameObjects, Scene } from "phaser";
import mapStateToData from "@helpers/mapStateToData";
import type { ActiveBane, ActiveBoon, BaneKind, ControlKind } from "./baneDefs";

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
}

/** A bane or control state: its own 24px icon (atlas-status frames are named by kind). */
export const baneIcon = (kind: BaneKind | ControlKind): StatusIcon => ({
    key: STATUS_ATLAS,
    frame: kind,
    scale: 1,
});

/** A boon: its spell's 32px `atlas-icons` art, drawn at 24px. */
export const boonIcon = (frame: string): StatusIcon => ({ key: "icon", frame, scale: 0.75 });

/**
 * A row of 24px icons, one per entry of a read-only Redux mirror
 * (`game.playerBoons` or `game.playerBanes`), left to right. Lives in the HUD.
 */
class StatusIcons<T> extends GameObjects.Container {
    public subscriptions: Array<() => void> = [];

    constructor(
        scene: Scene,
        path: "playerBoons" | "playerBanes",
        private readonly iconFor: (entry: T) => StatusIcon
    ) {
        super(scene, 0, 0);
        this.subscriptions.push(mapStateToData(path, (entries) => this.render(entries as T[])));
    }

    render(entries: T[] = []): void {
        this.removeAll(true);
        entries.forEach((entry, i) => {
            const { key, frame, scale } = this.iconFor(entry);
            const icon = this.scene.add
                .image(i * (STATUS_ICON_SIZE + GAP), 0, key, frame)
                .setOrigin(0, 0.5)
                .setScale(scale);
            this.add(icon);
        });
    }

    // Idempotent; the store unsubscribes are scene-independent.
    cleanup(): void {
        this.subscriptions.forEach((unsubscribe) => unsubscribe());
        this.subscriptions = [];
    }
}

/** The buff row: each active boon's spell icon. */
export const boonIcons = (scene: Scene) =>
    new StatusIcons<ActiveBoon>(scene, "playerBoons", ({ icon }) => boonIcon(icon));

/** The debuff row: one icon per active bane or control kind. */
export const baneIcons = (scene: Scene) =>
    new StatusIcons<ActiveBane>(scene, "playerBanes", ({ kind }) => baneIcon(kind));

export default StatusIcons;
