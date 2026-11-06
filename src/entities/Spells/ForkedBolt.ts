import { spellSource } from "@entities/Enemy/events";
import { SPELL_VALUES } from "@/lib/spellValues";
import { levelFactor } from "@/lib/levelScaling";
import { spellDefDefaults } from "@/types/game";
import type { SpellOptions, TargetType } from "@/types/game";
import type Turret from "@entities/Construct/Turret";
import type Enemy from "@entities/Enemy/Enemy";
import type { GameSceneLike } from "@/types/scene";
import { playSfx } from "@services/sfx";
import Spell from "./Spell";

const BOLT_COLOUR = 0x9fd8ff;
const CORE_COLOUR = 0xffffff;
const DEPTH = 990;
const FADE_MS = 300;
const KINKS = 4;
const JITTER = 7;

type Point = { x: number; y: number };

const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Instant bolt: hits the target, then hops to the nearest not-yet-hit enemy
 * within `hopRange` of the last hit, up to `jumps` times. Each hop deals
 * `falloff` of the previous hit, except a hop to or from a slowed enemy.
 * The player's minions and constructs relay the bolt (no damage, no jump used) to reach an
 * enemy beyond hop range; each relay is used once per cast.
 */
class ForkedBolt extends Spell {
    public type = "magic";
    public jumps: number = SPELL_VALUES.ForkedBolt.jumps;
    public hopRange: number = SPELL_VALUES.ForkedBolt.hopRange;
    public falloff: number = SPELL_VALUES.ForkedBolt.falloff;
    public bolts: Phaser.GameObjects.Graphics[] = [];
    public boltTweens: Phaser.Tweens.Tween[] = [];

    constructor(config: SpellOptions) {
        super({
            name: "forked-bolt",
            ...spellDefDefaults("ForkedBolt"),
            ...config,
        });
        this.hasAnimation = false;
        this.applyLevel();
    }

    applyLevel(): void {
        this.jumps = Math.round(
            SPELL_VALUES.ForkedBolt.jumps * levelFactor(this.spellType, "jumps", this.level)
        );
    }

    effect(target: TargetType | undefined): void {
        const first = target as Enemy | undefined;
        if (!first?.alive) return;
        this.target = first;

        // One roll for the whole chain; hops inherit the crit.
        const value = this.setValue(SPELL_VALUES.ForkedBolt.damage);
        const hit = new Set<Enemy>([first]);
        const relayed = new Set<Point>();
        let at: Point = { x: first.x, y: first.y };
        let previous = first;
        let power = value.amount;

        playSfx("explosion");
        this.drawSegment(this.player.centre(), at);
        first.hit({
            power,
            type: this.type,
            crit: value.crit,
            source: spellSource(this.spellType),
        });

        for (let hop = 0; hop < this.jumps; hop++) {
            const next = this.reach(at, hit, relayed);
            if (!next) break;
            // Slowed to or from the hit: no falloff.
            if (!previous.isSlowed() && !next.enemy.isSlowed()) power *= this.falloff;
            for (const relay of next.relays) {
                this.drawSegment(at, relay);
                at = relay;
            }
            const landing = { x: next.enemy.x, y: next.enemy.y };
            this.drawSegment(at, landing);
            at = landing;
            hit.add(next.enemy);
            previous = next.enemy;
            next.enemy.hit({
                power,
                type: this.type,
                crit: value.crit,
                source: spellSource(this.spellType),
            });
        }
    }

    // The nearest unhit enemy within hop range of `from`; failing that, via the
    // player's minions. Null when nothing is reachable.
    private reach(
        from: Point,
        hit: Set<Enemy>,
        relayed: Set<Point>
    ): { enemy: Enemy; relays: Point[] } | null {
        const enemies = ((this.scene as GameSceneLike).enemies.getChildren() as Enemy[]).filter(
            (enemy) => enemy.alive && enemy.active && !hit.has(enemy)
        );
        const relays: Point[] = [];
        let at = from;
        for (;;) {
            const enemy = this.nearest(at, enemies);
            if (enemy) {
                // Allies only relay a bolt that goes on to land.
                relays.forEach((relay) => relayed.add(relay));
                return { enemy, relays };
            }
            const relay = this.nextRelay(at, enemies, [...relayed, ...relays]);
            if (!relay) return null;
            relays.push(relay);
            at = relay;
        }
    }

