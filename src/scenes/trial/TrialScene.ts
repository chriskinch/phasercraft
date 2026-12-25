import { DEPTH_GROUP, type DepthGroup } from "@config/depth";
import { setHaulWorld, type HaulWorld } from "@/lib/haulWorld";
import { sortCharacter } from "@helpers/worldDepth";
import NavigationMap from "@helpers/pathfinding";
import { Display, GameObjects, Input, Scene, Scenes } from "phaser";
import AssignClass, { type PlayerType, type PlayerName } from "@entities/Player/AssignClass";
import AscensionBoss, { createBossAnimations } from "@entities/Enemy/boss/AscensionBoss";
import type Enemy from "@entities/Enemy/Enemy";
import type Minion from "@entities/Minion/Minion";
import UI from "@entities/UI/HUD";
import Allies from "@entities/Minion/Allies";
import { playerAugments } from "@helpers/playerAugments";
import { addBanner } from "@scenes/pixelFonts";
import { pixelFontSize } from "@config/fonts";
import { ascendedClassFor, ascendedTitle } from "@/config/classes";
import { addSafeZone } from "@/scenes/safeZone";
import type { GameSceneConfig } from "@/scenes/SelectScene";
import mapStateToData from "@helpers/mapStateToData";
import store from "@store";
import { ascend, clearTravelRequest, setCurrentArea, toggleHUD } from "@store/gameReducer";

// The ascension trial arena (docs/specs/ascension.md, step 6): one room, one
// boss shared by every path. A win dispatches `ascend(second)` and returns to
// town; death (or leaving early) returns to town with nothing lost and nothing
// confirmed. The loadout is the one brought from town: `currentArea` is
// "trial", so the store refuses loadout changes here.

/** Arena size in world px. */
export const ARENA = { width: 800, height: 600 } as const;
const WALL = 24;
const FLOOR_TILE = 48;
const FLOOR_COLOURS = [0x3b3546, 0x413a4e] as const;
const WALL_COLOUR = 0x1f1a28;
const BACKGROUND = "#120e18";
// How long the win / defeat banner shows before returning to town.
export const TRIAL_END_DELAY_MS = 2500;

export type TrialOutcome = "won" | "lost" | "left";

export default class TrialScene extends Scene {
    public navigation?: NavigationMap;
    public player!: PlayerType;
    public enemies!: GameObjects.Group;
    public active_enemies!: GameObjects.Group;
    public boss?: AscensionBoss;
    // The player's minions (#731); inert until one is summoned.
    public allies?: Allies;
    public constructs?: GameObjects.Group;
    public zone!: GameObjects.Zone;
    public UI!: UI;
    public selected: Enemy | null | undefined;
    public global_attack_delay = 250;
    public depth_group: DepthGroup = { ...DEPTH_GROUP };
    private config!: GameSceneConfig;
    private second!: PlayerName;
    // Set once the trial is decided, so a second outcome cannot fire.
    private outcome: TrialOutcome | null = null;
    private haul_world?: HaulWorld;
    private end_timer?: Phaser.Time.TimerEvent;
    private release_safe_zone?: () => void;
    private travel_subscription?: () => void;
    private cursors!: Phaser.Types.Input.Keyboard.CursorKeys & { esc?: Input.Keyboard.Key };

    constructor() {
        super({ key: "TrialScene" });
    }

    init(config: GameSceneConfig): void {
        // `second` is the trial's own; it is not forwarded back to the town.
        const { second, arrival: _arrival, ...rest } = config ?? {};
        this.config = { ...rest, type: rest.type || store.getState().game.character || undefined };
        if (!second) throw new Error("TrialScene started without a second class");
        this.second = second;
    }

    create(): void {
        // Scene instances are reused across scene.start(): reset per-run state.
        this.outcome = null;
        this.selected = null;
        store.dispatch(setCurrentArea("trial"));
        this.cameras.main.setBackgroundColor(BACKGROUND);

        const safe_zone = addSafeZone(this, 40, () => this.UI.layout());
        this.zone = safe_zone.zone;
        this.release_safe_zone = safe_zone.release;
        // Leaving early is a forfeit: same as dying, nothing lost.
        this.UI = new UI(this, { showReturnToTown: true });
        this.travel_subscription = mapStateToData("travelRequest", (destination) => {
            if (destination !== "town") return;
            store.dispatch(clearTravelRequest());
            this.leave("left");
        });

        this.input.on("pointerdown", (_pointer: Input.Pointer, over: GameObjects.GameObject[]) => {
            if (over.length === 0) {
                if (this.player.casting.consumeTargetTap()) return;
                this.events.emit("pointerdown:game", this, this.input.activePointer);
            }
        });
        this.input.on("pointermove", () => {
            this.events.emit("pointermove:game", this, this.input.activePointer);
        });
        this.input.on("pointerup", () => {
            this.events.emit("pointerup:game", this);
        });

        this.drawArena();
        this.physics.world.setBounds(0, 0, ARENA.width, ARENA.height);
        this.navigation = new NavigationMap(this.physics.world.bounds, []);
        this.cameras.main.setBounds(0, 0, ARENA.width, ARENA.height);

        const type = this.config.type;
        if (!type) throw new Error("No character selected for the trial");
        this.player = new AssignClass(type, {
            scene: this,
            x: ARENA.width / 2,
            y: ARENA.height - 100,
        }) as PlayerType;

        this.enemies = this.add.group();
        this.enemies.runChildUpdate = true;
        this.active_enemies = this.add.group();

        createBossAnimations(this);
        this.boss = new AscensionBoss({
            scene: this,
            x: ARENA.width / 2,
            y: 160,
            target: this.player,
            active_group: this.active_enemies,
        });
        this.enemies.add(this.boss);
        this.constructs = this.add.group();
        this.allies = new Allies({
            scene: this,
            player: () => this.player.hero,
            enemies: () => this.active_enemies,
            augments: playerAugments,
        });

        if (this.input.keyboard) {
            this.cursors = this.input.keyboard.createCursorKeys();
            this.cursors.esc = this.input.keyboard.addKey(Input.Keyboard.KeyCodes.ESC);
        }

        this.events.on("enemy:dead", this.onEnemyDead, this);
        this.events.once("player:dead", this.onPlayerDead, this);
        this.events.once(Scenes.Events.SHUTDOWN, this.shutdown, this);
        // The death haul test seam (#1164): the trial loses nothing on death.
        this.haul_world = {
            player: () => ({ x: this.player.x, y: this.player.y }),
            moveTo: (point) => {
                (this.player.body as Phaser.Physics.Arcade.Body | null)?.reset(point.x, point.y);
                return { x: this.player.x, y: this.player.y };
            },
            killPlayer: () => {
                if (!this.outcome) this.events.emit("player:dead");
            },
            minimapShowsSatchel: () => false,
        };
        setHaulWorld(this.haul_world);

        this.cameras.main.startFollow(this.player);
        this.physics.resume();
        store.dispatch(toggleHUD(true));
    }

