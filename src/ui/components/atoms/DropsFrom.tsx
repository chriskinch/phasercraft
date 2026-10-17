import React from "react";
import { useSelector } from "react-redux";
import { entryName, revealedSources } from "@/lib/bestiary";
import type { RootState } from "@store";

interface DropsFromProps {
    // A loot-table entry name (a component type, a special id, …).
    drop: string;
    className?: string;
}

// "Drops from …" for a tooltip (#636): only the creatures and minibosses the
// player has picked this up from; nothing until one has.
const DropsFrom: React.FC<DropsFromProps> = ({ drop, className }) => {
    const bestiary = useSelector((state: RootState) => state.game.bestiary);
    const sources = revealedSources(bestiary, drop);
    if (sources.length === 0) return null;
    return (
        <p className={className} data-testid="drops-from">
            Drops from: {sources.map(entryName).join(", ")}
        </p>
    );
};

export default DropsFrom;
