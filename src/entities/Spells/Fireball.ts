import type { GameObjects, Scene, Tweens } from "phaser";
import { explosiveSplash, SPELL_VALUES, twinFlameDamage } from "@/lib/spellValues";
import Spell from "./Spell";
import { spellDefDefaults } from "@/types/game";
import type { SlotState, SpellOptions, TargetType } from "@/types/game";
import type { AugmentParams } from "@/types/augments";
import type Enemy from "@entities/Enemy/Enemy";
import type { GameSceneLike } from "@/types/scene";
import { spellSource } from "@entities/Enemy/events";
import Projectile from "@entities/Weapons/Projectile";
import type { ProjectileTarget } from "@entities/Weapons/Projectile";
import { playSfx } from "@services/sfx";

// Explosive's burst (#939): one shared texture, drawn once per game and shown
// as an Image per explosion (no per-hit Graphics: Phase 14 perf rule).
export const EXPLOSIVE_BURST_KEY = "explosive-burst";
const BURST_RADIUS = 64;
const BURST_COLOUR = 0xff6a1a;
const CORE_COLOUR = 0xffd27a;
const BURST_MS = 350;
// Perspective squash, matching the target reticle and enemy selection ring.
const SQUASH = 0.5;

function ensureBurstTexture(scene: Scene): void {
    if (scene.textures.exists(EXPLOSIVE_BURST_KEY)) return;
    const g = scene.make.graphics({}, false);
    g.fillStyle(BURST_COLOUR, 0.55);
    g.fillCircle(BURST_RADIUS, BURST_RADIUS, BURST_RADIUS);
    g.fillStyle(CORE_COLOUR, 0.85);
    g.fillCircle(BURST_RADIUS, BURST_RADIUS, BURST_RADIUS * 0.5);
    g.generateTexture(EXPLOSIVE_BURST_KEY, BURST_RADIUS * 2, BURST_RADIUS * 2);
    g.destroy();
}

interface Burst {
    image: GameObjects.Image;
    tween: Tweens.Tween;
}

class Fireball extends Spell {
    public type: string;
    // Explosive bursts still fading out, released in cleanup(). Unset until the
    // first burst: Spell's constructor can run cleanup() before subclass fields.
    private bursts?: Burst[];

    constructor(config: SpellOptions) {
        const defaults = {
            name: "fireball",
            ...spellDefDefaults("Fireball"),
            type: "magic",
            projectile: { key: "fireball-effect", frame: 0, speed: 400 },
        };

        super({ ...defaults, ...config });
        this.type = "magic";
    }

    // Twin Flame (#940): a second fireball flies at the nearest other living
    // enemy within cast range of the player, read live at each cast. No other
    // enemy in range: no second fireball. It lands as its own impact (own crit
    // roll, and it explodes too when Explosive is equipped).
    launchProjectile(target: ProjectileTarget, state?: SlotState): void {
        super.launchProjectile(target, state);
        const twin = this.augmentParams("twinFlame");
        if (!twin || !this.projectile) return;
        const second = this.twinTarget(target);
        if (!second) return;
        new Projectile({
            scene: this.scene,
            x: this.player.x,
            y: this.player.y - 10,
            key: this.projectile.key,
            frame: this.projectile.frame,
            speed: this.projectile.speed,
            target: second,
            onImpact: (impacted) => {
                playSfx("explosion");
                this.strike(impacted as Enemy, twinFlameDamage(1, twin));
            },
        });
    }

    private twinTarget(primary: ProjectileTarget): Enemy | undefined {
        const range = this.castRange ?? Infinity;
        let best: Enemy | undefined;
        let bestDistance = Infinity;
        for (const enemy of (this.scene as GameSceneLike).enemies.getChildren() as Enemy[]) {
            if (enemy === (primary as unknown) || !enemy.alive || !enemy.active) continue;
            const d = Math.hypot(enemy.x - this.player.x, enemy.y - this.player.y);
            if (d <= range && d < bestDistance) {
                best = enemy;
                bestDistance = d;
            }
        }
        return best;
    }

    effect(target: TargetType): void {
        if (!target || !("health" in target)) return;
        this.strike(target as Enemy, 1);
    }

    // One fireball landing: `scale` is 1 for the aimed fireball, Twin Flame's
    // share for the second.
    private strike(enemy: Enemy, scale: number): void {
        // Where it landed, read before the hit.
        const { x, y } = enemy;
        const rolled = this.setValue(SPELL_VALUES.Fireball.damage);
        const value = { crit: rolled.crit, amount: rolled.amount * scale };
        enemy.hit({
            power: value.amount,
            type: this.type,
            crit: value.crit,
            source: spellSource(this.spellType),
        });
        // Read live: learned or swapped mid-run, it applies on the next impact.
        const explosive = this.augmentParams("explosive");
        if (explosive) this.explode(enemy, x, y, value, explosive);
    }

    // Explosive (#939): every other living enemy within the radius of the
    // impact takes a share of this fireball's hit, with the same crit roll.
    // Each impact explodes on its own, so every fireball that lands does.
    private explode(
        struck: Enemy,
        x: number,
        y: number,
        value: { amount: number; crit: boolean },
        params: AugmentParams<"explosive">
    ): void {
        this.showBurst(x, y, params.splashRadius);
        // Snapshot first, so a hit can never shift the list under the loop.
        const nearby = ((this.scene as GameSceneLike).enemies.getChildren() as Enemy[]).filter(
            (other) =>
                other !== struck &&
                other.alive &&
                other.active &&
                Math.hypot(other.x - x, other.y - y) <= params.splashRadius
        );
        const power = explosiveSplash(value.amount, params);
        for (const other of nearby) {
            other.hit({
                power,
                type: this.type,
                crit: value.crit,
                source: spellSource(this.spellType),
            });
        }
    }

    private showBurst(x: number, y: number, radius: number): void {
        ensureBurstTexture(this.scene);
        const scale = radius / BURST_RADIUS;
        const image = this.scene.add
            .image(x, y, EXPLOSIVE_BURST_KEY)
            .setScale(scale * 0.4, scale * 0.4 * SQUASH)
            .setDepth(y);
        const burst: Burst = {
            image,
            tween: this.scene.tweens.add({
                targets: image,
                scaleX: scale,
                scaleY: scale * SQUASH,
                alpha: 0,
                duration: BURST_MS,
                onComplete: () => this.releaseBurst(burst),
            }),
        };
        (this.bursts ??= []).push(burst);
    }

    private releaseBurst(burst: Burst): void {
        burst.tween.remove();
        burst.image.destroy();
        this.bursts = this.bursts?.filter((b) => b !== burst);
    }

    animationUpdate(): void {
        if (
            this.target &&
            typeof this.target === "object" &&
            "x" in this.target &&
            "y" in this.target
        ) {
            this.x = this.target.x as number;
            this.y = this.target.y as number;
        }
    }

    // Idempotent: runs on SHUTDOWN and on destroy.
    cleanup(): void {
        for (const burst of [...(this.bursts ?? [])]) this.releaseBurst(burst);
        super.cleanup();
    }
}

export default Fireball;