    // A checkered stone floor walled in: one static Graphics, drawn once.
    private drawArena(): void {
        const g = this.add.graphics().setDepth(-1);
        for (let y = 0; y < ARENA.height; y += FLOOR_TILE) {
            for (let x = 0; x < ARENA.width; x += FLOOR_TILE) {
                const colour = FLOOR_COLOURS[(x / FLOOR_TILE + y / FLOOR_TILE) % 2]!;
                g.fillStyle(colour, 1).fillRect(x, y, FLOOR_TILE, FLOOR_TILE);
            }
        }
        g.lineStyle(WALL, WALL_COLOUR, 1).strokeRect(0, 0, ARENA.width, ARENA.height);
    }

    update(time: number, delta: number): void {
        if (!this.player) return;
        if (this.player.alive) {
            this.player.update(this.input.activePointer, this.cursors, time, delta);
        }
        sortCharacter(this.player);
        if (this.boss?.alive) sortCharacter(this.boss);
        this.allies?.group?.children.forEach((minion) => sortCharacter(minion as Minion));
        if (this.cursors?.esc?.isDown) this.leave("left");
    }

    onEnemyDead(enemy: Enemy): void {
        if (enemy !== this.boss || this.outcome) return;
        // Ascend first: the win is what confirms the pick.
        store.dispatch(ascend(this.second));
        const title = ascendedTitle(ascendedClassFor(this.config.type!, this.second));
        this.finish("won", ["ASCENDED", title.toUpperCase()]);
    }

    onPlayerDead(): void {
        if (this.outcome) return;
        if (this.haul_world) setHaulWorld(null, this.haul_world);
        this.physics.pause();
        this.enemies.runChildUpdate = false;
        this.allies?.halt();
        if (this.constructs?.scene) {
            for (const construct of this.constructs.getChildren()) construct.destroy();
        }
        this.finish("lost", ["DEFEATED"]);
    }

    // Shows the banner, then returns to town after TRIAL_END_DELAY_MS.
    private finish(outcome: TrialOutcome, lines: string[]): void {
        this.outcome = outcome;
        const banner = this.add.container(0, 0).setDepth(this.depth_group.TOP).setScrollFactor(0);
        lines.forEach((line, i) =>
            banner.add(addBanner(this, 0, i * 40, line, pixelFontSize(i === 0 ? 5 : 3)))
        );
        Display.Align.In.Center(banner, this.zone);
        this.end_timer?.remove(false);
        this.end_timer = this.time.delayedCall(TRIAL_END_DELAY_MS, () => this.returnToTown());
    }

    // Leave now with no outcome yet (ESC / return button): a forfeit.
    leave(outcome: TrialOutcome): void {
        if (this.outcome) return;
        this.outcome = outcome;
        this.returnToTown();
    }

    returnToTown(): void {
        this.end_timer?.remove(false);
        this.end_timer = undefined;
        store.dispatch(setCurrentArea("town"));
        this.scene.start("TownScene", { ...this.config, arrival: "altar" });
    }

    shutdown(): void {
        if (this.haul_world) setHaulWorld(null, this.haul_world);
        this.haul_world = undefined;
        // Runs from SHUTDOWN. Idempotent. The boss releases its own nuke,
        // timers and player collider on SHUTDOWN (Enemy.cleanup).
        this.release_safe_zone?.();
        this.release_safe_zone = undefined;
        this.UI?.cleanup?.();
        this.player?.cleanup?.();

        this.input.off("pointerdown");
        this.input.off("pointermove");
        this.input.off("pointerup");

        this.events.off("enemy:dead", this.onEnemyDead, this);
        this.events.off("player:dead", this.onPlayerDead, this);

        this.end_timer?.remove(false);
        this.end_timer = undefined;
        this.boss = undefined;
        this.allies?.cleanup();
        this.allies = undefined;
        if (this.constructs?.scene) {
            for (const construct of this.constructs.getChildren()) construct.destroy();
        }
        this.constructs = undefined;

        this.travel_subscription?.();
        this.travel_subscription = undefined;
    }
}
