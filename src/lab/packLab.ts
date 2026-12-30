import type Enemy from "@entities/Enemy/Enemy";
import { newPackId } from "@entities/Enemy/packs";
import { CLUSTER_BASE_RADIUS } from "@config/area";
import { clusterRadius, sampleInDisc } from "@helpers/spawnConfig";
import store from "@store";
import { isPlaytesting, startPlaytest } from "@store/playtest";
import type { EnemyType } from "@/types/game";
import type { LabScene, Point } from "./combatLab";

// Combat lab pack tools (#1175): Spawn pack, plus what the pack specs
// (e2e/acceptance/support/1175.ts) need to watch alerts and leashes. Spawning
// starts the playtest sandbox (#1151), so a lab fight never touches a real save.

export type EnemyMood = "idle" | "engaged" | "leashing";

export interface PackMember extends Point {
    id: number;
    species: string;
    miniboss: boolean;
    pack: string | null;
    home: Point;
    health: number;
    maxHealth: number;
    mood: EnemyMood;
    /** Scene time (s) it last became engaged; null if it never has. */
    engagedAt: number | null;
}

export interface SpawnPackOptions {
    species: string | "mixed";
    size: number;
    distance: number;
}

export interface PackLabApi {
    clock(): number;
    inSandbox(): boolean;
    spawnPack(options: SpawnPackOptions): number[];
    spawnLoner(options: { species: string; at: Point; miniboss?: boolean }): number;
    packMember(id: number): PackMember;
    movePlayerTo(at: Point): void;
    moveSleeper(id: number, to: Point): void;
    dragEnemy(id: number, distance: number): void;
    hitEnemy(id: number, share: number): number;
    breakingOff(enemyId: number): boolean;
}

/** What the pack tools borrow from the rest of the lab. */
export interface PackLabHelpers {
    moveTo(p: Point): Point;
    standable(p: Point): boolean;
    /** A straight sweep from `a` to `b` meets no terrain. */
    clearLine(a: Point, b: Point): boolean;
}

/** The "Mixed pack" choice in the Spawn pack tool. */
export const MIXED = "mixed";

const ANGLES = 16;
const DRAG_ANGLES = 64;
const MEMBER_ATTEMPTS = 30;

export function moodOf(enemy: Enemy): EnemyMood {
    if (enemy.isLeashing()) return "leashing";
    return enemy.isEngaged() ? "engaged" : "idle";
}

/**
 * `size` species for a pack: all `species`, or for a mixed pack picks from
 * the biome's pool with at least 2 different species when the pool allows.
 */
export function packSpecies(
    species: string,
    size: number,
    pool: readonly EnemyType[],
    random: () => number = Math.random
): EnemyType[] {
    if (species !== MIXED) return Array.from({ length: size }, () => species as EnemyType);
    const choices = pool.length > 0 ? pool : (["baby-ghoul"] as EnemyType[]);
    const picks = Array.from(
        { length: size },
        () => choices[Math.floor(random() * choices.length)] ?? choices[0]!
    );
    if (size > 1 && new Set(picks).size < 2) {
        const other = choices.find((id) => id !== picks[0]);
        if (other) picks[picks.length - 1] = other;
    }
    return picks;
}

