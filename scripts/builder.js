// Turns a plan into a pf1 actor: item resolution, missing-item review, actor creation, stat block, level-up.
import { MOD, ABILS, ABIL_LABEL, SKILLS, SUBSKILL, SUBSKILL_ABIL, SIZE_TOKEN } from "./const.js";
import { norm, esc, signed, clone } from "./util.js";
import { buildIndex, findItemSync, getDoc, entryByUuid } from "./compendium.js";
import { NEW_FEAT_MAP } from "./feattax.js";
import { racialMods, Planner } from "./engine.js";
import { enrichItems, finalizeActor, createCompanions, makeConsumable, makeChanges, applySpecialAbilities } from "./playready.js";
import { parseLine } from "./gear.js";

const GEAR_TYPES = ["weapon", "equipment", "consumable", "loot", "container", "implant"];

// ------------------------------------------------------------------ resolution
/** Every item the plan wants, with its compendium entry (or null). */
export async function resolvePlan(plan, state, planner) {
  await buildIndex();
  const { cls, race } = planner;
  const out = [];
  const push = (key, kind, name, opts = {}) => {
    const rep = state.replacements?.[key];
    const finalName = typeof rep === "string" && rep ? rep : name;
    const entry = findItemSync(null, finalName, opts.find ?? {});
    out.push({ key, kind, name: finalName, original: name, entry, matchedAs: entry?.matchedAs ?? null, optional: !!opts.optional, dropped: rep === "", meta: opts.meta ?? {} });
  };
  if (race) push("race", "Race", race.name, { find: { types: ["race"] }, meta: { names: race.compendiumName } });
  // one class item per class; the first class keeps the key "class" (level-up of older actors relies on it)
  for (const c of plan.classes ?? [{ id: cls.id, cls }]) {
    const key = c.id === cls.id ? "class" : `class:${c.id}`;
    if (c.cls?.adapted) { out.push({ key, kind: "Class", name: c.cls.name, original: c.cls.name, entry: null, matchedAs: null, optional: false, dropped: false, generated: true, meta: { classId: c.id, adapted: true } }); continue; }
    push(key, "Class", c.cls?.name ?? c.id, { find: { types: ["class"] }, meta: { names: c.cls?.compendiumName, classId: c.id } });
  }
  for (const f of plan.features) {
    const entry = f.adapted ? null : (f.uuid && entryByUuid(f.uuid)) || findItemSync(null, f.name, { types: ["feat"] });
    const owner = planner.clsMap?.get(f.classId);
    out.push({ key: `feature:${f.uuid ?? (f.adapted ? `${f.classId}:${norm(f.name)}` : norm(f.name))}`, kind: f.archetype ? "Archetype feature" : "Class feature", name: f.name, entry, uuid: f.uuid, optional: true,
      generated: !entry && !!f.text, meta: { level: f.level, text: f.text, archetype: f.archetype ?? (f.adapted ? owner?.name : null), changes: f.changes, adapted: !!f.adapted, classId: f.classId } });
  }
  for (const f of plan.feats) push(`feat:${f.id}`, "Feat", f.name, { find: { types: ["feat"], subType: "feat", preferModule: state.featTax && NEW_FEAT_MAP.has(norm(f.name)) }, meta: { slot: f.id, level: f.level } });
  for (const n of plan.freeFeats) push(`free:${norm(n)}`, "Free feat", n, { find: { types: ["feat"], subType: "feat" }, meta: { free: true } });
  for (const o of plan.options) push(`opt:${o.id}`, o.label, o.name, { find: { types: ["feat"] }, meta: { slot: o.id, level: o.level } });
  for (const [key, names] of Object.entries(plan.picks)) {
    const label = cls.options.find((o) => o.key === key)?.label ?? key;
    for (const n of names) push(`pick:${key}:${norm(n)}`, label, n, { find: { types: ["feat"] }, optional: true, meta: { pick: key, alternatives: pickAlternatives(n, key) } });
  }
  (state.traits ?? []).filter(Boolean).forEach((t, i) => push(`trait:${i}`, "Trait", t, { find: { types: ["feat"], subType: "trait" } }));
  for (const [i, sb] of (plan.spellbooks ?? (plan.spells ? [{ ...plan.spells, book: "primary", classId: cls.id }] : [])).entries()) {
    const pre = i === 0 ? "" : `${sb.classId}:`, label = i === 0 ? "" : `${sb.className} `;
    for (const [lvl, names] of Object.entries(sb.chosen)) for (const n of names) push(`spell:${pre}${lvl}:${norm(n)}`, `${label}Spell (${lvl})`, n, { find: { types: ["spell"] }, meta: { level: Number(lvl), book: sb.book, classId: sb.classId } });
    for (const [lvl, names] of Object.entries(sb.grimoire ?? {})) for (const n of names) push(`grim:${pre}${lvl}:${norm(n)}`, `${label}Spellbook (${lvl})`, n, { find: { types: ["spell"] }, optional: true, meta: { level: Number(lvl), grimoire: true, book: sb.book, classId: sb.classId } });
  }
  (state.gear ?? []).filter(Boolean).forEach((g, i) => {
    const p = parseLine(g);
    const key = `gear:${i}:${norm(g)}`;
    if (p.consumable) {
      // potions, scrolls and wands are made from the spell
      const entry = findItemSync(null, `${p.consumable.type} of ${p.consumable.spell}`, { types: ["consumable"] }) ?? null;
      const spell = entry ? null : findItemSync(null, p.consumable.spell, { types: ["spell"] });
      out.push({ key, kind: "Gear", name: p.text, original: g, entry: entry ?? spell, matchedAs: spell ? `${p.consumable.type} made from the spell ${spell.name}` : entry?.matchedAs ?? null,
        optional: false, dropped: state.replacements?.[key] === "", meta: { qty: p.qty, consumable: entry ? null : p.consumable } });
      return;
    }
    const special = p.prefix || p.masterwork || p.mithral; // "+1 Longsword", not "Cloak of Resistance +1"
    push(key, "Gear", p.prefix || p.masterwork || p.mithral ? p.text : g.replace(/\s+x\d+$/i, ""), { find: { types: GEAR_TYPES }, meta: { qty: p.qty, ...(special ? { enh: p.enh, base: p.base, mithral: p.mithral, props: p.props, note: p.note } : {}) } });
  });
  // second chances: alternative names
  for (const r of out) {
    if (r.entry) continue;
    const alts = [...(r.meta.names ?? []), ...(r.meta.alternatives ?? []), ...(r.meta.base ? [r.meta.base] : [])];
    for (const a of alts) {
      const e = findItemSync(null, a, { types: r.kind === "Gear" ? ["weapon", "equipment"] : undefined });
      if (e) { r.entry = e; r.viaAlt = a; r.matchedAs = r.meta.base ? `${e.name} (${r.meta.enh ? "+" + r.meta.enh : "masterwork"}, applied to the item)` : e.name; break; }
    }
  }
  return out;
}

