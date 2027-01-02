import type { Page } from "@playwright/test";
import { dashToward, distance, expect, player, settle, toward, type Point } from "./combat";
import {
    enemy,
    telegraphs,
    waitForTelegraph,
    waitForTelegraphGone,
    type TelegraphState,
    type ZoneShape,
} from "./telegraph";

// Domain helpers for signature-move specs (#1171 Forest, #1172 Forest POI,
// #1173 Desert + Tundra, #1176 miniboss extra moves), on top of the telegraph
// framework (#1170). Specs talk about species, moves, zones and effects.
//
// The game side extends the Combat lab API (`window.__combatLab`, God mode
// only) by interface merging, so `support/combat.ts` stays as it is. Build
// PRs implement these methods; these helpers and the specs do not change.

/** What a move does on top of its damage. `none` for damage only. */
export type MoveEffect =
    | "burn"
    | "poison"
    | "slow"
    | "weaken"
    | "root"
    | "stun"
    | "knockback"
    | "steal"
    | "none";

/**
 * How a move reaches the player (agreed with #1170, Chris 2026-12-29: a move
 * must connect to hurt). body: the enemy's own collision as it moves, stopped
 * by obstacles. weapon: reach from where it stands, blocked by walls.
 * projectile: travels from it and hits the first target, stopped by
 * obstacles. lob: arcs over obstacles and lands on the drawn spot after a
 * visible flight. area: lands where drawn, no line or flight.
 */
export type Connects = "body" | "weapon" | "projectile" | "lob" | "area";

/** One of an enemy's telegraphed moves, as configured (after miniboss scaling). */
export interface MoveInfo {
    /** The move's name as players see it, e.g. "Fire lance". */
    name: string;
    shape: ZoneShape;
    connects: Connects;
    /** How many zones it puts down at once (Fire rain: 3). */
    zones: number;
    /** Base windup in seconds, before Combat lab windup multipliers. */
    windup: number;
    /** Health the hit takes off a target with no armour. */
    damage: number;
    effect: MoveEffect;
    /** Seconds of stun or root, where the effect has one. */
    effectSeconds?: number;
    /** True for a miniboss's extra move from the shared pool. */
    pool: boolean;
}

/** A control or bane on the player right now (knockback shows for 0.5s). */
export type PlayerEffect = Exclude<MoveEffect, "none" | "steal">;

// Shapes, spawning, telegraphs and triggerMove come from ./telegraph (#1170).
declare module "./combat" {
    interface CombatLabApi {
        /** The enemy's telegraphed moves (empty for a plain species). */
        moves(enemy: number): MoveInfo[];
        /** Damage of one of the enemy's auto-attacks against no armour. */
        autoDamage(enemy: number): number;
        /** Names of the moves the enemy has finished (hit or missed) so far. */
        movesUsed(enemy: number): string[];
        /** Kills the enemy as a player hit would. */
        killEnemy(enemy: number): void;
        /** Species of every live enemy. */
        speciesAlive(): string[];
        /** Effects on the player right now. */
        playerEffects(): PlayerEffect[];
        /** The player's gold. */
        playerGold(): number;
        /** Sets the player's gold, so steals have something to take. */
        setGold(amount: number): void;
    }
}

/** Gold the player carries into every duel, so a steal can be seen. */
export const DUEL_GOLD = 500;

/** God mode, in a fight, AI frozen, player in open ground with DUEL_GOLD. */
export async function setUpDuel(page: Page): Promise<Point> {
    await page.evaluate(() => window.__combatLab!.freezeAI(true));
    await page.evaluate((g) => window.__combatLab!.setGold(g), DUEL_GOLD);
    return page.evaluate(() => window.__combatLab!.placeInOpen(500));
}

/** Spawns one `species` enemy `distance` px east of the player; returns its id. */
export const spawnFoe = (page: Page, species: string, distance: number, miniboss = false) =>
    page.evaluate(([s, d, m]) => window.__combatLab!.spawnEnemy(s, d, { miniboss: m }), [
        species,
        distance,
        miniboss,
    ] as const);

export const movesOf = (page: Page, enemy: number) =>
    page.evaluate((id) => window.__combatLab!.moves(id), enemy);

export const playerEffects = (page: Page) =>
    page.evaluate(() => window.__combatLab!.playerEffects());

export const gold = (page: Page) => page.evaluate(() => window.__combatLab!.playerGold());

export async function triggerMove(page: Page, enemy: number, move?: string): Promise<void> {
    await page.evaluate(([id, m]) => window.__combatLab!.triggerMove(id, m), [
        enemy,
        move,
    ] as const);
}

/** Every zone enemy `id` has on the ground now. */
export const zonesOf = async (page: Page, id: number): Promise<TelegraphState[]> =>
    (await telegraphs(page)).filter((t) => t.enemy === id);

/** Waits until the enemy's zone has `seconds` or less left to fill. */
export async function zoneAbout(page: Page, enemy: number, seconds: number): Promise<void> {
    await page.waitForFunction(
        ([id, s]) =>
            window
                .__combatLab!.telegraphs()
                .some((t) => t.enemy === id && t.windup * (1 - t.fill) <= s),
        [enemy, seconds] as const,
        { polling: 16, timeout: 5_000 }
    );
}

