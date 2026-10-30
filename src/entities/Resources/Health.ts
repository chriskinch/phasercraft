import Resource from "./Resource";
import CombatText from "../UI/CombatText";
import type { ResourceOptions } from "./Resource";
import type Player from "@entities/Player/Player";

interface HealthOptions extends ResourceOptions {
    health_max?: number;
    health_value?: number;
    health_regen_rate?: number;
    health_regen_value?: number;
    shield_value?: number;
}

// Takes incoming damage (a positive amount) and returns how much gets through.
export type DamageAbsorber = (damage: number) => number;

class Health extends Resource {
    // An absorb shield (#629, shieldAllies) when set: damage passes through it
    // first and only what it lets through reaches health. None by default.
    public absorb: DamageAbsorber | null = null;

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
        super({ ...defaults, ...config });
    }

    adjustValue(adj: number, type?: string, crit?: boolean): void {
        // In-flight effects can resolve after death has destroyed this resource.
        if (!this.scene) return;
        if (adj > 0 && this.container?.name === "player") {
            adj *= (this.container as Player).boons?.healingReceivedMultiplier ?? 1;
        }
        let absorbed = false;
        if (adj < 0 && this.absorb) {
            const through = this.absorb(-adj);
            absorbed = through < -adj;
            adj = -through;
        }
        this.setValue(this.stats.value + adj);
        // The synchronous change event can trigger death and clear this.scene.
        if (!this.scene) return;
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
    }
}

export default Health;
