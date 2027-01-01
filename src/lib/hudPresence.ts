// Where the HUD's canvas buttons sit on the page, for the goals test seam
// (`window.__progressionLab.hudButton`, #1165). The HUD registers a getter per
// button while it exists; the seam reads it. Page (CSS) px.

export type HudButtonName = "system";

type Getter = () => { x: number; y: number } | null;

const buttons = new Map<HudButtonName, Getter>();

export function setHudButton(name: HudButtonName, getter: Getter): void {
    buttons.set(name, getter);
}

export const hudButtonAt = (name: HudButtonName): { x: number; y: number } | null =>
    buttons.get(name)?.() ?? null;

/** Removes `getter` if it is still the one registered (a newer HUD may have replaced it). */
export function clearHudButton(name: HudButtonName, getter: Getter): void {
    if (buttons.get(name) === getter) buttons.delete(name);
}
