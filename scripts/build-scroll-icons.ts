// Builds the scroll × level × spell atlas (#547):
//   public/graphics/atlas/scrolls.png + scrolls.json, frames keyed `<SpellType>_l<level>`;
// the generic scroll world drop (#385): public/graphics/images/scroll-drop.png;
// and the passive scroll sprites (#893): public/graphics/atlas/passive-scrolls.png +
// .json (one charter per tier), public/graphics/images/passive-drop-<tier>.png and the
// Scrolls-tab "new" pip, public/graphics/images/passive-pip-new.png.
// Sealed scroll inventory icons (#1062): public/graphics/atlas/sealed-scrolls.png
// (one 45 px frame per base school, src/helpers/sealedScrollIcons.ts).
// Sealed scroll world drops (#1061): public/graphics/images/sealed-drop-<school>.png.
//
//   npm run scrolls:build                      # regenerate the committed atlas
//   npm run scrolls:build -- --preview out.png # also write a 2× preview sheet
//
// File IO only: all pixel logic lives in src/helpers/scrollSprites.ts and
// src/helpers/passiveScrollSprites.ts (unit-tested).
// The PNG is encoded by ./png.ts (node:zlib, not sharp).
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { encodePng } from "./png.ts";
import { buildSealedScrollAtlas, SEALED_ATLAS_IMAGE } from "../src/helpers/sealedScrollIcons.ts";
import {
    ATLAS_IMAGE,
    buildScrollAtlas,
    buildScrollDrop,
    DROP_IMAGE,
    type FrameRect,
    type RgbaImage,
} from "../src/helpers/scrollSprites.ts";
import {
    buildNewPip,
    buildPassiveDrop,
    buildPassiveScrollAtlas,
    CHARTER_TIERS,
    NEW_PIP_IMAGE,
    PASSIVE_ATLAS_IMAGE,
    passiveDropImage,
} from "../src/helpers/passiveScrollSprites.ts";
import {
    buildSealedDrop,
    SEAL_SCHOOLS,
    sealedDropImage,
} from "../src/helpers/sealedScrollSprites.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ATLAS_DIR = path.join(root, "public/graphics/atlas");
const IMAGES_DIR = path.join(root, "public/graphics/images");

interface IconAtlasJson {
    frames: { filename: string; frame: FrameRect }[];
}

const iconsJson = JSON.parse(
    readFileSync(path.join(ATLAS_DIR, "atlas-icons.json"), "utf8")
) as IconAtlasJson;
const decoded = await sharp(path.join(ATLAS_DIR, "atlas-icons.png"))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
const icons: RgbaImage = {
    width: decoded.info.width,
    height: decoded.info.height,
    data: new Uint8Array(decoded.data),
};

const iconFrame = (name: string): FrameRect => {
    const entry = iconsJson.frames.find((f) => f.filename === name);
    if (!entry) throw new Error(`atlas-icons has no frame "${name}"`);
    return entry.frame;
};

const { image, json } = buildScrollAtlas(icons, iconFrame);
const png = encodePng(image);
writeFileSync(path.join(ATLAS_DIR, ATLAS_IMAGE), png);
writeFileSync(path.join(ATLAS_DIR, "scrolls.json"), JSON.stringify(json, null, 4) + "\n");
console.log(
    `wrote ${ATLAS_IMAGE} (${image.width}x${image.height}, ${Object.keys(json.frames).length} frames)`
);

const drop = buildScrollDrop();
writeFileSync(path.join(IMAGES_DIR, DROP_IMAGE), encodePng(drop));
console.log(`wrote ${DROP_IMAGE} (${drop.width}x${drop.height})`);

const passive = buildPassiveScrollAtlas();
writeFileSync(path.join(ATLAS_DIR, PASSIVE_ATLAS_IMAGE), encodePng(passive.image));
writeFileSync(
    path.join(ATLAS_DIR, "passive-scrolls.json"),
    JSON.stringify(passive.json, null, 4) + "\n"
);
console.log(`wrote ${PASSIVE_ATLAS_IMAGE} (${passive.image.width}x${passive.image.height})`);
for (const tier of CHARTER_TIERS) {
    writeFileSync(path.join(IMAGES_DIR, passiveDropImage(tier)), encodePng(buildPassiveDrop(tier)));
}
writeFileSync(path.join(IMAGES_DIR, NEW_PIP_IMAGE), encodePng(buildNewPip()));
console.log(`wrote ${CHARTER_TIERS.length} passive drops and ${NEW_PIP_IMAGE}`);

const sealed = buildSealedScrollAtlas();
writeFileSync(path.join(ATLAS_DIR, SEALED_ATLAS_IMAGE), encodePng(sealed));
console.log(`wrote ${SEALED_ATLAS_IMAGE} (${sealed.width}x${sealed.height})`);

for (const school of SEAL_SCHOOLS) {
    writeFileSync(
        path.join(IMAGES_DIR, sealedDropImage(school)),
        encodePng(buildSealedDrop(school))
    );
}
console.log(`wrote ${SEAL_SCHOOLS.length} sealed drops`);

const previewIdx = process.argv.indexOf("--preview");
if (previewIdx > 0 && process.argv[previewIdx + 1]) {
    const out = path.resolve(process.argv[previewIdx + 1]!);
    await sharp(png)
        .resize(image.width * 2, image.height * 2, { kernel: "nearest" })
        .flatten({ background: "#e6f4f8" })
        .png()
        .toFile(out);
    console.log(`wrote preview ${out}`);
}
