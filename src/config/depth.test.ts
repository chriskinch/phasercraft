import { Events, GameObjects, Scene } from "phaser";
import { expect, it } from "vitest";
import { DEPTH_GROUP } from "./depth";

it("keeps late-spawned loot and world effects behind the HUD after depth sorting", () => {
    const scene = new Scene("depth-regression");
    scene.sys.events = new Events.EventEmitter();
    const displayList = new GameObjects.DisplayList(scene);
    scene.sys.displayList = displayList;

    const add = (depth: number) => {
        const object = new GameObjects.Zone(scene, 0, 0, 1, 1).setDepth(depth);
        displayList.add(object);
        return object;
    };

    const hud = add(DEPTH_GROUP.UI);
    const button = add(DEPTH_GROUP.UI);
    const cooldown = add(DEPTH_GROUP.UI);
    const loot = add(DEPTH_GROUP.LOOT);
    const worldEffect = add(10000);
    const banner = add(DEPTH_GROUP.TOP);

    displayList.depthSort();

    expect(displayList.list).toEqual([loot, worldEffect, hud, button, cooldown, banner]);
    displayList.shutdown();
});
