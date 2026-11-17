// @vitest-environment node
import { describe, expect, it } from "vitest";
import { runtimeReducer, setAbilityState } from "./runtimeReducer";

describe("runtime ability state", () => {
    it("starts with primary abilities and exposes an alternate while active", () => {
        const initial = runtimeReducer(undefined, { type: "@@INIT" });
        expect(initial.abilityStates).toEqual({});

        const active = runtimeReducer(
            initial,
            setAbilityState({ spell: "SummonBeast", state: "alternate" })
        );
        expect(active.abilityStates.SummonBeast).toBe("alternate");
        expect(initial.abilityStates).toEqual({});
    });

    it("clears an ended alternate without resetting another ability", () => {
        const initial = {
            abilityStates: { SummonBeast: "alternate", Fireball: "alternate" },
            poiPrompt: null,
            poiRequest: null,
        } as const;

        const ended = runtimeReducer(
            initial,
            setAbilityState({ spell: "SummonBeast", state: "primary" })
        );
        expect(ended.abilityStates).toEqual({ Fireball: "alternate" });
        expect(initial.abilityStates.SummonBeast).toBe("alternate");
        expect(
            runtimeReducer(ended, setAbilityState({ spell: "SummonBeast", state: "primary" }))
        ).toEqual(ended);
    });
});
