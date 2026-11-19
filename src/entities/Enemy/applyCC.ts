// Boss CC resistance (#108): spells' tint timers pass here; cc-tagged Effects
// (#639: slows, roots, stuns, freezes) apply the same cc_duration_mult.
// Keep the caller's units and the shared spell's base duration unchanged.
export function applyCC(
    target: { readonly cc_duration_mult: number },
    baseDuration: number
): number {
    return baseDuration * target.cc_duration_mult;
}
