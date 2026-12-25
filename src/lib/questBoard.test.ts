import { describe, expect, it } from "vitest";
import {
    freshQuests,
    migrateQuests,
    milestoneProgress,
    MILESTONES,
    nextMilestone,
    payDue,
    questsFromSave,
    shownMilestones,
} from "./questBoard";

const evidence = (over = {}) => ({
    equipped: false,
    learnedPassives: 0,
    topSpellLevel: 1,
    bossKills: {},
    ...over,
});

describe("quest board ladder", () => {
    it("has 14 milestones numbered 1-14 in order", () => {
        expect(MILESTONES.map((m) => m.n)).toEqual([...Array(14).keys()].map((i) => i + 1));
    });

    it("shows the first three unpaid milestones", () => {
        const q = freshQuests();
        expect(shownMilestones(q)).toEqual([1, 2, 3]);
        q.status[2] = "paid";
        expect(shownMilestones(q)).toEqual([1, 3, 4]);
        expect(nextMilestone(q)).toBe(1);
    });

    it("has no next milestone once all are paid", () => {
        const q = freshQuests();
        for (const m of MILESTONES) q.status[m.n] = "paid";
        expect(shownMilestones(q)).toEqual([]);
        expect(nextMilestone(q)).toBeNull();
    });

    it("reads progress for counted milestones only while open", () => {
        const q = freshQuests();
        q.forestKills = 4;
        expect(milestoneProgress(q, 1)).toBe("4/10");
        expect(milestoneProgress(q, 2)).toBeNull();
        q.status[1] = "done";
        expect(milestoneProgress(q, 1)).toBeNull();
    });
});

describe("payDue", () => {
    it("pays shown done milestones and cascades as the next come up", () => {
        const q = freshQuests();
        q.status[1] = "done";
        q.status[4] = "done";
        expect(payDue(q)).toEqual([1, 4]);
        expect(shownMilestones(q)).toEqual([2, 3, 5]);
    });

    it("holds a milestone done early until it is shown", () => {
        const q = freshQuests();
        q.status[5] = "done";
        expect(payDue(q)).toEqual([]);
        expect(q.status[5]).toBe("done");
    });

    it("pays nothing twice", () => {
        const q = freshQuests();
        q.status[1] = "done";
        payDue(q);
        expect(payDue(q)).toEqual([]);
    });
});

describe("questsFromSave", () => {
    it("marks what an old save shows, and untraceable ones below a met milestone", () => {
        const q = questsFromSave(
            evidence({
                bestiary: {
                    boar: { kills: 12, seenDrops: [] },
                    "miniboss:boar": { kills: 1, seenDrops: [] },
                },
                learnedPassives: 1,
                topSpellLevel: 3,
            })
        );
        const done = Object.keys(q.status)
            .map(Number)
            .sort((a, b) => a - b);
        expect(done).toEqual([1, 3, 4, 5, 6, 7, 8, 9, 11, 13]);
        expect(Object.values(q.status).every((s) => s === "done")).toBe(true);
    });

    it("leaves a save that meets nothing open", () => {
        expect(questsFromSave(evidence()).status).toEqual({});
    });

    it("counts boss kills", () => {
        const q = questsFromSave(evidence({ bossKills: { forest: 1 } }));
        expect(q.status[10]).toBe("done");
        expect(q.status[3]).toBe("done");
        expect(q.status[11]).toBeUndefined();
    });
});

describe("migrateQuests", () => {
    it("returns null for a save without quests", () => {
        expect(migrateQuests(undefined)).toBeNull();
    });

    it("drops bad entries", () => {
        const q = migrateQuests({ status: { 1: "paid", 2: "nope", 99: "done" }, forestKills: -3 });
        expect(q).toEqual({ ...freshQuests(), status: { 1: "paid" } });
    });
});
