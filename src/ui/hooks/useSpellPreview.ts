import { useMemo } from "react";
import { shallowEqual, useSelector } from "react-redux";
import type { RootState } from "@store";
import { SPELL_DEFS } from "@/types/game";
import type { SpellLevel, SpellType } from "@/types/game";
import { currentPlayerBaneModifiers, modifyBaneStats } from "@/lib/playerBaneStats";
import { schoolBonuses } from "@/lib/augments";
import { resolvePassives } from "@/lib/passives";
import { resolveEffectBonuses } from "@/lib/effectBonuses";
import { nextPreviewRows, spellPreview } from "@/lib/spellValues";

// The estimate the ability card, scroll tooltip and Arcanum show. game.stats
// already carries the resolved passive stat %; the active augments add the
// school-wide bonuses and a legendary's changes to its ability (e.g. a splash), and the active passives the effect-duration / healing /
// shield bonuses (docs/specs/passives.md → Rules).
export function useSpellPreview(spell: SpellType | null, level: SpellLevel, resource?: string) {
    const stats = useSelector((state: RootState) => state.game.stats);
    const base = useSelector((state: RootState) => state.game.base_stats);
    const banes = useSelector((state: RootState) => state.game.playerBanes);
    const augments = useSelector(
        (state: RootState) => resolvePassives(state.game).augments,
        shallowEqual
    );
    // Memoised on the resolver inputs, so the same object while they are unchanged.
    const effects = useSelector((state: RootState) => resolveEffectBonuses(state.game));
    // The passives' cost / cooldown reductions (S3), whole percent.
    const costReduction = useSelector(
        (state: RootState) => resolvePassives(state.game).mods.cost_reduction ?? 0
    );
    const cooldownReduction = useSelector(
        (state: RootState) => resolvePassives(state.game).mods.cooldown_reduction ?? 0
    );
    return useMemo(() => {
        if (!spell) return null;
        const effective = modifyBaneStats(stats, banes.length ? currentPlayerBaneModifiers() : []);
        const bonuses = { ...schoolBonuses(augments, SPELL_DEFS[spell].school), ...effects };
        const resourceName = (resource ?? stats.resource_type ?? "mana").toLowerCase();
        const mods = { cost_reduction: costReduction, cooldown_reduction: cooldownReduction };
        const current = spellPreview(
            spell,
            level,
            effective,
            base,
            resourceName,
            bonuses,
            mods,
            augments
        );
        const next = level < 3 ? ((level + 1) as SpellLevel) : null;
        const changes = next
            ? nextPreviewRows(
                  current,
                  spellPreview(spell, next, effective, base, resourceName, bonuses, mods, augments)
              )
            : [];
        return { ...current, next, changes };
    }, [
        spell,
        level,
        resource,
        stats,
        base,
        banes,
        augments,
        effects,
        costReduction,
        cooldownReduction,
    ]);
}
