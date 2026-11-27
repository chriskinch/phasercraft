import { useMemo } from "react";
import { shallowEqual, useSelector } from "react-redux";
import type { RootState } from "@store";
import { passiveTotalsFrom, resolvePassives } from "@/lib/passives";
import type { PassiveTotal } from "@/lib/passives";

// The Character screen's "From passives" rows: re-renders only when a resolved
// passive-only total changes (equip, remove, a passive going inactive).
export function usePassiveTotals(): PassiveTotal[] {
    const mods = useSelector((state: RootState) => resolvePassives(state.game).mods, shallowEqual);
    return useMemo(() => passiveTotalsFrom(mods), [mods]);
}
