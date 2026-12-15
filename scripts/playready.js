// "Plug and play": equip items, class/spell buffs, attacks (natural, unarmed, spellstrike), archetypes,
// domain spells, consumables, daily uses, spell preparation, companions.
import { MOD } from "./const.js";
import { norm, baseName, esc, learnedPairs } from "./util.js";
import { findItemSync, getDoc, entriesOfType } from "./compendium.js";

const rid = () => foundry.utils.randomID(16);

// ------------------------------------------------------------------ safe arithmetic
/** Evaluates formulas like "1+floor((L+1)/6)" or "L>=11?6:4". Formulas with "@" are pf1 roll formulas and are returned untouched. */
export function evalFormula(f, vars) {
  const s = String(f ?? "0");
  if (s.includes("@")) return s;
  let e = s.replace(/\b(L|CL|CHA|WIS|INT|STR|DEX|CON)\b/g, (m) => `(${Number(vars[m] ?? 0)})`);
  if (!/^[\d\s+\-*/().<>=?:,a-z]*$/i.test(e)) return 0;
  e = e.replace(/\bfloor\b/g, "Math.floor").replace(/\bmin\b/g, "Math.min").replace(/\bmax\b/g, "Math.max").replace(/\bceil\b/g, "Math.ceil");
  if (/[a-z]/i.test(e.replace(/Math\.(floor|min|max|ceil)/g, ""))) return 0;
  try { return Math.floor(Function(`"use strict"; return (${e});`)()); } catch { return 0; }
}

// ------------------------------------------------------------------ pf1 config validation
function validTargets() { const t = CONFIG?.PF1?.buffTargets; return t ? new Set(Object.keys(t)) : null; }
function validTypes() { const t = CONFIG?.PF1?.bonusTypes ?? CONFIG?.PF1?.bonusModifiers; return t ? new Set(Object.keys(t)) : null; }
const TARGET_FALLBACK = { wdamage: "damage", sdamage: "damage", sac: "ac", aac: "ac", nac: "ac", allSavingThrows: "allSavingThrows", landSpeed: "allSpeeds" };

export function makeChanges(changes, vars) {
  const targets = validTargets(), types = validTypes();
  const out = [];
  for (const c of changes ?? []) {
    let target = c.target;
    if (targets && !targets.has(target)) target = TARGET_FALLBACK[target];
    if (!target || (targets && !targets.has(target))) continue;
    let type = c.type ?? "untyped";
    if (types && !types.has(type)) type = types.has("untyped") ? "untyped" : [...types][0];
    const value = evalFormula(c.formula, vars);
    out.push({ _id: rid(), formula: String(value), operator: "add", target, subTarget: target, type, modifier: type, priority: 0, value: 0 });
  }
  return out;
}

/** Formula variables. L = levels in this class (character level for single-class), CL = its caster level. */
function vars(plan, cls) {
  const m = (a) => Math.floor(((plan.abilities?.[a] ?? 10) - 10) / 2);
  const L = plan.classes?.find((c) => c.id === cls?.id)?.levels ?? plan.level;
  const CL = plan.spellbooks?.find((b) => b.classId === cls?.id)?.casterLevel ?? (cls?.caster ? L : 0);
  return { L, HD: plan.level, CL, STR: m("str"), DEX: m("dex"), CON: m("con"), INT: m("int"), WIS: m("wis"), CHA: m("cha") };
}

// ------------------------------------------------------------------ archetypes (plan time)
export function archetypeDef(play, cls, name) {
  if (!name || !play) return null;
  return play.archetypes.find((a) => a.classId === cls?.id && norm(a.name) === norm(name)) ?? null;
}
/** Removes replaced features and adds archetype features to a plan (mutates). */
export function applyArchetypeToPlan(plan, def) {
  if (!def) return plan;
  const removed = new Set(def.remove.map(baseName));
  const isRemoved = (n) => removed.has(baseName(n)) || [...removed].some((r) => baseName(n).startsWith(r + " "));
  for (const lv of plan.levels) {
    lv.features = lv.features.filter((f) => !isRemoved(f.name));
    for (const a of def.add.filter((x) => x.level === lv.level)) lv.features.push({ level: a.level, name: a.name, archetype: def.name, text: a.text });
  }
  plan.features = plan.levels.flatMap((l) => l.features);
  plan.archetype = def;
  return plan;
}

