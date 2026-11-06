import { expect, test } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { enterBiome } from "./helpers";
import type { PerfResult, PerfScenarioOptions } from "../src/perf/types";

// Same build, viewport, seed and sustained population. Alternate order to expose
// warm-up/thermal drift; retain each pair instead of treating a delta as a gate.
test("paired beam overhead at 50 enemies", async ({ browser }, testInfo) => {
    const pairs = Number(process.env.PERF_BEAM_PAIRS ?? 3);
    const warmupFrames = Number(process.env.PERF_WARMUP_FRAMES ?? 120);
    const sampleFrames = Number(process.env.PERF_SAMPLE_FRAMES ?? 1200);
    const cpuThrottle = Number(process.env.PERF_CPU_THROTTLE ?? 4);
    const seed = Number(process.env.PERF_SEED ?? 1);
    expect(Number.isInteger(pairs) && pairs > 0).toBe(true);
    test.setTimeout(pairs * 2 * ((warmupFrames + sampleFrames) * 250 + 120_000));
    const results: {
        order: string[];
        baseline: PerfResult;
        beam: PerfResult;
        frameP95DeltaMs: number;
        workP95DeltaMs: number;
    }[] = [];
    let userAgent = "";
    for (let pair = 0; pair < pairs; pair++) {
        const order: PerfScenarioOptions["scenario"][] =
            pair % 2 === 0 ? ["beam-baseline", "beam"] : ["beam", "beam-baseline"];
        const runs = new Map<string, PerfResult>();
        for (const scenario of order) {
            const context = await browser.newContext({ ...testInfo.project.use });
            const page = await context.newPage();
            try {
                await enterBiome(page);
                userAgent = await page.evaluate(() => navigator.userAgent);
                const cdp = await context.newCDPSession(page);
                await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpuThrottle });
                const result = await page.evaluate(
                    (options) => {
                        if (!window.__perf) throw Error("perf harness missing");
                        return window.__perf.run(options);
                    },
                    { scenario, enemies: 50, seed, warmupFrames, sampleFrames }
                );
                runs.set(scenario, result);
            } finally {
                await context.close();
            }
        }
        const baseline = runs.get("beam-baseline")!;
        const beam = runs.get("beam")!;
        results.push({
            order,
            baseline,
            beam,
            frameP95DeltaMs: beam.frame.p95 - baseline.frame.p95,
            workP95DeltaMs: beam.work.p95 - baseline.work.p95,
        });
    }
    const out = path.resolve(process.env.PERF_OUT_DIR ?? "perf-results");
    mkdirSync(out, { recursive: true });
    const report = {
        createdAt: new Date().toISOString(),
        commit: execSync("git rev-parse HEAD").toString().trim(),
        cpuThrottle,
        userAgent,
        viewport: testInfo.project.use.viewport,
        seed,
        warmupFrames,
        sampleFrames,
        results,
    };
    const file = path.join(out, "beam-pairs.json");
    writeFileSync(file, JSON.stringify(report, null, 2));
    await testInfo.attach("beam-pairs", { path: file, contentType: "application/json" });
    // Assert workload validity only. Frame time remains report-only.
    for (const { baseline, beam } of results) {
        expect(baseline.counts.end.enemies).toBe(50);
        expect(beam.counts.end.enemies).toBe(50);
    }
});
