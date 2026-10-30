import Resource from "./Resource";
import type { ResourceOptions } from "./Resource";
import type Player from "@entities/Player/Player";

interface ShieldOptions extends ResourceOptions {
    shield_max?: number;
    shield_value?: number;
    shield_regen_rate?: number;
    shield_regen_value?: number;
}

class Shield extends Resource {
    constructor(config: ShieldOptions) {
        const defaults = {
            name: "shield",
            shield_max: config.health_max,
            shield_value: 0,
            shield_regen_rate: 0,
            shield_regen_value: 0,
            colour: 0xeeeeee,
        };
        super({ ...defaults, ...config });

        this.toggleVisible(false);

        this.on("change", this.onChangeHandler);
    }

    toggleVisible(toggle: boolean): void {
        this.setVisible(toggle);
        this.bars.current.setVisible(toggle);
        this.bars.background.setVisible(toggle);
    }

    adjustValue(adj: number): void {
        if (adj > 0 && this.container?.name === "player") {
            adj *= (this.container as Player).boons?.shieldGainMultiplier ?? 1;
        }
        super.adjustValue(adj);
    }

    onChangeHandler(): void {
        const has_shield = this.hasShield();
        this.toggleVisible(has_shield);
        if (!has_shield) this.emit("shield:depleted");
    }

    hasShield(): boolean {
        return this.stats.value > 0 ? true : false;
    }
}

export default Shield;
