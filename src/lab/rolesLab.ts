import type { GameObjects, Scene } from "phaser";
import type Enemy from "@entities/Enemy/Enemy";
import type Player from "@entities/Player/Player";
import type Minion from "@entities/Minion/Minion";
import RangerPet, { rangerPetDefinition } from "@entities/Minion/RangerPet";
import type { Role, RoleState } from "@entities/Enemy/roles/roles";
import type { EnemyType } from "@/types/game";
import type { GameSceneLike } from "@/types/scene";
import { FONTS, pixelFontSize } from "@config/fonts";

// Combat lab tools for enemy roles (#1174): what e2e/acceptance/support/roles.ts
// drives on `window.__combatLab`, plus the telegraph overlay (each enemy's role
// and state over its head). Merged into the Combat lab API by createCombatLab.

export interface Point {
    x: number;
    y: number;
}

export interface EnemyView extends Point {
    id: number;
    species: string;
    role: Role;
    state: RoleState;
    reach: number;
    foe: "player" | "minion" | null;
}

export interface OverlayLabel {
    id: number;
    role: Role;
    state: RoleState;
}

export interface RolesLabApi {
    spawnAt(species: string, offset: Point): number;
    roster(): EnemyView[];
    targetEnemy(id: number): void;
    summonTaunter(offset: Point): Point;
    taunter(): Point | null;
    overlayLabels(): OverlayLabel[];
    keepPlayerAlive(): void;
}

export interface RolesLabScene extends GameSceneLike {
    spawnEnemy(id: EnemyType, at: Point, difficulty?: number): Enemy;
}

// How long a lab taunt holds (ms): longer than any spec waits.
const LAB_TAUNT_MS = 30_000;
// The lab taunter's health, so a whole pack can't kill it mid-spec.
const LAB_TAUNTER_HEALTH = 1_000_000;

// Whether the telegraph overlay is on (Combat lab setting, applyLabSettings).
let overlayOn = false;
export const setRoleOverlay = (on: boolean): void => {
    overlayOn = on;
};

// Hit zones: each enemy's attack reach, red while it is in contact.
const ZONE_COLOUR = 0xffe066;
const ZONE_HOT_COLOUR = 0xff4040;

/**
 * Draws each enemy's role and state over its head, and its hit zone (its
 * attack reach) round it, while the overlay is on. Signature-move zones
 * (#1170) draw their own telegraphs.
 */
export class RoleOverlay {
    private labels = new Map<Enemy, GameObjects.Text>();
    private zones: GameObjects.Graphics | null = null;

    constructor(
        private scene: Scene,
        private enemies: () => Enemy[]
    ) {
        scene.events.on("postupdate", this.draw, this);
        scene.events.once("shutdown", this.destroy, this);
    }

    /** What is drawn now, one label per live enemy (empty when off). */
    current(ids: Map<Enemy, number>): OverlayLabel[] {
        if (!overlayOn) return [];
        return [...this.labels.keys()]
            .filter((e) => e.role && ids.has(e))
            .map((e) => ({ id: ids.get(e)!, role: e.role!, state: e.role_state }));
    }

    private draw(): void {
        if (!overlayOn) {
            if (this.labels.size || this.zones) this.clear();
            return;
        }
        const live = new Set(this.enemies().filter((e) => e.role));
        this.zones ??= this.scene.add.graphics();
        this.zones.clear();
        for (const [enemy, text] of this.labels)
            if (!live.has(enemy)) {
                text.destroy();
                this.labels.delete(enemy);
            }
        for (const enemy of live) {
            let text = this.labels.get(enemy);
            if (!text) {
                text = this.scene.add
                    .text(0, 0, "", {
                        fontFamily: FONTS.outline,
                        fontSize: pixelFontSize(8),
                        color: "#ffe066",
                        stroke: "#000",
                        strokeThickness: 3,
                    })
                    .setOrigin(0.5, 1);
                this.labels.set(enemy, text);
            }
            text.setText(`${enemy.role} · ${enemy.role_state}`);
            text.setPosition(enemy.x, enemy.y - enemy.displayHeight / 2 - 26);
            text.setDepth(enemy.depth + 1);
            const hot = enemy.role_state === "attacking";
            this.zones.lineStyle(1, hot ? ZONE_HOT_COLOUR : ZONE_COLOUR, hot ? 0.8 : 0.4);
            this.zones.strokeCircle(enemy.x, enemy.y, enemy.attack_radius);
        }
        this.zones.setDepth(Number.MAX_SAFE_INTEGER);
    }

