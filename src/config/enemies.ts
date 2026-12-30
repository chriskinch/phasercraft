// One file per species in ./enemies/, so parallel PRs adding or tuning
// different creatures touch different files. Keys stay in alphabetical order.
import { ENEMY_BASE_SCALE } from "@helpers/levelBands";
import babyGhoul from "./enemies/baby-ghoul.json";
import bandit from "./enemies/bandit.json";
import boar from "./enemies/boar.json";
import bogHorror from "./enemies/bog-horror.json";
import bonecaller from "./enemies/bonecaller.json";
import devil from "./enemies/devil.json";
import dinosaur from "./enemies/dinosaur.json";
import duneWyrm from "./enemies/dune-wyrm.json";
import egbert from "./enemies/egbert.json";
import fairy from "./enemies/fairy.json";
import fairyQueen from "./enemies/fairy-queen.json";
import frostNinja from "./enemies/frost-ninja.json";
import fungant from "./enemies/fungant.json";
import fungiant from "./enemies/fungiant.json";
import gelSlime from "./enemies/gel-slime.json";
import ghoul from "./enemies/ghoul.json";
import gnome from "./enemies/gnome.json";
import golem from "./enemies/golem.json";
import hexer from "./enemies/hexer.json";
import imp from "./enemies/imp.json";
import ogre from "./enemies/ogre.json";
import orc from "./enemies/orc.json";
import satyr from "./enemies/satyr.json";
import skeleton from "./enemies/skeleton.json";
import slime from "./enemies/slime.json";
import thief from "./enemies/thief.json";
import thornmane from "./enemies/thornmane.json";
import troll from "./enemies/troll.json";
import winterKing from "./enemies/winter-king.json";

// Every species' base health and damage, cut by ENEMY_BASE_SCALE (#1153, spec
// D8): challenge from behaviour, not big numbers. The JSON keeps the uncut
// values, so the cut is one number to playtest.
function cut<T extends { health_max: number; damage: number }>(species: T): T {
    return {
        ...species,
        health_max: Math.round(species.health_max * ENEMY_BASE_SCALE),
        damage: Math.round(species.damage * ENEMY_BASE_SCALE),
    };
}

const species = {
    "baby-ghoul": babyGhoul,
    bandit: bandit,
    boar: boar,
    "bog-horror": bogHorror,
    bonecaller: bonecaller,
    devil: devil,
    dinosaur: dinosaur,
    "dune-wyrm": duneWyrm,
    egbert: egbert,
    fairy: fairy,
    "fairy-queen": fairyQueen,
    "frost-ninja": frostNinja,
    fungant: fungant,
    fungiant: fungiant,
    "gel-slime": gelSlime,
    ghoul: ghoul,
    gnome: gnome,
    golem: golem,
    hexer: hexer,
    imp: imp,
    ogre: ogre,
    orc: orc,
    satyr: satyr,
    skeleton: skeleton,
    slime: slime,
    thief: thief,
    thornmane: thornmane,
    troll: troll,
    "winter-king": winterKing,
};

const enemies = Object.fromEntries(
    Object.entries(species).map(([id, row]) => [id, cut(row)])
) as typeof species;

export default enemies;
