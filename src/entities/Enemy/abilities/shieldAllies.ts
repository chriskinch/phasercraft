import type { GameObjects, Time } from "phaser";
import type Enemy from "@entities/Enemy/Enemy";
import Health from "@entities/Resources/Health";
import type { ShieldAlliesAbilityDef } from "@/types/game";
import type { AbilityHandle } from "./types";
import { ENEMY_DEAD, alliesInRadius } from "./allies";

// The shield bubble: frame 0 of the Mana Shield sheet, tinted and see-through
// like the player's. One Image per shielded enemy (batches with the sprites
// around it; no Graphics, #533), a container child so it goes with the enemy.
export const SHIELD_TEXTURE = "manashield-effect";
export const SHIELD_TINT = 0x8bc2f8;
export const SHIELD_ALPHA = 0.5;

interface AllyShield {
    value: number;
    source: Enemy;
    visual: GameObjects.Image;
}

// At most one shield per enemy, whichever support cast it.
const shields = new WeakMap<Enemy, AllyShield>();

export function shieldOf(ally: Enemy): number {
    return shields.get(ally)?.value ?? 0;
}

/** Removes `ally`'s shield (bubble and absorber). Idempotent. */
export function breakShield(ally: Enemy): void {
    const shield = shields.get(ally);
    if (!shield) return;
    shields.delete(ally);
    shield.visual.destroy();
    if (ally.health instanceof Health) ally.health.absorb = null;
}

function absorbInto(ally: Enemy, damage: number): number {
    const shield = shields.get(ally);
    if (!shield) return damage;
    const absorbed = Math.min(shield.value, damage);
    shield.value -= absorbed;
    if (shield.value <= 0) breakShield(ally);
    return damage - absorbed;
}

/**
 * Shields `ally` for `amount` from `source`. A stronger shield refreshes an
 * existing one (and takes it over); shields never stack.
 */
export function grantShield(ally: Enemy, amount: number, source: Enemy): void {
    if (amount <= 0 || !(ally.health instanceof Health)) return;
    const existing = shields.get(ally);
    if (existing) {
        if (amount > existing.value) {
            existing.value = amount;
            existing.source = source;
        }
        return;
    }
    const visual = ally.scene.add
        .image(0, 0, SHIELD_TEXTURE, 0)
        .setTint(SHIELD_TINT)
        .setAlpha(SHIELD_ALPHA);
    ally.add(visual);
    shields.set(ally, { value: amount, source, visual });
    ally.health.absorb = (damage) => absorbInto(ally, damage);
}

/**
 * shieldAllies (#629): every `interval` s (not while stunned), allies within
 * `radius` get an absorb shield of `amount` × their max health. Shields it
 * cast break when this enemy dies, despawns or the scene shuts down.
 */
export function attachShieldAllies(enemy: Enemy, def: ShieldAlliesAbilityDef): AbilityHandle {
    const shielded = new Set<Enemy>();
    let released = false;

    const pulse = (): void => {
        if (released || !enemy.alive || enemy.isStunned()) return;
        alliesInRadius(enemy, def.radius).forEach((ally) => {
            grantShield(ally, Math.ceil(ally.health.stats.max * def.amount), enemy);
            if (shields.get(ally)?.source === enemy) shielded.add(ally);
        });
    };

    const timer: Time.TimerEvent = enemy.scene.time.addEvent({
        delay: def.interval * 1000,
        callback: pulse,
        loop: true,
    });

    const release = (): void => {
        if (released) return;
        released = true;
        timer.remove();
        enemy.off(ENEMY_DEAD, release);
        shielded.forEach((ally) => {
            if (shields.get(ally)?.source === enemy) breakShield(ally);
        });
        shielded.clear();
    };

    enemy.once(ENEMY_DEAD, release);

    return { kind: "shieldAllies", cleanup: release };
}
