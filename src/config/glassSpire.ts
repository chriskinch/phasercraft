// Pixel-space hover: the shadow/placement point stays fixed while the artwork
// moves inside each frame. Target scanning and projectile cadence never bob.
export const GLASS_SPIRE_TEXTURE = "glass-spire-construct";
export const GLASS_SPIRE_HOVER = "glass-spire-hover";
export const GLASS_SPIRE_FRAME = { width: 32, height: 52, count: 32, foot: 50, tip: 8 } as const;
// `tip` is the crystal apex row (mid-bob); shards launch from there.
export const GLASS_SPIRE_FRAME_RATE = 12.5;
