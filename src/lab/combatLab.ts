import { resetWindups, tuneWindups } from "@entities/Enemy/abilities/signature/tuning";
import { createHitFxLab, type HitFxLabApi } from "./hitFxLab";
import { createSignatureLab, type SignatureLabApi, type SignatureLabScene } from "./signatureLab";
import type Enemy from "@entities/Enemy/Enemy";
import type Player from "@entities/Player/Player";
import type { EnemyType } from "@/types/game";
import type { GameSceneLike } from "@/types/scene";
import type { Rect } from "@helpers/walkability";
import { clearDashOverrides, dashTuning, setDashOverrides, type DashTuning } from "@config/dash";
import { createRolesLab, setRoleOverlay, type RolesLabApi } from "./rolesLab";
import { readSettings, type Settings } from "@services/settingsStorage";
import { setAIFrozen } from "./freeze";
import { clearDustLog, dustLog, type DustPuff } from "@entities/Player/dashDust";
import { PracticeDummy, setDummyWindup, type DummyTarget } from "./practiceDummy";
import { createPackLab, type PackLabApi } from "./packLab";

// Combat lab (combat epic #1167): God-mode playtest tools for fights. The
// Settings screen's Combat lab group and the acceptance specs
// (e2e/acceptance/support/combat.ts) drive the same API, installed on
// `window.__combatLab` while a biome runs with God mode on, and removed when
// the biome shuts down. Nothing here writes to the save.

export interface Point {
    x: number;
    y: number;
}

export interface LabPlayerState extends Point {
    health: number;
    casting: boolean;
    channelling: boolean;
    stunned: boolean;
}

export interface CombatLabApi extends PackLabApi, RolesLabApi {
    ready(): boolean;
    player(): LabPlayerState;
    dash(): DashTuning;
    tuneDash(tuning: Partial<DashTuning>): void;
    toScreen(point: Point): Point;
    placeInOpen(clear: number): Point;
    placeFacingWall(gap: number): { player: Point; beyond: Point };
    controlPlayer(effect: "stun" | "root", seconds: number): void;
    startSpell(kind: "cast" | "channel"): void;
    spawnAttacker(species: string): void;
    freezeAI(frozen: boolean): void;
    spawnDummy(distance: number): Point;
    dummyNextSlam(): number;
    enemies(): Point[];
    /** The dash look (#1207): what the hero sprite shows now. */
    heroPose(): HeroPose;
    /** Every dash dust puff since the last clearDust(), oldest first. */
    dust(): DustPuff[];
    clearDust(): void;
}

export interface HeroPose {
    frame: "dash" | "idle" | "walk" | "other";
    facingLeft: boolean;
}

/** What the lab needs from the biome scene. BiomeScene provides it. */
export interface LabScene extends GameSceneLike, SignatureLabScene {
    spawnEnemy(id: EnemyType, at: Point, difficulty?: number): Enemy;
    spawnMiniboss(id: EnemyType, at: Point, difficulty?: number): Enemy;
    /** The biome's species, for a mixed pack (#1175). */
    speciesPool(): EnemyType[];
}

// The page global. Not a `declare global`: the acceptance specs declare the
// full API (including tools still to come) on Window themselves.
type LabWindow = { __combatLab?: CombatLabApi };
const labWindow = (): LabWindow => window as unknown as LabWindow;

/** The running biome's lab, for the Settings screen's in-fight tools. */
export const runningCombatLab = (): CombatLabApi | undefined =>
    typeof window === "undefined" ? undefined : labWindow().__combatLab;

/**
 * Puts the Combat lab's stored settings into effect: dash overrides, Freeze AI
 * and the dummy's windup. With God mode off, everything is back to normal.
 * Called by the Settings screen on each change and when a biome starts.
 */
