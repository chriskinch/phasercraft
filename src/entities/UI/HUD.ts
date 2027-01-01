import { clearHudButton, setHudButton } from "@/lib/hudPresence";
import { GameObjects, Display, Scene } from "phaser";
import { toggleHUD, toggleUi, addLoot, loadGame } from "@store/gameReducer";
import store from "@store";
import mapStateToData from "@helpers/mapStateToData";
import { readSave, writeSave, removeSave, SAVE_SLOTS, PLAYTEST_SLOT } from "@services/saveStorage";
import type { GameSceneLike } from "@/types/scene";
import { FONTS, pixelFontSize } from "@config/fonts";
import StatusIcons, { STATUS_ICON_SIZE, baneIcons, boonIcons } from "./StatusIcons";
import type { ActiveBane, ActiveBoon } from "./baneDefs";
import { getHudInsets } from "@helpers/safeArea";
import { readSettings } from "@services/settingsStorage";
import CoordinatesReadout from "./CoordinatesReadout";

// The coin readout: plain white bitmap text, right-aligned to the container's
// origin (the zone's top-right corner), with its icon placed just left of it.
const label = (scene: Scene, text: string) =>
    scene.add.bitmapText(0, 0, FONTS.plain, text, pixelFontSize(2)).setOrigin(1, 0.5);
const COIN_GAP = 15;

// The coin readout is a plain container with a `text` child stashed on the
// instance so the store subscription can update it.
type LabelledContainer = GameObjects.Container & {
    text: GameObjects.BitmapText;
    icon?: GameObjects.Sprite;
};

// Emitted on the HUD after every layout() so elements placed relative to it
// (spell buttons sit in the frame slots) can re-align.
export const HUD_LAYOUT = "hud-layout";

// The React HUD's side padding (HUD.module.css): the XP bar's left edge sits
// this far in from the safe-area inset, and the status icon rows line up with it.
export const HUD_EDGE = 16;
// The XP bar's vertical centre below the top safe-area inset (the React HUD
// row): the coin purse sits on this line.
export const HUD_ROW_Y = 24;

class UI extends GameObjects.Container {
    public spells: number;
    public spacing: number;
    public frames: GameObjects.Sprite[];
    public subscriptions: Array<() => void>;
    public buttons: GameObjects.Sprite[];
    public coins!: LabelledContainer;
    // Active player banes (#624), under the coin purse.
    // Status rows (#639): buffs first, debuffs below.
    public boons?: StatusIcons<ActiveBoon>;
    public banes?: StatusIcons<ActiveBane>;
    // Player position, top-centre on the coin row; absent unless enabled.
    public coordinates?: CoordinatesReadout;
    public save_slot: string;
    public key_handlers: Record<string, () => void>;

    private systemAt?: () => { x: number; y: number } | null;

    constructor(
        scene: Scene,
        options: {
            showSpellFrames?: boolean;
            showCoinCount?: boolean;
            showReturnToTown?: boolean;
        } = {}
    ) {
        super(scene, 0, 0);

        // The town is a non-combat hub, so it opts out of the spell/ability
        // slots and the coin purse; every other scene shows them by default.
        // The return-to-town button is the mirror image: only the biome scenes
        // have somewhere to teleport back from.
        const { showSpellFrames = true, showCoinCount = true, showReturnToTown = false } = options;

        this.spells = 5;
        this.spacing = 60;
        this.frames = [];
        this.subscriptions = [];

        if (showSpellFrames) this.setSpellFrames();
        if (showCoinCount) this.setCoinCount();
        this.setCoordinatesReadout(scene);
        this.boons = boonIcons(scene);
        this.banes = baneIcons(scene);
        this.add([this.boons, this.banes]);
        const system = this.setSystemIcon();
        this.buttons = [this.setInvetoryIcon(), system];
        // Page px of the system button for the goals test seam (#1165). Under
        // Scale.RESIZE canvas px are CSS px and the canvas sits at the page's
        // top-left, as for the POI action button.
        this.systemAt = () => {
            if (!system.active) return null;
            const b = system.getBounds();
            const canvas = this.scene.game.canvas.getBoundingClientRect();
            return { x: canvas.left + b.centerX, y: canvas.top + b.centerY };
        };
        setHudButton("system", this.systemAt);
        if (showReturnToTown) this.buttons.push(this.setReturnToTownIcon());

        this.buttons.forEach((button) => this.add(button));

        this.layout();

        // Maps the coins and showUi sections of the store to various functions.
        this.subscriptions.push(mapStateToData("coins", () => this.renderCoinCount()));
        this.subscriptions.push(
            mapStateToData("showUi", (showUi) => {
                store.dispatch(toggleHUD(!showUi));
                showUi ? this.scene.scene.pause() : this.scene.scene.resume();
                this.setButtonsEnabled(!showUi);
            })
        );

        this.save_slot = store.getState().game.saveSlot as string;

        // Keep handler references so cleanup() can remove exactly these
        // listeners rather than every listener bound to the event.
        this.key_handlers = {
            "keyup-P": () => store.dispatch(toggleUi("character")),
            // TEMP KEYBINDS
            // addLoot's action creator types its arg as string, but this debug
            // keybind has always passed a number (masked in the JS original).
            // Preserve the runtime value; type-only cast, not a behaviour change.
            "keyup-R": () =>
                store.dispatch(addLoot(Math.floor(Math.random() * 100) as unknown as string)),
            "keyup-S": () => this.saveGame(),
            "keyup-D": () => this.deleteSaves(),
            "keyup-L": () => this.loadSavedGame(),
        };
        Object.entries(this.key_handlers).forEach(([event, handler]) => {
            scene.input.keyboard!.on(event, handler, this);
        });

        this.scene.add
            .existing(this)
            .setDepth((this.scene as GameSceneLike).depth_group.UI)
            .setScrollFactor(0);
    }

