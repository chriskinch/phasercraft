import type { DotKind, DotSource } from "@entities/UI/baneDefs";

/** Scene event: one enemy DoT tick landed (#702). Payload: `DotTickEvent`. */
export const ENEMY_DOT_TICK = "enemy:dot-tick";

export interface DotTickEvent<TTarget = unknown> {
    target: TTarget;
    kind: DotKind;
    source: DotSource;
    /** Damage dealt by this tick (all stacks), before any absorb shield. */
    damage: number;
}
