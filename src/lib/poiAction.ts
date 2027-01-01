import type { AltarState } from "@/lib/ascensionAltar";
import type { PoiActionLabel } from "@store/runtimeReducer";

// The action button a town POI offers (#771), by interaction type
// (TownScene.mapPOIToInteraction), or null for none. Shops are entered, the
// gate travels; the altar is entered only while it is usable — when locked its
// floating hint says what is needed instead. Log-only POIs get no button.
export function poiActionLabel(type: string, altar: AltarState): PoiActionLabel | null {
    switch (type) {
        case "shop":
            return "Enter";
        case "dungeon":
            return "Travel";
        case "board":
            return "Open";
        case "altar":
            return altar === "locked" ? null : "Enter";
        default:
            return null;
    }
}
