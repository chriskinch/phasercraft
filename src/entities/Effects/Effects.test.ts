import { describe, it, expect, vi } from "vitest";
import Effects from "./Effects";
import { maintain } from "./maintain";
import { EFFECT_PULSE_MS, MAINTAINED_DURATION_MS } from "./effectDefs";

interface FakeTimer {
    delay: number;
    getRemaining?: () => number;
    loop?: boolean;
    callback: () => void;
    remove: ReturnType<typeof vi.fn>;
}

function makeClock() {
    const timers: FakeTimer[] = [];
    const clock = {
        addEvent: vi.fn((config: Omit<FakeTimer, "remove">) => {
            const timer: FakeTimer = { ...config, remove: vi.fn() };
            timers.push(timer);
            return timer;
        }),
    };
    const live = () => timers.filter((timer) => timer.remove.mock.calls.length === 0);
    return { clock, timers, live };
}

function setup() {
    const { clock, timers, live } = makeClock();
    const onChange = vi.fn();
    const effects = new Effects(clock as never, onChange);
    return { effects, onChange, timers, live };
}

const base = { speed: 100, attack_speed: 2 };

describe("Effects", () => {
    it("applies stat deltas resolved against the base, and expires on its timer", () => {
        const { effects, onChange, live } = setup();
        effects.apply({ id: "enrage", stats: { speed: (s: number) => s * 0.5 } });

        expect(effects.deltas(base)).toEqual({ speed: 50 });
        expect(live()[0]!.delay).toBe(MAINTAINED_DURATION_MS);
        expect(onChange).toHaveBeenCalledTimes(1);

        live()[0]!.callback();
        expect(effects.has("enrage")).toBe(false);
        expect(effects.deltas(base)).toEqual({});
        expect(onChange).toHaveBeenCalledTimes(2);
    });

    it("refresh: one instance per id; re-applying restarts its timer", () => {
        const { effects, timers, live } = setup();
        effects.apply({ id: "enrage", source: {}, stats: { speed: 10 } });
        effects.apply({ id: "enrage", source: {}, stats: { speed: 20 } });

        expect(timers[0]!.remove).toHaveBeenCalled();
        expect(live()).toHaveLength(1);
        expect(effects.deltas(base)).toEqual({ speed: 20 });

        // The replaced timer firing late does not drop the new instance.
        timers[0]!.callback();
        expect(effects.has("enrage")).toBe(true);
    });

    it("notifies on every application, a refresh included", () => {
        const { effects, onChange } = setup();
        const source = {};
        const stats = { speed: 10 };
        effects.apply({ id: "enrage", source, stats });
        effects.apply({ id: "enrage", source, stats });
        expect(onChange).toHaveBeenCalledTimes(2);
    });

    it("strongest: one instance per source; each stat takes its largest delta", () => {
        const { effects } = setup();
        const a = {};
        const b = {};
        effects.apply({ id: "haste", source: a, stats: { speed: 50, attack_speed: -0.5 } });
        effects.apply({ id: "haste", source: b, stats: { speed: 20, attack_speed: -1 } });

        expect(effects.deltas(base)).toEqual({ speed: 50, attack_speed: -1 });
        expect(effects.has("haste", a)).toBe(true);
        expect(effects.has("haste", b)).toBe(true);
    });

    it("sums deltas across ids", () => {
        const { effects } = setup();
        effects.apply({ id: "haste", source: {}, stats: { speed: 50 } });
        effects.apply({ id: "enrage", stats: { speed: 25 } });
        expect(effects.deltas(base)).toEqual({ speed: 75 });
    });

    it("ignores stats the base lacks or holds as non-numbers", () => {
        const { effects } = setup();
        effects.apply({ id: "enrage", stats: { speed: 5, missing: 5, name: 5 } });
        expect(effects.deltas({ ...base, name: "x" })).toEqual({ speed: 5 });
    });

    it("ignores non-positive durations", () => {
        const { effects, onChange } = setup();
        effects.apply({ id: "enrage", durationMs: 0, stats: { speed: 5 } });
        expect(effects.has("enrage")).toBe(false);
        expect(onChange).not.toHaveBeenCalled();
    });

    it("remove() filters by id, polarity and source, releasing timers", () => {
        const { effects, onChange, live } = setup();
        const a = {};
        effects.apply({ id: "haste", source: a, stats: { speed: 1 } });
        effects.apply({ id: "haste", source: {}, stats: { speed: 1 } });
        effects.apply({ id: "enrage", stats: { speed: 1 } });
        onChange.mockClear();

        expect(effects.remove({ polarity: "debuff" })).toBe(0);
        expect(effects.remove({ id: "haste", source: a })).toBe(1);
        expect(effects.has("haste", a)).toBe(false);
        expect(effects.has("haste")).toBe(true);
        expect(effects.remove()).toBe(2);
        expect(live()).toHaveLength(0);
        expect(onChange).toHaveBeenCalledTimes(2);
    });

    it("dispel() removes dispellable effects (the default)", () => {
        const { effects } = setup();
        effects.apply({ id: "enrage", stats: { speed: 1 } });
        expect(effects.dispel({ polarity: "buff" })).toBe(1);
        expect(effects.has("enrage")).toBe(false);
    });

    it("cleanup is idempotent, releases timers and ignores later applications", () => {
        const { effects, live } = setup();
        effects.apply({ id: "enrage", stats: { speed: 1 } });

        effects.cleanup();
        effects.cleanup();
        effects.apply({ id: "enrage", stats: { speed: 1 } });

        expect(live()).toHaveLength(0);
        expect(effects.has("enrage")).toBe(false);
    });
});

