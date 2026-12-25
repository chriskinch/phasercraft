import { describe, it, expect } from "vitest";
import { dropsApi, registerDropper } from "./dropLab";

describe("drop tool (#1163)", () => {
    it("is ready only while a biome has registered, and passes the kind on", async () => {
        expect(dropsApi.ready()).toBe(false);
        await expect(dropsApi.collect("special")).rejects.toThrow();
        const seen: string[] = [];
        const release = registerDropper(async (kind) => {
            seen.push(kind);
        });
        expect(dropsApi.ready()).toBe(true);
        await dropsApi.collect("special");
        expect(seen).toEqual(["special"]);
        release();
        expect(dropsApi.ready()).toBe(false);
    });

    it("leaves a newer biome registered when an older one releases", () => {
        const releaseOld = registerDropper(async () => {});
        registerDropper(async () => {});
        releaseOld();
        expect(dropsApi.ready()).toBe(true);
    });
});
