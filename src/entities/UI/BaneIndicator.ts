import { GameObjects, Scene } from "phaser";
import mapStateToData from "@helpers/mapStateToData";
import { COMBAT_COLOURS, FONTS, pixelFontSize } from "@config/fonts";
import type { ActiveBane, BaneKind } from "./baneDefs";

/** HUD label and tint per bane. Placeholder presentation: text, no icons yet. */
export const BANE_LABELS: Readonly<Record<BaneKind, { text: string; tint: number }>> = {
    poison: { text: "POISON", tint: COMBAT_COLOURS.poison },
    burn: { text: "BURN", tint: COMBAT_COLOURS.burn },
    slow: { text: "SLOW", tint: 0x66aaff },
    weaken: { text: "WEAKEN", tint: 0xbb88ff },
};

const GAP = 8;

/**
 * A row of labels, one per active player bane, driven by the read-only
 * Redux mirror (game.playerBanes). Lives in the HUD container.
 */
class BaneIndicator extends GameObjects.Container {
    public subscriptions: Array<() => void> = [];

    constructor(scene: Scene) {
        super(scene, 0, 0);
        this.subscriptions.push(
            mapStateToData("playerBanes", (banes) => this.renderBanes(banes as ActiveBane[]))
        );
    }

    renderBanes(banes: ActiveBane[] = []): void {
        this.removeAll(true);
        let x = 0;
        banes.forEach(({ kind }) => {
            const { text, tint } = BANE_LABELS[kind];
            const label = this.scene.add
                .bitmapText(x, 0, FONTS.outline, text, pixelFontSize(2))
                .setOrigin(0, 0.5)
                .setTint(tint);
            this.add(label);
            x += label.width + GAP;
        });
    }

    // Idempotent; the store unsubscribes are scene-independent.
    cleanup(): void {
        this.subscriptions.forEach((unsubscribe) => unsubscribe());
        this.subscriptions = [];
    }
}

export default BaneIndicator;

/** Enemy mark label only; the general enemy bane HUD is a separate feature (#732). */
export function createMarkIndicator(scene: Scene): GameObjects.BitmapText {
    return scene.add
        .bitmapText(0, -42, FONTS.outline, "MARK", pixelFontSize(1))
        .setOrigin(0.5, 1)
        .setTint(0xbb88ff);
}
