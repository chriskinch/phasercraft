import type { Physics, Scene } from "phaser";
import type Enemy from "@entities/Enemy/Enemy";
import { shotsIn } from "@entities/Enemy/abilities/signature/connect";
import {
    attachSignature,
    type SignatureHandle,
} from "@entities/Enemy/abilities/signature/signature";
import {
    effectiveWindup,
    tuneWindups,
    windupTuning,
    type WindupTuning,
} from "@entities/Enemy/abilities/signature/tuning";
import { anyZoneContains, type Point } from "@entities/Enemy/abilities/signature/zones";
import enemyTypes from "@config/enemies";
import type { Connects, EnemyType, SignatureAbilityDef, ZoneShape } from "@/types/game";
import type { GameSceneLike } from "@/types/scene";

// Combat lab tools for signature moves (#1170): spawn an enemy with its move
// ready, read its telegraphs, trigger or interrupt its move, and tune windups.
// Merged into `window.__combatLab` (combat epic #1167) with the dash tools, so
// the acceptance specs (e2e/acceptance/support/telegraph.ts) and the T key
// drive the same calls. God mode only; nothing here is saved.

export interface LabTelegraph {
    enemy: number;
    shape: ZoneShape;
    fill: number;
    windup: number;
    coversPlayer: boolean;
}

export interface LabEnemy extends Point {
    id: number;
    species: string;
    moveCooldown: number;
}

export type LabInterrupt = "stun" | "freeze" | "knockback";

export interface LabShot extends Point {
    enemy: number;
}

export interface SignatureLabApi {
    spawnEnemy(species: string, distance: number, options?: { miniboss?: boolean }): number;
    enemy(id: number): LabEnemy | null;
    telegraphs(): LabTelegraph[];
    triggerMove(id?: number, move?: string): void;
    interruptEnemy(id: number, effect: LabInterrupt): void;
    windups(): WindupTuning;
    tuneWindups(change: Partial<WindupTuning>): void;
    windupOf(species: string): number;
    placeObstacle(at: Point): void;
    spawnCaster(connects: Connects, distance: number): number;
    moveShots(): LabShot[];
}

/** What these tools need from the biome scene. BiomeScene provides it. */
export interface SignatureLabScene extends GameSceneLike {
    spawnEnemy(id: EnemyType, at: Point, difficulty?: number): Enemy;
    spawnMiniboss(id: EnemyType, at: Point, difficulty?: number): Enemy;
}

// A lab-owned source for the effects it applies.
const LAB_SOURCE = { id: "combat-lab-signature" };
const INTERRUPT_MS = 1500;
const KNOCKBACK_SPEED = 300;
// A lab obstacle's side, in px: a crate the size of a tree trunk.
const OBSTACLE_SIZE = 32;
// The species a lab caster borrows its body and stats from.
const CASTER_SPECIES = "boar";

/**
 * The one move a lab caster (#1223) uses for each connection type, aimed at
 * the player: weapon reach round itself, a line for a projectile, a circle on
 * the player for a lob or an area. Each winds up for 0.8s.
 */
export function casterMove(connects: Connects): SignatureAbilityDef {
    const base = {
        kind: "signature" as const,
        name: `Lab ${connects}`,
        windup: 0.8,
        damage: 2.5,
        cooldown: [6, 10] as [number, number],
        connects,
    };
    switch (connects) {
        case "body":
            return { ...base, shape: "line", size: 240, charge: true };
        case "weapon":
            return { ...base, shape: "circle", size: 120, at: "self" };
        case "projectile":
            return { ...base, shape: "line", size: 320, width: 24 };
        case "lob":
        case "area":
            return { ...base, shape: "circle", size: 60, at: "target", reach: 400 };
    }
}

// Stable ids for live enemies, so specs can name one across calls.
const ids = new WeakMap<Enemy, number>();
let nextId = 1;
export function labId(enemy: Enemy): number {
    let id = ids.get(enemy);
    if (id === undefined) {
        id = nextId++;
        ids.set(enemy, id);
    }
    return id;
}

/** Every species with a signature move, in config order. */
export function signatureSpecies(): string[] {
    return Object.entries(enemyTypes as Record<string, { abilities?: { kind: string }[] }>)
        .filter(([, config]) => config.abilities?.some((a) => a.kind === "signature"))
        .map(([id]) => id);
}

/** The base windup of a species' signature move, or null if it has none. */
export function baseWindup(species: string): number | null {
    const config = (enemyTypes as Record<string, { abilities?: { kind: string }[] }>)[species];
    const move = config?.abilities?.find((a) => a.kind === "signature") as
        | SignatureAbilityDef
        | undefined;
    return move?.windup ?? null;
}

