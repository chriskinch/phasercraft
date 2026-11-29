import { vi } from "vitest";
import type { HitParams } from "./Enemy";

/**
 * Test seam for spells (#704): a fake enemy's `health` plus a `hit` that
 * applies it the way `Enemy.hit` does, so damage assertions stay on
 * `health.adjustValue` and `hit` records the source.
 */
export function hittable(current = 100, max = 100) {
    const health = { adjustValue: vi.fn(), getValue: () => current, stats: { max } };
    const hit = vi.fn(({ power, type = "physical", crit }: HitParams) =>
        health.adjustValue(-power, type, crit)
    );
    return { health, hit };
}