// ------------------------------------------------------------------ actors used as templates
const TEMPLATE_CACHE = new Map();
async function findActor(names) {
  for (const pack of game.packs) {
    if (pack.documentName !== "Actor") continue;
    let idx; try { idx = await pack.getIndex(); } catch { continue; }
    for (const n of [].concat(names)) {
      const hit = idx.find((e) => norm(e.name) === norm(n));
      if (hit) return pack.getDocument(hit._id);
    }
  }
  return null;
}
async function naturalTemplate() {
  if (TEMPLATE_CACHE.has("natural")) return TEMPLATE_CACHE.get("natural");
  let tpl = null;
  for (const n of ["Wolf", "Dog", "Riding Dog", "Leopard"]) {
    const a = await findActor(n);
    const it = a?.items?.find((i) => i.type === "attack" && i.system?.actions?.length);
    if (it) { tpl = it.toObject(); break; }
  }
  TEMPLATE_CACHE.set("natural", tpl);
  return tpl;
}

// ------------------------------------------------------------------ weapon and armor special abilities
const ENERGY = { flaming: "fire", frost: "cold", shock: "electricity", corrosive: "acid", thundering: "sonic" };
const BURST = { "flaming burst": "fire", "icy burst": "cold", "shocking burst": "electricity", "corrosive burst": "acid" };
const ALIGNED = { holy: "evil", unholy: "good", axiomatic: "chaotic", anarchic: "lawful" };

/** A damage part shaped like the item's own first part, with another formula and damage type. */
function damagePart(like, formula, type) {
  const p = foundry.utils.deepClone(like ?? {});
  p.formula = formula;
  if (p.type && typeof p.type === "object" && "values" in p.type) p.type = { ...p.type, values: [type], custom: "" };
  else if (Array.isArray(p.types)) p.types = [type];
  else p.type = { values: [type], custom: "" };
  return p;
}

/**
 * Applies special abilities ("flaming", "holy", "keen", "speed", "light fortification"…) to a weapon or armor item:
 * extra damage parts, conditionals for creature-specific damage, critical range, and a note for what the sheet can't model.
 */
export function applySpecialAbilities(item, props = []) {
  const notes = [];
  for (const raw of props) {
    const prop = String(raw).toLowerCase().trim();
    if (item.type === "weapon") {
      for (const a of item.system?.actions ?? []) {
        a.damage ??= { parts: [] };
        const like = a.damage.parts?.[0];
        if (ENERGY[prop]) a.damage.nonCritParts = [...(a.damage.nonCritParts ?? []), damagePart(like, "1d6", ENERGY[prop])];
        else if (BURST[prop]) {
          a.damage.nonCritParts = [...(a.damage.nonCritParts ?? []), damagePart(like, "1d6", BURST[prop])];
          const mult = Number(a.ability?.critMult) || 2;
          a.damage.critParts = [...(a.damage.critParts ?? []), damagePart(like, `${Math.max(1, mult - 1)}d10`, BURST[prop])];
        } else if (ALIGNED[prop]) {
          a.conditionals ??= [];
          a.conditionals.push({ _id: rid(), name: `${prop[0].toUpperCase()}${prop.slice(1)} (vs ${ALIGNED[prop]})`, default: false,
            modifiers: [{ _id: rid(), formula: "2d6", target: "damage", subTarget: "allDamage", type: "", damageType: { values: ["untyped"], custom: "" }, critical: "nonCrit" }] });
        } else if (prop === "keen") {
          const r = Number(a.ability?.critRange) || 20;
          a.ability = { ...(a.ability ?? {}), critRange: 21 - (21 - r) * 2 };
        } else if (prop.endsWith(" bane") || prop === "bane") {
          a.conditionals ??= [];
          a.conditionals.push({ _id: rid(), name: `Bane (${prop.replace(/ ?bane$/, "") || "chosen type"})`, default: false,
            modifiers: [{ _id: rid(), formula: "2", target: "attack", subTarget: "allAttack", type: "enh", critical: "normal" },
              { _id: rid(), formula: "2d6+2", target: "damage", subTarget: "allDamage", type: "", damageType: { values: ["untyped"], custom: "" }, critical: "nonCrit" }] });
        }
      }
      if (prop === "speed") notes.push("Speed: when making a full attack, make one extra attack at your highest bonus.");
      if (prop === "ghost touch") notes.push("Ghost touch: full damage against incorporeal creatures.");
    } else if (/fortification/.test(prop)) {
      const pct = prop.startsWith("light") ? 25 : prop.startsWith("moderate") ? 50 : 75;
      notes.push(`${prop}: ${pct}% chance to negate a critical hit or sneak attack.`);
    } else if (prop === "arrow deflection") notes.push("Arrow deflection: once per round, deflect a ranged weapon attack (DC 20 Reflex).");
  }
  if (notes.length) item.system.description = { value: `<p><strong>Special abilities:</strong> ${notes.map(esc).join(" ")}</p>` + (item.system.description?.value ?? "") };
  return notes;
}

