import type { GameObjects } from "phaser";
import type Player from "@entities/Player/Player";
import CombatText from "@entities/UI/CombatText";
import { clearHitFxLog, hitFxLog, type HitFxEntry } from "@entities/UI/hitFx";
import type { ShownStatus } from "@entities/UI/StatusOverlays";
import type { StatusKind } from "@/config/statusFx";
import type { GameSceneLike } from "@/types/scene";

// Combat lab tools for hit feedback and lingering status effects (#1226): what
// played and what shows on the player, and a way to give them an effect.

export interface HitFxLabApi {
    hitFx(): HitFxEntry[];
    playerTexts(): string[];
    clearFx(): void;
    statusFx(): ShownStatus[];
    afflictPlayer(kind: StatusKind, seconds: number): void;
}

export interface HitFxLab extends HitFxLabApi {
    /** Stops watching the player's combat text. Idempotent. */
    release(): void;
}

const LAB_SOURCE = { id: "combat-lab-status" };

/** What these tools need from the biome scene. BiomeScene provides it. */
export type HitFxLabScene = GameSceneLike & { game: { loop: { smoothStep: boolean } } };

export function createHitFxLab(scene: HitFxLabScene, player: () => Player): HitFxLab {
    // Combat text lives far longer than a frame, so a look each frame sees all of it.
    const texts = new Map<GameObjects.GameObject, string>();
    const onPlayer = (): CombatText[] =>
        (player()?.list ?? []).filter((c): c is CombatText => c instanceof CombatText);
    const watch = (): void => onPlayer().forEach((t) => texts.set(t, t.text));
    // Texts cleared while still on screen, so they don't count again.
    let forgotten = new WeakSet<GameObjects.GameObject>();
    scene.events.on("update", watch);

    // An effect given here lasts its seconds in real time: Phaser smooths frame
    // deltas, so on a slow machine a 1.5s effect could last over 2.5s (rolesLab
    // does the same). Left alone if a lab fight already turned smoothing off;
    // combatLab releases that one first.
    const { loop } = scene.game;
    let unsmoothed = false;
    const realTime = (): void => {
        if (!loop.smoothStep) return;
        loop.smoothStep = false;
        unsmoothed = true;
    };

    return {
        hitFx: hitFxLog,
        playerTexts: () => {
            watch();
            return [...texts].filter(([t]) => !forgotten.has(t)).map(([, text]) => text);
        },
        clearFx: () => {
            clearHitFxLog();
            texts.clear();
            forgotten = new WeakSet(onPlayer());
        },
        statusFx: () => player().statusOverlays?.showing() ?? [],
        afflictPlayer: (kind, seconds) => {
            realTime();
            const { banes } = player();
            const durationMs = seconds * 1000;
            if (kind === "stun" || kind === "root" || kind === "frozen")
                banes.applyControl(kind, LAB_SOURCE, durationMs);
            else if (kind === "bleed")
                banes.effects.apply({ id: "bleed", source: "enemy", durationMs });
            else banes.apply({ kind, durationMs });
        },
        release: () => {
            scene.events.off("update", watch);
            if (unsmoothed) loop.smoothStep = true;
            unsmoothed = false;
        },
    };
}
