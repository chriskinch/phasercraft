import React from "react";

import LootIcon from "@components/LootIcon";
import Stats from "@components/Stats";
import type { LootItem } from "@/types/game";
import styles from "./DetailedLoot.module.css";

interface DetailedLootProps {
    id: string;
    loot: LootItem;
    compare?: LootItem;
}

// An equipped item, styled as the ability card: white face, 5px border in the
// item's rarity colour, with the bare sprite in the top-left corner.
const DetailedLoot: React.FC<DetailedLootProps> = ({ id, loot }) => {
    return (
        <div
            className={styles.detailedLootContainer}
            style={{ "--rarity-color": loot.color || "#bbbbbb" } as React.CSSProperties}
            data-testid={`equipped-${id}`}
        >
            <LootIcon
                category={loot.category || "default"}
                color={loot.color || "#000"}
                icon={loot.icon || "default"}
                bare
                // Pull the tile's 12px padding out so the art sits in the corner.
                styles={{ override: "margin: -12px 0 -12px -12px" }}
            />
            <Stats styles={{ width: "100%" }}>{loot.stats}</Stats>
        </div>
    );
};

export default DetailedLoot;
