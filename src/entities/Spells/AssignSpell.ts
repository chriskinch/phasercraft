import SecondDawn from "./SecondDawn";
import Absolution from "./Absolution";
import AimedShot from "./AimedShot";
import BattleStomp from "./BattleStomp";
import BloodFurnace from "./BloodFurnace";
import Charge from "./Charge";
import Consecration from "./Consecration";
import Doom from "./Doom";
import Rewind from "./Rewind";
import EarthShield from "./EarthShield";
import Enrage from "./Enrage";
import Enfeeble from "./Enfeeble";
import Entangle from "./Entangle";
import Eruption from "./Eruption";
import Undertow from "./Undertow";
import Faith from "./Faith";
import Fireball from "./Fireball";
import Focus from "./Focus";
import ForkedBolt from "./ForkedBolt";
import Frostbolt from "./Frostbolt";
import GlassSpire from "./GlassSpire";
import GraniteSigil from "./GraniteSigil";
import Harmony from "./Harmony";
import Heal from "./Heal";
import Immolate from "./Immolate";
import Invocation from "./Invocation";
import ManaShield from "./ManaShield";
import Miasma from "./Miasma";
import Multishot from "./Multishot";
import Petrify from "./Petrify";
import PowerInfusion from "./PowerInfusion";
import Shatter from "./Shatter";
import SearingRay from "./SearingRay";
import SiphonSoul from "./SiphonSoul";
import Smite from "./Smite";
import SnareTrap from "./SnareTrap";
import SummonBeast from "./SummonBeast";
import RaiseThrall from "./RaiseThrall";
import RaiseUndead from "./RaiseUndead";
import Retaliation from "./Retaliation";
import SanguinePact from "./SanguinePact";
import RimeAegis from "./RimeAegis";
import Veilstep from "./Veilstep";
import Verdict from "./Verdict";
import Whirlwind from "./Whirlwind";
import type Spell from "./Spell";
import type { SpellOptions, SpellType } from "@/types/game";

// `SpellType` lives in the Phaser-free `@/types/game` (alongside SPELL_DEFS);
// `satisfies` keeps this class map and that union exactly in step.
export type { SpellType };

const classes = {
    Absolution,
    AimedShot,
    BattleStomp,
    BloodFurnace,
    Charge,
    Consecration,
    Doom,
    Rewind,
    EarthShield,
    Enrage,
    Enfeeble,
    Entangle,
    Eruption,
    Undertow,
    Faith,
    Fireball,
    Focus,
    ForkedBolt,
    Frostbolt,
    GlassSpire,
    GraniteSigil,
    Harmony,
    SecondDawn,
    Heal,
    Immolate,
    Invocation,
    ManaShield,
    Miasma,
    Multishot,
    Petrify,
    PowerInfusion,
    Shatter,
    SearingRay,
    SiphonSoul,
    Smite,
    SnareTrap,
    SummonBeast,
    RaiseThrall,
    RaiseUndead,
    Retaliation,
    SanguinePact,
    RimeAegis,
    Veilstep,
    Verdict,
    Whirlwind,
} satisfies Record<SpellType, new (opts: SpellOptions) => Spell>;

// Build the concrete Spell for a spell id, typed as the Spell it returns.
export const createSpell = (className: SpellType, opts: SpellOptions): Spell =>
    new classes[className](opts);

class AssignSpell {
    constructor(className: SpellType, opts: SpellOptions) {
        return new classes[className](opts);
    }
}

export default AssignSpell;