function pickAlternatives(n, key) {
  const map = { bloodline: [`${n} Bloodline`, `Bloodline (${n})`], domains: [`${n} Domain`, `Domain (${n})`], blessings: [`${n} Blessing`, `${n} Blessings`],
    mystery: [`${n} Mystery`], spirit: [`${n} Spirit`], patron: [`${n} Patron`], school: [`${n} School`, `Arcane School (${n})`], order: [n],
    discipline: [`${n} Discipline`], element: [`${n} Element`, `Element (${n})`], inquisition: [`${n} Inquisition`, `${n} Domain`], implements: [`${n} Implement`], eidolon: [`${n} Eidolon`] };
  return map[key] ?? [];
}

export const missingOf = (resolved) => resolved.filter((r) => !r.entry && !r.dropped && !r.optional);

// ------------------------------------------------------------------ item data
async function toItemData(r, extraFlags = {}) {
  const doc = await getDoc(r.entry);
  if (!doc) return null;
  const obj = doc.toObject();
  delete obj._id;
  obj.flags = foundry.utils.mergeObject(obj.flags ?? {}, { core: { sourceId: r.entry.uuid }, [MOD]: { key: r.key, ...extraFlags } });
  return obj;
}
/** Class item for a class the module defines itself (3.5 adaptations): numbers on the item, features listed in the description. */
function adaptedClassItem(c, key) {
  const feats = (c.features ?? []).map((f) => `<li><strong>${f.level}. ${esc(f.name)}</strong> — ${esc(f.text ?? "")}</li>`).join("");
  return {
    name: c.name, type: "class", img: c.img ?? "icons/sundries/books/book-red-exclamation.webp",
    system: {
      subType: c.prestige ? "prestige" : "base", tag: c.tag ?? c.id, hd: c.hd ?? 8, bab: c.bab ?? "med", skillsPerLevel: c.skillRanks ?? 2,
      savingThrows: Object.fromEntries(["fort", "ref", "will"].map((k) => [k, { value: (c.goodSaves ?? []).includes(k) ? "high" : "low" }])),
      classSkills: Object.fromEntries((c.classSkills ?? []).map((k) => [k, true])),
      description: { value: `<p><strong>${esc(c.source ?? "D&D 3.5")} → Pathfinder 1e</strong> — adapted for PF1 by NPC Forge (not official).</p>${c.blurb ? `<p>${esc(c.blurb)}</p>` : ""}<ul>${feats}</ul>` }
    },
    flags: { [MOD]: { key, adapted: true, classId: c.id } }
  };
}

