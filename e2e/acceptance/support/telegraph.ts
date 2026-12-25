import type { Page } from "@playwright/test";
import type { Point } from "./combat";

// Domain helpers for telegraphed signature moves (#1170, combat epic #1167).
//
// Extends the shared Combat lab API (`window.__combatLab`, see ./combat) with
// what the telegraph specs need. Build PRs implement these members; these
// helpers and the specs that use them do not change.

/** Shapes a signature move's ground zone can take. */
export type ZoneShape = "circle" | "line" | "cone" | "halfCircle" | "ring" | "fan";

/** A telegraph showing on the ground right now. */
export interface TelegraphState {
    /** Id of the enemy winding up (as `spawnEnemy` returns). */
    enemy: number;
    shape: ZoneShape;
    /** How full the zone is, 0 at the start of the windup to 1 when it hits. */
    fill: number;
    /** This telegraph's windup, in seconds, after any Combat lab multiplier. */
    windup: number;
    /** True while the player stands inside the zone. */
    coversPlayer: boolean;
}

/** One enemy, as the telegraph specs see it. */
export interface EnemyState extends Point {
    id: number;
    species: string;
    /** Seconds until its signature move is ready again; 0 when ready. */
    moveCooldown: number;
}

/** The windup multipliers in effect, after any Combat lab override. */
export interface WindupTuning {
    global: number;
    species: Record<string, number>;
}

/** An effect on an enemy that interrupts a windup. */
export type Interrupt = "stun" | "freeze" | "knockback";

declare module "./combat" {
    interface PlayerState {
        /** The player is stunned right now. */
        stunned: boolean;
    }

    interface CombatLabApi {
        /**
         * Spawns an enemy of `species` `distance` px east of the player, already
         * after the player, with its signature move ready. Returns its id.
         */
        spawnEnemy(species: string, distance: number, options?: { miniboss?: boolean }): number;
        /** A live enemy by id, or null once it is gone. */
        enemy(id: number): EnemyState | null;
        /** Every telegraph showing now. */
        telegraphs(): TelegraphState[];
        /**
         * Makes enemy `id` (or the nearest) start a signature move now: `move`
         * names one when it has several. Skips cooldown and reach, and works
         * under Freeze AI; the 2-telegraph cap still applies.
         */
        triggerMove(id?: number, move?: string): void;
        /** Applies an interrupting effect to enemy `id`. */
        interruptEnemy(id: number, effect: Interrupt): void;
        /** The windup multipliers in effect. */
        windups(): WindupTuning;
        /** The windup a species' move would use now, in seconds. */
        windupOf(species: string): number;
    }
}

export const spawnEnemy = (page: Page, species: string, distance: number): Promise<number> =>
    page.evaluate(([s, d]) => window.__combatLab!.spawnEnemy(s, d), [species, distance] as const);

export const telegraphs = (page: Page): Promise<TelegraphState[]> =>
    page.evaluate(() => window.__combatLab!.telegraphs());

export const enemy = (page: Page, id: number) =>
    page.evaluate((i) => window.__combatLab!.enemy(i), id);

/** Waits until enemy `id` (or any enemy) shows a telegraph; returns it. */
export async function waitForTelegraph(
    page: Page,
    id?: number,
    timeout = 15_000
): Promise<TelegraphState> {
    const handle = await page.waitForFunction(
        (i) => window.__combatLab!.telegraphs().find((t) => i === undefined || t.enemy === i),
        id,
        { polling: 16, timeout }
    );
    return (await handle.jsonValue()) as TelegraphState;
}

/** Waits until enemy `id` shows no telegraph. */
export async function waitForTelegraphGone(page: Page, id: number, timeout = 5_000) {
    await page.waitForFunction(
        (i) => !window.__combatLab!.telegraphs().some((t) => t.enemy === i),
        id,
        { polling: 16, timeout }
    );
}

/** One frame's sample, taken inside the page. */
export interface Sample {
    /** Seconds since sampling began. */
    t: number;
    health: number;
    telegraphs: TelegraphState[];
}

/** Samples the player's health and the telegraphs every frame for `seconds`. */
export const watch = (page: Page, seconds: number): Promise<Sample[]> =>
    page.evaluate(
        (ms) =>
            new Promise<Sample[]>((resolve) => {
                const lab = window.__combatLab!;
                const out: Sample[] = [];
                const start = performance.now();
                const tick = () => {
                    const t = (performance.now() - start) / 1000;
                    out.push({ t, health: lab.player().health, telegraphs: lab.telegraphs() });
                    if (t * 1000 < ms) requestAnimationFrame(tick);
                    else resolve(out);
                };
                tick();
            }),
        seconds * 1000
    );