describe("Effects: extend", () => {
    it("adds to the time left on a non-restarting expiry and notifies", () => {
        const { effects, onChange, timers, live } = setup();
        const source = {};
        effects.apply({ id: "boon", source, durationMs: 6000, stats: { speed: 10 } });
        timers[0]!.getRemaining = () => 2500;
        onChange.mockClear();

        effects.extend({ id: "boon", source }, 500);

        expect(timers[0]!.remove).toHaveBeenCalled();
        expect(live()).toHaveLength(1);
        expect(live()[0]!.delay).toBe(3000);
        expect(onChange).toHaveBeenCalledTimes(1);
        expect(effects.has("boon", source)).toBe(true);
    });

    it("does nothing for no match or a non-positive amount", () => {
        const { effects, onChange } = setup();
        effects.extend({ id: "boon" }, 500);
        effects.apply({ id: "boon", source: {}, durationMs: 6000, stats: { speed: 10 } });
        onChange.mockClear();
        effects.extend({ id: "boon" }, 0);
        expect(onChange).not.toHaveBeenCalled();
    });
});

describe("Effects: control and consumption", () => {
    it("scales only cc durations by the owner's cc_duration_mult", () => {
        const { clock, live } = makeClock();
        const effects = new Effects(clock as never, () => {}, { ccDurationMult: () => 0.5 });
        effects.apply({ id: "petrify", durationMs: 4000 });
        effects.apply({ id: "enfeeble", durationMs: 4000 });
        expect(live().map((timer) => timer.delay)).toEqual([2000, 4000]);
    });

    it("asks the multiplier per cc application, given the request", () => {
        const { clock, live } = makeClock();
        const source = {};
        const ccDurationMult = vi.fn(({ source: from }: { source?: unknown }) =>
            from === source ? 1 : 0.5
        );
        const effects = new Effects(clock as never, () => {}, { ccDurationMult });
        effects.apply({ id: "stun", source, durationMs: 1000 });
        effects.apply({ id: "stun", source: {}, durationMs: 1000 });
        effects.apply({ id: "enfeeble", durationMs: 1000 });
        expect(live().map((timer) => timer.delay)).toEqual([1000, 500, 1000]);
        expect(ccDurationMult).toHaveBeenCalledTimes(2);
        expect(ccDurationMult).toHaveBeenCalledWith(
            expect.objectContaining({ id: "stun", source })
        );
    });

    it("reports cc tags and matches definitions with `where`", () => {
        const { effects } = setup();
        effects.apply({ id: "petrify", durationMs: 1000 });
        effects.apply({ id: "thrall-slow", durationMs: 1000 });
        expect(effects.hasCC("frozen")).toBe(true);
        expect(effects.hasCC("stun")).toBe(false);
        expect(effects.some({ where: (def) => def.kind === "slow" })).toBe(true);
        expect(effects.list({ where: (def) => def.cc === "frozen" })).toEqual([
            { def: expect.objectContaining({ id: "petrify" }), source: undefined },
        ]);
    });

    it("consume() removes, then runs each consumed application's callback once", () => {
        const { effects, onChange } = setup();
        const order: string[] = [];
        onChange.mockImplementation(() => order.push("recalc"));
        const consumed = vi.fn(() => order.push("callback"));
        effects.apply({ id: "frostbolt", durationMs: 1000, onConsumed: consumed });
        effects.apply({ id: "haste", durationMs: 1000 });
        order.length = 0;

        const result = effects.consume({ polarity: "debuff" });

        expect(result.map(({ def }) => def.id)).toEqual(["frostbolt"]);
        expect(order).toEqual(["recalc", "callback"]);
        expect(effects.consume({ polarity: "debuff" })).toEqual([]);
        expect(consumed).toHaveBeenCalledOnce();
        expect(effects.has("haste")).toBe(true);
    });

    it("never runs onConsumed on expiry or plain removal", () => {
        const { effects, live } = setup();
        const consumed = vi.fn();
        effects.apply({ id: "frostbolt", durationMs: 1000, onConsumed: consumed });
        live()[0]!.callback();
        effects.apply({ id: "frostbolt", durationMs: 1000, onConsumed: consumed });
        effects.remove({ id: "frostbolt" });
        expect(consumed).not.toHaveBeenCalled();
    });

    it("ignores a spell effect applied without a duration", () => {
        const { effects } = setup();
        effects.apply({ id: "frostbolt" });
        expect(effects.has("frostbolt")).toBe(false);
    });
});

describe("maintain", () => {
    it("pulses on a looping scene-clock timer; release is idempotent", () => {
        const { clock, timers } = makeClock();
        const pulse = vi.fn();
        const release = maintain(clock as never, pulse);

        expect(timers[0]).toMatchObject({ delay: EFFECT_PULSE_MS, loop: true });
        timers[0]!.callback();
        expect(pulse).toHaveBeenCalledTimes(1);

        release();
        release();
        expect(timers[0]!.remove).toHaveBeenCalledTimes(1);
    });
});