function placeholder(r, type, system = {}) {
  return {
    name: r.name, type, img: "icons/svg/book.svg",
    system: foundry.utils.mergeObject({ description: { value: `<p><em>Not found in your compendiums. Created by NPC Forge as a placeholder — replace it or fill in the details.</em></p>` } }, system),
    flags: { [MOD]: { key: r.key, placeholder: true } }
  };
}

/** Builds the full actor creation data. */
export async function buildActorData(state, planner, plan, resolved) {
  const { cls, race, info } = planner;
  const items = [];
  const placeholders = [];
  const byKey = (k) => resolved.find((r) => r.key === k);

  // race
  const rRace = byKey("race");
  let raceFound = false;
  if (rRace && !rRace.dropped) {
    const it = rRace.entry ? await toItemData(rRace) : placeholder(rRace, "race");
    raceFound = !!rRace.entry;
    if (!rRace.entry) placeholders.push(rRace);
    items.push(it);
  }
  // classes: level, hit points of the levels taken in each class, favored class bonus on the favored one
  const fav = plan.favored ?? cls.id;
  for (const rClass of resolved.filter((r) => r.key === "class" || r.key.startsWith("class:"))) {
    const id = rClass.meta.classId ?? cls.id;
    const c = planner.clsMap?.get(id) ?? cls, inf = planner.infos?.get(id) ?? info;
    const pc = (plan.classes ?? []).find((x) => x.id === id) ?? { levels: plan.level };
    let clsItem;
    if (rClass.entry) clsItem = await toItemData(rClass);
    else if (rClass.meta.adapted) clsItem = adaptedClassItem(c, rClass.key);
    else { clsItem = placeholder(rClass, "class", { hd: inf.hd, bab: inf.bab, skillsPerLevel: inf.skillRanks }); placeholders.push(rClass); }
    if (!clsItem) continue;
    const lvls = plan.levels.filter((l) => (l.classId ?? cls.id) === id);
    clsItem.system.level = pc.levels;
    clsItem.system.hp = Math.round(lvls.reduce((t, l) => t + l.hp, 0) || plan.hpDice);
    const n = id === fav ? pc.levels : 0;
    clsItem.system.fc = { hp: { value: state.favored === "hp" ? n : 0 }, skill: { value: state.favored === "skill" ? n : 0 }, alt: { value: 0 } };
    items.push(clsItem);
  }

  for (const r of resolved) {
    if (r.key === "race" || r.key === "class" || r.key.startsWith("class:") || r.dropped) continue;
    if (r.meta.consumable && r.entry) {
      const { type, spell } = r.meta.consumable;
      items.push(await makeConsumable(type, r.entry.name ?? spell, { qty: r.meta.qty, key: r.key, notes: [] }));
      continue;
    }
    if (r.entry) {
      const it = await toItemData(r, { level: r.meta.level ?? null, slot: r.meta.slot ?? null, free: !!r.meta.free });
      if (!it) continue;
      if (r.meta.free) it.system.description = { value: `<p><strong>NPC Forge:</strong> granted for free by the feat-tax house rule.</p>` + (it.system.description?.value ?? "") };
      if (r.kind.startsWith("Spell")) {
        it.system.spellbook = r.meta.book ?? "primary";
        if (r.meta.level !== undefined) it.system.level = r.meta.level;
        if ((planner.clsMap?.get(r.meta.classId) ?? cls).caster?.type === "prepared" && !r.meta.grimoire) it.system.preparation = foundry.utils.mergeObject(it.system.preparation ?? {}, { value: 1, max: 1, preparedAmount: 1, maxAmount: 1 });
      }
      if (r.kind === "Gear" && r.viaAlt && r.meta.base) {
        const base = `${r.meta.mithral ? "Mithral " : ""}${it.name}`;
        it.name = r.meta.enh ? `+${r.meta.enh} ${base}` : r.meta.mithral ? base : `Masterwork ${base}`;
        if (r.meta.props?.length) it.name += ` (${r.meta.props.join(", ")})`;
        it.system.masterwork = true;
        if (it.type === "weapon") it.system.enh = r.meta.enh;
        else it.system.armor = foundry.utils.mergeObject(it.system.armor ?? {}, { enh: r.meta.enh });
        if (r.meta.mithral) {
          it.system.description = { value: `<p><strong>NPC Forge:</strong> mithral — lighter, ${esc("−3 armor check penalty, +2 maximum Dexterity")}.</p>` + (it.system.description?.value ?? "") };
          if (it.system.armor) { it.system.armor.acp = Math.max(0, (Number(it.system.armor.acp) || 0) - 3); it.system.armor.dex = (Number(it.system.armor.dex) || 0) + 2; }
        }
        if (r.meta.props?.length) applySpecialAbilities(it, r.meta.props);
      }
      if (r.kind === "Gear" && r.meta.qty > 1) it.system.quantity = r.meta.qty;
      items.push(it);
    } else if (r.generated && r.meta.adapted) {
      // feature of an adapted 3.5 class: its numeric effects become changes on the feature itself
      const lvlOf = (plan.classes ?? []).find((x) => x.id === r.meta.classId)?.levels ?? plan.level;
      const changes = makeChanges(r.meta.changes ?? [], { L: lvlOf, HD: plan.level, CL: lvlOf });
      items.push({ name: r.name, type: "feat", img: "icons/sundries/scrolls/scroll-bound-sealed-red.webp",
        system: { subType: "classFeat", changes, description: { value: `<p><strong>${esc(r.meta.archetype ?? "")}</strong> (level ${r.meta.level}) <em>3.5 → PF1</em>: ${esc(r.meta.text ?? "")}</p>` } },
        flags: { [MOD]: { key: r.key, level: r.meta.level, adapted: true, classId: r.meta.classId } } });
    } else if (r.generated) {
      items.push({ name: r.name, type: "feat", img: "icons/sundries/scrolls/scroll-bound-sealed-red.webp",
        system: { subType: "classFeat", description: { value: `<p><strong>${esc(r.meta.archetype ?? "")}</strong> (level ${r.meta.level}): ${esc(r.meta.text ?? "")}</p><p><em>Written by NPC Forge — check against the archetype rules.</em></p>` } },
        flags: { [MOD]: { key: r.key, level: r.meta.level, archetype: r.meta.archetype } } });
    } else if (!r.optional) {
      const type = r.kind.startsWith("Spell") ? "spell" : r.kind === "Gear" ? "loot" : "feat";
      const sys = type === "spell" ? { level: r.meta.level ?? 0, spellbook: "primary" } : type === "loot" ? { subType: "misc" } : { subType: r.kind === "Trait" ? "trait" : r.kind === "Feat" || r.kind === "Free feat" ? "feat" : "classFeat" };
      items.push(placeholder(r, type, sys));
      placeholders.push(r);
    }
  }

  // abilities: base + increases (+ racial when the race item will not apply it)
  const rm = racialMods(race, state.flexAbility, state.flexRacial ? state.racialAssign : null);
  const abilities = {};
  for (const a of ABILS) {
    let v = Number(state.base[a]) || 10;
    for (let l = 4; l <= plan.level; l += 4) if ((state.increases?.[l] ?? planner.priority()[0]) === a) v += 1;
    if (race && (race.flexible || !raceFound)) v += rm[a];
    abilities[a] = { value: v };
  }
  const skills = {};
  for (const [k, v] of Object.entries(plan.skills.ranks)) if (v > 0) {
    if (SUBSKILL[k]) skills[k] = { subSkills: { [`${k}1`]: { name: SUBSKILL[k], ability: SUBSKILL_ABIL[k], rank: v, cs: plan.skills.classSkills?.has?.(k) ?? false } } };
    else skills[k] = { rank: v };
  }

  const system = {
    abilities, skills,
    details: { biography: { value: "" }, ...(state.actorType === "character" ? { xp: { value: xpForLevel(plan.level) } } : { cr: { base: crValue(state, plan.level) } }) },
    currency: { gp: Number(state.gold) || 0 }
  };
  const books = plan.spellbooks ?? (cls.caster ? [{ classId: cls.id, book: "primary", casterLevel: plan.level }] : []);
  if (books.length) {
    system.attributes = { spells: { spellbooks: {} } };
    for (const b of books) {
      const bc = planner.clsMap?.get(b.classId) ?? cls, c = bc.caster, inf = planner.infos?.get(b.classId) ?? info;
      const own = (plan.classes ?? []).find((x) => x.id === b.classId)?.levels ?? plan.level;
      const bonus = (b.casterLevel ?? own) - own; // prestige classes that advance this spellcasting
      system.attributes.spells.spellbooks[b.book] = {
        inUse: true, class: inf?.tag ?? bc.id, ability: c.ability, spontaneous: c.type === "spontaneous",
        kind: c.kind === "alchemy" ? "alchemy" : c.kind, casterType: { full: "high", fullSpont: "high", six: "med", four: "low" }[c.progression] ?? "high",
        arcaneSpellFailure: c.kind === "arcane" && !c.noASF, psychic: c.kind === "psychic",
        ...(bonus > 0 ? { cl: { formula: String(bonus) } } : {})
      };
    }
  }
  const size = race?.size ?? "med";
  const dv = race?.vision === "darkvision";
  const img = state.img || "icons/svg/mystery-man.svg";
  const T = globalThis.CONST ?? {};
  const pc = state.actorType === "character";
  const prototypeToken = {
    name: state.name || (pc ? "Hero" : "NPC"), actorLink: pc,
    // a generic NPC ("Town Guard") gets Foundry's random adjective on each token: "Grumpy Town Guard", "Sleepy Town Guard"…
    ...(state.genericName && !pc ? { prependAdjective: true } : {}),
    disposition: pc ? T.TOKEN_DISPOSITIONS?.FRIENDLY ?? 1 : T.TOKEN_DISPOSITIONS?.HOSTILE ?? -1,
    displayName: T.TOKEN_DISPLAY_MODES?.OWNER_HOVER ?? 20, displayBars: T.TOKEN_DISPLAY_MODES?.OWNER_HOVER ?? 20,
    bar1: { attribute: "attributes.hp" },
    width: SIZE_TOKEN[size] ?? 1, height: SIZE_TOKEN[size] ?? 1,
    sight: { enabled: true, range: dv ? 60 : 0, visionMode: dv ? "darkvision" : "basic" },
    texture: { src: img }
  };
  return {
    actorData: {
      name: state.name || `${race?.name ?? ""} ${cls.name} ${plan.level}`.trim(),
      type: state.actorType || "npc", img, folder: state.folder || null, system, prototypeToken, items,
      flags: { [MOD]: { state: clone(state), version: 2 } }
    },
    placeholders
  };
}

