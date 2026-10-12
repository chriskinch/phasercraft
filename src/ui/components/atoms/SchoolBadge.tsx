import React from "react";
import { schoolLabel, schoolParents, type AnySchool } from "@/config/classes";
import { SCHOOL_COLORS } from "@ui/themes";
import styles from "./SchoolBadge.module.css";

interface SchoolBadgeProps {
    school: AnySchool;
}

// A spell school's name on its school colour ("Fire" on orange). A combo
// school (ascension) blends its two base schools' colours ("Holy": light → fire).
const SchoolBadge: React.FC<SchoolBadgeProps> = ({ school }) => {
    const [first, second] = schoolParents(school);
    return (
        <span
            className={styles.badge}
            style={
                {
                    "--school-color": SCHOOL_COLORS[first],
                    "--school-color-2": SCHOOL_COLORS[second],
                } as React.CSSProperties
            }
            data-school={school}
        >
            {schoolLabel(school)}
        </span>
    );
};

export default SchoolBadge;
