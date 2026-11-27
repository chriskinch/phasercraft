import { GameObjects, Scene } from "phaser";
import store from "@store";
import { setStats, setBaseStats } from "@store/gameReducer";
import pick from "lodash/pick";
import mapStateToData from "@helpers/mapStateToData";
import type { ResourceStats } from "@/types/game";

export interface ResourceOptions {
    scene: Scene;
    x: number;
    y: number;
    container: GameObjects.Container;
    [key: string]: unknown;
}

interface DrawBarOptions {
    type: string;
    colour: number;
    width: number;
    height: number;
    depth: number;
}

class Resource extends GameObjects.Sprite {
    public container: GameObjects.Container;
    public name: string;
    public category: string;
    public colour: number;
    public resources: Record<string, ResourceStats>;
    public stats: ResourceStats;
    // The bar fill and its backing, as tinted white quads so they batch with
    // the sprites around them (a Graphics per bar broke the batch, #533).
    public bars!: { background: GameObjects.Image; current: GameObjects.Image };
    public tick: Phaser.Time.TimerEvent;
    private subscriptions: (() => void)[] = [];
    // The fraction of a point of regen not yet delivered (rage / mana / energy
    // pools; health and shield unchanged): a passive's regen % can make the
    // per-tick amount fractional, and setValue rounds each adjustment up.
    private regenCarry = 0;

    constructor(config: ResourceOptions) {
        super(config.scene, config.x, config.y, "resource-frame");
        config.scene.add.existing(this);

        this.container = config.container;
        this.name = config.name as string;
        this.category = this.regenType(this.name);
        this.colour = config.colour as number;

        this.resources = pick(config, this.selectKeys("resource")) as Record<string, ResourceStats>;

        this.stats = {
            max: config[`${this.category}_max` as keyof ResourceOptions] as number,
            value: config[`${this.category}_value` as keyof ResourceOptions] as number,
            regen_rate: config[`${this.category}_regen_rate` as keyof ResourceOptions] as number,
            regen_value: config[`${this.category}_regen_value` as keyof ResourceOptions] as number,
        };

        if (this.container.name === "player") {
            store.dispatch(setStats(this.resources));
            store.dispatch(setBaseStats(this.resources));
            if (this.category === "resource") this.applyPassivePool();

            // console.log(this.selectKeys(this.category))
            this.selectKeys(this.category).forEach((key) => {
                this.subscriptions.push(
                    mapStateToData(
                        `stats.${key}`,
                        (stat: unknown) => {
                            if (typeof stat === "number") {
                                this.applyStat(
                                    this.normaliseStat(key) as keyof ResourceStats,
                                    stat
                                );
                            }
                        },
                        { init: false }
                    )
                );
            });
        }

        this.setOrigin(0, 0).setDepth(1000);

        this.bars = {
            background: this.drawBar({
                type: "background",
                colour: 0x111111,
                width: this.width,
                height: this.height,
                depth: 998,
            }),
            current: this.drawBar({
                type: "current",
                colour: this.colour,
                width: this.width,
                height: this.height,
                depth: 999,
            }),
        };
        this.container.add(this.bars.background);
        this.container.add(this.bars.current);

        this.fillBar();
        // Regeneration timer starts paused so that players and enemies both have it.
        this.tick = this.setRegenerationRate();
        // If regen_rate is 0 delay is 0 (very fast) but timer won't unpause.
        if (this.stats.regen_rate > 0) this.tick.paused = false;

        // Lifecycle: store subscriptions (RxJS) and the regen timer outlive a
        // plain GameObject destroy, so clean them up when this resource (or its
        // parent container, e.g. an enemy on death) is destroyed. Scene SHUTDOWN
        // for the player goes through Player.cleanup(), which also calls this.
        this.once(GameObjects.Events.DESTROY, this.cleanup, this);
    }

    // A store stat of this pool changed. For the player's resource, a passive
    // (or gear) change to the max keeps the current value, clamped to the new
    // max (no refill).
    applyStat(field: keyof ResourceStats, value: number): void {
        this.stats[field] = value;
        if (field === "max" && this.category === "resource" && this.bars) {
            this.setValue(this.stats.value);
        }
    }