// ------------------------------------------------------------------ CR and experience
const XP_TRACKS = {
  fast: [0, 1300, 3300, 6000, 10000, 15000, 23000, 34000, 50000, 71000, 105000, 145000, 210000, 295000, 425000, 600000, 850000, 1200000, 1700000, 2400000],
  medium: [0, 2000, 5000, 9000, 15000, 23000, 35000, 51000, 75000, 105000, 155000, 220000, 315000, 445000, 635000, 890000, 1300000, 1800000, 2550000, 3600000],
  slow: [0, 3000, 7500, 14000, 23000, 35000, 53000, 77000, 115000, 160000, 235000, 330000, 475000, 665000, 955000, 1350000, 1900000, 2700000, 3850000, 5350000]
};
/** NPC with PC classes: CR = level − 1 (1st level = CR 1/2), or the CR target picked in the wizard. */
export function crValue(state, level) {
  const t = state.crTarget;
  if (t !== "" && t != null && !isNaN(Number(t))) return Math.max(0.5, Number(t));
  return level <= 1 ? 0.5 : level - 1;
}
/** Experience a character needs to have reached this level, on the world's XP track (pf1 setting; medium by default). */
export function xpForLevel(level) {
  let track = "medium";
  try { track = game.settings.get("pf1", "experienceConfig")?.track ?? "medium"; } catch { /* not in Foundry */ }
  const table = globalThis.CONFIG?.PF1?.CHARACTER_EXP_LEVELS?.[track] ?? XP_TRACKS[track] ?? XP_TRACKS.medium;
  return table[Math.max(0, Math.min(19, level - 1))] ?? 0;
}
export function crXpData(state, level) {
  return state.actorType === "character" ? { "details.xp.value": xpForLevel(level) } : { "details.cr.base": crValue(state, level) };
}

