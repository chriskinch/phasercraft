import { describe, it, expect, vi } from "vitest";
import type Enemy from "@entities/Enemy/Enemy";
import type { AbilityDef } from "@/types/game";
import { ABILITY_HANDLERS, attachAbilities, releaseAbilities } from "./registry";
import { attachAura } from "./aura";
import { attachEnrage } from "./enrage";
import { attachSplit } from "./split";
import { attachSummon } from "./summon";
import { attachDeathBlast } from "./deathBlast";
import { attachOnHit } from "./onHit";
import type { AbilityRegistry } from "./types";

const enemy = {} as Enemy;

function stubRegistry() {
    const handle = { kind: "enrage" as const, cleanup: vi.fn() };
    const registry = {
        ...ABILITY_HANDLERS,
        enrage: vi.fn(() => handle),
        summon: vi.fn(() => ({ kind: "summon" as const, cleanup: vi.fn() })),
        split: vi.fn(() => ({ kind: "split" as const, cleanup: vi.fn() })),
        deathBlast: vi.fn(() => ({ kind: "deathBlast" as const, cleanup: vi.fn() })),
        aura: vi.fn(() => ({ kind: "aura" as const, cleanup: vi.fn() })),
        onHit: vi.fn(() => ({ kind: "onHit" as const, cleanup: vi.fn() })),
    } satisfies AbilityRegistry;
    return { registry, handle };
}

describe("ability registry", () => {
    it("maps each kind to its handler", () => {
        expect(ABILITY_HANDLERS.enrage).toBe(attachEnrage);
        expect(ABILITY_HANDLERS.summon).toBe(attachSummon);
        expect(ABILITY_HANDLERS.split).toBe(attachSplit);
    });

    it("maps deathBlast to its handler", () => {
        expect(ABILITY_HANDLERS.deathBlast).toBe(attachDeathBlast);
    });

    it("maps aura to its handler", () => {
        expect(ABILITY_HANDLERS.aura).toBe(attachAura);
    });

    it("maps onHit to its handler", () => {
        expect(ABILITY_HANDLERS.onHit).toBe(attachOnHit);
    });

    it("dispatches each def to its kind's handler, with the enemy, in order", () => {
        const { registry, handle } = stubRegistry();
        const defs: AbilityDef[] = [
            { kind: "enrage", threshold: 0.5, speed: 1.5 },
            { kind: "enrage", threshold: 0.2, speed: 2 },
        ];

        const handles = attachAbilities(enemy, defs, registry);

        expect(registry.enrage).toHaveBeenCalledTimes(2);
        expect(registry.enrage).toHaveBeenNthCalledWith(1, enemy, defs[0]);
        expect(registry.enrage).toHaveBeenNthCalledWith(2, enemy, defs[1]);
        expect(handles).toEqual([handle, handle]);
    });

    it("attaches nothing when the species has no abilities", () => {
        const { registry } = stubRegistry();

        expect(attachAbilities(enemy, undefined, registry)).toEqual([]);
        expect(attachAbilities(enemy, [], registry)).toEqual([]);
        expect(registry.enrage).not.toHaveBeenCalled();
    });

    it("releaseAbilities cleans up every handle", () => {
        const handles = [
            { kind: "enrage" as const, cleanup: vi.fn() },
            { kind: "enrage" as const, cleanup: vi.fn() },
        ];

        releaseAbilities(handles);

        handles.forEach((handle) => expect(handle.cleanup).toHaveBeenCalledTimes(1));
    });
});
