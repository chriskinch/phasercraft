import type { SpellCost } from "@/types/game";

const RESOURCES: readonly (keyof SpellCost)[] = ["rage", "mana", "energy"];

// The SpellCost key a cast charges for the player's resource. Player stats
// store it capitalised ("Rage", following ascension); SpellCost keys and the
// Phaser resource's `name` (which Spell charges, see Spell.rebindResource) are
// lowercase. Unknown / missing → mana, as before.
export const costResource = (type: string | undefined): keyof SpellCost =>
    RESOURCES.find((r) => r === type?.toLowerCase()) ?? "mana";