    // A fresh pool starts with the passives' max and regen (S3, already in
    // game.stats once setBaseStats derives it) at its usual fill: a pool that
    // starts full (mana, energy) starts full at the raised max, rage at 0.
    applyPassivePool(): void {
        const stats = store.getState().game.stats;
        const max = stats[`${this.category}_max`];
        const regen = stats[`${this.category}_regen_value`];
        if (typeof max === "number" && max !== this.stats.max && this.stats.max > 0) {
            this.stats.value = Math.min(max, Math.ceil((this.stats.value * max) / this.stats.max));
            this.stats.max = max;
        }
        if (typeof regen === "number") this.stats.regen_value = regen;
    }

    selectKeys(prefix: string): string[] {
        return ["max", "value", "regen_value", "regen_rate"].map((key) => `${prefix}_${key}`);
    }

    setValue(new_value: number): void {
        if (new_value > this.stats.max) {
            this.stats.value = this.stats.max;
        } else if (new_value < 0) {
            this.stats.value = 0;
        } else {
            this.stats.value = Math.ceil(new_value);
        }
        this.fillBar();

        this.stats.missing = this.stats.max - this.stats.value;

        this.emit("change", this);
    }

    adjustValue(adj: number): void {
        this.setValue(this.stats.value + adj);
    }

    getValue(): number {
        return this.stats.value;
    }

    resourcePercent(): number {
        return this.stats.value > 0 ? this.stats.value / this.stats.max : 0;
    }

    // Phaser's built-in white texture, tinted and stretched over the same
    // rect the Graphics fillRect covered.
    drawBar(opt: DrawBarOptions): GameObjects.Image {
        const { colour, width, height, depth } = opt;
        return this.scene.add
            .image(this.x, this.y, "__WHITE")
            .setOrigin(0, 0)
            .setDisplaySize(width, height)
            .setTint(colour)
            .setDepth(depth);
    }

    /** Scales the fill to the current value, from its left edge. */
    fillBar(): void {
        this.bars.current.setDisplaySize(this.width * this.resourcePercent(), this.height);
    }

    lockGraphicsXY(): void {
        Object.values(this.bars).forEach((bar) => {
            bar.x = this.container.x + this.x;
            bar.y = this.container.y + this.y;
        });
    }

    regenerate(): void {
        if (this.stats.regen_rate > 0 && this.stats.value < this.stats.max) {
            if (this.category !== "resource") {
                this.adjustValue(this.stats.regen_value);
                return;
            }
            // Deliver whole points and carry the rest, so a fractional regen
            // (resource_regen %) restores exactly its amount over time. Whole
            // regen values deliver as before.
            const due = this.stats.regen_value + (this.regenCarry ?? 0);
            const whole = Math.floor(due + 1e-9);
            this.regenCarry = due - whole > 1e-9 ? due - whole : 0;
            if (whole !== 0) this.adjustValue(whole);
        }
    }

    regenType(type: string): string {
        const t = type === "health" ? "health" : type === "shield" ? "shield" : "resource";
        return t;
    }

    setRegen(): void {
        // Set the scale of the timer controlling regen rather than deleting and remaking
        const scale = this.tick ? this.tick.delay / (this.stats.regen_rate * 1000) : undefined;
        if (scale) this.tick.timeScale = scale;
    }

    normaliseStat(key: string): string {
        return key.split("_").slice(1).join("_");
    }

    setRegenerationRate(): Phaser.Time.TimerEvent {
        return this.scene.time.addEvent({
            delay: 1 + this.stats.regen_rate * 1000,
            callback: this.doTick,
            callbackScope: this,
            loop: true,
            paused: true,
        });
    }

    doTick(): void {
        this.regenerate();
    }

    cleanup(): void {
        // Unsubscribe RxJS/store subscriptions (player resources only register
        // them, but this is a no-op otherwise) and stop the regen timer so it
        // doesn't keep firing against a destroyed sprite. Idempotent: safe to
        // call from both the DESTROY handler and a parent's cleanup().
        this.subscriptions.forEach((unsubscribe) => unsubscribe());
        this.subscriptions = [];
        if (this.tick) this.tick.remove();
    }

    remove(): void {
        // The Graphics bars were cleared (left empty) here; hiding draws the same.
        Object.values(this.bars).forEach((bar) => bar.setVisible(false));
        this.destroy();
    }
}

export default Resource;
