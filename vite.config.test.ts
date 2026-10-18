// @vitest-environment node
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { it, expect } from "vitest";

it("precaches every biome map in the production service worker", async () => {
    const outDir = await mkdtemp(path.join(tmpdir(), "phasercraft-precache-"));
    try {
        await build({
            configFile: fileURLToPath(new URL("./vite.config.ts", import.meta.url)),
            mode: "production",
            logLevel: "silent",
            build: { outDir, emptyOutDir: true },
        });
        const serviceWorker = await readFile(path.join(outDir, "sw.js"), "utf8");
        for (const biome of ["forest", "desert", "tundra"]) {
            expect(serviceWorker.includes(`graphics/tilesets/biomes/${biome}-map.tmj`)).toBe(true);
        }
    } finally {
        await rm(outDir, { recursive: true, force: true });
    }
}, 60_000);