    // Positions every HUD element against the scene's layout zone. Runs once on
    // creation and again whenever the scene re-fits the zone (canvas resize or
    // safe-area inset change), so the HUD always sits inside the safe area.
    layout(): void {
        const zone = (this.scene as GameSceneLike).zone;
        const left = Display.Bounds.GetLeft(zone);
        const right = Display.Bounds.GetRight(zone);
        const bottom = Display.Bounds.GetBottom(zone);
        const top = Display.Bounds.GetTop(zone);

        // Right-anchored spell bar: the last slot sits on the zone's right edge
        // and slot 0 stays leftmost, so slot order still reads left-to-right.
        const spellsLeft = right - this.spacing * (this.spells - 1);
        this.frames.forEach((frame, i) => frame.setPosition(spellsLeft + this.spacing * i, bottom));
        // Coin purse top-right, in line with the XP bar; the buff and debuff
        // rows own the top-left, lined up with the XP bar's left edge.
        this.coins?.setPosition(right, getHudInsets().top + HUD_ROW_Y);
        this.coordinates?.label.setPosition((left + right) / 2, getHudInsets().top + HUD_ROW_Y);
        const edge = getHudInsets().left + HUD_EDGE;
        this.boons?.setPosition(edge, top + STATUS_ICON_SIZE / 2);
        this.banes?.setPosition(edge, top + STATUS_ICON_SIZE * 1.5 + 3);
        // System/character buttons run left-to-right from the bottom-left
        // corner; the spell bar owns the bottom-right.
        this.buttons.forEach((button, i) => button.setPosition(left + 35 * i, bottom));

        this.publishLastSlot();
        this.emit(HUD_LAYOUT);
    }

    // The React Dash button sits right above the rightmost spell slot, at the
    // same size (#1207). Under Scale.RESIZE canvas px are CSS px and the canvas
    // fills the page from its top-left, so the slot's canvas bounds are its
    // page bounds; they go to :root as --spell-slot-* for DashButton's CSS.
    publishLastSlot(): void {
        const last = this.frames[this.frames.length - 1];
        if (!last || typeof document === "undefined") return;
        const bounds = last.getBounds();
        const root = document.documentElement.style;
        root.setProperty("--spell-slot-size", `${Math.round(bounds.width)}px`);
        root.setProperty(
            "--spell-slot-right",
            `${Math.round(this.scene.scale.width - bounds.right)}px`
        );
        root.setProperty(
            "--spell-slot-top",
            `${Math.round(this.scene.scale.height - bounds.top)}px`
        );
    }

    setSpellFrames(): void {
        for (let i = 0; i < this.spells; i++) {
            let frame = this.scene.add
                .sprite(0, 0, "icon", "icon_blank")
                .setAlpha(0.3)
                .setScale(1.5);
            this.add(frame);
            this.frames.push(frame);
        }
    }

    // Player position readout, independent of Debug mode. Settings are read
    // once per HUD build, so a change applies on the next area entry.
    setCoordinatesReadout(scene: Scene): void {
        if (!readSettings().coordinatesReadout) return;
        this.coordinates = new CoordinatesReadout(scene, () => (scene as GameSceneLike).player);
        this.add(this.coordinates.label);
    }

