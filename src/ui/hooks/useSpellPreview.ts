import { useMemo } from "react";
import { useSelector } from "react-redux";
import type { RootState } from "@store";
import type { SpellLevel, SpellType } from "@/types/game";
import { currentPlayerBaneModifiers, modifyBaneStats } from "@/lib/playerBaneStats";
import { nextPreviewRows, spellPreview } from "@/lib/spellValues";

export function useSpellPreview(spell: SpellType | null, level: SpellLevel, resource?: string) {
    const stats = useSelector((state: RootState) => state.game.stats);
    const base = useSelector((state: RootState) => state.game.base_stats);
    const banes = useSelector((state: RootState) => state.game.playerBanes);
    return useMemo(() => {
        if (!spell) return null;
        const effective = modifyBaneStats(stats, banes.length ? currentPlayerBaneModifiers() : []);
        const current = spellPreview(
            spell,
            level,
            effective,
            base,
            (resource ?? stats.resource_type ?? "mana").toLowerCase()
        );
        const next = level < 3 ? ((level + 1) as SpellLevel) : null;
        const changes = next
            ? nextPreviewRows(
                  current,
                  spellPreview(
                      spell,
                      next,
                      effective,
                      base,
                      (resource ?? stats.resource_type ?? "mana").toLowerCase()
                  )
              )
            : [];
        return { ...current, next, changes };
    }, [spell, level, resource, stats, base, banes]);
}
