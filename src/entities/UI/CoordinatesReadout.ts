import { Scenes, type GameObjects, type Scene } from "phaser";
import { FONTS, pixelFontSize } from "@config/fonts";

// Debug readout of the player's world position, in px: top-centre of the
// screen on the coin purse's row. Only built when Debug mode and its toggle
// are both on (see HUD), so it costs nothing otherwise.

export interface Positioned {
    x: number;
    y: number;
}

/** The readout's text, rounded to whole px. */
export function coordinatesText(position: Positioned): string {
    return `X ${Math.round(position.x)}  Y ${Math.round(position.y)}`;
}

export default class CoordinatesReadout {
    public readonly label: GameObjects.BitmapText;
    private scene: Scene | null;

    constructor(
        scene: Scene,
        // Read lazily each frame: the scene builds the HUD before the player.
        private readonly target: () => Positioned | undefined
    ) {
        this.scene = scene;
        this.label = scene.add
            .bitmapText(0, 0, FONTS.outline, "", pixelFontSize(2))
            .setOrigin(0.5, 0.5);
        scene.events.on(Scenes.Events.POST_UPDATE, this.draw, this);
    }

    /** Refreshes the text. Runs after each scene update, once the player moved. */
    draw(): void {
        const position = this.target();
        if (!position) return;
        const text = coordinatesText(position);
        if (this.label.text !== text) this.label.setText(text);
    }

    /** Detaches the per-frame listener. Idempotent; the HUD owns the label. */
    cleanup(): void {
        this.scene?.events?.off(Scenes.Events.POST_UPDATE, this.draw, this);
        this.scene = null;
    }
}
