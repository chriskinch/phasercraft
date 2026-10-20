// Minimal duration seam for #108; #698 can fold this into control-state application.
// Keep the caller's units and the shared spell's base duration unchanged.
export function applyCC(
    target: { readonly cc_duration_mult: number },
    baseDuration: number
): number {
    return baseDuration * target.cc_duration_mult;
}
