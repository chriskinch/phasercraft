import { GameObjects, Geom, Math as PhaserMath, type Scene, type Tilemaps } from "phaser";
import { tileGroundDepth } from "@helpers/worldDepth";
import {
    OverlayWindows,
    cullBounds,
    type Bounds,
    type ViewRect,
} from "./biomes/propOverlayWindows";

export interface DepthLayer {
    layer: Tilemaps.TilemapLayer;
    /** Optional authored ground footprint for foreground tiles. */
    depthAt?: (tile: Tilemaps.Tile) => number | undefined;
}

/**
 * Keep tile layers batched below actors. Redraw only tiles intersecting visible
 * models as pooled, individually sorted sprites. All parts of a prop share its
 * ground anchor; ground:true tiles (paths, bridge decks) never cover actors.
 * Uses model bounds, excluding HUD/weapon children, with no model-size limit.
 */
export default class WorldPropDepth {
    private readonly sprites: GameObjects.Sprite[] = [];
    private readonly windows = new OverlayWindows<GameObjects.Sprite>();
    private readonly seen = new Set<number>();
    private readonly animated: {
        tile: Tilemaps.Tile;
        layer: Tilemaps.TilemapLayer;
        sprite: GameObjects.Sprite;
    }[] = [];
    private readonly hiddenTiles: Tilemaps.Tile[] = [];
    private readonly rect = new Geom.Rectangle();
    private readonly point = new PhaserMath.Vector2();
    private readonly bounds: Bounds = { left: 0, top: 0, right: 0, bottom: 0 };
    private readonly padding = new Map<Tilemaps.TilemapLayer, { x: number; y: number }>();
    private readonly nextView: ViewRect = { x: 0, y: 0, width: 0, height: 0 };

    constructor(
        private readonly scene: Scene,
        private readonly layers: DepthLayer[]
    ) {
        this.measureLayers();
    }

    private measureLayers(): void {
        for (const { layer } of this.layers) {
            const padding = { x: 0, y: 0 };
            // Image-collection props can span several cells from one anchor.
            // Inspect only tiles actually used by this layer, once at creation.
            for (const row of layer.layer.data)
                for (const tile of row) {
                    const set = tile?.tileset;
                    if (!set) continue;
                    const extent = Math.max(set.tileWidth, set.tileHeight);
                    padding.x = Math.max(
                        padding.x,
                        (extent - layer.tilemap.tileWidth) * layer.scaleX +
                            Math.abs(set.tileOffset.x)
                    );
                    padding.y = Math.max(
                        padding.y,
                        (extent - layer.tilemap.tileHeight) * layer.scaleY +
                            Math.abs(set.tileOffset.y)
                    );
                }
            this.padding.set(layer, padding);
        }
    }

    begin(follow: { x: number; y: number }): void {
        const camera = this.scene.cameras.main;
        const scroll = camera.getScroll(follow.x, follow.y, this.point);
        const next = this.nextView;
        next.width = camera.width / camera.zoomX;
        next.height = camera.height / camera.zoomY;
        next.x = scroll.x + camera.width / 2 - next.width / 2;
        next.y = scroll.y + camera.height / 2 - next.height / 2;
        cullBounds(this.bounds, camera.worldView, next, 0, 0);
        this.windows.begin();
    }

    add(model: GameObjects.Sprite): void {
        model.getBounds(this.rect);
        const { left, top, right, bottom } = this.rect;
        const view = this.bounds;
        // Intersect bounds, not centres: even a giant with its centre offscreen
        // can overlap a visible prop. Clip the scan to visible tiles.
        if (right < view.left || left > view.right || bottom < view.top || top > view.bottom)
            return;
        const { characters, cells } = this.windows;
        characters.push(model);
        for (const { layer } of this.layers) {
            const padding = this.padding.get(layer)!;
            layer.worldToTileXY(
                Math.max(left, view.left) - padding.x,
                Math.max(top, view.top) - padding.y,
                true,
                this.point
            );
            cells.push(Math.max(0, this.point.x), Math.max(0, this.point.y));
            layer.worldToTileXY(
                Math.min(right, view.right) + padding.x,
                Math.min(bottom, view.bottom) + padding.y,
                true,
                this.point
            );
            cells.push(
                Math.min(layer.layer.width - 1, this.point.x),
                Math.min(layer.layer.height - 1, this.point.y)
            );
        }
    }

