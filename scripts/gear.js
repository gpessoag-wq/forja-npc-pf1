// Gear packs: priced shopping lists that spend the character's wealth by level (Core Rulebook table 12-4).
// Each build gets several packs (its own list topped up, balanced, offense, defense, toolkit); the user picks one.
// Lines use compendium names; "+N Item" / "Masterwork Item" become the base item with the bonus, "x3" sets the quantity,
// and "Potion|Scroll|Wand of <spell>" lines are made from the spell when forging.
import { norm } from "./util.js";

// ------------------------------------------------------------------ wealth
export const WBL = { 2: 1000, 3: 3000, 4: 6000, 5: 10500, 6: 16000, 7: 23500, 8: 33000, 9: 46000, 10: 62000, 11: 82000, 12: 108000,
  13: 140000, 14: 185000, 15: 240000, 16: 315000, 17: 410000, 18: 530000, 19: 685000, 20: 880000 };
/** Starting gold dice (Nd6 × 10) by class; level 1 uses the maximum roll. */
const START_D6 = { barbarian: 3, bard: 3, cleric: 4, druid: 2, fighter: 5, monk: 1, paladin: 5, ranger: 5, rogue: 4, sorcerer: 2, wizard: 2,
  alchemist: 3, cavalier: 5, gunslinger: 5, inquisitor: 4, oracle: 3, summoner: 2, witch: 3, magus: 4, ninja: 4, samurai: 5, antipaladin: 5,
  arcanist: 2, bloodrager: 3, brawler: 3, hunter: 4, investigator: 3, shaman: 2, skald: 3, slayer: 4, swashbuckler: 3, warpriest: 4,
  kineticist: 2, medium: 2, mesmerist: 3, occultist: 4, psychic: 2, spiritualist: 3, vigilante: 4 };
export const budgetFor = (level, classId) => (level <= 1 ? (START_D6[classId] ?? 3) * 60 : WBL[Math.min(20, Math.max(2, level))]);

// ------------------------------------------------------------------ base prices
const WEAPONS = { dagger: 2, "light mace": 5, sickle: 6, club: 0, "heavy mace": 12, morningstar: 8, shortspear: 1, longspear: 5, quarterstaff: 0, spear: 2,
  "light crossbow": 35, "heavy crossbow": 50, "hand crossbow": 100, javelin: 1, sling: 0, handaxe: 6, kukri: 8, "light hammer": 1, "short sword": 10, shortsword: 10,
  "starknife": 24, battleaxe: 10, flail: 8, longsword: 15, rapier: 20, scimitar: 15, trident: 15, warhammer: 12, falchion: 75, glaive: 8, greataxe: 20,
  greatclub: 5, "heavy flail": 15, greatsword: 50, guisarme: 9, halberd: 10, lance: 10, ranseur: 10, scythe: 18, shortbow: 30, longbow: 75,
  "composite shortbow": 75, "composite longbow": 100, "bastard sword": 35, "dwarven waraxe": 30, whip: 1, katana: 50, wakizashi: 35,
  "elven curve blade": 80, "earth breaker": 40, estoc: 40, "throwing axe": 8, shuriken: 1, pistol: 1000, musket: 1500, "spiked chain": 25, kama: 2, nunchaku: 2,
  sap: 1, siangham: 3, "lucerne hammer": 15, "heavy pick": 8, "light pick": 4, "battered musket": 0 };
const ARMORS = { padded: [5, "l"], leather: [10, "l"], "leather armor": [10, "l"], "studded leather": [25, "l"], "studded leather armor": [25, "l"], "chain shirt": [100, "l"],
  hide: [15, "m"], "hide armor": [15, "m"], "scale mail": [50, "m"], chainmail: [150, "m"], breastplate: [200, "m"], "agile breastplate": [400, "m"],
  "splint mail": [200, "h"], "banded mail": [250, "h"], "half-plate": [600, "h"], "full plate": [1500, "h"] };
