// Playtest pacing log (#1152): how long a playtest took to reach each level
// and where it died, to compare against the goals spec's 2 h / 6 h / 12 h
// targets. Session-only, like the playtest it belongs to.

export interface PacingLog {
    // Active play time, ms. Gaps longer than IDLE_CAP_MS count as IDLE_CAP_MS,
    // so a tab left open doesn't inflate it.
    playMs: number;
    // Wall-clock ms of the last counted moment.
    lastAt: number;
    levels: { level: number; playMs: number }[];
    deaths: { biome: string; areaLevel: number; playMs: number }[];
}

export const IDLE_CAP_MS = 60_000;

export const freshPacingLog = (now: number): PacingLog => ({
    playMs: 0,
    lastAt: now,
    levels: [],
    deaths: [],
});

/** The log with time since its last moment counted, idle gaps capped. */
export function tickPacing(log: PacingLog, now: number): PacingLog {
    const gap = Math.max(0, now - log.lastAt);
    return { ...log, playMs: log.playMs + Math.min(gap, IDLE_CAP_MS), lastAt: now };
}

const clock = (ms: number): string => {
    const minutes = Math.floor(ms / 60_000);
    return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
};

/** Plain text for copying out, one line per event. */
export function pacingLogText(log: PacingLog): string {
    const lines = [`Play time: ${clock(log.playMs)}`];
    for (const { level, playMs } of log.levels) lines.push(`Lv ${level} at ${clock(playMs)}`);
    for (const { biome, areaLevel, playMs } of log.deaths) {
        lines.push(`Died in ${biome} at Area Lv ${areaLevel}, ${clock(playMs)}`);
    }
    return lines.join("\n");
}
