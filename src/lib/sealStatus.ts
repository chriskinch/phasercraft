import { BASE_SCHOOLS, schoolLabel, type Ascension, type SchoolType } from "@/config/classes";
import type { PlayerName } from "@entities/Player/AssignClass";
import { ownBaseSchools, type SealStock } from "./sealedScrolls";

// Phaser-free view rules for sealed scrolls (#1062, docs/specs/scroll-discovery.md
// → Flows: Unseal, Scrolls tab, Merchant).

export interface SealStackView {
    // `sealed_<school>`, unique per tile (never a spell or passive scroll's key).
    key: string;
    school: SchoolType;
    count: number;
    // One of the character's schools.
    own: boolean;
}

export const sealKey = (school: SchoolType): string => `sealed_${school}`;

/** "Sealed Fire Scroll". */
export const sealName = (school: SchoolType): string => `Sealed ${schoolLabel(school)} Scroll`;

/** The Scrolls-tab tooltip hint: seals are only opened at the Arcanum. */
export const SEAL_HINT = "Unseal at the Arcanum.";

/**
 * One tile per held seal school: the character's own schools first, then the
 * rest, each group in BASE_SCHOOLS order.
 */
export const sealStacks = (
    sealedScrolls: SealStock,
    character: PlayerName | null,
    ascension: Ascension | null
): SealStackView[] => {
    const own = ownBaseSchools(character, ascension);
    const held = BASE_SCHOOLS.filter((school) => (sealedScrolls[school] ?? 0) > 0).map(
        (school) => ({
            key: sealKey(school),
            school,
            count: sealedScrolls[school]!,
            own: own.includes(school),
        })
    );
    return [...held.filter((s) => s.own), ...held.filter((s) => !s.own)];
};
