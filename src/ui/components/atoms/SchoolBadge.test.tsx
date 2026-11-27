import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import SchoolBadge from "@components/SchoolBadge";
import { SCHOOL_COLORS } from "@ui/themes";
import { ASCENDED_SCHOOLS, schoolParents, type SchoolType } from "@/config/classes";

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

    it("greys an off-school badge", () => {
        render(<SchoolBadge school="fire" greyed />);
        const badge = screen.getByText("Fire");
        expect(badge).toHaveAttribute("data-greyed", "true");
        expect(badge.style.getPropertyValue("--school-color")).toBe("#6b7280");
        expect(badge.style.getPropertyValue("--school-color-2")).toBe("#6b7280");
    });

    it("blends a combo school's two base colours", () => {
        render(<SchoolBadge school="holy" />);
        const badge = screen.getByText("Holy");
        expect(badge.style.getPropertyValue("--school-color")).toBe(SCHOOL_COLORS.light);
        expect(badge.style.getPropertyValue("--school-color-2")).toBe(SCHOOL_COLORS.fire);
    });

    // Combo-school spells (#694): every combo school renders, doubled ones on a
    // single colour.
    it.each(ASCENDED_SCHOOLS)("shows combo school %s on its two base colours", (school) => {
        render(<SchoolBadge school={school} />);
        const badge = screen.getByText(school.charAt(0).toUpperCase() + school.slice(1));
        const [first, second] = schoolParents(school);
        expect(badge).toHaveAttribute("data-school", school);
        expect(badge.style.getPropertyValue("--school-color")).toBe(SCHOOL_COLORS[first]);
        expect(badge.style.getPropertyValue("--school-color-2")).toBe(SCHOOL_COLORS[second]);
    });

    it("gives every school a distinct colour", () => {
        expect(new Set(Object.values(SCHOOL_COLORS)).size).toBe(SCHOOLS.length);
    });
});