    setCoinCount(): void {
        this.coins = this.scene.add.container(0, 0) as LabelledContainer;

        this.coins.icon = this.scene.add.sprite(0, 0, "coin-spin");
        this.coins.add(this.coins.icon);
        this.coins.text = label(this.scene, "Coins: ");
        this.coins.add(this.coins.text);

        this.add(this.coins);
        this.renderCoinCount();
    }

    // No-ops when the coin purse is intentionally absent (town opts out), so a
    // store-driven coin update cannot touch a container that was never mounted.
    renderCoinCount(): void {
        if (!this.coins) return;
        this.coins.text.setText("Coins: " + store.getState().game.coins);
        // Keep the icon just left of the (right-aligned) text as it grows.
        this.coins.icon?.setX(-this.coins.text.width - COIN_GAP);
    }

    setInvetoryIcon(): GameObjects.Sprite {
        return this.scene.add
            .sprite(0, 0, "icon", "icon_0021_charm")
            .setInteractive()
            .setScrollFactor(0)
            .on("pointerdown", () => store.dispatch(toggleUi("equipment")), this);
    }

    // Opens the confirmation screen rather than travelling immediately: leaving
    // abandons the area's progress. The ESC key remains an instant, unconfirmed
    // exit for players who want it.
    setReturnToTownIcon(): GameObjects.Sprite {
        return (
            this.scene.add
                // Placeholder art: the icon atlas has no portal/town frame, so the
                // movement icon stands in until the portal travel screen brings its
                // own artwork.
                .sprite(0, 0, "icon", "icon_0025_dash")
                .setInteractive()
                .setScrollFactor(0)
                .on("pointerdown", () => store.dispatch(toggleUi("confirmReturn")), this)
        );
    }

    setSystemIcon(): GameObjects.Sprite {
        return this.scene.add
            .sprite(0, 0, "icon", "icon_0006_golem")
            .setInteractive()
            .setScrollFactor(0)
            .on("pointerdown", () => store.dispatch(toggleUi("system")), this);
    }

    // Enable or disable all HUD buttons. Called from the showUi subscription so
    // that the inventory and system buttons cannot be pressed through an open
    // overlay window.
    setButtonsEnabled(enabled: boolean): void {
        this.buttons.forEach((button) =>
            enabled ? button.setInteractive() : button.disableInteractive()
        );
    }

    saveGame(): void {
        // The save/storage service swallows quota/privacy-mode write failures so
        // a key handler never crashes the game over a failed save.
        // A playtest started after this HUD was built (#1151) saves to its own
        // slot, never the cached real one.
        const state = store.getState();
        // Saves only in town (#1164): a field save would dodge the death haul.
        if (state.game.currentArea !== "town") return;
        writeSave(state.runtime?.playtest ? PLAYTEST_SLOT : this.save_slot, state);
    }

    deleteSaves(): void {
        SAVE_SLOTS.forEach((slot) => removeSave(slot));
    }

    loadSavedGame(): void {
        // Saves persist the root state ({ game: {...} }); loadGame expects the
        // inner game slice, so unwrap .game (matching the Save menu's Load).
        const slot = store.getState().runtime?.playtest ? PLAYTEST_SLOT : this.save_slot;
        const save_data = readSave(slot);
        save_data && save_data.game
            ? store.dispatch(loadGame(save_data.game))
            : console.log("NO DATA TO LOAD");
    }

    cleanup(): void {
        if (this.systemAt) clearHudButton("system", this.systemAt);
        this.subscriptions.forEach((unsubscribe) => unsubscribe());
        this.subscriptions = [];
        this.boons?.cleanup();
        this.banes?.cleanup();
        this.coordinates?.cleanup();

        // Remove exactly the keyboard listeners registered in the constructor.
        // The scene calls cleanup() from its shutdown(), but on a scene restart
        // Phaser may already have destroyed this container — destroy() clears
        // `this.scene`, and the keyboard plugin went with it, so there is
        // nothing left to detach from. The store unsubscribes above stay
        // unconditional: they are scene-independent, this is the HUD's only
        // cleanup pass, and leaking them is the very thing they exist to stop.
        if (!this.scene) return;
        Object.entries(this.key_handlers).forEach(([event, handler]) => {
            this.scene.input.keyboard!.off(event, handler, this);
        });
    }
}

export default UI;
