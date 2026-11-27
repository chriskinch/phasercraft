import React from "react";
import { schoolLabel, schoolParents, type AnySchool } from "@/config/classes";
import { SCHOOL_COLORS } from "@ui/themes";
import styles from "./SchoolBadge.module.css";

interface SchoolBadgeProps {
    school: AnySchool;
    // Greyed out: the character lacks this school (e.g. an off-school passive scroll).
    muted?: boolean;
}

// A spell school's name on its school colour ("Fire" on orange). A combo
// school (ascension) blends its two base schools' colours ("Holy": light → fire).
const SchoolBadge: React.FC<SchoolBadgeProps> = ({ school, muted }) => {
    const [first, second] = schoolParents(school);
    return (
        <span
            className={`${styles.badge} ${muted ? styles.muted : ""}`}
            style={
                {
                    "--school-color": SCHOOL_COLORS[first],
                    "--school-color-2": SCHOOL_COLORS[second],
                } as React.CSSProperties
            }
            data-school={school}
            data-muted={muted || undefined}
        >
            {schoolLabel(school)}
        </span>
    );
};

export default SchoolBadge;
