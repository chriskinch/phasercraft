import { GameObjects, Math as PhaserMath, Scene, Scenes } from "phaser";
import type BiomeBoss from "@entities/Enemy/BiomeBoss";
import type Enemy from "@entities/Enemy/Enemy";
import { spawnDrop } from "@entities/Loot/dropLoot";
import { addBanner } from "@scenes/pixelFonts";
import { pixelFontSize } from "@config/fonts";
import store from "@store";
import { markArenaFound, recordBossKill } from "@store/gameReducer";
import { unlockBanner } from "@/lib/biomeUnlocks";
import { rollBossLoot, type Point } from "@/lib/biomeBoss";
import type { EnemyType } from "@/types/game";
import type { BiomeId } from "./biomes";

// A biome's boss arena (#1156): where its boss waits, at the far edge. The
// boss wakes when the player steps in, and the arena seals until one of them
// dies (Chris, 2026-12-25): the player can't walk out while the boss lives.
// A killed boss stays dead for the rest of the trip: the scene builds a fresh
// arena, boss and all, on every entry. The kill counts towards the biome
// unlocks, shows the unlock banner on a first kill and spills the boss loot.

/** How long the unlock banner stays up, in ms. */
const BANNER_MS = 4000;
/** The seal's ring colour per biome: thorns, sand, ice. */
const SEAL_COLOUR: Record<BiomeId, number> = {
    forest: 0x3e5b2a,
    desert: 0x8a5a2b,
    tundra: 0x4f8fc9,
};
/** A woken boss's aggro radius: the whole arena and more. */
const AWAKE_AGGRO_RADIUS = 2000;
/** Player walk speed the walk-out test seam moves at, in px/s. */
const WALK_SPEED = 100;

export interface BossArenaConfig {
    scene: Scene;
    biome: BiomeId;
    centre: Point;
    /** The arena's radius, in world px. */
    radius: number;
    /** Where the arena's way out faces: the biome's entry. */
    entry: Point;
    player: () => GameObjects.Components.Transform & { alive: boolean };
    spawnBoss: (at: Point) => BiomeBoss;
    /** Draws the arena on the minimap (shown once explored). */
    onMarked?: (centre: Point) => void;
    /** Whether the minimap shows the arena. */
    minimapShows?: () => boolean;
    depth: number;
    /** Banners pin to the screen at this point. */
    bannerAt: () => Point;
}

class BossArena {
    readonly biome: BiomeId;
    readonly centre: Point;
    readonly radius: number;
    private scene: Scene;
    private config: BossArenaConfig;
    private boss_: BiomeBoss | null;
    private sealed_ = false;
    private found = false;
    private ring: GameObjects.Graphics;
    private banner?: GameObjects.BitmapText;
    private banner_timer?: Phaser.Time.TimerEvent;
    private walk?: { until: number; target: Point; resolve: () => void };
    private shown_banners: string[] = [];
    private last_drops: string[] = [];
    private cleaned = false;

    constructor(config: BossArenaConfig) {
        this.config = config;
        this.scene = config.scene;
        this.biome = config.biome;
        this.centre = config.centre;
        this.radius = config.radius;
        this.ring = this.scene.add.graphics().setDepth(config.depth);
        this.boss_ = config.spawnBoss(config.centre);
        this.drawRing();
        config.onMarked?.(config.centre);
        this.scene.events.on("enemy:dead", this.onEnemyDead, this);
        this.scene.events.once(Scenes.Events.SHUTDOWN, this.cleanup, this);
    }

    /** The boss while it is alive, else null. */
    get boss(): BiomeBoss | null {
        return this.boss_?.alive ? this.boss_ : null;
    }

    get sealed(): boolean {
        return this.sealed_;
    }

    /** True while `point` is inside the arena. */
    contains(point: Point): boolean {
        return PhaserMath.Distance.BetweenPoints(point, this.centre) <= this.radius;
    }

    /** True while the player stands inside the arena. */
    playerInside(): boolean {
        return this.contains(this.config.player());
    }

    /** Every banner shown since the biome was entered, oldest first. */
    banners(): string[] {
        return [...this.shown_banners];
    }

    /** Names of everything the last boss kill dropped. */
    lastDrops(): string[] {
        return [...this.last_drops];
    }

    minimapShows(): boolean {
        return this.config.minimapShows?.() ?? false;
    }

    /** A point just outside the arena, on the side facing the biome's entry. */
    exitPoint(): Point {
        const angle = PhaserMath.Angle.BetweenPoints(this.centre, this.config.entry);
        const out = this.radius + 48;
        return {
            x: this.centre.x + Math.cos(angle) * out,
            y: this.centre.y + Math.sin(angle) * out,
        };
    }

    /** A point inside the arena, near its way out: where "Go to boss" arrives. */
    arrivalPoint(): Point {
        const angle = PhaserMath.Angle.BetweenPoints(this.centre, this.config.entry);
        const at = this.radius * 0.6;
        return {
            x: this.centre.x + Math.cos(angle) * at,
            y: this.centre.y + Math.sin(angle) * at,
        };
    }