export function applyLabSettings(settings: Settings): void {
    clearDashOverrides();
    if (settings.godMode) setDashOverrides(settings.dashOverrides ?? {});
    setAIFrozen(settings.godMode && !!settings.freezeAI);
    setDummyWindup(settings.godMode ? settings.dummyWindup : 0);
    resetWindups();
    if (settings.godMode) tuneWindups(settings.windupOverrides ?? {});
    setRoleOverlay(settings.godMode && settings.telegraphOverlay);
}

const DIRECTIONS: Point[] = [
    { x: 1, y: 0 },
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: -1 },
    { x: Math.SQRT1_2, y: Math.SQRT1_2 },
    { x: -Math.SQRT1_2, y: Math.SQRT1_2 },
    { x: Math.SQRT1_2, y: -Math.SQRT1_2 },
    { x: -Math.SQRT1_2, y: -Math.SQRT1_2 },
];

// Practice attackers hit this much harder than their species, so a hit is never
// undone by the player's health regen before it can be seen.
export const PRACTICE_DAMAGE_MULT = 4;

// A lab-owned source for control effects, so they never clash with a real one.
const LAB_SOURCE = { id: "combat-lab" };

/** Candidate points in growing rings around `centre`, nearest first. */
function* rings(centre: Point, step: number, max: number): Generator<Point> {
    yield { ...centre };
    for (let r = step; r <= max; r += step) {
        const count = Math.max(8, Math.round((2 * Math.PI * r) / step));
        for (let i = 0; i < count; i++) {
            const a = (i / count) * Math.PI * 2;
            yield { x: centre.x + Math.cos(a) * r, y: centre.y + Math.sin(a) * r };
        }
    }
}

export interface CombatLab extends CombatLabApi, SignatureLabApi, HitFxLabApi {
    /** Removes anything the lab put in the scene (the dummy). Idempotent. */
    release(): void;
}

