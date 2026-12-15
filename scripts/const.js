export const MOD = "forja-npc-pf1";

export const RATINGS = {
  gold:   { label: "Gold",   desc: "Must-have: defines the build",          score: 4, icon: "fa-crown" },
  blue:   { label: "Blue",   desc: "Excellent: a top pick",                 score: 3, icon: "fa-gem" },
  green:  { label: "Green",  desc: "Good: solid and reliable",              score: 2, icon: "fa-leaf" },
  orange: { label: "Orange", desc: "Situational: only for specific plans",  score: 1, icon: "fa-hourglass-half" },
  red:    { label: "Red",    desc: "Trap: avoid unless you know why",       score: 0, icon: "fa-skull" }
};
export const RATING_ORDER = ["gold", "blue", "green", "orange", "red"];
export const scoreToRating = (s) => (s >= 3.5 ? "gold" : s >= 2.5 ? "blue" : s >= 1.5 ? "green" : s >= 0.5 ? "orange" : "red");

export const ROLES = {
  melee:      { label: "Melee Bruiser",     icon: "fa-hand-fist" },
  ranged:     { label: "Ranged Striker",    icon: "fa-bullseye" },
  tank:       { label: "Defender",          icon: "fa-shield-halved" },
  skirmisher: { label: "Skirmisher",        icon: "fa-user-ninja" },
  caster:     { label: "Blaster",           icon: "fa-fire" },
  controller: { label: "Controller",        icon: "fa-dungeon" },
  support:    { label: "Support / Healer",  icon: "fa-hand-holding-heart" },
  face:       { label: "Face / Social",     icon: "fa-masks-theater" },
  utility:    { label: "Expert / Utility",  icon: "fa-toolbox" }
};

