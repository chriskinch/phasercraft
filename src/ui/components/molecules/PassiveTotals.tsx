import React, { useId } from "react";
import Attribute from "@components/Attribute";
import type { PassiveTotal } from "@/lib/passives";
import { passiveTotalLabel, passiveTotalValue } from "@/lib/passiveText";
import styles from "./PassiveTotals.module.css";

interface PassiveTotalsProps {
    totals: PassiveTotal[];
}

// The stacked passive-only stats (docs/specs/passives.md → Rules: Character
// screen), as stat rows under a "From passives" label. The caller passes only
// non-zero totals and hides the column when there are none.
const PassiveTotals: React.FC<PassiveTotalsProps> = ({ totals }) => {
    const headingId = useId();
    return (
        <>
            <h4 className={styles.heading} id={headingId}>
                From passives
            </h4>
            <div className={styles.scroll}>
                <dl className={styles.list} aria-labelledby={headingId}>
                    {totals.map(({ stat, value }) => (
                        <Attribute
                            key={stat}
                            label={passiveTotalLabel(stat)}
                            value={value}
                            polarity={Math.sign(value)}
                            display={passiveTotalValue(stat, value)}
                        />
                    ))}
                </dl>
            </div>
        </>
    );
};

export default PassiveTotals;