function cloneAction(a, patch = {}) {
  const x = foundry.utils.deepClone(a);
  x._id = rid();
  return foundry.utils.mergeObject(x, patch);
}
/** Attack item mirroring a weapon (same actions, enhancement, masterwork), linked to it as its child. */
export function weaponAttackItem(w) {
  const ws = w.system ?? {};
  w._id ??= rid();
  const id = rid();
  const atk = {
    _id: id, name: w.name, type: "attack", img: w.img,
    system: {
      subType: "weapon", actions: (ws.actions ?? []).map((a) => cloneAction(a)),
      masterwork: !!ws.masterwork, enh: ws.enh ?? null, proficient: true, held: ws.held ?? "normal", broken: !!ws.broken,
      baseTypes: ws.baseTypes ?? [], weaponGroups: foundry.utils.deepClone(ws.weaponGroups ?? { value: [], custom: [] }),
      weapon: { category: ws.subType ?? "simple", type: ws.weaponSubtype ?? "1h" },
      material: foundry.utils.deepClone(ws.material ?? {}), alignments: foundry.utils.deepClone(ws.alignments ?? {}),
      attackNotes: [...(ws.attackNotes ?? [])], effectNotes: [...(ws.effectNotes ?? [])],
      showInQuickbar: true, links: { children: [], charges: [] }
    },
    flags: { [MOD]: { key: `attack:${norm(w.name)}`, weapon: w.flags?.[MOD]?.key ?? null, mirror: true, generated: true } }
  };
  ws.links ??= {};
  ws.links.children = [...(ws.links.children ?? []), { uuid: `.Item.${id}` }];
  return atk;
}

function setFirstDamage(action, formula) {
  if (action?.damage?.parts?.length) action.damage.parts[0].formula = formula;
}

async function naturalAttack(name, formula, { img = null, abilityAttack = "str", abilityDamage = "str", primary = true } = {}) {
  const tpl = await naturalTemplate();
  if (!tpl) return null;
  const it = foundry.utils.deepClone(tpl);
  delete it._id;
  it.name = name;
  if (img) it.img = img;
  it.system.actions = (it.system.actions ?? []).slice(0, 1).map((a) => {
    const x = cloneAction(a, { name: "Attack" });
    setFirstDamage(x, formula);
    if (x.ability) { x.ability.attack = abilityAttack; x.ability.damage = abilityDamage; x.ability.damageMult = primary ? 1 : 0.5; }
    return x;
  });
  if ("primaryAttack" in (it.system ?? {})) it.system.primaryAttack = primary;
  it.flags = { [MOD]: { key: `attack:${norm(name)}`, generated: true } };
  return it;
}

