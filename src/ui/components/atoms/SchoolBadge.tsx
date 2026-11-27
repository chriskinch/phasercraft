import React from "react";
import { schoolLabel, schoolParents, type AnySchool } from "@/config/classes";
import { SCHOOL_COLORS } from "@ui/themes";
import styles from "./SchoolBadge.module.css";

interface SchoolBadgeProps {
    school: AnySchool;
    // Greyed out: a school the character doesn't have (an off-school passive).
    greyed?: boolean;
}

const GREYED = "#6b7280";

// A spell school's name on its school colour ("Fire" on orange). A combo
// school (ascension) blends its two base schools' colours ("Holy": light → fire).
const SchoolBadge: React.FC<SchoolBadgeProps> = ({ school, greyed }) => {
    const [first, second] = schoolParents(school);
    return (
        <span
            className={styles.badge}
            style={
                {
                    "--school-color": greyed ? GREYED : SCHOOL_COLORS[first],
                    "--school-color-2": greyed ? GREYED : SCHOOL_COLORS[second],
                } as React.CSSProperties
            }
            data-school={school}
            data-greyed={greyed || undefined}
        >
            {schoolLabel(school)}
        </span>
    );
};

export default SchoolBadge;
