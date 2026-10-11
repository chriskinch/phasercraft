import { GameObjects, Scene } from "phaser";
import mapStateToData from "@helpers/mapStateToData";
import { COMBAT_COLOURS, FONTS, pixelFontSize } from "@config/fonts";
import type { ActiveDebuff, DebuffKind } from "./debuffs";

/** HUD label and tint per debuff. Placeholder presentation: text, no icons yet. */
export const DEBUFF_LABELS: Readonly<Record<DebuffKind, { text: string; tint: number }>> = {
    poison: { text: "POISON", tint: COMBAT_COLOURS.poison },
    burn: { text: "BURN", tint: COMBAT_COLOURS.burn },
    slow: { text: "SLOW", tint: 0x66aaff },
    weaken: { text: "WEAKEN", tint: 0xbb88ff },
};

const GAP = 8;

/**
 * A row of labels, one per active player debuff, driven by the read-only
 * Redux mirror (game.playerDebuffs). Lives in the HUD container.
 */
class DebuffIndicator extends GameObjects.Container {
    public subscriptions: Array<() => void> = [];

    constructor(scene: Scene) {
        super(scene, 0, 0);
        this.subscriptions.push(
            mapStateToData("playerDebuffs", (debuffs) =>
                this.renderDebuffs(debuffs as ActiveDebuff[])
            )
        );
    }

    renderDebuffs(debuffs: ActiveDebuff[] = []): void {
        this.removeAll(true);
        let x = 0;
        debuffs.forEach(({ kind }) => {
            const { text, tint } = DEBUFF_LABELS[kind];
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

export default DebuffIndicator;