// ------------------------------------------------------------------ pre-create enrichment
export async function enrichItems(actorData, ctx, opts = {}) {
  const { equip = true, attacks = true, consumables = true, domain = true, skipBuffs = [], weaponAttacks = attacks } = opts;
  const { planner, plan, play } = ctx;
  const cls = planner.cls, items = actorData.items, v = vars(plan, cls);
  const notes = [];

  // 1. equip
  if (equip) equipAll(items);

  // 2. archetype features without compendium entries were generated by the builder; nothing else to do here

  // 3. buffs
  const haveBuff = new Set([...items.filter((i) => i.type === "buff").map((i) => norm(i.name)), ...skipBuffs.map(norm)]);
  const addBuff = async (def, kind, fv = v) => {
    if (haveBuff.has(norm(def.name))) return;
    const entry = findItemSync(null, [def.name, ...(def.alias ? [def.alias] : [])], { types: ["buff"] });
    let it = null;
    if (entry) { const doc = await getDoc(entry); if (doc) { it = doc.toObject(); delete it._id; } }
    if (!it) {
      it = { name: def.name, type: "buff", img: kind === "spell" ? "icons/magic/light/explosion-star-glow-silhouette.webp" : "icons/skills/melee/unarmed-punch-fist-yellow-red.webp",
        system: { subType: kind === "spell" ? "spell" : "temp", active: false, changes: makeChanges(def.changes, fv), description: { value: `<p>${esc(def.text)}</p>` } } };
    }
    it.system ??= {};
    it.system.active = false;
    it.flags = foundry.utils.mergeObject(it.flags ?? {}, { [MOD]: { key: `buff:${norm(def.name)}`, preCombat: !!def.preCombat, kind, fromCompendium: !!entry } });
    items.push(it);
    haveBuff.add(norm(def.name));
  };
  // class buffs of every class the character has, scaled by that class's own level
  for (const pc of plan.classes ?? [{ id: cls.id, cls, levels: plan.level }]) {
    const cv = vars(plan, pc.cls ?? cls);
    for (const b of play.classBuffs) if (b.class === pc.id && cv.L >= (b.minLevel ?? 1)) await addBuff(b, b.kind, cv);
  }
  for (const b of play.classBuffs) if (b.class === "_any" && plan.level >= (b.minLevel ?? 1)) await addBuff(b, b.kind);
  const chosenSpells = (plan.spellbooks ?? [plan.spells]).flatMap((b) => Object.values(b?.chosen ?? {}).flat()).map(norm);
  for (const b of play.spellBuffs) if (chosenSpells.includes(norm(b.name))) await addBuff(b, "spell");

  // 4. unarmed strike (monk)
  const has = (id) => (plan.classes ? plan.classes.some((c) => c.id === id) : cls.id === id);
  if (attacks && has("monk")) {
    const monkL = vars(plan, { id: "monk" }).L;
    const lv = Object.keys(play.monkUnarmed).map(Number).filter((l) => l <= monkL).pop();
    const atk = await naturalAttack("Unarmed Strike", play.monkUnarmed[lv], { img: "icons/skills/melee/unarmed-punch-fist.webp" });
    if (atk) items.push(atk); else notes.push("Unarmed Strike attack: no template creature found in your bestiary compendiums.");
  }

  // 5. spellstrike (magus)
  if (attacks && has("magus")) {
    const v = vars(plan, planner.clsMap?.get("magus") ?? cls);
    const weapon = items.find((i) => i.type === "weapon" && i.system?.equipped && i.system?.actions?.some((a) => a.actionType === "mwak"));
    const touch = items.filter((i) => i.type === "spell" && i.system?.actions?.[0]?.actionType === "msak" && i.system.actions[0].damage?.parts?.length).slice(0, 3);
    if (weapon && touch.length) {
      const wa = weapon.system.actions.find((a) => a.actionType === "mwak");
      for (const sp of touch) {
        const parts = foundry.utils.deepClone(sp.system.actions[0].damage.parts).map((p) => ({ ...p, formula: String(p.formula ?? "").replace(/@(cl|item\.cl)\b/g, String(v.CL)) }));
        // (a) combined attack
        const atk = { name: `Spellstrike: ${weapon.name} + ${sp.name}`, type: "attack", img: weapon.img,
          system: { subType: "weapon", description: { value: `<p>Spell combat / spellstrike: cast <strong>${esc(sp.name)}</strong> and deliver it with <strong>${esc(weapon.name)}</strong>. Spell damage is multiplied on a critical hit. Remember to expend the spell slot.</p>` },
            actions: [cloneAction(wa, { name: "Spellstrike" })] },
          flags: { [MOD]: { key: `spellstrike:${norm(sp.name)}`, generated: true } } };
        atk.system.actions[0].damage ??= { parts: [] };
        atk.system.actions[0].damage.parts = [...(atk.system.actions[0].damage.parts ?? []), ...parts];
        items.push(atk);
        // (b) conditional on the weapon
        wa.conditionals ??= [];
        wa.conditionals.push({ _id: rid(), name: `Spellstrike: ${sp.name}`, default: false,
          modifiers: parts.map((p) => ({ _id: rid(), formula: p.formula, target: "damage", subTarget: "allDamage", type: "", damageType: p.type ?? p.types ?? null, critical: "normal" })) });
      }
    } else notes.push("Spellstrike: needs an equipped melee weapon and a damaging touch spell (e.g. Shocking Grasp).");
  }

  // 6. Furious Focus conditional (first attack ignores the Power Attack penalty)
  if (attacks && plan.feats.some((f) => norm(f.name) === "furious focus")) {
    const pen = 1 + Math.floor(plan.bab / 4);
    for (const w of items.filter((i) => i.type === "weapon" && i.system?.equipped)) for (const a of w.system.actions ?? []) {
      if (a.actionType !== "mwak") continue;
      a.conditionals ??= [];
      a.conditionals.push({ _id: rid(), name: "Furious Focus (first attack)", default: false, modifiers: [{ _id: rid(), formula: String(pen), target: "attack", subTarget: "attack_0", type: "untyped", critical: "normal" }] });
    }
  }

  // 6b. Combat tab: one linked attack item per weapon, like pf1's "Create attack" button (weapons alone don't show there)
  if (weaponAttacks) for (const w of items.filter((i) => i.type === "weapon" && i.system?.actions?.length)) {
    if (items.some((i) => i.type === "attack" && i.flags?.[MOD]?.weapon === w.flags?.[MOD]?.key && w.flags?.[MOD]?.key)) continue;
    const atk = weaponAttackItem(w);
    items.push(atk);
  }

  // 7. domain spells
  if (domain && cls.caster && plan.picks?.domains?.length) await addDomainSpells(items, plan.picks.domains, plan.spells?.max ?? 0);

  // 8. consumables
  // a gear pack already buys its potions, scrolls and wands with the character's wealth
  if (consumables && !ctx.state.gearPack) await addConsumables(items, ctx, v, notes);

  return { notes };
}

