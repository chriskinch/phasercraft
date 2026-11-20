import { GameObjects, Scene } from "phaser";
import mapStateToData from "@helpers/mapStateToData";
import type { ActiveBane, ActiveBoon, BaneKind, ControlKind } from "./baneDefs";

/** The `atlas-icons` frame shown for each player bane and control state (#639). */
export const BANE_ICONS: Readonly<Record<BaneKind | ControlKind, string>> = {
    poison: "icon_0024_poison",
    burn: "icon_0016_combust",
    slow: "icon_0002_slow",
    weaken: "icon_0028_enfeeble",
    stun: "icon_0010_confuse",
    root: "icon_0022_root",
    frozen: "icon_0011_freeze",
};

/** Native icons are 32px; the HUD rows draw them at 24px. */
export const STATUS_ICON_SCALE = 0.75;
export const STATUS_ICON_SIZE = 32 * STATUS_ICON_SCALE;
const GAP = 4;

/**
 * A row of `atlas-icons` icons, one per entry of a read-only Redux mirror
 * (`game.playerBoons` or `game.playerBanes`), left to right. Lives in the HUD.
 */
class StatusIcons<T> extends GameObjects.Container {
    public subscriptions: Array<() => void> = [];

    constructor(
        scene: Scene,
        path: "playerBoons" | "playerBanes",
        private readonly iconFor: (entry: T) => string
    ) {
        super(scene, 0, 0);
        this.subscriptions.push(mapStateToData(path, (entries) => this.render(entries as T[])));
    }

    render(entries: T[] = []): void {
        this.removeAll(true);
        entries.forEach((entry, i) => {
            const icon = this.scene.add
                .image(i * (STATUS_ICON_SIZE + GAP), 0, "icon", this.iconFor(entry))
                .setOrigin(0, 0.5)
                .setScale(STATUS_ICON_SCALE);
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
    new StatusIcons<ActiveBoon>(scene, "playerBoons", ({ icon }) => icon);

/** The debuff row: one icon per active bane or control kind. */
export const baneIcons = (scene: Scene) =>
    new StatusIcons<ActiveBane>(scene, "playerBanes", ({ kind }) => BANE_ICONS[kind]);

export default StatusIcons;