    end(): void {
        if (!this.windows.changed()) {
            this.updateAnimations();
            return;
        }
        this.animated.length = 0;
        this.restoreTiles();
        this.seen.clear();
        let used = 0;
        const { characters, cells } = this.windows;
        for (let c = 0; c < characters.length; c++) {
            let layerOffset = 0;
            for (let l = 0; l < this.layers.length; l++) {
                const { layer, depthAt } = this.layers[l]!;
                // Each character/layer pair owns four cells: x0, y0, x1, y1.
                const start = (c * this.layers.length + l) * 4;
                const x0 = cells[start]!;
                const y0 = cells[start + 1]!;
                const x1 = cells[start + 2]!;
                const y1 = cells[start + 3]!;
                for (let y = y0; y <= y1; y++) {
                    for (let x = x0; x <= x1; x++) {
                        const key = layerOffset + y * layer.layer.width + x;
                        if (this.seen.has(key)) continue;
                        this.seen.add(key);
                        const tile = layer.getTileAt(x, y);
                        if (!tile || tile.index < 0 || !tile.visible) continue;
                        const properties = tile.properties as {
                            ground?: boolean;
                            sortBase?: number;
                        };
                        if (properties.ground) continue;
                        const tileset = tile.tileset;
                        const texture = tileset?.image;
                        if (!tileset || !texture) continue;
                        const frame = this.tileFrame(tileset, tile.index, layer.timeElapsed);
                        if (!frame) continue;
                        let sprite = this.sprites[used];
                        if (!sprite) {
                            sprite = this.scene.add.sprite(0, 0, texture.key, frame);
                            this.sprites.push(sprite);
                        }
                        layer.tileToWorldXY(x, y, this.point);
                        const height = tileset.tileHeight * layer.scaleY;
                        sprite
                            .setTexture(texture.key, frame)
                            .setPosition(
                                this.point.x +
                                    (tileset.tileWidth * layer.scaleX) / 2 -
                                    tileset.tileOffset.x,
                                this.point.y + height / 2 - tileset.tileOffset.y
                            )
                            .setScale(layer.scaleX, layer.scaleY)
                            .setRotation(tile.rotation)
                            .setFlip(tile.flipX, tile.flipY)
                            .setAlpha(layer.alpha * tile.alpha)
                            .setTint(tile.tint)
                            .setDepth(
                                (depthAt?.(tile) ??
                                    tileGroundDepth(
                                        this.point.y - tileset.tileOffset.y,
                                        layer.tilemap.tileHeight * layer.scaleY,
                                        properties.sortBase ??
                                            tileset.tileHeight / layer.tilemap.tileHeight - 1
                                    )) +
                                    l * 0.000001
                            )
                            .setVisible(layer.visible);
                        // Suppress the batched copy, including translucent edge
                        // pixels. Restore before rebuilding and on shutdown.
                        tile.visible = false;
                        this.hiddenTiles.push(tile);
                        if (tileset.maxAnimationLength > 0)
                            this.animated.push({ tile, layer, sprite });
                        used++;
                    }
                }
                layerOffset += layer.layer.width * layer.layer.height;
            }
        }
        for (let i = used; i < this.sprites.length; i++) this.sprites[i]!.setVisible(false);
        this.windows.commit();
    }

    private tileFrame(tileset: Tilemaps.Tileset, index: number, time: number): string | undefined {
        const texture = tileset.image;
        const animatedIndex = tileset.getAnimatedTileId(index, time);
        if (!texture || animatedIndex === null) return;
        const coords = tileset.getTileTextureCoordinates(animatedIndex) as {
            x: number;
            y: number;
        } | null;
        if (!coords) return;
        const frame = `world-depth:${tileset.name}:${animatedIndex}`;
        if (!texture.has(frame))
            texture.add(frame, 0, coords.x, coords.y, tileset.tileWidth, tileset.tileHeight);
        return frame;
    }

    private updateAnimations(): void {
        for (const { tile, layer, sprite } of this.animated) {
            const tileset = tile.tileset;
            if (!tileset?.image) continue;
            const frame = this.tileFrame(tileset, tile.index, layer.timeElapsed);
            if (frame && sprite.frame.name !== frame) sprite.setTexture(tileset.image.key, frame);
            sprite.setVisible(layer.visible && !!frame);
        }
    }

    /** Call after editing tiles or layer transforms at runtime. */
    invalidate(): void {
        this.measureLayers();
        this.windows.invalidate();
    }

    private restoreTiles(): void {
        this.hiddenTiles.forEach((tile) => {
            tile.visible = true;
        });
        this.hiddenTiles.length = 0;
    }

    cleanup(): void {
        this.animated.length = 0;
        this.restoreTiles();
        this.sprites.forEach((sprite) => sprite.destroy());
        this.sprites.length = 0;
        this.windows.invalidate();
        this.seen.clear();
    }
}