export function equipAll(items) {
  let armor = false, shield = false;
  const slots = new Set();
  let melee = 0, ranged = 0;
  for (const it of items) {
    const s = it.system ?? {};
    if (it.type === "weapon") {
      const isRanged = (s.actions ?? []).some((a) => a.actionType === "rwak") && !(s.actions ?? []).some((a) => a.actionType === "mwak");
      if (isRanged ? ranged < 1 : melee < 2) { s.equipped = true; isRanged ? ranged++ : melee++; } else s.equipped = s.equipped ?? false;
      s.carried = true;
    } else if (it.type === "equipment") {
      const sub = s.subType ?? s.equipmentType;
      if (sub === "armor") { s.equipped = !armor; armor = true; }
      else if (sub === "shield") { s.equipped = !shield; shield = true; }
      else { const slot = s.slot ?? "slotless"; s.equipped = slot === "slotless" || !slots.has(slot); slots.add(slot); }
      s.carried = true;
    }
    if (["weapon", "equipment", "consumable", "loot", "container"].includes(it.type) && "identified" in s) s.identified = true;
  }
}

async function addDomainSpells(items, domains, maxLevel) {
  const spells = entriesOfType("spell");
  for (let l = 1; l <= maxLevel; l++) {
    for (const d of domains.slice(0, 1)) {
      const hit = spells.find((e) => learnedPairs(e.learnedAt).some(([cat, name, lv]) => /domain/i.test(cat) && norm(name).includes(norm(d)) && lv === l));
      if (!hit || items.some((i) => i.type === "spell" && norm(i.name) === norm(hit.name) && i.system?.domain)) continue;
      const doc = await getDoc(hit); if (!doc) continue;
      const it = doc.toObject(); delete it._id;
      it.system.spellbook = "primary"; it.system.level = l; it.system.domain = true;
      it.flags = foundry.utils.mergeObject(it.flags ?? {}, { [MOD]: { key: `domain:${l}:${norm(hit.name)}` } });
      items.push(it);
    }
  }
}

async function spellToConsumable(spellDoc, type) {
  const C = CONFIG.Item.documentClasses?.spell ?? globalThis.pf1?.documents?.item?.ItemSpellPF;
  if (C?.toConsumable) {
    try { const d = await C.toConsumable(spellDoc.toObject(), type); if (d) return d; } catch (e) { console.warn(`${MOD} | toConsumable`, e); }
  }
  return null;
}

/** A potion / scroll / wand made from a spell of the compendium (or a simple consumable when the spell is not found). */
export async function makeConsumable(type, spellName, { qty = 1, charges = null, key = null, notes = [] } = {}) {
  const entry = findItemSync(null, spellName, { types: ["spell"] });
  const doc = await getDoc(entry);
  let it = doc ? await spellToConsumable(doc, type) : null;
  const label = { potion: "Potion", scroll: "Scroll", wand: "Wand" }[type];
  if (!it) {
    it = { name: `${label} of ${spellName}`, type: "consumable", img: "icons/consumables/potions/bottle-round-corked-red.webp",
      system: { subType: type, description: { value: `<p>${label} of ${esc(spellName)} (created by NPC Forge; your pf1 version could not convert the spell automatically).</p>` } } };
    notes.push(`${label} of ${spellName}: created as a simple consumable.`);
  }
  it.system.quantity = Math.max(1, qty);
  if (type === "wand") it.system.uses = foundry.utils.mergeObject(it.system.uses ?? {}, { value: charges ?? 50, per: "charges" });
  it.flags = foundry.utils.mergeObject(it.flags ?? {}, { [MOD]: { key: key ?? `consumable:${type}:${norm(spellName)}` } });
  return it;
}

