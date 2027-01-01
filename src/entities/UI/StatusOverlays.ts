import type { GameObjects, Scene } from "phaser";
import type { ActiveEffect } from "@entities/Effects/Effects";
import {
    STATUS_FX_TEXTURE,
    STATUS_KINDS,
    statusFxDef,
    statusFxFrames,
    type StatusAnchor,
    type StatusKind,
} from "@/config/statusFx";

// The overlay's centre sits this far below the sprite's own, in art pixels: the
// cell keeps 2px under the feet for ground effects.
const CENTRE_DROP = 1;

export interface ShownStatus {
    kind: StatusKind;
    anchor: StatusAnchor;
}

/** The overlays `effects` call for, in sheet order: one per kind, whatever its source. */
export function statusKindsOf(effects: readonly Pick<ActiveEffect, "def">[]): StatusKind[] {
    const tags = new Set<string | undefined>(effects.flatMap(({ def }) => [def.kind, def.cc]));
    return STATUS_KINDS.filter((kind) => tags.has(kind));
}

/**
 * Pixel overlays for lingering effects (#1226) on whoever holds them: one
 * looping sprite per kind, just over the holder's own sprite, for as long as
 * the effect lasts. The holder calls sync() on every effect change.
 */
class StatusOverlays {
    private shown = new Map<StatusKind, GameObjects.Sprite>();
    private released = false;

    constructor(
        private readonly scene: Scene,
        private readonly holder: GameObjects.Container,
        private readonly sprite: GameObjects.Sprite
    ) {}

    /** Shows exactly the overlays for `effects`; ones already up keep playing. */
    sync(effects: readonly Pick<ActiveEffect, "def">[]): void {
        if (this.released) return;
        const kinds = statusKindsOf(effects);
        for (const [kind, overlay] of this.shown) {
            if (kinds.includes(kind)) continue;
            overlay.destroy();
            this.shown.delete(kind);
        }
        for (const kind of kinds) if (!this.shown.has(kind)) this.shown.set(kind, this.show(kind));
    }

    showing(): ShownStatus[] {
        return [...this.shown.keys()].map((kind) => ({ kind, anchor: statusFxDef(kind).anchor }));
    }

    /** Idempotent: every overlay removed; later syncs are ignored. */
    cleanup(): void {
        this.released = true;
        for (const overlay of this.shown.values()) overlay.destroy();
        this.shown.clear();
    }

    private show(kind: StatusKind): GameObjects.Sprite {
        const { sprite, holder, scene } = this;
        const overlay = scene.add
            .sprite(sprite.x, sprite.y + CENTRE_DROP * sprite.scaleY, STATUS_FX_TEXTURE)
            .setScale(sprite.scaleX, sprite.scaleY);
        // Over the sprite, under its health bar.
        holder.addAt(overlay, holder.getIndex(sprite) + 1);
        overlay.play(this.animation(kind));
        return overlay;
    }

    private animation(kind: StatusKind): string {
        const key = `${STATUS_FX_TEXTURE}-${kind}`;
        const { anims } = this.scene;
        if (!anims.exists(key)) {
            const { durationMs, hold } = statusFxDef(kind);
            anims.create({
                key,
                frames: anims.generateFrameNumbers(STATUS_FX_TEXTURE, {
                    frames: statusFxFrames(kind),
                }),
                duration: durationMs,
                repeat: hold ? 0 : -1,
            });
        }
        return key;
    }
}

export default StatusOverlays;