// ------------------------------------------------------------------ biography / stat block
const g = (o, p, d = "—") => { try { const v = p.split(".").reduce((a, k) => a?.[k], o); return v ?? d; } catch { return d; } };

function attackLines(actor, plan) {
  const s = actor.system, out = [];
  const m = (a) => Number(g(s, `abilities.${a}.mod`, Math.floor((plan.abilities[a] - 10) / 2)));
  const bab = Number(g(s, "attributes.bab.total", plan.bab));
  const list = actor.items.filter((i) => (i.type === "weapon" && i.system?.equipped) || (i.type === "attack" && i.getFlag(MOD, "generated") && !i.getFlag(MOD, "mirror")));
  for (const it of list) {
    const a = (it.system?.actions ?? [])[0];
    if (!a) continue;
    const ranged = ["rwak", "rsak"].includes(a.actionType);
    const atkAb = a.ability?.attack || (ranged ? "dex" : "str");
    const dmgAb = a.ability?.damage || (ranged ? "" : "str");
    const enh = Number(it.system?.enh ?? 0) || 0;
    const atk = bab + (atkAb ? m(atkAb) : 0) + enh + Number(g(s, "attributes.attack.general", 0) || 0);
    const parts = (a.damage?.parts ?? []).map((p) => p.formula).filter(Boolean);
    const dmgMod = (dmgAb ? Math.floor(m(dmgAb) * (Number(a.ability?.damageMult) || 1)) : 0) + enh;
    const iter = [atk]; for (let b = bab - 5; b > 0; b -= 5) iter.push(atk - (bab - b));
    const dmg = parts.length ? `${parts[0]}${dmgMod ? signed(dmgMod) : ""}${parts.slice(1).length ? " plus " + parts.slice(1).join(" plus ") : ""}` : "—";
    out.push(`<strong>${esc(it.name)}</strong> ${it.type === "weapon" ? iter.map(signed).join("/") : signed(atk)} (${esc(dmg)})`);
  }
  return out;
}