const SHIELDS = { buckler: 5, "light wooden shield": 3, "light steel shield": 9, "heavy wooden shield": 7, "heavy steel shield": 20, "tower shield": 30 };
const MITHRAL = { l: 1000, m: 4000, h: 9000 };
const CHEAPER = { h: ["Full Plate", "Half-Plate", "Banded Mail", "Splint Mail", "Chainmail", "Scale Mail"], m: ["Agile Breastplate", "Breastplate", "Chainmail", "Scale Mail", "Hide Armor"],
  l: ["Chain Shirt", "Studded Leather Armor", "Leather Armor", "Padded"] };
const AMMO = { longbow: "Arrows", shortbow: "Arrows", "composite longbow": "Arrows", "composite shortbow": "Arrows", "light crossbow": "Bolts", "heavy crossbow": "Bolts", "hand crossbow": "Bolts", sling: "Sling Bullets" };

const STAT_ITEM = { str: "Belt of Giant Strength", dex: "Belt of Incredible Dexterity", con: "Belt of Mighty Constitution",
  int: "Headband of Vast Intelligence", wis: "Headband of Inspired Wisdom", cha: "Headband of Alluring Charisma" };
const STAT_PRICE = { 2: 4000, 4: 16000, 6: 36000 };
const TOMES = { str: "Manual of Gainful Exercise", dex: "Manual of Quickness of Action", con: "Manual of Bodily Health",
  int: "Tome of Clear Thought", wis: "Tome of Understanding", cha: "Tome of Leadership and Influence" };
const cap = (a) => a[0].toUpperCase() + a.slice(1);

/** Fixed-price items: [price, slot, tags]. Slot "ring" allows two. */
const ITEMS = {
  "Handy Haversack": [2000, "", "all"], "Sleeves of Many Garments": [200, "body", "face skirmisher"], "Hat of Disguise": [1800, "head", "face skirmisher"],
  "Boots of Elvenkind": [2500, "feet", "skirmisher"], "Boots of Striding and Springing": [5500, "feet", "melee tank"], "Boots of Speed": [12000, "feet", "melee ranged tank skirmisher"],
  "Ring of Feather Falling": [2200, "ring", "all"], "Ring of Sustenance": [2500, "ring", "caster utility"], "Ring of Evasion": [25000, "ring", "skirmisher ranged"],
  "Ring of Freedom of Movement": [40000, "ring", "melee tank"], "Efficient Quiver": [1800, "", "ranged"], "Monk's Robe": [13000, "body", "unarmed"],
  "Pearl of Power (1st)": [1000, "", "caster"], "Pearl of Power (2nd)": [4000, "", "caster"], "Pearl of Power (3rd)": [9000, "", "caster"],
  "Lesser Extend Metamagic Rod": [3000, "", "caster"], "Lesser Quicken Metamagic Rod": [35000, "", "caster"],
  "Masterwork Thieves' Tools": [100, "", "skirmisher utility"], "Healer's Kit": [50, "", "support"], "Antitoxin": [50, "", "all"],
  "Alchemist's Fire": [20, "", "melee ranged skirmisher"], "Tanglefoot Bag": [50, "", "controller skirmisher"], "Smokestick": [20, "", "skirmisher"],
  "Thieves' Tools": [30, "", "skirmisher"], "Disguise Kit": [50, "", "face"], "Spellbook": [15, "", "caster"], "Spell Component Pouch": [5, "", "caster"],
  "Ioun Stone (Dusty Rose Prism)": [5000, "", "all"], "Ioun Stone (Pale Green Prism)": [30000, "", "all"], "Ioun Stone (Orange Prism)": [30000, "", "caster"],
  "Extend Metamagic Rod": [11000, "", "caster"], "Empower Metamagic Rod": [32500, "", "caster"], "Maximize Metamagic Rod": [54000, "", "caster"], "Quicken Metamagic Rod": [75500, "", "caster"],
  "Greater Extend Metamagic Rod": [24500, "", "caster"], "Pearl of Power (4th)": [16000, "", "caster"], "Pearl of Power (5th)": [25000, "", "caster"], "Pearl of Power (6th)": [36000, "", "caster"],
  "Ring of Wizardry (I)": [20000, "ring", "arcane"], "Ring of Wizardry (II)": [40000, "ring", "arcane"], "Ring of Wizardry (III)": [70000, "ring", "arcane"],
  "Gloves of Arrow Snaring": [4000, "hands", "ranged skirmisher"], "Arrows": [1, "", ""], "Bolts": [1, "", ""], "Sling Bullets": [0.1, "", ""], "Backpack": [2, "", ""]
};
const SPELL_POTIONS = { "Cure Light Wounds": 50, "Cure Moderate Wounds": 300, "Cure Serious Wounds": 750, "Bull's Strength": 300, "Enlarge Person": 50,
  "Fly": 750, "Invisibility": 300, "Shield of Faith": 50, "Barkskin": 300, "Lesser Restoration": 300, "Heroism": 750, "Cat's Grace": 300, "Bear's Endurance": 300 };
