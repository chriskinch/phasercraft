import { describe, expect, it } from "vitest";
import { CONTACT_SLOTS } from "./roles";
import { angleDiff, SlotBook, STALE_MS } from "./surround";

describe("SlotBook", () => {
    it("gives at most 3 enemies a contact slot; the rest wait", () => {
        const book = new SlotBook();
        const enemies = [{}, {}, {}, {}, {}];
        const slots = enemies.map((e) => book.claim(e, 0, 0));
        expect(slots.filter((s) => s !== null)).toHaveLength(CONTACT_SLOTS);
        expect(slots.slice(3)).toEqual([null, null]);
    });

    it("spaces the slots evenly, the first on the first claimer's side", () => {
        const book = new SlotBook();
        const a = book.claim({}, 1, 0)!;
        const b = book.claim({}, 1, 0)!;
        const c = book.claim({}, 1, 0)!;
        expect(a).toBeCloseTo(1);
        const gaps = [angleDiff(a, b), angleDiff(a, c)].map((g) => Math.abs(g));
        for (const g of gaps) expect(g).toBeCloseTo((Math.PI * 2) / 3);
    });

    it("gives a claimer the free slot nearest its own side", () => {
        const book = new SlotBook();
        book.claim({}, 0, 0);
        const left = book.claim({}, (2 * Math.PI) / 3, 0)!;
        expect(Math.abs(angleDiff(left, (2 * Math.PI) / 3))).toBeLessThan(1e-9);
    });

    it("keeps a slot while claimed and frees it once stale or released", () => {
        const book = new SlotBook();
        const [a, b, c, d] = [{}, {}, {}, {}];
        for (const e of [a, b, c]) book.claim(e, 0, 0);
        expect(book.claim(d, 0, 100)).toBeNull();
        // a and b keep claiming; c goes quiet.
        book.claim(a, 0, STALE_MS);
        book.claim(b, 0, STALE_MS);
        expect(book.claim(d, 0, STALE_MS + 1)).not.toBeNull();
        book.release(a);
        expect(book.holds(a)).toBe(false);
        expect(book.size).toBe(2);
    });
});
