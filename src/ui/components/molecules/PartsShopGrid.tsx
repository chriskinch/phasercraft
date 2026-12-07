import React from "react";
import { useSelector } from "react-redux";
import LootIcon from "@components/LootIcon";
import PartTooltip from "./PartTooltip";
import SpecialTooltip from "./SpecialTooltip";
import {
    COMPONENT_DEFS,
    MERCHANT_PART_TYPES,
    SPECIAL_ITEMS,
    merchantPartsBase,
    merchantSpecialStock,
} from "@/types/game";
import { colorForQuality } from "@/lib/armoryClient";
import type { ComponentType } from "@/types/game";
import type { RootState } from "@store";
import { ICON_TILE, ICON_TILE_GAP } from "@ui/themes";
import styles from "./PartsShopGrid.module.css";

interface PartsShopGridProps {
    selectedType: ComponentType | null;
    onSelectType: (type: ComponentType) => void;
    selectedSpecialId?: string | null;
    onSelectSpecial?: (id: string) => void;
}

// The Merchant's buyable Parts, one icon per component type with a stock badge
// and a price/flavour tooltip. Stock is the wall-clock window's base roll plus
// the run's net sold/bought delta (kept current by the Merchant's refresh tick),
// so it matches exactly what `buyComponent` will allow. A sold-out type (0 in
// stock) is shown greyed and cannot be selected. Monster parts are hunt-only
// and never listed (MERCHANT_PART_TYPES). After the parts come any specials
// the window rolled (merchantSpecialStock), one each; bought ones show sold out.
const PartsShopGrid: React.FC<PartsShopGridProps> = ({
    selectedType,
    onSelectType,
    selectedSpecialId = null,
    onSelectSpecial,
}) => {
    const { partsWindow, partsDelta, specialsBought } = useSelector(
        (state: RootState) => state.game.merchant
    );
    const specialStock = merchantSpecialStock(partsWindow);
    const specials = SPECIAL_ITEMS.filter((s) => specialStock.includes(s.id));

    const stockOf = (type: ComponentType) =>
        Math.max(0, merchantPartsBase(partsWindow, type) + (partsDelta[type] ?? 0));

    return (
        <div
            className={styles.grid}
            style={
                {
                    "--cell": `${ICON_TILE}px`,
                    "--gap": `${ICON_TILE_GAP}px`,
                } as React.CSSProperties
            }
            data-testid="parts-shop-grid"
        >
            {MERCHANT_PART_TYPES.map((type) => {
                const def = COMPONENT_DEFS[type];
                const stock = stockOf(type);
                const soldOut = stock <= 0;
                const isSelected = type === selectedType;
                const tooltipId = `part-shop-${type}`;
                return (
                    <React.Fragment key={type}>
                        <PartTooltip id={tooltipId} type={type} />
                        <button
                            type="button"
                            data-tooltip-id={tooltipId}
                            className={styles.slot}
                            aria-pressed={isSelected}
                            aria-label={`${def.name} — ${stock} in stock`}
                            disabled={soldOut}
                            onClick={() => onSelectType(type)}
                        >
                            <LootIcon
                                category="crafting"
                                color="#bbbbbb"
                                icon={def.icon}
                                selected={isSelected}
                            />
                            <span className={styles.badge}>{stock}</span>
                        </button>
                    </React.Fragment>
                );
            })}
            {specials.map((special) => {
                const stock = specialsBought.includes(special.id) ? 0 : 1;
                const isSelected = special.id === selectedSpecialId;
                const tooltipId = `special-shop-${special.id}`;
                return (
                    <React.Fragment key={special.id}>
                        <SpecialTooltip id={tooltipId} special={special} />
                        <button
                            type="button"
                            data-tooltip-id={tooltipId}
                            className={styles.slot}
                            aria-pressed={isSelected}
                            aria-label={`${special.name} — ${stock} in stock`}
                            disabled={stock <= 0}
                            onClick={() => onSelectSpecial?.(special.id)}
                        >
                            <LootIcon
                                category="misc"
                                color={colorForQuality(special.quality)}
                                icon={special.icon}
                                selected={isSelected}
                            />
                            <span className={styles.badge}>{stock}</span>
                        </button>
                    </React.Fragment>
                );
            })}
        </div>
    );
};

export default PartsShopGrid;
