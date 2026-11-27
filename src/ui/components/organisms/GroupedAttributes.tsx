import React from "react";
import Attributes from "@components/Attributes";
import pick from "lodash/pick";
import mapValues from "lodash/mapValues";
import { STAT_NAMES } from "@/types/game";
import type { PlayerStats } from "@/types/game";
import { displayStatValue } from "@/lib/statConversion";

interface GroupedAttributesProps {
    stats: PlayerStats;
}

// The picked groups only ever hold the numeric stat values shown below; the
// assertion narrows the PlayerStats index signature (number | string | undefined)
// to the Record<string, number> that Attributes consumes, without altering any
// runtime values.
type NumericStats = Record<string, number>;

const PASSIVE_SCALED: ReadonlySet<string> = new Set(Object.values(STAT_NAMES));

// The stats a passive scales are fractional once its % applies (F2); show them
// at their display precision. The rest pass through as they are.
const rounded = (group: Partial<PlayerStats>): NumericStats =>
    mapValues(group as NumericStats, (value, name) =>
        PASSIVE_SCALED.has(name) ? displayStatValue(name, value) : value
    );

const GroupedAttributes: React.FC<GroupedAttributesProps> = ({ stats }) => {
    const offence_stats = rounded(
        pick(stats, ["attack_power", "magic_power", "attack_speed", "critical_chance"])
    );
    const defence_stats = rounded(
        pick(stats, ["health_regen_rate", "health_regen_value", "defence", "speed"])
    );
    const support_stats = rounded(pick(stats, ["resource_regen_rate", "resource_regen_value"]));

    return (
        <>
            <Attributes>{offence_stats}</Attributes>
            <Attributes>{defence_stats}</Attributes>
            <Attributes>{support_stats}</Attributes>
        </>
    );
};

export default GroupedAttributes;