/** Dashes straight away from the enemy, just before its zone fills. */
export async function dashOutOf(page: Page, id: number): Promise<void> {
    await zoneAbout(page, id, 0.15);
    const foe = (await enemy(page, id))!;
    const me = await player(page);
    await dashToward(page, toward(foe, me, distance(foe, me) + 1000));
}

/** One row of a species' move table in the spec. */
export interface MoveRow {
    species: string;
    move: string;
    shape: ZoneShape;
    connects: Connects;
    windup: number;
    effect: MoveEffect;
    effectSeconds?: number;
    /** Zones put down at once, when more than one. */
    zones?: number;
    /** How far east of the player to spawn it so the move reaches. */
    at: number;
}

/**
 * The three scenarios every signature move must meet: it telegraphs its
 * shape for its windup, it lands with damage and effect on a player who
 * stays, and it misses a player who dashes out.
 */
export function moveScenarios(
    test: typeof import("@playwright/test").test,
    issue: number,
    row: MoveRow,
    enter: (page: Page) => Promise<void>
): void {
    const tag = `@${issue}`;
    const { species, move, shape, connects, windup, effect, at } = row;
    const zones = row.zones ?? 1;

    test(
        `#${issue} ${species}'s ${move} telegraphs ${zones === 1 ? "a" : zones} ${shape} for ${windup}s`,
        { tag },
        async ({ page }) => {
            // Given a lone <species> in reach, AI frozen
            await enter(page);
            await setUpDuel(page);
            const foe = await spawnFoe(page, species, at);
            // Then its move is the one in the table
            const info = (await movesOf(page, foe))[0]!;
            expect(info).toMatchObject({ name: move, shape, connects, zones, windup, effect });
            if (row.effectSeconds !== undefined) expect(info.effectSeconds).toBe(row.effectSeconds);
            // When the move starts
            await triggerMove(page, foe);
            // Then its zones show that shape, one covering the player, filling over the windup
            await waitForTelegraph(page, foe);
            const shown = await zonesOf(page, foe);
            expect(shown).toHaveLength(zones);
            for (const zone of shown) expect(zone.shape).toBe(shape);
            expect(shown.some((z) => z.coversPlayer)).toBe(true);
            expect(shown[0]!.windup).toBeCloseTo(windup, 2);
            const started = Date.now();
            const already = shown[0]!.fill * windup;
            await waitForTelegraphGone(page, foe);
            const lasted = (Date.now() - started) / 1000 + already;
            expect(lasted).toBeGreaterThan(windup - 0.1);
            expect(lasted).toBeLessThan(windup + 0.3);
        }
    );

    test(
        `#${issue} ${species}'s ${move} hits a player who stays${effect === "none" ? "" : ` (${effect})`}`,
        { tag },
        async ({ page }) => {
            // Given a lone <species> in reach, AI frozen
            await enter(page);
            const start = await setUpDuel(page);
            const foe = await spawnFoe(page, species, at);
            const auto = await page.evaluate((id) => window.__combatLab!.autoDamage(id), foe);
            const info = (await movesOf(page, foe))[0]!;
            const health = (await player(page)).health;
            const coins = await gold(page);
            expect(coins).toBeGreaterThan(0);
            // When the move fills with the player still in its zone
            await triggerMove(page, foe);
            await waitForTelegraph(page, foe);
            await waitForTelegraphGone(page, foe);
            // (a lob lands after a short flight)
            if (connects === "lob") await settle(page, 1);
            // Then it deals about 2.5x the species' auto-attack
            expect(info.damage).toBeGreaterThanOrEqual(Math.floor(auto * 2.5) - 1);
            expect(info.damage).toBeLessThanOrEqual(Math.ceil(auto * 2.5) + 1);
            expect((await player(page)).health).toBeLessThan(health);
            // And its effect
            if (effect === "knockback") {
                const foeAt = (await enemy(page, foe))!;
                expect(distance(foeAt, await player(page))).toBeGreaterThan(
                    distance(foeAt, start) + 20
                );
            } else if (effect === "steal") {
                expect(await gold(page)).toBeLessThan(coins);
            } else if (effect !== "none") {
                expect(await playerEffects(page)).toContain(effect);
            }
        }
    );

    test(
        `#${issue} dashing out of ${species}'s ${move} takes nothing`,
        { tag },
        async ({ page }) => {
            // Given a lone <species> in reach, AI frozen, its move winding up
            await enter(page);
            await setUpDuel(page);
            const foe = await spawnFoe(page, species, at);
            const health = (await player(page)).health;
            const coins = await gold(page);
            expect(coins).toBeGreaterThan(0);
            await triggerMove(page, foe);
            // When the player dashes away just before the zone fills
            await dashOutOf(page, foe);
            await waitForTelegraphGone(page, foe);
            await settle(page, connects === "lob" ? 1 : 0.3);
            // Then they take no damage, no effect, and keep their gold
            expect((await player(page)).health).toBe(health);
            expect(await playerEffects(page)).toEqual([]);
            expect(await gold(page)).toBe(coins);
        }
    );
}
