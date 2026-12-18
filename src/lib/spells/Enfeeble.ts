import type { SpellValues } from "./shared";

const Enfeeble = {
    duration: 10,
    durationKind: "effect",
    modifiers: { damage: (bd: number) => -bd * 0.9 },
} satisfies SpellValues;

export default Enfeeble;