/** "Fighter 1/Wizard 5/Eldritch Knight 4" (or "Wizard 10"). */
export const classLine = (plan, planner) => (plan.classes?.length ? plan.classes.map((c) => `${c.cls?.name ?? c.id} ${c.levels}`).join("/") : `${planner.cls.name} ${plan.level}`);

function statBlock(actor, state, planner, plan) {
  const s = actor.system;
  const ab = ABILS.map((a) => `${ABIL_LABEL[a]} ${g(s, `abilities.${a}.total`, g(s, `abilities.${a}.value`))}`).join(", ");
  const skills = Object.entries(plan.skills.ranks).filter(([, v]) => v > 0).map(([k]) => SUBSKILL[k] ? `${SUBSKILL[k]} ${signed(Number(g(s, `skills.${k}.subSkills.${k}1.mod`, 0)))}` : `${SKILLS[k]} ${signed(Number(g(s, `skills.${k}.mod`, 0)))}`).join(", ");
  const weapons = attackLines(actor, plan).join("<br>") || "—";
  const feats = actor.items.filter((i) => i.type === "feat" && i.system?.subType === "feat").map((i) => esc(i.name)).join(", ");
  const spells = (plan.spellbooks ?? (plan.spells ? [plan.spells] : [])).map((b) => `${(plan.spellbooks?.length ?? 0) > 1 ? `<li><em>${esc(b.className ?? "")} (CL ${b.casterLevel ?? plan.level})</em></li>` : ""}` +
    Object.entries(b.chosen).filter(([, v]) => v.length).reverse().map(([l, v]) => `<li><strong>${l}${l === "0" ? "" : ["", "st", "nd", "rd"][l] ?? "th"}</strong> — ${v.map(esc).join(", ")}</li>`).join("")).join("");
  return `<section class="npc-forge-statblock">
<h3>${esc(actor.name)} <span style="float:right">CR ${g(s, "details.cr.total", Math.max(0.5, plan.level - 1))}</span></h3>
<p><em>${esc(planner.race?.name ?? "")} ${esc(classLine(plan, planner))}</em></p>
<p><strong>Init</strong> ${signed(Number(g(s, "attributes.init.total", 0)))}; <strong>Perception</strong> ${signed(Number(g(s, "skills.per.mod", 0)))}</p>
<h4>Defense</h4>
<p><strong>AC</strong> ${g(s, "attributes.ac.normal.total")}, touch ${g(s, "attributes.ac.touch.total")}, flat-footed ${g(s, "attributes.ac.flatFooted.total")}<br>
<strong>hp</strong> ${g(s, "attributes.hp.max")} (${plan.level} HD)<br>
<strong>Fort</strong> ${signed(Number(g(s, "attributes.savingThrows.fort.total", 0)))}, <strong>Ref</strong> ${signed(Number(g(s, "attributes.savingThrows.ref.total", 0)))}, <strong>Will</strong> ${signed(Number(g(s, "attributes.savingThrows.will.total", 0)))}</p>
<h4>Offense</h4>
<p><strong>Speed</strong> ${g(s, "attributes.speed.land.total", 30)} ft.<br><strong>Weapons</strong> ${weapons}</p>
${spells ? `<p><strong>Spells</strong></p><ul>${spells}</ul>` : ""}
<h4>Statistics</h4>
<p>${ab}<br><strong>Base Atk</strong> ${signed(Number(g(s, "attributes.bab.total", plan.bab)))}; <strong>CMB</strong> ${signed(Number(g(s, "attributes.cmb.total", 0)))}; <strong>CMD</strong> ${g(s, "attributes.cmd.total")}<br>
<strong>Feats</strong> ${feats || "—"}<br><strong>Skills</strong> ${skills || "—"}</p>
</section>`;
}