export const ABILS = ["str", "dex", "con", "int", "wis", "cha"];
export const ABIL_LABEL = { str: "STR", dex: "DEX", con: "CON", int: "INT", wis: "WIS", cha: "CHA" };
export const ABIL_NAME = { str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma" };

export const SKILLS = {
  acr: "Acrobatics", apr: "Appraise", blf: "Bluff", clm: "Climb", dip: "Diplomacy", dev: "Disable Device", dis: "Disguise",
  esc: "Escape Artist", fly: "Fly", han: "Handle Animal", hea: "Heal", int: "Intimidate", kar: "Knowledge (arcana)",
  kdu: "Knowledge (dungeoneering)", ken: "Knowledge (engineering)", kge: "Knowledge (geography)", khi: "Knowledge (history)",
  klo: "Knowledge (local)", kna: "Knowledge (nature)", kno: "Knowledge (nobility)", kpl: "Knowledge (planes)",
  kre: "Knowledge (religion)", lin: "Linguistics", per: "Perception", rid: "Ride", sen: "Sense Motive",
  slt: "Sleight of Hand", spl: "Spellcraft", ste: "Stealth", sur: "Survival", swm: "Swim", umd: "Use Magic Device",
  crf: "Craft", prf: "Perform", pro: "Profession"
};
/** Skills with sub-skills in pf1: ranks go to a named sub-skill (prf1, crf1, pro1). */
export const SUBSKILL = { crf: "Craft (calligraphy)", prf: "Perform (oratory)", pro: "Profession (scribe)" };
export const SUBSKILL_ABIL = { crf: "int", prf: "cha", pro: "wis" };
export const SKILL_ABIL = {
  acr: "dex", apr: "int", blf: "cha", clm: "str", dip: "cha", dev: "dex", dis: "cha", esc: "dex", fly: "dex", han: "cha",
  hea: "wis", int: "cha", kar: "int", kdu: "int", ken: "int", kge: "int", khi: "int", klo: "int", kna: "int", kno: "int",
  kpl: "int", kre: "int", lin: "int", per: "wis", crf: "int", prf: "cha", pro: "wis", rid: "dex", sen: "wis", slt: "dex", spl: "int", ste: "dex", sur: "wis",
  swm: "str", umd: "cha"
};

export const ABILITY_METHODS = {
  pb15:   { label: "Point buy 15 (low fantasy)",  array: [16, 14, 12, 10, 10, 8], pb: 15 },
  pb20:   { label: "Point buy 20 (standard)",     array: [16, 14, 14, 12, 10, 8], pb: 20 },
  pb25:   { label: "Point buy 25 (high fantasy)", array: [18, 14, 14, 10, 10, 8], pb: 25 },
  pb30:   { label: "Point buy 30 (epic fantasy)", array: [18, 14, 14, 12, 11, 10], pb: 30 },
  pb35:   { label: "Point buy 35",                array: [18, 16, 14, 12, 11, 10], pb: 35 },
  pb40:   { label: "Point buy 40 (heroes)",       array: [18, 16, 14, 14, 13, 10], pb: 40 },
  pb45:   { label: "Point buy 45",                array: [18, 18, 14, 14, 11, 10], pb: 45 },
  pb50:   { label: "Point buy 50 (legends)",      array: [18, 18, 16, 14, 11, 10], pb: 50 },
  pbCustom: { label: "Point buy — custom budget", custom: true },
  heroic: { label: "Heroic NPC array",            array: [15, 14, 13, 12, 10, 8] },
  basic:  { label: "Basic NPC array",             array: [13, 12, 11, 10, 9, 8] }
};
export const POINT_COST = { 7: -4, 8: -2, 9: -1, 10: 0, 11: 1, 12: 2, 13: 3, 14: 5, 15: 7, 16: 10, 17: 13, 18: 17 };

export const HP_MODES = { avg: "Average (rounded up)", max: "Maximum every level", roll: "Rolled" };

export const SIZE_TOKEN = { fine: 0.5, dim: 0.5, tiny: 0.5, sm: 1, med: 1, lg: 2, huge: 3, grg: 4, col: 6 };

export const STEPS = [
  { id: "concept",   label: "Concept",   icon: "fa-feather" },
  { id: "class",     label: "Class",     icon: "fa-chess-knight" },
  { id: "race",      label: "Race",      icon: "fa-people-group" },
  { id: "build",     label: "Build",     icon: "fa-scroll" },
  { id: "abilities", label: "Ability Scores", icon: "fa-dumbbell" },
  { id: "timeline",  label: "Timeline",  icon: "fa-timeline" },
  { id: "skills",    label: "Skills",    icon: "fa-screwdriver-wrench" },
  { id: "spells",    label: "Spells",    icon: "fa-wand-sparkles" },
  { id: "gear",      label: "Gear",      icon: "fa-sack-dollar" },
  { id: "review",    label: "Forge",     icon: "fa-hammer" }
];

export const TIPS = {
  concept: "Pick a level and a role. A PC-classed NPC is roughly CR = level − 1, so a CR 4 lieutenant is a 5th-level character.",
  class: "Classes marked with a star fit the role you chose. Hover the guide list to see where the advice comes from.",
  race: "Ratings come from the guides for this class. Races with a +2 to any one ability score (human, half-elf, half-orc) put it where the build needs it.",
  build: "A build is a plan: which feats come in which order, which ability matters, and how the NPC fights. Everything stays editable.",
  abilities: "Point-buy costs rise steeply above 14. Builds push one key ability score and keep the others serviceable.",
  timeline: "Each level adds something. Locked choices (padlock) survive changes; unlocked ones are recalculated when an earlier level changes.",
  skills: "Each level gives skill ranks equal to the class's ranks + your Intelligence modifier. Class skills get +3 once they have at least 1 rank.",
  spells: "Spell level unlocks follow the class progression. Prepared casters with a spellbook get extra spells to choose from each day.",
  gear: "Every pack spends the wealth by level (Core Rulebook). '+1 Longsword' style names use the base item and apply the bonus automatically.",
  review: "Anything not found in your compendiums is listed here so you can swap or drop it before forging."
};

export const FORGE_QUIPS = [
  "Heating the forge...", "Hammering out the details...", "Quenching the steel...", "Consulting the ancient guides...",
  "Rolling for hit points...", "Polishing the stat block...", "Teaching the NPC to fight dirty..."
];
