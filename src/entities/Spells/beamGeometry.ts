export interface BeamPoint {
    x: number;
    y: number;
}

export interface BeamSegment {
    start: BeamPoint;
    end: BeamPoint;
}

/** Aim is a direction: the beam extends to maxLength even past the aim point. */
export function beamSegment(start: BeamPoint, aim: BeamPoint, maxLength: number): BeamSegment {
    const dx = aim.x - start.x;
    const dy = aim.y - start.y;
    const distance = Math.hypot(dx, dy);
    const scale = distance > 0 ? Math.max(0, maxLength) / distance : 0;
    return {
        start: { ...start },
        end: { x: start.x + dx * scale, y: start.y + dy * scale },
    };
}

/** Exact segment/AABB slab test against Arcade body bounds, including edge contact. */
export function beamIntersectsBody(
    { start, end }: BeamSegment,
    body: { x: number; y: number; width: number; height: number }
): boolean {
    if (start.x === end.x && start.y === end.y) return false;
    let near = 0;
    let far = 1;
    for (let axis = 0; axis < 2; axis++) {
        const origin = axis === 0 ? start.x : start.y;
        const delta = axis === 0 ? end.x - start.x : end.y - start.y;
        const low = axis === 0 ? body.x : body.y;
        const high = low + (axis === 0 ? body.width : body.height);
        if (delta === 0) {
            if (origin < low || origin > high) return false;
        } else {
            const a = (low - origin) / delta;
            const b = (high - origin) / delta;
            near = Math.max(near, Math.min(a, b));
            far = Math.min(far, Math.max(a, b));
            if (near > far) return false;
        }
    }
    return true;
}
