// Multi-select "has all" filtering, shared by the armory and the bestiary: an
// item passes when its keys include every selected key. No selection passes all.
export const matchesAll = (selected: readonly string[], keys: readonly string[]): boolean =>
    selected.every((key) => keys.includes(key));
