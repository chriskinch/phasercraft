import Resource from "./Resource";
import CombatText from "../UI/CombatText";
import type { ResourceOptions } from "./Resource";
import type Player from "@entities/Player/Player";
import store from "@store";
import mapStateToData from "@helpers/mapStateToData";

interface HealthOptions extends ResourceOptions {
    health_max?: number;
    health_value?: number;
    health_regen_rate?: number;
    health_regen_value?: number;
    shield_value?: number;
}

// Takes incoming damage (a positive amount) and returns how much gets through.
export type DamageAbsorber = (damage: number) => number;

const HEALTH_POOL_KEYS = ["health_max", "health_regen_rate", "health_regen_value"] as const;

// The player's pool is built from game.stats (base + gear + boons + passives),
// not the class sheet: Resource only follows later changes. A pool that starts
// full starts full at that max; a part-full one keeps its value, within it.
export const playerHealthPool = <T extends HealthOptions>(
    sheet: T,
    stats: Record<string, unknown> = store.getState().game.stats as Record<string, unknown>
): T => {
    const pool: T = { ...sheet };
    for (const key of HEALTH_POOL_KEYS) {
        const value = stats[key];
        if (typeof value === "number") pool[key] = value;
    }
    const max = pool.health_max ?? 0;
    const value = sheet.health_value ?? max;
    pool.health_value = value >= (sheet.health_max ?? 0) ? max : Math.min(value, max);
    return pool;
};

class Health extends Resource {
    // An absorb shield (#629, shieldAllies) when set: damage passes through it
    // first and only what it lets through reaches health. None by default.
    public absorb: DamageAbsorber | null = null;

    private lethalInterceptors = new Set<() => void>();
    private releaseTownRecovery?: () => void;

    // One-shot player death prevention. The owner releases its registration on
    // expiry/cleanup. On trigger, health is already 1 before owner effects run.
    registerLethalInterceptor(onIntercept: () => void): () => void {
        this.lethalInterceptors.add(onIntercept);
        return () => this.lethalInterceptors.delete(onIntercept);
    }

    cleanup(): void {
        this.releaseTownRecovery?.();
        this.releaseTownRecovery = undefined;
        this.lethalInterceptors.clear();
        super.cleanup();
    }

    constructor(config: HealthOptions) {
        const defaults = {
            name: "health",
            health_max: 1000,
            health_value: 1000,
            health_regen_rate: 1,
            health_regen_value: 0,
            shield_value: 0,
            colour: 0x72ce6f,
        };
        const sheet = { ...defaults, ...config };
        super(config.container?.name === "player" ? playerHealthPool(sheet) : sheet);
        this.watchTownRecovery();
    }

    private watchTownRecovery(): void {
        if (this.container.name !== "player") return;
        this.releaseTownRecovery = mapStateToData("stats.health_max", (max) => {
            if (typeof max !== "number") return;
            this.stats.max = max;
            // In town: include equipped bonuses on arrival, and refill
            // immediately when changing gear changes the maximum. Elsewhere a
            // new maximum (gear, boon, passive) never heals; a lower one
            // clamps current health to it.
            this.setValue(store.getState().game.currentArea === "town" ? max : this.stats.value);
        });
    }

    // Returns the overheal: how much of a heal (after the healing-received
    // modifiers) went past max health; 0 for damage. Read by the spell-heal
    // augment hook (healFromSpell, e.g. Radiance).
    adjustValue(adj: number, type?: string, crit?: boolean): number {
        // In-flight effects can resolve after death has destroyed this resource.
        if (!this.scene) return 0;
        if (adj > 0 && this.container?.name === "player") {
            adj *= (this.container as Player).boons?.healingReceivedMultiplier ?? 1;
        }
        const overheal = adj > 0 ? Math.max(0, this.stats.value + adj - this.stats.max) : 0;
        let absorbed = false;
        if (adj < 0 && this.absorb) {
            const through = this.absorb(-adj);
            absorbed = through < -adj;
            adj = -through;
        }
        const interceptor =
            this.container?.name === "player" &&
            this.stats.value > 0 &&
            adj < 0 &&
            this.stats.value + adj <= 0
                ? this.lethalInterceptors.values().next().value
                : undefined;
        // Consume before emitting change: synchronous listeners or the owner's
        // callback may cause another hit, which must not reuse this protection.
        if (interceptor) this.lethalInterceptors.delete(interceptor);
        this.setValue(interceptor ? 1 : this.stats.value + adj);
        if (interceptor && this.scene) interceptor();
        // The synchronous change event can trigger death and clear this.scene.
        if (!this.scene) return overheal;
        // A hit the shield took whole shows no damage number.
        if (type && !(absorbed && adj === 0)) {
            this.container.add(
                new CombatText(this.scene, {
                    x: 0,
                    y: 0,
                    value: Math.ceil(Math.abs(adj)),
                    type: type,
                    crit: crit,
                })
            );
        }
        return overheal;
    }
}

export default Health;
