import React from "react";
import { schoolLabel, type SchoolType } from "@/config/classes";
import { SCHOOL_COLORS } from "@ui/themes";
import styles from "./SchoolBadge.module.css";

interface SchoolBadgeProps {
    school: SchoolType;
}

// A spell school's name on its school colour ("Fire" on orange).
const SchoolBadge: React.FC<SchoolBadgeProps> = ({ school }) => (
    <span
        className={styles.badge}
        style={{ "--school-color": SCHOOL_COLORS[school] } as React.CSSProperties}
        data-school={school}
    >
        {schoolLabel(school)}
    </span>
);

export default SchoolBadge;
