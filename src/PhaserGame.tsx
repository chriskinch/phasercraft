import { memo, useEffect, useRef } from "react";
import { Game, AUTO, Scale } from "phaser";
import BootScene from "@scenes/BootScene";
import LoadScene from "@scenes/LoadScene";
import SelectScene from "@scenes/SelectScene";
import TownScene from "@scenes/TownScene";
import BiomeScene from "@scenes/biomes/BiomeScene";
import TrialScene from "@scenes/trial/TrialScene";
import GameOverScene from "@scenes/GameOverScene";
import { readSettings } from "@services/settingsStorage";
import { setSfxManager } from "@services/sfx";

const PhaserGame = () => {
    const gameRef = useRef<Game | null>(null);

    useEffect(() => {
        if (gameRef.current) {
            console.log("Destroying existing Phaser game instance for hot reload...");
            setSfxManager(null);
            gameRef.current.destroy(true, false);
            gameRef.current = null;
        }

        const gameContainer = document.getElementById("phaser-game");
        if (gameContainer) {
            gameContainer.innerHTML = "";
        }

        const config = {
            type: AUTO,
            backgroundColor: "#6e9c48",
            // Size to the real layout viewport and track resizes. RESIZE keeps the
            // canvas matched to the window (edge to edge; the HUD insets itself
            // from the notch via src/helpers/safeArea.ts) so an installed, landscape standalone PWA fills the screen
            // correctly — unlike the old outerWidth/outerHeight + fullscreen flag,
            // which mis-measured in standalone mode. Scenes read this.scale.width/
            // height, so full-window pixel coordinates still hold.
            scale: {
                mode: Scale.RESIZE,
                parent: "phaser-game",
                width: window.innerWidth,
                height: window.innerHeight,
            },
            physics: {
                default: "arcade",
                arcade: {
                    // Physics debug rendering follows the persisted setting and
                    // applies on next launch (Enemy.showDebugInfo reads it off
                    // sys.game.config.physics.arcade.debug). Defaults to false.
                    debug: readSettings().debug,
                    gravity: {
                        x: 0,
                        y: 0,
                    },
                },
            },
            scene: [
                BootScene,
                LoadScene,
                SelectScene,
                TownScene,
                BiomeScene,
                TrialScene,
                GameOverScene,
            ],
            pixelArt: true,
            antialias: false,
        };

        // The #phaser-game parent is rendered by this component and useEffect runs
        // after the DOM is committed, so the container already exists — create the
        // game synchronously rather than racing it behind a setTimeout.
        gameRef.current = new Game(config);
        // Perf builds only (#526): the flag is replaced at build time, so a
        // normal build drops this branch and never emits the harness chunk.
        if (import.meta.env.VITE_PERF === "1") {
            const game = gameRef.current;
            void import("@/perf/harness").then(({ installPerfHarness }) =>
                installPerfHarness(game)
            );
        }
        // React plays sound effects through the game's global sound manager.
        setSfxManager(gameRef.current.sound);

        return () => {
            if (gameRef.current) {
                console.log("Cleaning up Phaser game instance...");
                setSfxManager(null);
                gameRef.current.destroy(true, false);
                gameRef.current = null;
            }
        };
    }, []);

    return <div id="phaser-game" />;
};

export default memo(PhaserGame);
