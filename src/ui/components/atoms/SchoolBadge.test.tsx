import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import SchoolBadge from "@components/SchoolBadge";
import { SCHOOL_COLORS } from "@ui/themes";
import type { SchoolType } from "@/config/classes";

const SCHOOLS: [SchoolType, string][] = [
    ["arcane", "Arcane"],
    ["fire", "Fire"],
    ["light", "Light"],
    ["frost", "Frost"],
    ["earth", "Earth"],
    ["dark", "Dark"],
];

describe("SchoolBadge", () => {
    it.each(SCHOOLS)("shows %s as %s on its school colour", (school, label) => {
        render(<SchoolBadge school={school} />);
        const badge = screen.getByText(label);
        expect(badge).toHaveAttribute("data-school", school);
        expect(badge.style.getPropertyValue("--school-color")).toBe(SCHOOL_COLORS[school]);
    });

    it("blends a combo school's two base colours", () => {
        render(<SchoolBadge school="holy" />);
        const badge = screen.getByText("Holy");
        expect(badge.style.getPropertyValue("--school-color")).toBe(SCHOOL_COLORS.light);
        expect(badge.style.getPropertyValue("--school-color-2")).toBe(SCHOOL_COLORS.fire);
    });

    it("gives every school a distinct colour", () => {
        expect(new Set(Object.values(SCHOOL_COLORS)).size).toBe(SCHOOLS.length);
    });
});
