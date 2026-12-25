// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
    colorForQuality,
    isArmoryConfigured,
    listItems,
    removeItem,
    restock,
} from "./armoryClient";

const apiItem = {
    id: "abc",
    name: "Blade",
    category: "weapon",
    set: "iron",
    icon: "blade",
    quality: "epic",
    qualitySort: 4,
    cost: 50,
    pool: 2,
    stats: [{ id: "s1", name: "attack", value: 7 }],
};

const response = (ok: boolean, status = 200, body: unknown = null) =>
    ({ ok, status, json: async () => body }) as unknown as Response;

describe("armoryClient", () => {
    const fetchMock = vi.fn();

    beforeEach(() => {
        vi.stubEnv("VITE_ARMORY_URL", "https://armory.test/api/");
        vi.stubGlobal("fetch", fetchMock);
    });

    afterEach(() => {
        fetchMock.mockReset();
        vi.unstubAllEnvs();
        vi.unstubAllGlobals();
    });

    it("maps quality to colour with a common fallback", () => {
        expect(colorForQuality("legendary")).toBe("#ff9900");
        expect(colorForQuality("mystery")).toBe("#bbbbbb");
    });

    it("reports configuration from the env var", () => {
        expect(isArmoryConfigured()).toBe(true);
        vi.stubEnv("VITE_ARMORY_URL", "");
        expect(isArmoryConfigured()).toBe(false);
    });

    it("throws when unconfigured without calling fetch", async () => {
        vi.stubEnv("VITE_ARMORY_URL", "");
        await expect(listItems()).rejects.toThrow("VITE_ARMORY_URL is not configured.");
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("lists items mapped to store items, trimming the trailing slash", async () => {
        fetchMock.mockResolvedValue(response(true, 200, [apiItem]));
        const items = await listItems();
        expect(fetchMock).toHaveBeenCalledWith("https://armory.test/api/items");
        expect(items).toEqual([
            {
                __typename: "Item",
                id: "abc",
                uuid: "abc",
                name: "Blade",
                category: "weapon",
                set: "iron",
                icon: "blade",
                cost: 50,
                color: "#9900ff",
                quality: "epic",
                qualitySort: 4,
                pool: 2,
                stats: [{ id: "s1", name: "attack", value: 7 }],
            },
        ]);
    });

    it("returns an empty list for a non-array payload", async () => {
        fetchMock.mockResolvedValue(response(true, 200, { error: "x" }));
        expect(await listItems()).toEqual([]);
    });

    it("throws with status when listing fails", async () => {
        fetchMock.mockResolvedValue(response(false, 500));
        await expect(listItems()).rejects.toThrow("Failed to load items (500).");
    });

    it("removes an item with an encoded id via DELETE", async () => {
        fetchMock.mockResolvedValue(response(true));
        await removeItem("a/b c");
        expect(fetchMock).toHaveBeenCalledWith("https://armory.test/api/items/a%2Fb%20c", {
            method: "DELETE",
        });
    });

    it("throws with status when removal fails", async () => {
        fetchMock.mockResolvedValue(response(false, 404));
        await expect(removeItem("x")).rejects.toThrow("Failed to remove item (404).");
    });

    it("restocks by clearing then creating", async () => {
        fetchMock.mockResolvedValue(response(true));
        await restock(5);
        expect(fetchMock).toHaveBeenNthCalledWith(1, "https://armory.test/api/store/clear", {
            method: "POST",
        });
        expect(fetchMock).toHaveBeenNthCalledWith(2, "https://armory.test/api/store/create", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ amount: 5 }),
        });
    });

    it("sends the quality ceiling with a restock (#1153)", async () => {
        fetchMock.mockResolvedValue(response(true));
        await restock(5, "epic");
        expect(fetchMock).toHaveBeenNthCalledWith(2, "https://armory.test/api/store/create", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ amount: 5, ceiling: "epic" }),
        });
    });

    it("stops restock when clear fails", async () => {
        fetchMock.mockResolvedValue(response(false, 503));
        await expect(restock(5)).rejects.toThrow("Failed to clear store (503).");
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("throws when create fails after a successful clear", async () => {
        fetchMock.mockResolvedValueOnce(response(true)).mockResolvedValueOnce(response(false, 400));
        await expect(restock(5)).rejects.toThrow("Failed to restock store (400).");
    });
});