    private clear(): void {
        for (const text of this.labels.values()) text.destroy();
        this.labels.clear();
        this.zones?.destroy();
        this.zones = null;
    }

    destroy(): void {
        this.clear();
        this.scene.events.off("postupdate", this.draw, this);
    }
}

export function createRolesLab(
    scene: RolesLabScene,
    enemies: () => Enemy[]
): RolesLabApi & { release(): void } {
    const overlay = new RoleOverlay(scene, enemies);
    const player = (): Player => scene.player as unknown as Player;
    // Lab-spawned enemies by id, so the biome's own spawns never skew a spec.
    const ids = new Map<Enemy, number>();
    const byId = new Map<number, Enemy>();
    let nextId = 1;
    let taunter: Minion | null = null;
    let keepAlive = false;

    const live = (e: Enemy): boolean => e.active && e.state === "spawned";

    const heal = (): void => {
        if (!keepAlive) return;
        const { health } = player();
        const missing = health.stats.max - health.getValue();
        if (missing > 0) health.adjustValue(missing, "heal", false);
    };
    scene.events.on("update", heal);

    // Lab fights run on real time. Phaser smooths each frame's delta and, after
    // a long frame, caps it at one 60fps frame for the next 120 frames, so on a
    // slow machine (headless CI at a few fps) enemies walk at a tenth of their
    // speed against the wall clock that role checks are timed by. Raw deltas
    // keep movement true to time; Arcade still steps physics at 60Hz.
    const loop = scene.game.loop;
    let smoothStep: boolean | null = null;
    const realTime = (): void => {
        if (smoothStep !== null) return;
        smoothStep = loop.smoothStep;
        loop.smoothStep = false;
    };

    return {
        release: () => {
            scene.events.off("update", heal);
            overlay.destroy();
            if (smoothStep !== null) loop.smoothStep = smoothStep;
        },

        spawnAt: (species, offset) => {
            realTime();
            const hero = player();
            const enemy = scene.spawnEnemy(species as EnemyType, {
                x: hero.x + offset.x,
                y: hero.y + offset.y,
            });
            enemy.target = hero as never;
            enemy.setChasing();
            const id = nextId++;
            ids.set(enemy, id);
            byId.set(id, enemy);
            return id;
        },

        roster: () =>
            [...ids.keys()].filter(live).map((e) => ({
                id: ids.get(e)!,
                species: String(e.key),
                x: e.x,
                y: e.y,
                role: e.role ?? "skirmisher",
                state: e.role_state,
                reach: e.attack_radius,
                foe: e.foe ? "minion" : e.target ? "player" : null,
            })),

        targetEnemy: (id) => byId.get(id)?.select(),

        summonTaunter: (offset) => {
            const hero = player();
            const allies = scene.allies;
            if (!allies) throw new Error("Combat lab: no allies in this scene");
            const definition = rangerPetDefinition(hero.stats, 1);
            const minion = allies.summon(
                {
                    ...definition,
                    source: "CombatLab",
                    stats: { ...definition.stats, health_max: LAB_TAUNTER_HEALTH },
                },
                { x: hero.x + offset.x, y: hero.y + offset.y }
            );
            if (!minion) throw new Error("Combat lab: could not summon a taunter");
            taunter = minion;
            const pet = new RangerPet(minion, () => {
                if (taunter === minion) taunter = null;
            });
            pet.taunt([...ids.keys()].filter(live), LAB_TAUNT_MS);
            return { x: minion.x, y: minion.y };
        },

        taunter: () => (taunter?.alive ? { x: taunter.x, y: taunter.y } : null),

        overlayLabels: () => overlay.current(ids),

        keepPlayerAlive: () => {
            keepAlive = true;
        },
    };
}