export function createSignatureLab(scene: SignatureLabScene): SignatureLabApi {
    const live = (): Enemy[] =>
        (scene.enemies.getChildren() as unknown as Enemy[]).filter((e) => e.alive);
    const byId = (id: number): Enemy | null => live().find((e) => labId(e) === id) ?? null;
    const nearest = (): Enemy | null => {
        const p = scene.player;
        let best: Enemy | null = null;
        let bestD = Infinity;
        for (const e of live()) {
            if (!e.signatureMove()) continue;
            const d = Math.hypot(e.x - p.x, e.y - p.y);
            if (d < bestD) [best, bestD] = [e, d];
        }
        return best;
    };

    const spawnEnemy: SignatureLabApi["spawnEnemy"] = (species, distance, options = {}) => {
        const p = scene.player;
        const at = { x: p.x + distance, y: p.y };
        const id = species as EnemyType;
        const enemy = options.miniboss ? scene.spawnMiniboss(id, at) : scene.spawnEnemy(id, at);
        enemy.target = p as unknown as Enemy["target"];
        enemy.signatureMove()?.makeReady();
        return labId(enemy);
    };

    return {
        spawnEnemy,
        enemy(id) {
            const e = byId(id);
            if (!e) return null;
            return {
                id,
                species: e.key,
                x: e.x,
                y: e.y,
                moveCooldown: e.signatureMove()?.cooldownLeft() ?? 0,
            };
        },
        telegraphs() {
            const p = scene.player;
            return live().flatMap((e) => {
                const shown = e.signatureMove()?.telegraph();
                if (!shown) return [];
                const move = e.signatureMove() as SignatureHandle;
                return [
                    {
                        enemy: labId(e),
                        shape: move.def.shape,
                        fill: shown.fill,
                        windup: shown.windup,
                        coversPlayer: anyZoneContains(shown.zones, p),
                    },
                ];
            });
        },
        // Each enemy has one signature move until #1176 adds miniboss extras;
        // `move` is accepted now so those specs can name one.
        triggerMove(id) {
            const e = id === undefined ? nearest() : byId(id);
            e?.signatureMove()?.trigger();
        },
        interruptEnemy(id, effect) {
            const e = byId(id);
            if (!e) return;
            if (effect === "knockback") {
                const p = scene.player;
                const a = Math.atan2(e.y - p.y, e.x - p.x);
                e.body?.setVelocity(Math.cos(a) * KNOCKBACK_SPEED, Math.sin(a) * KNOCKBACK_SPEED);
                e.signatureMove()?.interrupt();
                return;
            }
            e.effects.apply({
                id: effect === "stun" ? "charge" : "frozen",
                source: LAB_SOURCE,
                durationMs: INTERRUPT_MS,
            });
        },
        windups: () => windupTuning(),
        tuneWindups: (change) => tuneWindups(change),
        windupOf(species) {
            const base = baseWindup(species);
            return base === null ? 0 : effectiveWindup(base, species);
        },
        placeObstacle(at) {
            const rect = {
                x: at.x - OBSTACLE_SIZE / 2,
                y: at.y - OBSTACLE_SIZE / 2,
                width: OBSTACLE_SIZE,
                height: OBSTACLE_SIZE,
            };
            scene.navigation?.addObstacle(rect);
            const world = scene as unknown as Scene;
            const block = world.add.rectangle(at.x, at.y, OBSTACLE_SIZE, OBSTACLE_SIZE, 0x5a3d22);
            block.setStrokeStyle(2, 0x1d1b16).setDepth(2);
            world.physics.add.existing(block, true);
            const solid = block as unknown as Physics.Arcade.Body["gameObject"];
            world.physics.add.collider(scene.player as never, solid);
            world.physics.add.collider(scene.enemies as never, solid);
        },
        spawnCaster(connects, distance) {
            const id = spawnEnemy(CASTER_SPECIES, distance);
            const e = byId(id);
            if (!e) return id;
            const old = e.signatureMove();
            old?.cleanup();
            const move = attachSignature(e, casterMove(connects));
            e.abilities = [...e.abilities.filter((a) => a !== old), move];
            move.makeReady();
            return id;
        },
        moveShots() {
            return shotsIn(scene).map((shot) => ({
                enemy: labId(shot.owner as Enemy),
                x: shot.x,
                y: shot.y,
            }));
        },
    };
}