export function createCombatLab(scene: LabScene): CombatLab {
    const player = (): Player => scene.player as unknown as Player;
    let dummy: PracticeDummy | null = null;

    const body = (): Rect => {
        const b = player().body;
        b.updateFromGameObject();
        return { x: b.x - player().x, y: b.y - player().y, width: b.width, height: b.height };
    };

    // 1 = a straight sweep from `a` to `b` meets no terrain.
    const clearLine = (a: Point, b: Point, rect: Rect = body()): boolean =>
        !scene.navigation || scene.navigation.firstHit(a, b, rect) === 1;
    // An enemy-sized footprint (a boar's is 24x32, the player's own is only its
    // feet): open ground must fit the enemies the specs spawn around the spot.
    const ENEMY_BODY = { x: -20, y: -20, width: 40, height: 40 };

    // Room above and below the spot to dash or step 300px away. Past the map's
    // edge the aim point is off screen, where the mouse can't reach it, and the
    // town gateway fills the top 96px, where stepping in pauses the fight.
    const AIM_ROOM = 420;

    const inBounds = (p: Point, margin: number): boolean => {
        const bounds = scene.physics.world.bounds;
        return (
            p.x > bounds.x + margin &&
            p.y > bounds.y + margin &&
            p.x < bounds.right - margin &&
            p.y < bounds.bottom - margin
        );
    };

    const standable = (p: Point): boolean =>
        inBounds(p, 24) && clearLine(p, { x: p.x + 1, y: p.y });

    const moveTo = (p: Point): Point => {
        const hero = player();
        scene.selected = null;
        hero.casting.cancelAll();
        hero.dash.finish();
        hero.setPosition(p.x, p.y);
        hero.body.updateFromGameObject();
        hero.destination = { x: null, y: null };
        hero.idle();
        // The camera follows the player: bring its view along now, so a point
        // aimed at straight after the move maps to the right place on screen.
        scene.cameras.main.preRender();
        return { x: hero.x, y: hero.y };
    };

    // Clears the floor around a fresh spot: nearby enemies are removed silently.
    const clearEnemiesNear = (p: Point, radius: number): void => {
        for (const child of [...scene.enemies.getChildren()]) {
            const enemy = child as unknown as Enemy;
            if (Math.hypot(enemy.x - p.x, enemy.y - p.y) <= radius) enemy.despawn?.();
        }
    };

    const liveEnemies = (): Enemy[] =>
        scene.enemies
            .getChildren()
            .map((c) => c as unknown as Enemy)
            .filter((e) => e.active && e.state === "spawned");

    const roles = createRolesLab(scene, liveEnemies);
    const hitFx = createHitFxLab(scene, player);

    return {
        ...createSignatureLab(scene),
        // Hit feedback and status overlays (#1226).
        ...hitFx,
        // Pack tools (#1175): Spawn pack, alert and leash.
        ...createPackLab(scene, { moveTo, standable, clearLine }),

        ready: () => scene.sys.isActive() && !!scene.player && player().alive,

        player: () => {
            const hero = player();
            const phase = hero.casting.castPhase();
            return {
                x: hero.x,
                y: hero.y,
                health: hero.health.stats.value,
                casting: phase === "windup",
                channelling: phase === "channel",
                stunned: hero.isStunned(),
            };
        },

        dash: () => dashTuning(),

        heroPose: () => {
            const hero = player().hero;
            if (hero.isLeaning()) return { frame: "dash", facingLeft: hero.flipX };
            const anim = hero.anims.currentAnim?.key;
            const frame =
                anim === "player-idle"
                    ? "idle"
                    : anim === "player-right-up" || anim === "player-left-down"
                      ? "walk"
                      : "other";
            return { frame, facingLeft: anim === "player-left-down" };
        },

        dust: () => dustLog(),

        clearDust: () => clearDustLog(),

        tuneDash: (tuning) => setDashOverrides(tuning),

        toScreen: ({ x, y }) => {
            const camera = scene.cameras.main;
            const canvas = scene.game.canvas;
            const rect = canvas.getBoundingClientRect();
            const sx = (x - camera.worldView.x) * camera.zoom + camera.x;
            const sy = (y - camera.worldView.y) * camera.zoom + camera.y;
            return {
                x: rect.left + (sx * rect.width) / scene.scale.width,
                y: rect.top + (sy * rect.height) / scene.scale.height,
            };
        },

        placeInOpen: (clear) => {
            const bounds = scene.physics.world.bounds;
            const across = Math.hypot(bounds.width, bounds.height);
            // The nearest spot with a clear lane east and `reach` clear all
            // round it, for a body the size of `rect`.
            const nearest = (reach: number, rect: Rect): Point | undefined => {
                for (const p of rings(player(), Math.max(32, clear / 6), across)) {
                    if (
                        inBounds(p, 100) &&
                        p.y - AIM_ROOM >= bounds.top &&
                        p.y + AIM_ROOM <= bounds.bottom &&
                        p.x + clear <= bounds.right - 24 &&
                        standable(p) &&
                        clearLine(p, { x: p.x + clear, y: p.y }) &&
                        DIRECTIONS.every((d) =>
                            clearLine(p, { x: p.x + d.x * reach, y: p.y + d.y * reach }, rect)
                        )
                    )
                        return p;
                }
                return undefined;
            };
            // Room for enemies to spawn all round, else at least for the player.
            const spot = nearest(200, ENEMY_BODY) ?? nearest(100, body());
            if (spot) {
                clearEnemiesNear(spot, clear + 300);
                return moveTo(spot);
            }
            throw new Error(`Combat lab: no open ground with ${clear}px clear`);
        },

        placeFacingWall: (gap) => {
            const reach = gap + 400;
            for (const p of rings(player(), 32, 2000)) {
                if (!standable(p)) continue;
                for (const d of DIRECTIONS.slice(0, 4)) {
                    const far = { x: p.x + d.x * reach, y: p.y + d.y * reach };
                    const t = scene.navigation?.firstHit(p, far, body()) ?? 1;
                    if (t === 1) continue;
                    const wall = t * reach;
                    if (wall <= gap + 2) continue;
                    const spot = { x: p.x + d.x * (wall - gap), y: p.y + d.y * (wall - gap) };
                    // Keep the aim point inside the world (and on screen), so a
                    // map-edge collider never stands in for a wall.
                    const beyond = gap + 200;
                    if (!standable(spot) || !inBounds(spot, beyond + 60)) continue;
                    clearEnemiesNear(spot, 400);
                    const at = moveTo(spot);
                    return {
                        player: at,
                        beyond: { x: at.x + d.x * beyond, y: at.y + d.y * beyond },
                    };
                }
            }
            throw new Error(`Combat lab: no wall found ${gap}px away`);
        },

        controlPlayer: (effect, seconds) => {
            player().banes.applyControl(effect, LAB_SOURCE, seconds * 1000);
        },

        startSpell: (kind) => {
            player().casting.holdForLab(kind === "cast" ? "windup" : "channel", 5);
        },

        spawnAttacker: (species) => {
            const hero = player();
            for (const p of rings(hero, 20, 200)) {
                const d = Math.hypot(p.x - hero.x, p.y - hero.y);
                if (d < 60 || !standable(p) || !clearLine(hero, p)) continue;
                const enemy = scene.spawnEnemy(species as EnemyType, p, 1);
                enemy.target = hero as unknown as Enemy["target"];
                // A practice attacker keeps attacking: the player can't kill it
                // (a kill's XP could level the player up and refill health
                // mid-test) and it gives nothing if it does go down.
                enemy.xp = 0;
                enemy.health.stats.max = 1_000_000;
                enemy.health.setValue(1_000_000);
                // And each hit outweighs the player's health regen, so a hit
                // always shows as lost health a few seconds later.
                enemy.stats.damage *= PRACTICE_DAMAGE_MULT;
                return;
            }
            throw new Error(`Combat lab: no room to spawn ${species}`);
        },

        freezeAI: (frozen) => setAIFrozen(frozen),

        spawnDummy: (distance) => {
            const hero = player();
            // Prefer west, so stepping away from it is east: the side
            // placeInOpen keeps clear. Then the rest.
            for (const d of [DIRECTIONS[1]!, DIRECTIONS[0]!, ...DIRECTIONS.slice(2)]) {
                const p = { x: hero.x + d.x * distance, y: hero.y + d.y * distance };
                if (!standable(p) || !clearLine(hero, p)) continue;
                dummy?.release();
                dummy = new PracticeDummy(scene, p.x, p.y, () =>
                    scene.player ? (player() as unknown as DummyTarget) : undefined
                );
                return { x: p.x, y: p.y };
            }
            throw new Error(`Combat lab: no room for a dummy ${distance}px away`);
        },

        dummyNextSlam: () => dummy?.nextSlam() ?? Infinity,

        enemies: () => liveEnemies().map((e) => ({ x: Math.round(e.x), y: Math.round(e.y) })),

        ...roles,

        release: () => {
            roles.release();
            hitFx.release();
            dummy?.release();
            dummy = null;
        },
    };
}

/** Installs the lab for `scene` while God mode is on; returns its remover. */
export function installCombatLab(scene: LabScene): () => void {
    if (typeof window === "undefined") return () => {};
    const settings = readSettings();
    applyLabSettings(settings);
    if (!settings.godMode) return () => {};
    const api = createCombatLab(scene);
    labWindow().__combatLab = api;
    // Trigger move (#1170): T makes the nearest enemy start its move now.
    const keyboard = scene.input?.keyboard;
    const trigger = (): void => api.triggerMove();
    keyboard?.on("keydown-T", trigger);
    return () => {
        keyboard?.off("keydown-T", trigger);
        api.release();
        if (labWindow().__combatLab === api) delete labWindow().__combatLab;
    };
}