export function biography(actor, state, planner, plan, placeholders = [], extra = {}) {
  const { cls, build } = planner;
  const t = state.tactics ?? build?.tactics ?? {};
  const picks = Object.entries(plan.picks).filter(([, v]) => v.length).map(([k, v]) => `<li><strong>${esc(cls.options.find((o) => o.key === k)?.label ?? k)}:</strong> ${v.map(esc).join(", ")}</li>`).join("");
  return `
${state.appearance ? `<p><em>${esc(state.appearance)}</em></p>` : ""}
${state.concept ? `<p>${esc(state.concept)}</p>` : ""}
${build ? `<h2>${esc(build.name)}</h2><p><em>${esc(build.concept ?? "")}</em></p>
<p><strong>How the build works</strong></p><ol>${(build.engine ?? []).map((e) => `<li>${esc(e)}</li>`).join("")}</ol>` : ""}
${state.archetype ? `<p><strong>Archetype:</strong> ${esc(state.archetype)} <em>(apply its replaced features by hand)</em></p>` : ""}
${picks ? `<ul>${picks}</ul>` : ""}
<h3>Tactics</h3>
<ul>
${t.before ? `<li><strong>Before combat:</strong> ${esc(t.before)}</li>` : ""}
${t.round1 ? `<li><strong>First round:</strong> ${esc(t.round1)}</li>` : ""}
${t.rounds ? `<li><strong>Following rounds:</strong> ${esc(t.rounds)}</li>` : ""}
${t.retreat ? `<li><strong>Morale / retreat:</strong> ${esc(t.retreat)}</li>` : ""}
</ul>
${statBlock(actor, state, planner, plan)}
${(extra.companions ?? []).length ? `<h3>Companions</h3><ul>${extra.companions.map((c) => `<li>@UUID[${c.uuid}]{${esc(c.name)}}</li>`).join("")}</ul>` : ""}
${(actor.items?.filter?.((i) => i.type === "buff" && i.getFlag(MOD, "preCombat")) ?? []).length ? `<p><strong>Pre-combat buffs:</strong> ${actor.items.filter((i) => i.type === "buff" && i.getFlag(MOD, "preCombat")).map((b) => esc(b.name)).join(", ")} — toggle them all from the Forge panel (token HUD) or the sheet header.</p>` : ""}
${(extra.notes ?? []).length ? `<h3>Notes</h3><ul>${extra.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}
${state.featTax ? `<p><small>Built with the feat-tax house rule (Michael Iantorno).</small></p>` : ""}
${placeholders.length ? `<h3>To do (placeholders)</h3><ul>${placeholders.map((p) => `<li>${esc(p.kind)}: ${esc(p.name)}</li>`).join("")}</ul>` : ""}
<p><small>Forged with NPC Forge.</small></p>`;
}

// ------------------------------------------------------------------ create
async function dedupeFeatures(actor) {
  // pf1 may add class associations by itself when a class item is created; keep its copies.
  await new Promise((r) => setTimeout(r, 400));
  const seen = new Map(), del = [];
  for (const it of actor.items.filter((i) => i.type === "feat" && i.system?.subType === "classFeat")) {
    const k = norm(it.name);
    if (!seen.has(k)) { seen.set(k, it); continue; }
    const other = seen.get(k);
    const ours = it.getFlag(MOD, "key")?.startsWith("feature:") ? it : other.getFlag(MOD, "key")?.startsWith("feature:") ? other : null;
    if (ours) del.push(ours.id);
  }
  if (del.length) await actor.deleteEmbeddedDocuments("Item", del);
}

export async function forgeNPC(state, planner, { pack = null, companions = true } = {}) {
  const plan = planner.plan(state);
  const resolved = await resolvePlan(plan, state, planner);
  const { actorData, placeholders } = await buildActorData(state, planner, plan, resolved);
  const ctx = { state, planner, plan, play: planner.data.play };
  const { notes } = await enrichItems(actorData, ctx);
  const actor = await Actor.create(actorData, { keepEmbeddedIds: true, ...(pack ? { pack } : {}) });
  if (!actor) throw new Error("Actor creation failed.");
  if (!pack) await dedupeFeatures(actor);
  await finalizeActor(actor, ctx);
  let comp = { made: [], notes: [] };
  if (companions) {
    try {
      let folder = state.folder || null;
      comp = await createCompanions(actor, ctx, { pack, folder });
      if (comp.made.length && !pack && !folder) {
        const f = await Folder.create({ name: actor.name, type: "Actor" });
        if (f) { await actor.update({ folder: f.id }); for (const c of comp.made) await c.update({ folder: f.id }); }
      }
    } catch (e) { console.warn(`${MOD} | companions`, e); comp.notes.push(`Companions failed: ${e.message}`); }
  }
  try {
    await actor.update({ "system.details.biography.value": biography(actor, state, planner, plan, placeholders, { notes: [...notes, ...comp.notes], companions: comp.made.map((a) => ({ uuid: a.uuid, name: a.name })) }) });
  } catch (e) { console.warn(`${MOD} | biography`, e); }
  return { actor, plan, placeholders, resolved, companions: comp.made };
}

// ------------------------------------------------------------------ level up
export async function levelUpPreview(actor, data, target) {
  const state = clone(actor.getFlag(MOD, "state"));
  if (!state) throw new Error("This actor was not created by NPC Forge.");
  const from = state.level;
  state.level = target;
  const planner = new Planner(data);
  await planner.prepare(state);
  const plan = planner.plan(state);
  const resolved = await resolvePlan(plan, state, planner);
  const have = new Set(actor.items.map((i) => i.getFlag(MOD, "key")).filter(Boolean));
  const haveNames = new Set(actor.items.map((i) => norm(i.name)));
  const additions = resolved.filter((r) => r.key !== "race" && r.key !== "class" && !r.key.startsWith("class:") && !r.dropped && !have.has(r.key) && !(r.key.startsWith("feature:") && haveNames.has(norm(r.name))) && !(r.key.startsWith("gear:")));
  return { state, from, plan, planner, resolved, additions };
}

export async function applyLevelUp(actor, preview) {
  const { state, plan, planner, additions } = preview;
  const classRows = preview.resolved.filter((r) => r.key === "class" || r.key.startsWith("class:"));
  const { actorData, placeholders } = await buildActorData(state, planner, plan, [preview.resolved.find((r) => r.key === "race"), ...classRows, ...additions].filter(Boolean));
  const newItems = actorData.items.filter((it) => !["race", "class"].includes(it.type));
  // every class: update the one the actor has (matched by tag or name), create the ones it does not have yet
  const builtClasses = actorData.items.filter((it) => it.type === "class");
  const createClasses = [];
  for (const bc of builtClasses) {
    const have = actor.items.find((i) => i.type === "class" && ((bc.system.tag && i.system?.tag === bc.system.tag) || norm(i.name) === norm(bc.name)))
      ?? (bc.flags?.[MOD]?.key === "class" ? actor.items.find((i) => i.type === "class") : null);
    if (have) await have.update({ "system.level": bc.system.level, "system.hp": bc.system.hp, "system.fc.hp.value": bc.system.fc.hp.value, "system.fc.skill.value": bc.system.fc.skill.value });
    else createClasses.push(bc);
  }
  if (createClasses.length) await actor.createEmbeddedDocuments("Item", createClasses);
  if (actorData.system.attributes?.spells) await actor.update({ "system.attributes.spells.spellbooks": actorData.system.attributes.spells.spellbooks });
  // class buffs scale with level: replace them; keep other buffs
  const oldClassBuffs = actor.items.filter((i) => i.type === "buff" && i.getFlag(MOD, "kind") === "class").map((i) => i.id);
  if (oldClassBuffs.length) await actor.deleteEmbeddedDocuments("Item", oldClassBuffs);
  const ctx = { state, planner, plan, play: planner.data.play };
  const mini = { items: newItems };
  const keepBuffs = actor.items.filter((i) => i.type === "buff").map((i) => i.name);
  const { notes } = await enrichItems(mini, ctx, { equip: false, consumables: false, skipBuffs: keepBuffs, attacks: false, weaponAttacks: false });
  if (mini.items.length) await actor.createEmbeddedDocuments("Item", mini.items);
  const upd = { [`flags.${MOD}.state`]: state };
  for (const [k, v] of Object.entries(crXpData({ ...state, crTarget: "", actorType: actor.type }, plan.level))) upd[`system.${k}`] = v;
  for (const a of ABILS) upd[`system.abilities.${a}.value`] = actorData.system.abilities[a].value;
  for (const [k, v] of Object.entries(plan.skills.ranks)) {
    if (SUBSKILL[k]) { upd[`system.skills.${k}.subSkills.${k}1.name`] = SUBSKILL[k]; upd[`system.skills.${k}.subSkills.${k}1.ability`] = SUBSKILL_ABIL[k]; upd[`system.skills.${k}.subSkills.${k}1.rank`] = v; }
    else upd[`system.skills.${k}.rank`] = v;
  }
  await actor.update(upd);
  await dedupeFeatures(actor);
  await finalizeActor(actor, ctx);
  let comp = { made: [], notes: [] };
  if (preview.recreateCompanions) {
    for (const c of actor.getFlag(MOD, "companions") ?? []) { try { const d = await fromUuid(c.uuid); await d?.delete(); } catch { /* gone */ } }
    comp = await createCompanions(actor, ctx, { pack: actor.pack ?? null, folder: actor.folder?.id ?? null });
  }
  const companions = comp.made.length ? comp.made.map((a) => ({ uuid: a.uuid, name: a.name })) : (actor.getFlag(MOD, "companions") ?? []);
  try { await actor.update({ "system.details.biography.value": biography(actor, state, planner, plan, placeholders, { notes: [...notes, ...comp.notes], companions }) }); } catch (e) { console.warn(`${MOD} | biography`, e); }
  return { added: mini.items.length, placeholders };
}