async function addConsumables(items, ctx, v, notes) {
  const { plan, planner, play, state } = ctx;
  const cls = planner.cls;
  const role = planner.build?.role ?? state.role;
  const rules = cls.caster && ["full", "fullSpont"].includes(cls.caster.progression) ? play.consumables.caster : play.consumables.martial;
  for (const r of rules) {
    if (plan.level < r.from) continue;
    if (r.for && !r.for.includes(role)) continue;
    let spellNames = [];
    if (r.spell) spellNames = [r.spell];
    else if (r.keySpells) { const lvl = Math.max(1, (plan.spells?.max ?? 1) - 1); spellNames = (plan.spells?.chosen?.[lvl] ?? []).slice(0, 2); }
    else if (r.keyLevel1) spellNames = (plan.spells?.chosen?.[1] ?? []).slice(0, 1);
    for (const n of spellNames) {
      items.push(await makeConsumable(r.type, n, { qty: r.count ? evalFormula(r.count, v) : 1, charges: r.charges ? evalFormula(r.charges, v) : null, notes }));
    }
  }
}

// ------------------------------------------------------------------ post-create
export async function finalizeActor(actor, ctx) {
  const updates = [];
  // daily uses full
  for (const it of actor.items) {
    const u = it.system?.uses;
    if (!u || !u.per || ["charges", "single"].includes(u.per)) continue;
    const max = Number(u.max);
    if (Number.isFinite(max) && max > 0 && Number(u.value) !== max) updates.push({ _id: it.id, "system.uses.value": max });
  }
  // prepared spells: fill the slots
  const book = actor.system?.attributes?.spells?.spellbooks?.primary;
  if (book?.inUse && !book.spontaneous) {
    for (let l = 0; l <= 9; l++) {
      const max = Number(book.spells?.[`spell${l}`]?.max ?? 0);
      if (!max) continue;
      const spells = actor.items.filter((i) => i.type === "spell" && i.system?.spellbook === "primary" && Number(i.system?.level) === l && !i.system?.domain && !i.getFlag(MOD, "key")?.startsWith("grim:"));
      if (!spells.length) continue;
      const counts = new Map(spells.map((s) => [s.id, 0]));
      for (let k = 0; k < max; k++) { const s = spells[k % spells.length]; counts.set(s.id, counts.get(s.id) + 1); }
      for (const [id, n] of counts) updates.push({ _id: id, "system.preparation.value": n, "system.preparation.max": n, "system.preparation.preparedAmount": n, "system.preparation.maxAmount": n });
    }
    for (const d of actor.items.filter((i) => i.type === "spell" && i.system?.domain)) updates.push({ _id: d.id, "system.preparation.value": 1, "system.preparation.max": 1 });
  }
  if (updates.length) { try { await actor.updateEmbeddedDocuments("Item", updates); } catch (e) { console.warn(`${MOD} | finalize`, e); } }
}

// ------------------------------------------------------------------ pre-combat & panel helpers
export const preCombatBuffs = (actor) => actor.items.filter((i) => i.type === "buff" && i.getFlag(MOD, "preCombat"));
export async function togglePreCombat(actor) {
  const list = preCombatBuffs(actor);
  if (!list.length) return ui.notifications.info(`${actor.name} has no pre-combat buffs.`);
  const turnOn = list.some((b) => !b.system.active);
  await actor.updateEmbeddedDocuments("Item", list.map((b) => ({ _id: b.id, "system.active": turnOn })));
  ui.notifications.info(`${actor.name}: pre-combat buffs ${turnOn ? "on" : "off"} (${list.length}).`);
}

