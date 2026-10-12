import type { CirclingConfig } from "./Enemy";

/**
 * The Ranged kite: caution swings from 0 to -1 (backing off from the target)
 * and back, forever. Fresh random delays per call. Shared by Ranged and the
 * flee ability (#629); its own module so abilities need not import Ranged
 * (Enemy → abilities → Ranged → Enemy would be an import cycle).
 */
export function kiteCircling(): CirclingConfig {
    return {
        from: 0,
        to: -1,
        delay: Math.random() * 2000,
        duration: 1200,
        repeat: -1,
        completeDelay: 2000 + Math.random() * 2000,
    };
}