    /**
     * Test seam: walks the player towards the way out for `seconds` (the seal
     * still holds them in). Resolves when the time is up or they are out.
     */
    walkToExit(seconds: number): Promise<void> {
        this.walk?.resolve();
        return new Promise((resolve) => {
            this.walk = {
                until: this.scene.time.now + seconds * 1000,
                target: this.exitPoint(),
                resolve,
            };
        });
    }

    /** Call once a frame, after the player has moved. */
    update(delta: number): void {
        if (this.cleaned) return;
        const player = this.config.player();
        this.stepWalk(player, delta);
        const inside = this.contains(player);
        if (inside && !this.found) {
            this.found = true;
            store.dispatch(markArenaFound(this.biome));
        }
        if (inside && !this.sealed_ && this.boss && player.alive) this.seal();
        if (this.sealed_) this.holdInside(player);
    }

    private stepWalk(player: GameObjects.Components.Transform, delta: number): void {
        const walk = this.walk;
        if (!walk) return;
        const step = (WALK_SPEED * delta) / 1000;
        const distance = PhaserMath.Distance.BetweenPoints(player, walk.target);
        if (distance > step) {
            const angle = PhaserMath.Angle.BetweenPoints(player, walk.target);
            player.setPosition(
                player.x + Math.cos(angle) * step,
                player.y + Math.sin(angle) * step
            );
        }
        if (this.scene.time.now >= walk.until || distance <= step) {
            this.walk = undefined;
            walk.resolve();
        }
    }

    // The seal: the player is held inside the ring while the boss lives.
    private holdInside(player: GameObjects.Components.Transform): void {
        const limit = this.radius - 4;
        const distance = PhaserMath.Distance.BetweenPoints(player, this.centre);
        if (distance <= limit) return;
        const angle = PhaserMath.Angle.BetweenPoints(this.centre, player);
        player.setPosition(
            this.centre.x + Math.cos(angle) * limit,
            this.centre.y + Math.sin(angle) * limit
        );
    }

    private seal(): void {
        this.sealed_ = true;
        const boss = this.boss;
        if (boss) {
            // Awake for good: bosses don't leash (combat spec), and the seal
            // keeps the fight in here.
            boss.aggro_radius = AWAKE_AGGRO_RADIUS;
            boss.setChasing();
        }
        this.drawRing();
    }

    private unseal(): void {
        this.sealed_ = false;
        this.drawRing();
    }

    // Faint while open, solid while sealed. The arena art comes with each
    // boss (#1157–#1159); this ring is the shared stand-in.
    private drawRing(): void {
        const colour = SEAL_COLOUR[this.biome];
        this.ring
            .clear()
            .lineStyle(this.sealed_ ? 10 : 3, colour, this.sealed_ ? 0.9 : 0.35)
            .strokeCircle(this.centre.x, this.centre.y, this.radius);
    }

    private onEnemyDead(enemy: Enemy): void {
        if (!this.boss_ || enemy !== this.boss_) return;
        this.unseal();
        const first = (store.getState().game.bossKills[this.biome] ?? 0) === 0;
        store.dispatch(recordBossKill(this.biome));
        const banner = first ? unlockBanner(this.biome) : null;
        if (banner) this.showBanner(banner);
        this.spillLoot(enemy);
    }

    private spillLoot(boss: Enemy): void {
        this.last_drops = rollBossLoot(boss.key as EnemyType);
        for (const name of this.last_drops) {
            spawnDrop(name, {
                scene: this.scene,
                x: boss.x,
                y: boss.y,
                entry: boss.bestiaryId(),
                species: boss.key,
                boss: true,
                difficulty: boss.difficulty ?? 1,
                tier: boss.tier,
                coin_multiplier: boss.coin_multiplier ?? 1,
            });
        }
    }

    private showBanner(text: string): void {
        this.shown_banners.push(text);
        this.banner?.destroy();
        this.banner_timer?.remove(false);
        const at = this.config.bannerAt();
        this.banner = addBanner(this.scene, at.x, at.y, text.toUpperCase(), pixelFontSize(3))
            .setScrollFactor(0)
            .setDepth(this.config.depth + 1);
        this.banner_timer = this.scene.time.delayedCall(BANNER_MS, () => {
            this.banner?.destroy();
            this.banner = undefined;
        });
    }

    /** Idempotent: releases the listener, timer, banner and ring. */
    cleanup(): void {
        if (this.cleaned) return;
        this.cleaned = true;
        this.walk?.resolve();
        this.walk = undefined;
        this.scene.events.off("enemy:dead", this.onEnemyDead, this);
        this.scene.events.off(Scenes.Events.SHUTDOWN, this.cleanup, this);
        this.banner_timer?.remove(false);
        this.banner?.destroy();
        this.ring.destroy();
    }
}

export default BossArena;
