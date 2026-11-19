import type { EnemyBaneKind, DotKind } from "@entities/UI/baneDefs";
import type { ActiveEffect } from "@entities/Effects/Effects";
import type { EffectCC } from "@entities/Effects/effectDefs";
import type { ActiveDot } from "@entities/UI/Banes";
import type { CombatType, EnemyAttributes } from "@/types/game";

/**
 * Scene event (#701): an enemy died. Payload: one `DeathContext`, taken at
 * the moment of death, before its DoTs are cleared. Reactions ("died while
 * burning / marked") read the snapshot, never the dying enemy. Listeners go
 * on the scene emitter and are `off()`ed in their owner's `cleanup()`.
 * `enemy:dead` (the enemy itself) still fires first for existing listeners.
 */
export const ENEMY_KILLED = "enemy:killed";

/** Who landed the killing blow. */
export type KillerKind = "player" | "enemy" | "minion";

/**
 * Credit for one hit, passed to `Enemy.hit({ by })`. `tags` say how it
 * landed (a DoT kind, "death-blast"), never which spell.
 */
export interface KillCredit {
    killer: KillerKind;
    tags: readonly string[];
}

/** Hits that name no source: the player's attacks and spells. */
export const PLAYER_CREDIT: KillCredit = Object.freeze({ killer: "player", tags: [] });

/** One bane (stat/control effect) the enemy carried when it died. */
export interface BaneSnapshot {
    name: string;
    kind?: EnemyBaneKind | DotKind;
    cc?: EffectCC;
    stun: boolean;
    frozen: boolean;
}

/**
 * Reserved legacy mark snapshot shape. The separate marks system (#700) was
 * superseded; delayed-damage effects such as Doom use `banes` instead.
 * `DeathContext.marks` remains empty.
 */
export interface MarkSnapshot {
    kind: string;
    source: KillerKind;
}

export interface DeathContext {
    /** The enemy's uuid. */
    id: string;
    x: number;
    y: number;
    /** Species (sprite/animation key). */
    key: string;
    bestiaryId: string;
    combat_type: CombatType;
    level: number;
    /** Its difficulty-scaled stats, before banes and boons. */
    stats: Readonly<EnemyAttributes>;
    /** The sprite-only scale (`sprite_scale`) and the container's own scale. */
    sprite_scale: number;
    scale: number;
    /** A boss or miniboss (the 50% CC-resistant ranks, #108). */
    boss: boolean;
    /** A summoned or split child (#628). */
    minion: boolean;
    banes: readonly BaneSnapshot[];
    /** Active DoT slots, each with its source. */
    dots: readonly ActiveDot[];
    marks: readonly MarkSnapshot[];
    killer: KillerKind;
    /** How the killing blow landed, e.g. "burn", "death-blast". */
    killedBy: readonly string[];
}

/** True if the enemy died carrying a bane or DoT of this kind. */
export function diedWith(context: DeathContext, kind: EnemyBaneKind | DotKind): boolean {
    return (
        context.dots.some((dot) => dot.kind === kind) ||
        context.banes.some((bane) => bane.kind === kind)
    );
}

export const snapshotBane = ({ def }: ActiveEffect): BaneSnapshot => ({
    name: def.id,
    kind: def.kind,
    cc: def.cc,
    stun: def.cc === "stun" || def.cc === "frozen",
    frozen: def.cc === "frozen",
});

/**
 * Remembers the last credited hit with the health it left (#701). The credit
 * holds only while health is unchanged since: any later damage that named no
 * source (`by` unset: the player's weapon and spells) was the player's.
 */
export class KillLedger {
    private last: { credit: KillCredit; health: number } | null = null;

    record(credit: KillCredit | undefined, health: number): void {
        this.last = credit ? { credit, health } : null;
    }

    creditAt(health: number): KillCredit {
        return this.last && this.last.health === health ? this.last.credit : PLAYER_CREDIT;
    }
}
