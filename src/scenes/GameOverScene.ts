import { Scene, Display } from "phaser";
import { pixelFontSize } from "@config/fonts";
import { addBanner } from "./pixelFonts";
import { setGameOverScreen, type GameOverScreen } from "@/lib/haulWorld";

export default class GameOverScene extends Scene {
    private global_game_width!: number;
    private global_game_height!: number;
    private zone!: Phaser.GameObjects.Zone;
    private game_over!: Phaser.GameObjects.Container;
    private screen?: GameOverScreen;

    constructor() {
        super({
            key: "GameOverScene",
        });
    }

    create(): void {
        const scene_padding = 60;
        this.global_game_width = this.scale.width;
        this.global_game_height = this.scale.height;
        // Only centres the banner, so the safe-area insets don't matter here.
        this.zone = this.add
            .zone(
                scene_padding,
                scene_padding,
                this.global_game_width - scene_padding * 2,
                this.global_game_height - scene_padding * 2
            )
            .setOrigin(0);

        this.game_over = this.add.container(0, 0);
        Display.Align.In.Center(this.game_over, this.zone);

        this.game_over.add(addBanner(this, 0, 0, "GAME OVER", pixelFontSize(3)));
        this.game_over.add(addBanner(this, 0, 40, "RESTART", pixelFontSize(2)));
        (
            this.game_over as Phaser.GameObjects.Container & { button: Phaser.GameObjects.Image }
        ).button = this.add.image(0, 60, "blank-gif").setScale(12, 4).setInteractive();
        (
            this.game_over as Phaser.GameObjects.Container & { button: Phaser.GameObjects.Image }
        ).button.on("pointerup", this.restartGame, this);
        this.game_over.add(
            (this.game_over as Phaser.GameObjects.Container & { button: Phaser.GameObjects.Image })
                .button
        );
        // No word of the dropped haul here: only the minimap's skull marks it (#1164).
        this.screen = { texts: () => this.texts(), restart: () => this.restartGame() };
        setGameOverScreen(this.screen);
        this.events.once("shutdown", this.shutdown, this);
    }

    /** Every line of text on the screen, for the test seam (#1164). */
    private texts(): string[] {
        return [...this.children.list, ...this.game_over.list]
            .map((child) => (child as Partial<Phaser.GameObjects.BitmapText>).text)
            .filter((text): text is string => typeof text === "string");
    }

    restartGame(): void {
        // Pass explicit (empty) data: Phaser keeps a scene's previous data when
        // started without any, which would carry a stale `arrival: "gate"` from
        // the last biome return. TownScene.init falls back to the store's class.
        this.scene.start("TownScene", {});
    }

    shutdown(): void {
        if (this.screen) setGameOverScreen(null, this.screen);
        this.screen = undefined;
        const buttonContainer = this.game_over as Phaser.GameObjects.Container & {
            button: Phaser.GameObjects.Image;
        };
        if (buttonContainer.button) {
            buttonContainer.button.off("pointerup");
        }
    }
}
