import type Enemy from "@entities/Enemy/Enemy";
import type { AbilityDef, AbilityKind, AbilityOf } from "@/types/game";
import { attachDeathBlast } from "./deathBlast";
import { attachAura } from "./aura";
import { attachEnrage } from "./enrage";
import { attachFlee } from "./flee";
import { attachHaste } from "./haste";
import { attachShieldAllies } from "./shieldAllies";
import { attachSplit } from "./split";
import { attachSummon } from "./summon";
import { attachOnHit } from "./onHit";
import { attachSteal } from "./steal";
import { attachSignature } from "./signature/signature";
import type { AbilityHandle, AbilityHandler, AbilityRegistry } from "./types";

// Maps each ability `kind` (#622) to the handler that attaches it on spawn.
export const ABILITY_HANDLERS: AbilityRegistry = {
    enrage: attachEnrage,
    haste: attachHaste,
    shieldAllies: attachShieldAllies,
    flee: attachFlee,
    summon: attachSummon,
    split: attachSplit,
    deathBlast: attachDeathBlast,
    aura: attachAura,
    onHit: attachOnHit,
    steal: attachSteal,
    signature: attachSignature,
};

function attachOne<K extends AbilityKind>(
    enemy: Enemy,
    def: AbilityOf<K>,
    registry: AbilityRegistry
): AbilityHandle {
    // TypeScript cannot correlate `registry[def.kind]` with `def` across the
    // union; the mapped AbilityRegistry type guarantees the pairing.
    const handler = registry[def.kind] as unknown as AbilityHandler<K>;
    return handler(enemy, def);
}

/**
 * Attaches each of `defs` to `enemy` through its kind's handler and returns the
 * handles, for `Enemy.cleanup()` to release. Kinds are validated against the
 * registry by the config/enemies/ config test, so an unknown kind is a data bug.
 */
export function attachAbilities(
    enemy: Enemy,
    defs: readonly AbilityDef[] = [],
    registry: AbilityRegistry = ABILITY_HANDLERS
): AbilityHandle[] {
    return defs.map((def) => attachOne(enemy, def, registry));
}

/** Releases every handle. Each handle's cleanup is idempotent. */
export function releaseAbilities(handles: readonly AbilityHandle[]): void {
    handles.forEach((handle) => handle.cleanup());
}