// ------------------------------------------------------------------ companions
/** Which companions a plan earns. Single source for the wizard preview and for creation. */
export function companionPlan(plan, cls, play) {
  const out = [], L = plan.classes?.find((c) => c.id === cls.id)?.levels ?? plan.level;
  const ac = play.companions.animal[cls.id];
  const bond = plan.picks?.natureBond?.[0] ?? plan.picks?.huntersBond?.[0] ?? "Animal Companion";
  const eff = L + (ac?.levelOffset ?? 0);
  if (ac && eff >= 1 && (!["druid", "ranger"].includes(cls.id) || /companion/i.test(bond))) out.push({ kind: "animal", def: ac, label: ac.label, effLevel: eff });
  const fam = play.companions.familiar[cls.id];
  if (fam && (!fam.onlyIf || plan.options.some((o) => fam.onlyIf.endsWith(":" + o.name)))) out.push({ kind: "familiar", def: fam, label: fam.label });
  if (play.companions.eidolon[cls.id]) out.push({ kind: "eidolon", label: "Eidolon" });
  for (const n of Object.values(plan.spells?.chosen ?? {}).flat().filter((x) => play.summons[x]).slice(0, 3)) out.push({ kind: "summon", spell: n, label: `Summon sheet (${n})` });
  return out;
}

export async function createCompanions(actor, ctx, { pack = null, folder = null } = {}) {
  const { planner, plan, play } = ctx;
  const cls = planner.cls, made = [], notes = [];
  const L = plan.level;
  const mk = async (data) => { const a = await Actor.create(data, pack ? { pack } : {}); if (a) made.push(a); return a; };
  const baseFrom = async (names, label) => {
    const doc = await findActor(names);
    if (!doc) { notes.push(`${label}: none of ${[].concat(names).join(", ")} found in your bestiary compendiums.`); return null; }
    const d = doc.toObject(); delete d._id;
    d.name = `${actor.name}'s ${label} (${doc.name})`;
    d.folder = folder; d.prototypeToken = { ...(d.prototypeToken ?? {}), name: d.name, actorLink: false, disposition: actor.prototypeToken?.disposition ?? -1 };
    d.flags = { ...(d.flags ?? {}), [MOD]: { companionOf: actor.uuid, label } };
    return d;
  };
  const wanted = companionPlan(plan, cls, play);
  // animal companion / mount
  const animal = wanted.find((w) => w.kind === "animal");
  if (animal) {
    const d = await baseFrom(animal.def.creature, animal.label);
    if (d) {
      const eff = animal.effLevel;
      const [, bonusHD, na, sd, tricks] = play.companionTable[Math.min(20, eff) - 1];
      const clsItem = d.items.find((i) => i.type === "class");
      if (clsItem && bonusHD) clsItem.system.level = (Number(clsItem.system.level) || 2) + bonusHD;
      for (const ab of ["str", "dex"]) if (d.system?.abilities?.[ab]) d.system.abilities[ab].value = (Number(d.system.abilities[ab].value) || 10) + sd;
      d.items.push({ name: "Companion Advancement", type: "buff", img: "icons/creatures/mammals/wolf-howl-moon-gray.webp",
        system: { subType: "perm", active: true, changes: makeChanges([{ target: "nac", formula: String(na), type: "untyped" }], {}), description: { value: `<p>Effective druid level ${eff}: +${bonusHD} HD, +${na} natural armor, +${sd} Str/Dex, ${tricks} bonus trick(s). Link, Share Spells${eff >= 3 ? ", Evasion" : ""}${eff >= 6 ? ", Devotion" : ""}${eff >= 9 ? ", Multiattack" : ""}${eff >= 15 ? ", Improved Evasion" : ""}.</p>` } },
        flags: { [MOD]: { key: "companion-advancement" } } });
      await mk(d);
    }
  }
  // familiar
  const fam = wanted.find((w) => w.kind === "familiar");
  if (fam) {
    const d = await baseFrom(fam.def.creature, fam.label);
    if (d) {
      if (d.system?.abilities?.int) d.system.abilities.int.value = 5 + Math.ceil(L / 2);
      d.items.push({ name: "Familiar Abilities", type: "buff", img: "icons/creatures/birds/raptor-owl-flying-moon.webp",
        system: { subType: "perm", active: true, changes: makeChanges([{ target: "nac", formula: String(Math.ceil(L / 2)), type: "untyped" }], {}),
          description: { value: `<p>Master level ${L}. Hit points: half the master's. Uses the master's BAB and base saves (if better) and skill ranks. Alertness, improved evasion, share spells, empathic link${L >= 3 ? ", deliver touch spells" : ""}${L >= 5 ? ", speak with master" : ""}${L >= 11 ? ", spell resistance" : ""}.</p>` } },
        flags: { [MOD]: { key: "familiar-abilities" } } });
      await mk(d);
    }
  }
  // eidolon
  if (wanted.some((w) => w.kind === "eidolon")) {
    const hd = play.eidolonHD[L - 1];
    const sub = plan.picks?.eidolon?.[0] ?? "Eidolon";
    const outsider = findItemSync(null, ["Outsider"], { types: ["class"] });
    const items = [];
    const oc = outsider ? (await getDoc(outsider))?.toObject() : null;
    if (oc) { delete oc._id; oc.system.level = hd; items.push(oc); } else notes.push("Eidolon: 'Outsider' racial class not found; set its Hit Dice by hand.");
    for (const n of ["Claw", "Claw"]) { const at = await naturalAttack(n, "1d4", { img: "icons/creatures/claws/claw-bear-paw-swipe-gray.webp" }); if (at) items.push(at); }
    const inc = Math.floor(hd / 5);
    const abil = {}; for (const [k, v] of Object.entries(play.eidolonBase)) abil[k] = { value: v + (["str", "dex"].includes(k) ? inc : 0) };
    items.push({ name: "Eidolon Traits", type: "buff", img: "icons/magic/symbols/runes-star-pentagon-blue.webp",
      system: { subType: "perm", active: true, changes: makeChanges([{ target: "nac", formula: String(2 + 2 * Math.floor(hd / 3)), type: "untyped" }], {}),
        description: { value: `<p>${esc(sub)} eidolon (biped base form), ${hd} HD. Evolution pool: ${[0, 3, 4, 5, 5, 6, 7, 8, 9, 9, 10, 11, 12, 13, 13, 14, 15, 16, 17, 17, 18][L]} points — add evolutions by hand. Link, share spells, evasion${hd >= 5 ? ", ability increase" : ""}.</p>` } },
      flags: { [MOD]: { key: "eidolon-traits" } } });
    await mk({ name: `${actor.name}'s ${sub} Eidolon`, type: "npc", img: "icons/magic/symbols/runes-star-pentagon-blue.webp", folder,
      system: { abilities: abil, details: { biography: { value: `<p>Eidolon of ${esc(actor.name)}.</p>` } } }, items,
      prototypeToken: { name: `${sub} Eidolon`, actorLink: false, disposition: actor.prototypeToken?.disposition ?? -1, sight: { enabled: true, range: 60, visionMode: "darkvision" } },
      flags: { [MOD]: { companionOf: actor.uuid, label: "Eidolon" } } });
  }
  // summons
  for (const s of wanted.filter((w) => w.kind === "summon").map((w) => w.spell)) {
    const d = await baseFrom(play.summons[s], `Summon (${s})`);
    if (d) { d.name = `(Summon) ${d.name.split("(").pop().replace(")", "")}`; d.flags[MOD].summon = s; await mk(d); }
  }
  if (made.length) await actor.setFlag(MOD, "companions", made.map((a) => ({ uuid: a.uuid, name: a.name })));
  return { made, notes };
}

