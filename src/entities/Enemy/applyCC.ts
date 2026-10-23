// Boss CC resistance (#108): every slow/root/stun/frozen duration passes here,
// via Banes.durationFor (bane CC) and EnemyRoots (roots, #698).
// Keep the caller's units and the shared spell's base duration unchanged.
export function applyCC(
    target: { readonly cc_duration_mult: number },
    baseDuration: number
): number {
    return baseDuration * target.cc_duration_mult;
}
