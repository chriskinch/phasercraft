import { describe, expect, it } from "vitest";
import enemyTypes from "@config/enemies";
import { minibossRole, roleOf, type Role } from "./roles";

// The role table agreed in #1174 / the combat spec.
const TABLE: Record<Role, string[]> = {
    // Biome bosses (#1156) fight as brutes until their own moves land (combat issue 1177).
    brute: [
        "ogre",
        "golem",
        "troll",
        "orc",
        "fungiant",
        "bog-horror",
        "thornmane",
        "dune-wyrm",
        "winter-king",
    ],
    skirmisher: [
        "ghoul",
        "baby-ghoul",
        "skeleton",
        "boar",
        "bandit",
        "thief",
        "satyr",
        "slime",
        "gel-slime",
        "fungant",
    ],
    ranged: ["imp", "gnome", "dinosaur", "frost-ninja", "devil"],
    support: ["egbert", "fairy", "fairy-queen", "hexer", "bonecaller"],
};

describe("enemy roles", () => {
    it("every species has the role from the spec table", () => {
        const species = Object.keys(enemyTypes);
        expect(Object.values(TABLE).flat().sort()).toEqual([...species].sort());
        for (const [role, names] of Object.entries(TABLE))
            for (const name of names)
                expect((enemyTypes as Record<string, { role?: Role }>)[name]?.role, name).toBe(
                    role
                );
    });

    it("defaults a role from the archetype", () => {
        expect(roleOf({ type: "Melee" })).toBe("skirmisher");
        expect(roleOf({ type: "Ranged" })).toBe("ranged");
        expect(roleOf({ type: "Healer" })).toBe("support");
        expect(roleOf({ type: "Melee", role: "brute" })).toBe("brute");
    });

    it("makes a ranged or support species' miniboss a brute", () => {
        expect(minibossRole("ranged")).toBe("brute");
        expect(minibossRole("support")).toBe("brute");
        expect(minibossRole("skirmisher")).toBe("skirmisher");
    });
});

describe("knockback by role", () => {
    it("brutes take BRUTE_KNOCKBACK of the push, others all of it", async () => {
        const { default: Enemy } = await import("@entities/Enemy/Enemy");
        const { BRUTE_KNOCKBACK } = await import("./roles");
        const mult = (role: Role | null) =>
            Object.getOwnPropertyDescriptor(Enemy.prototype, "knockback_mult")!.get!.call({ role });
        expect(mult("brute")).toBe(BRUTE_KNOCKBACK);
        expect(mult("skirmisher")).toBe(1);
        expect(mult(null)).toBe(1);
    });
});