/** What the play-ready pass will add (for the wizard preview). */
export function playPreview(plan, planner, play) {
  if (!plan || !play) return null;
  const cls = planner.cls;
  const chosen = (plan.spellbooks ?? [plan.spells]).flatMap((b) => Object.values(b?.chosen ?? {}).flat()).map(norm);
  const lvlOf = (id) => plan.classes?.find((c) => c.id === id)?.levels ?? (id === cls.id ? plan.level : 0);
  const classBuffs = play.classBuffs.filter((b) => lvlOf(b.class) >= (b.minLevel ?? 1) && lvlOf(b.class) > 0).map((b) => b.name);
  const spellBuffs = play.spellBuffs.filter((b) => chosen.includes(norm(b.name)));
  const comps = companionPlan(plan, cls, play).map((c) => c.label);
  const attacks = [];
  if (lvlOf("monk")) attacks.push("Unarmed Strike");
  if (lvlOf("magus")) attacks.push("Spellstrike combos");
  if (plan.feats.some((f) => norm(f.name) === "furious focus")) attacks.push("Furious Focus option");
  return {
    buffs: [...classBuffs, ...spellBuffs.map((b) => b.name)], preCombat: spellBuffs.filter((b) => b.preCombat).map((b) => b.name),
    companions: comps.slice(0, 5), attacks, archetype: plan.archetype?.name ?? null
  };
}
