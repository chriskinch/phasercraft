import { useSpellPreview } from "@ui/hooks/useSpellPreview";
import { formatPreviewRow, SPELL_PREVIEW_NOTE } from "@/lib/spellValues";
import type { SpellLevel, SpellType } from "@/types/game";
import styles from "./SpellPreviewDetails.module.css";

export default function SpellPreviewDetails({
    spell,
    level,
    resource,
    showNext = false,
}: {
    spell: SpellType;
    level: SpellLevel;
    resource?: string;
    showNext?: boolean;
}) {
    const preview = useSpellPreview(spell, level, resource)!;
    return (
        <div className={styles.preview}>
            <ul aria-label="Current effect values">
                {preview.rows.map((row) => (
                    <li key={row.label}>{formatPreviewRow(row)}</li>
                ))}
            </ul>
            {preview.notes.map((note) => (
                <p className={styles.note} key={note}>
                    {note}
                </p>
            ))}
            <p className={styles.note}>{SPELL_PREVIEW_NOTE}</p>
            {showNext && preview.next && preview.changes.length > 0 && (
                <p className={styles.next}>
                    Next: L{preview.next} · {preview.changes.map(formatPreviewRow).join(" · ")}
                </p>
            )}
        </div>
    );
}