    private nearest(from: Point, enemies: Enemy[]): Enemy | null {
        let best: Enemy | null = null;
        let bestDistance = this.hopRange;
        for (const enemy of enemies) {
            const d = distance(enemy, from);
            if (d <= bestDistance && (!best || d < bestDistance)) {
                best = enemy;
                bestDistance = d;
            }
        }
        return best;
    }

    // The nearest unused minion or construct in hop range, preferring one with an enemy in
    // range of its own so the bolt is not stranded on a dead end.
    private nextRelay(from: Point, enemies: Enemy[], used: Point[]): Point | null {
        const scene = this.scene as GameSceneLike;
        const constructs = ((scene.constructs?.getChildren() ?? []) as Turret[]).filter(
            (construct) =>
                construct.active &&
                construct.owner === this.player &&
                construct.hasTag("construct") &&
                distance(construct, from) <= this.hopRange
        );
        const spots: Point[] = [...(scene.allies?.within(from, this.hopRange) ?? []), ...constructs]
            .map((minion) => ({ x: minion.x, y: minion.y }))
            .filter((spot) => !used.some((u) => u.x === spot.x && u.y === spot.y))
            .sort((a, b) => distance(a, from) - distance(b, from));
        return spots.find((spot) => this.nearest(spot, enemies)) ?? spots[0] ?? null;
    }

    // A jagged line from `a` to `b` that fades out.
    private drawSegment(a: Point, b: Point): void {
        const bolt = this.scene.add.graphics().setDepth(DEPTH);
        const length = distance(a, b) || 1;
        const nx = -(b.y - a.y) / length;
        const ny = (b.x - a.x) / length;
        const points: Point[] = [a];
        for (let i = 1; i <= KINKS; i++) {
            const t = i / (KINKS + 1);
            const offset = (i % 2 ? 1 : -1) * JITTER;
            points.push({
                x: a.x + (b.x - a.x) * t + nx * offset,
                y: a.y + (b.y - a.y) * t + ny * offset,
            });
        }
        points.push(b);
        for (const [width, colour] of [
            [4, BOLT_COLOUR],
            [1.5, CORE_COLOUR],
        ] as const) {
            bolt.lineStyle(width, colour, 1);
            bolt.beginPath();
            bolt.moveTo(points[0].x, points[0].y);
            points.slice(1).forEach((p) => bolt.lineTo(p.x, p.y));
            bolt.strokePath();
        }
        this.bolts.push(bolt);
        const tween = this.scene.tweens.add({
            targets: bolt,
            alpha: 0,
            duration: FADE_MS,
            onComplete: () => {
                bolt.destroy();
                this.bolts = this.bolts.filter((g) => g !== bolt);
                this.boltTweens = this.boltTweens.filter((t) => t !== tween);
            },
        });
        this.boltTweens.push(tween);
    }

    // Spell calls these hooks inside super(), before subclass fields exist;
    // the VFX are drawn in effect(), so there is no spritesheet.
    setAnimation(): void {}
    startAnimation(): void {}
    animationUpdate(): void {}

    clearVfx(): void {
        this.boltTweens.forEach((tween) => tween.remove());
        this.boltTweens = [];
        this.bolts.forEach((bolt) => bolt.destroy());
        this.bolts = [];
    }

    // Idempotent: runs on SHUTDOWN and on destroy.
    cleanup(): void {
        this.clearVfx();
        super.cleanup();
    }
}

export default ForkedBolt;