const SPELL_WANDS = { "Cure Light Wounds": 750, "Lesser Restoration": 4500, "Shield": 750, "Mage Armor": 750, "Magic Missile": 750, "Cure Moderate Wounds": 4500 };
const ITEM_KEYS = new Map(Object.keys(ITEMS).map((k) => [norm(k).replace(/['’]/g, ""), k]));
const itemInfo = (name) => ITEMS[ITEM_KEYS.get(norm(name).replace(/['’]/g, ""))] ?? null;
/** Enhancement-equivalent cost of special abilities. */
export const SPECIAL = { flaming: 1, frost: 1, shock: 1, keen: 1, "ghost touch": 1, merciful: 1, bane: 1, holy: 2, unholy: 2, axiomatic: 2, anarchic: 2, "flaming burst": 2,
  speed: 3, brilliant: 4, "light fortification": 1, "moderate fortification": 3, "heavy fortification": 5, "arrow deflection": 2, spell_resistance: 2 };
const scrollPrice = (sl) => (sl <= 0 ? 12.5 : 25 * sl * Math.max(1, 2 * sl - 1));

// ------------------------------------------------------------------ line parsing & pricing
const strip = (s) => norm(s).replace(/['’]/g, "");
export function parseLine(line) {
  let text = String(line).trim(), qty = 1;
  const q = text.match(/^(.*?)\s+x(\d+)$/i);
  if (q) { text = q[1]; qty = Number(q[2]); }
  const c = text.match(/^(potion|scroll|wand) of (.+)$/i);
  if (c) return { text, qty, consumable: { type: c[1].toLowerCase(), spell: c[2].trim() } };
  if (itemInfo(text)) return { text, qty, enh: 0, base: text, props: [], note: "", fixed: true };
  let props = [], note = "";
  const pm = text.match(/^(.*?)\s*\(([^)]*)\)$/);
  if (pm) { text = pm[1]; note = pm[2]; if (/^\+\d/.test(text)) props = note.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean); }
  const m = text.match(/^(?:\+(\d)\s+|(masterwork|mwk)\s+)?(mithral\s+)?(.+?)(?:\s+\+(\d))?$/i);
  return { text, qty, enh: Number(m[1] ?? m[5] ?? 0), masterwork: !!m[2], mithral: !!m[3], base: m[4].trim(), props, note, prefix: !!m[1] };
}

/** Price in gp of one gear line, or null when unknown. `spellLevel(name)` prices scrolls of the character's own spells. */
export function priceOf(line, spellLevel = () => null) {
  const p = parseLine(line);
  if (p.consumable) {
    const { type, spell } = p.consumable;
    let each = type === "potion" ? SPELL_POTIONS[spell] : type === "wand" ? SPELL_WANDS[spell] : null;
    if (each == null && type === "scroll") { const sl = spellLevel(spell); if (sl != null && sl >= 0) each = scrollPrice(sl); }
    return each == null ? null : each * p.qty;
  }
  const b = strip(p.base), key = b.replace(/,\s*composite$/, "").replace(/^longbow composite$/, "composite longbow");
  if (p.fixed) return Math.round(itemInfo(p.text)[0] * p.qty * 100) / 100;
  if (p.props.some((x) => SPECIAL[x] == null)) return null;
  const eff = p.enh + p.props.reduce((t, x) => t + SPECIAL[x], 0);
  let each = null;
  if (WEAPONS[key] != null) each = WEAPONS[key] + (eff ? 300 + eff * eff * 2000 : p.masterwork ? 300 : 0);
  else if (ARMORS[key]) each = ARMORS[key][0] + (p.mithral ? MITHRAL[ARMORS[key][1]] : 0) + (eff ? 150 + eff * eff * 1000 : p.masterwork ? 150 : 0);
  else if (SHIELDS[key] != null) each = SHIELDS[key] + (eff ? 150 + eff * eff * 1000 : p.masterwork ? 150 : 0);
  else if (/^belt of physical might$|^headband of mental prowess$/.test(b) && p.enh) each = { 2: 10000, 4: 40000, 6: 90000 }[p.enh] ?? null;
  else if (/^belt of physical perfection$|^headband of mental superiority$/.test(b) && p.enh) each = { 2: 16000, 4: 64000, 6: 144000 }[p.enh] ?? null;
  else if (Object.values(TOMES).some((t) => strip(t) === b) && p.enh) each = p.enh * 27500;
  else if (p.enh) {
    if (/^cloak of resistance$/.test(b) || /^bracers of armor$/.test(b)) each = p.enh * p.enh * 1000;
    else if (/^ring of protection$/.test(b) || /^amulet of natural armor$/.test(b)) each = p.enh * p.enh * 2000;
    else if (/^amulet of mighty fists$/.test(b)) each = p.enh * p.enh * 4000;
    else if (Object.values(STAT_ITEM).some((s) => strip(s) === b)) each = STAT_PRICE[p.enh] ?? null;
  }
  return each == null ? null : Math.round(each * p.qty * 100) / 100;
}

export function priceList(lines, spellLevel) {
  const rows = lines.filter(Boolean).map((l) => ({ line: l, price: priceOf(l, spellLevel) }));
  return { rows, total: rows.reduce((t, r) => t + (r.price ?? 0), 0), unpriced: rows.filter((r) => r.price == null).map((r) => r.line) };
}

// ------------------------------------------------------------------ what a build carries
function kitOf(build, cls, level) {
  const tiers = Object.entries(build?.gear ?? {}).sort((a, b) => Number(a[0]) - Number(b[0]));
  const upTo = tiers.filter(([t], i) => i === 0 || Number(t) <= level);
  const all = upTo.flatMap(([, l]) => l);
  const parsed = all.map(parseLine).filter((p) => !p.consumable);
  const k = (p) => strip(p.base).replace(/,\s*composite$/, "");
  const weapons = [...new Map(parsed.filter((p) => WEAPONS[k(p)] != null).map((p) => [k(p), p.base])).values()];
  const armor = parsed.filter((p) => ARMORS[k(p)]).map((p) => p.base).pop() ?? null;
  const shield = parsed.filter((p) => SHIELDS[k(p)] != null).map((p) => p.base).pop() ?? null;
  const unarmed = all.some((l) => /mighty fists/i.test(l)) || ["monk", "brawler"].includes(cls?.id);
  const bracers = !armor && (unarmed || all.some((l) => /bracers of armor/i.test(l)) || cls?.caster?.kind === "arcane" || cls?.caster?.kind === "psychic");
  const role = build?.role ?? cls?.roles?.[0] ?? "melee";
  const ranged = weapons.find((w) => AMMO[strip(w).replace(/,\s*composite$/, "")]);
  const main = role === "ranged" && ranged ? ranged : weapons.find((w) => w !== ranged) ?? weapons[0] ?? null;
  const twf = (build?.feats ?? []).some((f) => /two-weapon fighting/i.test(f));
  const caster = role === "caster" || role === "controller" || (["full", "fullSpont"].includes(cls?.caster?.progression) && !["melee", "tank", "ranged"].includes(role));
  const tools = all.filter((l) => ["thieves tools", "disguise kit", "spellbook", "hat of disguise"].includes(strip(l)));
  return { arcane: cls?.caster?.kind === "arcane", weapons, main: caster && !unarmed ? null : main, ranged, armor, shield, unarmed, bracers, role, twf, caster, tools, level };
}

// ------------------------------------------------------------------ pack styles
export const PACK_STYLES = {
  build:    { label: "The build's own", icon: "fa-hammer", desc: "The build's signature items, topped up evenly to your wealth.", util: 0.1,
    w: { weapon: 3, armor: 2, shield: 1, cloak: 2, ring: 1.5, amulet: 1, belt: 2, headband: 1.5 } },
  balanced: { label: "Balanced", icon: "fa-scale-balanced", desc: "The \"big six\" raised evenly: weapon, armor, resistance, protection, natural armor, ability items.", util: 0.12,
    w: { weapon: 3, armor: 2, shield: 1, cloak: 2, ring: 1.5, amulet: 1, belt: 2, headband: 1.5 } },
  offense:  { label: "Offense", icon: "fa-burst", desc: "Hits harder: weapon (or casting ability) and key ability first, the rest kept modest.", util: 0.06,
    w: { weapon: 5, armor: 1, shield: 0.5, cloak: 1.5, ring: 0.5, amulet: 0.5, belt: 4, headband: 4 } },
  defense:  { label: "Defense", icon: "fa-shield-halved", desc: "Hard to kill: AC, saves and Constitution first.", util: 0.06, conFirst: true,
    w: { weapon: 1.5, armor: 4, shield: 3, cloak: 3.5, ring: 3, amulet: 3, belt: 2.5, headband: 1 } },
  toolkit:  { label: "Toolkit", icon: "fa-toolbox", desc: "Modest big six and plenty of utility: mobility, wands, potions, scrolls.", util: 0.35,
    w: { weapon: 1, armor: 1, shield: 0.5, cloak: 1, ring: 1, amulet: 0.5, belt: 1, headband: 1 } }
};

function utilityFor(kit, style, spells) {
  const tag = kit.unarmed ? "unarmed" : kit.caster ? "caster" : kit.role;
  const tags = new Set([tag, kit.role, "all", ...(kit.caster ? ["caster"] : []), ...(kit.arcane ? ["arcane"] : [])]);
  const list = Object.entries(ITEMS).filter(([, v]) => v[2] && v[2].split(" ").some((t) => tags.has(t))).map(([n]) => n);
  const order = ["Handy Haversack", "Efficient Quiver", "Masterwork Thieves' Tools", "Pearl of Power (1st)", "Lesser Extend Metamagic Rod", "Boots of Striding and Springing",
    "Boots of Elvenkind", "Hat of Disguise", "Sleeves of Many Garments", "Ring of Feather Falling", "Pearl of Power (2nd)", "Boots of Speed", "Ring of Sustenance",
    "Pearl of Power (3rd)", "Ioun Stone (Dusty Rose Prism)", "Monk's Robe", "Gloves of Arrow Snaring", "Extend Metamagic Rod", "Pearl of Power (4th)", "Ring of Wizardry (I)",
    "Ring of Evasion", "Greater Extend Metamagic Rod", "Pearl of Power (5th)", "Ioun Stone (Pale Green Prism)", "Ioun Stone (Orange Prism)", "Empower Metamagic Rod",
    "Lesser Quicken Metamagic Rod", "Pearl of Power (6th)", "Ring of Freedom of Movement", "Ring of Wizardry (II)", "Maximize Metamagic Rod", "Quicken Metamagic Rod", "Ring of Wizardry (III)"];
  const items = order.filter((n) => list.includes(n));
  const cons = [];
  if (kit.caster) {
    const keys = Object.entries(spells ?? {}).filter(([l]) => Number(l) > 0).sort((a, b) => b[0] - a[0]).flatMap(([, ns]) => ns.slice(0, 1));
    for (const n of keys.slice(0, 3)) cons.push(`Scroll of ${n}`);
    cons.push(kit.caster && !["support"].includes(kit.role) ? "Wand of Shield" : "Wand of Cure Light Wounds");
  } else {
    cons.push("Wand of Cure Light Wounds");
    if (["melee", "tank"].includes(kit.role)) cons.push("Potion of Enlarge Person", "Potion of Bull's Strength");
    cons.push("Potion of Fly", "Potion of Invisibility");
  }
  if (style === "toolkit") cons.push("Wand of Lesser Restoration");
  return { items, cons: ["Antitoxin", "Alchemist's Fire", ...cons] };
}

// ------------------------------------------------------------------ generator
/**
 * Builds one pack. ctx: { build, cls, level, priority (ability order), spells (chosen by level), spellLevel(name) }.
 * Returns { id, label, desc, icon, budget, total, gold, lines, rows }.
 */
export function makePack(styleId, ctx) {
  const style = PACK_STYLES[styleId];
  const { build, cls, level } = ctx;
  const budget = budgetFor(level, cls?.id), half = budget / 2;
  const kit = kitOf(build, cls, level);
  // armor the character can actually afford (a 2nd-level fighter wears banded mail, not full plate)
  if (kit.armor) {
    const key = strip(kit.armor), cat = ARMORS[key][1];
    const allowance = budget - kit.weapons.reduce((t, w) => t + (priceOf(w) ?? 0), 0) - (kit.shield ? priceOf(kit.shield) ?? 0 : 0) - 20;
    if (ARMORS[key][0] > Math.min(allowance, level >= 2 ? half : allowance)) {
      const ladderNames = CHEAPER[cat], from = Math.max(0, ladderNames.findIndex((n) => strip(n) === key));
      kit.armor = ladderNames.slice(from).find((n) => ARMORS[strip(n)][0] <= Math.min(allowance, level >= 2 ? half : allowance)) ?? CHEAPER.l[CHEAPER.l.length - 1];
    }
  }
  const prio = [...new Set([...(ctx.priority ?? []), "str", "dex", "con", "int", "wis", "cha"])];
  let physical = prio.find((a) => ["str", "dex", "con"].includes(a));
  if (kit.caster || (style.conFirst && level >= 8)) physical = "con";
  const mental = cls?.caster?.ability && ["int", "wis", "cha"].includes(cls.caster.ability) ? cls.caster.ability : prio.find((a) => ["int", "wis", "cha"].includes(a));

  // tracks: ladders of upgrades; `steps[i]` is the item at tier i+1 with its price (base item excluded)
  const ladder = (n, f) => Array.from({ length: n }, (_, i) => f(i + 1));
  const WEAPON_EXTRA = { 1: "flaming", 2: "holy", 3: "speed", 4: "speed, flaming", 5: "speed, holy" };
  const ARMOR_EXTRA = { 6: "light fortification", 8: "moderate fortification", 10: "heavy fortification" };
  const weaponStep = (base) => (t) => ({ name: t <= 5 ? `+${t} ${base}` : `+5 ${base} (${WEAPON_EXTRA[t - 5]})`, cost: 300 + t * t * 2000 });
  const armorSteps = (base, prefix = "") => [1, 2, 3, 4, 5, 6, 8, 10].map((t) => ({ name: t <= 5 ? `+${t} ${prefix}${base}` : `+5 ${prefix}${base} (${ARMOR_EXTRA[t]})`, cost: 150 + t * t * 1000 }));
  const second = (group) => prio.filter((a) => group.includes(a))[1] ?? group.find((a) => a !== prio.find((x) => group.includes(x)));
  const statSteps = (main, group, mightName, perfName) => [
    { name: `${STAT_ITEM[main]} +2`, cost: 4000 }, { name: `${STAT_ITEM[main]} +4`, cost: 16000 }, { name: `${STAT_ITEM[main]} +6`, cost: 36000 },
    { name: `${mightName} +6 (${cap(main)}, ${cap(second(group))})`, cost: 90000 }, { name: `${perfName} +6`, cost: 144000 }];
  const tracks = {};
  if (kit.unarmed) tracks.weapon = { steps: ladder(5, (n) => ({ name: `Amulet of Mighty Fists +${n}`, cost: n * n * 4000 })) };
  else if (kit.main) tracks.weapon = { steps: ladder(10, weaponStep(kit.main)), twf: kit.twf };
  if (kit.armor) tracks.armor = { steps: armorSteps(kit.armor) };
  else if (kit.bracers) tracks.armor = { steps: ladder(8, (n) => ({ name: `Bracers of Armor +${n}`, cost: n * n * 1000 })) };
  if (kit.shield) tracks.shield = { steps: armorSteps(kit.shield).slice(0, 6) };
  tracks.cloak = { steps: ladder(5, (n) => ({ name: `Cloak of Resistance +${n}`, cost: n * n * 1000 })) };
  tracks.ring = { steps: ladder(5, (n) => ({ name: `Ring of Protection +${n}`, cost: n * n * 2000 })) };
  if (!kit.unarmed) tracks.amulet = { steps: ladder(5, (n) => ({ name: `Amulet of Natural Armor +${n}`, cost: n * n * 2000 })) };
  tracks.belt = { steps: statSteps(physical, ["str", "dex", "con"], "Belt of Physical Might", "Belt of Physical Perfection") };
  tracks.headband = { steps: statSteps(mental, ["int", "wis", "cha"], "Headband of Mental Prowess", "Headband of Mental Superiority") };
  if (level >= 12) {
    tracks.tomeP = { steps: ladder(5, (n) => ({ name: `${TOMES[physical]} +${n}`, cost: n * 27500 })) };
    tracks.tomeM = { steps: ladder(5, (n) => ({ name: `${TOMES[mental]} +${n}`, cost: n * 27500 })) };
  }
  for (const t of Object.values(tracks)) { t.tier = 0; t.max = t.steps.length; t.cost = (n) => (n ? t.steps[n - 1].cost : 0) * (t.twf ? 2 : 1); t.name = (n) => t.steps[n - 1].name; }

  // the build's own list: enhanced items set the starting tier of their track, everything else is kept as is
  const lines = [];
  const add = (l) => { if (l && !lines.some((x) => strip(x) === strip(l))) lines.push(l); };
  const statTrack = (b) => (strip(STAT_ITEM[physical]) === b ? "belt" : strip(STAT_ITEM[mental]) === b ? "headband" : null);
  if (styleId === "build") {
    const map = new Map();
    for (const tier of Object.keys(build?.gear ?? {}).map(Number).sort((a, b) => a - b)) if (tier <= level) for (const n of build.gear[tier]) map.set(strip(parseLine(n).base ?? n), n);
    for (const l of map.values()) {
      const p = parseLine(l), b = strip(p.base ?? "");
      const raise = (key, tier) => { if (tracks[key]) tracks[key].tier = Math.max(tracks[key].tier, tier); };
      if (p.consumable) add(l);
      else if (kit.main && b === strip(kit.main)) { if (p.enh) raise("weapon", p.enh); }
      else if (kit.armor && b === strip(kit.armor)) {
        if (p.mithral) { tracks.armor.steps = armorSteps(kit.armor, "Mithral "); tracks.armor.baseLine = `Mithral ${kit.armor}`; tracks.armor.mithral = true; }
        if (p.enh) raise("armor", p.enh);
      } else if (kit.shield && b === strip(kit.shield)) { if (p.enh) raise("shield", p.enh); }
      else if (b === "cloak of resistance") raise("cloak", p.enh);
      else if (b === "ring of protection") raise("ring", p.enh);
      else if (b === "amulet of natural armor" && tracks.amulet) raise("amulet", p.enh);
      else if ((b === "amulet of mighty fists" && kit.unarmed) || (b === "bracers of armor" && kit.bracers)) raise(b.startsWith("amulet") ? "weapon" : "armor", p.enh);
      else if (statTrack(b)) raise(statTrack(b), p.enh / 2);
      else if (ARMORS[b] || SHIELDS[b] != null) continue; // older / cheaper armor of the build: the armor track replaces it
      else {
        if (/^belt of /.test(b)) delete tracks.belt;
        if (/^headband of /.test(b)) delete tracks.headband;
        add(l);
      }
    }
  } else {
    for (const w of kit.weapons.slice(0, 3)) if (w !== kit.main) add(w);
    for (const t of kit.tools) add(t);
  }
  const ammo = kit.ranged ? AMMO[strip(kit.ranged).replace(/,\s*composite$/, "")] : null;
  if (ammo) add(`${ammo} x${Math.min(10, 2 + Math.floor(level / 2))}`);
  if (kit.caster) add("Spell Component Pouch");
  add("Backpack");

  // mundane base of the weapon / armor / shield tracks
  if (tracks.weapon && kit.main && !kit.unarmed) { tracks.weapon.baseLine = kit.main; tracks.weapon.mwCost = 300; }
  if (tracks.armor && kit.armor) { tracks.armor.baseLine ??= kit.armor; tracks.armor.mwCost = 150; }
  if (tracks.shield) { tracks.shield.baseLine = kit.shield; tracks.shield.mwCost = 150; }
  const copies = (t) => (t.twf ? 2 : 1);
  const priced = () => lines.reduce((t, l) => t + (priceOf(l, ctx.spellLevel) ?? 0), 0);
  const trackCost = () => Object.values(tracks).reduce((t, x) => t + x.cost(x.tier), 0);
  const baseCost = Object.values(tracks).reduce((t, x) => t + (x.baseLine ? (priceOf(x.baseLine) ?? 0) * copies(x) : 0), 0);

  // 1) utility items and consumables, within the style's share of the wealth
  const util = utilityFor(kit, styleId, ctx.spells);
  const slots = new Set(lines.map((l) => itemInfo(l)?.[1]).filter(Boolean));
  let utilLeft = Math.min(budget - priced() - baseCost, Math.max(level <= 2 ? 0 : 150, budget * style.util));
  let utilRing = false;
  for (const n of util.items) {
    const [price, slot] = ITEMS[n];
    if (price > utilLeft || price > half) continue;
    if (slot === "ring") { if (utilRing) continue; utilRing = true; } else if (slot && slots.has(slot)) continue;
    if (n.startsWith("Pearl of Power") && (ctx.maxSpell ?? 0) < Number(n.match(/\((\d)/)?.[1] ?? 9)) continue;
    if (slot && slot !== "ring") slots.add(slot);
    add(n); utilLeft -= price;
  }
  const qty = {};
  for (let pass = 0; pass < 6; pass++) {
    for (const c of util.cons) {
      const each = priceOf(c, ctx.spellLevel);
      if (each == null || each > utilLeft) continue;
      if (c.startsWith("Wand") && qty[c]) continue;
      if (!c.startsWith("Wand") && (qty[c] ?? 0) >= (c.startsWith("Scroll") ? 2 : 4)) continue;
      qty[c] = (qty[c] ?? 0) + 1; utilLeft -= each;
    }
  }
  for (const [c, n] of Object.entries(qty)) add(n > 1 ? `${c} x${n}` : c);

  // 2) raise tracks by weight: always the most "behind schedule" upgrade that fits (and keeps any item under half the wealth)
  let room = budget - priced() - baseCost - trackCost();
  for (let guard = 0; guard < 120 && room > 0; guard++) {
    const opts = Object.entries(tracks).filter(([k, t]) => t.tier < t.max && (style.w[k] ?? 1) > 0).map(([k, t]) => ({
      t, inc: t.cost(t.tier + 1) - t.cost(t.tier), single: t.cost(t.tier + 1) / copies(t), score: (t.tier + 1) / (style.w[k] ?? (k.startsWith("tome") ? 0.8 : 1))
    })).filter((o) => o.inc <= room && o.single <= half).sort((a, b) => a.score - b.score || a.inc - b.inc);
    if (!opts.length) break;
    opts[0].t.tier++; room -= opts[0].inc;
  }

  // 3) write the tracks (masterwork base items when the money allows, typically at levels 1–2)
  for (const t of Object.values(tracks)) {
    let line = null;
    if (t.tier > 0) line = t.name(t.tier);
    else if (t.baseLine) {
      const mw = t.mithral ? null : `Masterwork ${t.baseLine}`;
      if (mw && room - t.mwCost * copies(t) >= 50 && t.mwCost <= half) { line = mw; room -= t.mwCost * copies(t); } else line = t.baseLine;
    }
    if (!line) continue;
    add(line);
    if (t.twf) lines.push(line);
  }

  // 4) the rest: more healing potions, then gold
  const left = budget - priced();
  if (left >= 50) {
    const i = lines.findIndex((l) => /^Potion of Cure Light Wounds/.test(l));
    const had = i >= 0 ? parseLine(lines[i]).qty : 0, n = Math.min(Math.max(0, 20 - had), Math.floor(left / 50));
    if (n > 0) { if (i >= 0) lines.splice(i, 1); add(`Potion of Cure Light Wounds x${had + n}`); }
  }

  const { rows, total } = priceList(lines, ctx.spellLevel);
  return { id: styleId, label: style.label, desc: style.desc, icon: style.icon, budget, total, gold: Math.max(0, Math.floor(budget - total)), lines, rows };
}

/** All packs for a build at a level. The build's own pack only when the build lists gear. */
export function packsFor(ctx) {
  const ids = Object.keys(PACK_STYLES).filter((k) => k !== "build" || Object.keys(ctx.build?.gear ?? {}).length);
  return ids.map((id) => makePack(id, ctx));
}