export function createPackLab(
    scene: LabScene,
    { moveTo, standable, clearLine }: PackLabHelpers
): PackLabApi {
    const known = new Map<number, Enemy>();
    let next = 0;

    const track = (enemy: Enemy): number => {
        next += 1;
        known.set(next, enemy);
        return next;
    };

    const get = (id: number): Enemy => {
        const enemy = known.get(id);
        if (!enemy) throw new Error(`Combat lab: no enemy ${id}`);
        return enemy;
    };

    const asleep = (enemy: Enemy): Enemy => {
        enemy.target = null;
        enemy.provoked = false;
        enemy.setIdle();
        enemy.setWandering();
        return enemy;
    };

    const place = (enemy: Enemy, at: Point): void => {
        enemy.setPosition(at.x, at.y);
        enemy.body?.reset(at.x, at.y);
    };

    const sandbox = (): void => startPlaytest(store);

    return {
        clock: () => scene.time.now / 1000,

        inSandbox: () => isPlaytesting(store.getState()),

        spawnPack: ({ species, size, distance }) => {
            sandbox();
            const hero = scene.player;
            const spread = clusterRadius(size, CLUSTER_BASE_RADIUS);
            const ids = packSpecies(species, size, scene.speciesPool());
            for (let a = 0; a < ANGLES; a++) {
                const angle = (a / ANGLES) * Math.PI * 2;
                const centre = {
                    x: hero.x + Math.cos(angle) * distance,
                    y: hero.y + Math.sin(angle) * distance,
                };
                if (!standable(centre)) continue;
                const points: Point[] = [];
                for (const _ of ids) {
                    for (let t = 0; t < MEMBER_ATTEMPTS; t++) {
                        const p = sampleInDisc(centre, spread, Math.random);
                        const apart = points.every((q) => Math.hypot(p.x - q.x, p.y - q.y) >= 24);
                        if (standable(p) && apart) {
                            points.push(p);
                            break;
                        }
                    }
                }
                if (points.length < ids.length) continue;
                const pack = newPackId("lab");
                return ids.map((id, i) => {
                    const enemy = asleep(scene.spawnEnemy(id, points[i]!, 1));
                    enemy.pack = pack;
                    return track(enemy);
                });
            }
            throw new Error(`Combat lab: no room for a pack ${distance}px away`);
        },

        spawnLoner: ({ species, at, miniboss = false }) => {
            sandbox();
            const enemy = miniboss
                ? scene.spawnMiniboss(species as EnemyType, at, 1)
                : scene.spawnEnemy(species as EnemyType, at, 1);
            enemy.pack = null;
            return track(asleep(enemy));
        },

        packMember: (id) => {
            const enemy = get(id);
            return {
                id,
                x: enemy.x,
                y: enemy.y,
                species: enemy.key,
                miniboss: enemy.boss,
                pack: enemy.pack,
                home: { ...enemy.home },
                health: enemy.health.getValue(),
                maxHealth: enemy.health.stats.max,
                mood: moodOf(enemy),
                engagedAt: enemy.engaged_at === null ? null : enemy.engaged_at / 1000,
            };
        },

        movePlayerTo: (at) => {
            moveTo(at);
        },

        moveSleeper: (id, to) => {
            const enemy = get(id);
            place(enemy, to);
            enemy.home = { ...to };
            asleep(enemy);
        },

        dragEnemy: (id, distance) => {
            const enemy = get(id);
            const { home } = enemy;
            const away = Math.atan2(enemy.y - home.y, enemy.x - home.x);
            // Its own heading first, then round the clock, for open ground;
            // a straight way home if there is one, so the walk back is direct.
            for (const straight of [true, false]) {
                for (let a = 0; a < DRAG_ANGLES; a++) {
                    const angle = away + (a / DRAG_ANGLES) * Math.PI * 2;
                    const dx = Math.cos(angle);
                    const dy = Math.sin(angle);
                    const at = { x: home.x + dx * distance, y: home.y + dy * distance };
                    const ahead = { x: at.x + dx * 100, y: at.y + dy * 100 };
                    if (!standable(at) || !standable(ahead)) continue;
                    if (straight && !clearLine(at, home)) continue;
                    place(enemy, at);
                    moveTo(ahead);
                    return;
                }
            }
            throw new Error(`Combat lab: no open ground ${distance}px from enemy ${id}'s spawn`);
        },

        hitEnemy: (id, share) => {
            const enemy = get(id);
            enemy.hit({ power: enemy.health.stats.max * share });
            return scene.time.now / 1000;
        },

        breakingOff: (enemyId) => get(enemyId).isBreakingOff(),
    };
}
