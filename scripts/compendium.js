// Index of every Item in compendiums (system packs first) and in the world.
import { MOD } from "./const.js";
import { norm, baseName, compact, sortedWords } from "./util.js";

const STATE = { index: null, byUuid: new Map(), building: null, desc: new Map(), descLoaded: new Set() };

function addKey(map, key, entry) {
  if (!key) return;
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(entry);
}

function makeEntry(e, pack) {
  return {
    uuid: e.uuid ?? (pack ? `Compendium.${pack.collection}.Item.${e._id}` : e.uuid),
    id: e._id, pack: pack?.collection ?? "world", name: e.name, type: e.type,
    subType: e.system?.subType ?? null,
    tags: (e.system?.tags ?? []).map((t) => (Array.isArray(t) ? t[0] : t)).filter(Boolean).map(String),
    classes: [].concat(e.system?.associations?.classes ?? []).flat().map(String),
    learnedAt: e.system?.learnedAt ?? null,
    system: pack?.metadata?.packageType === "system", world: !pack, module: pack?.metadata?.packageName === MOD || pack?.metadata?.name?.startsWith?.("npc-forge")
  };
}

/** Every item is reachable by exact name, name without (Ex)/(Su), compact form and sorted words. */
function addKeys(map, name, entry) {
  const n = norm(name);
  addKey(map, n, entry);
  const b = baseName(name);
  if (b !== n) addKey(map, b, entry);
  addKey(map, "~c:" + compact(name), entry);
  addKey(map, "~s:" + sortedWords(name), entry);
}
const GEAR = ["weapon", "equipment", "consumable", "loot", "container", "implant"];

export async function buildIndex(force = false) {
  if (STATE.index && !force) return STATE.index;
  if (STATE.building && !force) return STATE.building;
  STATE.building = (async () => {
    const map = new Map();
    STATE.byUuid = new Map();
    for (const pack of game.packs) {
      if (pack.documentName !== "Item") continue;
      let idx;
      try {
        idx = await pack.getIndex({ fields: ["type", "system.subType", "system.tags", "system.associations", "system.learnedAt"] });
      } catch (e) { console.warn(`${MOD} | index failed`, pack.collection, e); continue; }
      for (const e of idx) {
        const entry = makeEntry(e, pack);
        STATE.byUuid.set(entry.uuid, entry);
        addKeys(map, e.name, entry);
      }
    }
    for (const it of game.items ?? []) {
      const entry = makeEntry({ _id: it.id, uuid: it.uuid, name: it.name, type: it.type, system: it.system }, null);
      STATE.byUuid.set(entry.uuid, entry);
      addKeys(map, it.name, entry);
    }
    STATE.index = map;
    return map;
  })();
  return STATE.building;
}

export const entryByUuid = (uuid) => STATE.byUuid.get(uuid) ?? null;

const rank = (e) => (e.module ? 4 : e.world ? 3 : e.system ? 2 : 1);

/**
 * Find an item by one or several candidate names. Matching order: exact, without (Ex)/(Su), without parentheses,
 * compact ("Short Sword" = "Shortsword"), sorted words ("Longbow, Composite" = "Composite Longbow"), and for gear
 * the shortest name that starts with the request ("Studded Leather" → "Studded Leather Armor").
 * The returned entry carries matchedAs when the compendium name differs from the request.
 */
export function findItemSync(idx, names, { types = null, subType = null, preferModule = false } = {}) {
  idx ??= STATE.index;
  if (!idx) return null;
  const score = (e) => (e.module ? (preferModule ? 5 : 0) : rank(e));
  const pickFrom = (list) => {
    if (types) list = list.filter((e) => types.includes(e.type));
    if (!list.length) return null;
    if (subType) { const sub = list.filter((e) => [].concat(subType).includes(e.subType)); if (sub.length) list = sub; }
    return [...list].sort((a, b) => score(b) - score(a))[0];
  };
  const tag = (e, raw) => (e ? { ...e, matchedAs: norm(e.name) === norm(raw) ? null : e.name } : null);
  for (const raw of [].concat(names).filter(Boolean)) {
    const keys = [norm(raw), baseName(raw)];
    if (raw.includes("(")) keys.push(norm(raw.replace(/\s*\(.*?\)\s*/g, " ")));
    keys.push("~c:" + compact(raw), "~s:" + sortedWords(raw));
    for (const k of keys) { const hit = pickFrom(idx.get(k) ?? []); if (hit) return tag(hit, raw); }
    if (types && types.every((t) => GEAR.includes(t))) {
      const c = compact(raw);
      let best = null;
      for (const [k, list] of idx) {
        if (!k.startsWith("~c:" + c) || k.length > c.length + 3 + 12) continue;
        const hit = pickFrom(list);
        if (hit && (!best || hit.name.length < best.name.length)) best = hit;
      }
      if (best) return tag(best, raw);
    }
  }
  return null;
}

export function entriesOfType(type, subType = null) {
  const out = new Map();
  for (const list of STATE.index?.values() ?? []) for (const e of list) {
    if (e.type !== type) continue;
    if (subType && ![].concat(subType).includes(e.subType)) continue;
    const k = norm(e.name);
    if (!out.has(k) || rank(e) > rank(out.get(k))) out.set(k, e);
  }
  return [...out.values()];
}

/** Loads descriptions (for prerequisite parsing) of every pack that holds feats. */
export async function loadDescriptions(types = ["feat"]) {
  for (const pack of game.packs) {
    if (pack.documentName !== "Item" || STATE.descLoaded.has(pack.collection)) continue;
    const idx = pack.index;
    if (!idx?.some?.((e) => types.includes(e.type))) continue;
    try {
      const full = await pack.getIndex({ fields: ["type", "system.description.value"] });
      for (const e of full) if (types.includes(e.type)) STATE.desc.set(e.uuid ?? `Compendium.${pack.collection}.Item.${e._id}`, e.system?.description?.value ?? "");
      STATE.descLoaded.add(pack.collection);
    } catch (e) { console.warn(`${MOD} | descriptions failed`, pack.collection, e); }
  }
  for (const it of game.items ?? []) if (types.includes(it.type)) STATE.desc.set(it.uuid, it.system?.description?.value ?? "");
}
export const descriptionOf = (entry) => (entry ? STATE.desc.get(entry.uuid) ?? null : null);

export async function getDoc(entry) {
  if (!entry) return null;
  try { return await fromUuid(entry.uuid); } catch { return null; }
}

/** Suggestions for the review screen: compact substring match, ignoring "+1"/"masterwork". */
export function search(text, { types = null, limit = 12 } = {}) {
  const q = compact(String(text).replace(/^(\+\d+|masterwork|mwk)\s+/i, "").replace(/\s*\+\d+$/, ""));
  if (q.length < 3 || !STATE.index) return [];
  const out = new Map();
  for (const [k, list] of STATE.index) {
    if (!k.startsWith("~c:") || !k.includes(q)) continue;
    const e = list.find((x) => !types || types.includes(x.type));
    if (e) out.set(e.name, e);
    if (out.size >= limit * 3) break;
  }
  return [...out.values()].sort((a, b) => (compact(a.name).startsWith(q) ? 0 : 1) - (compact(b.name).startsWith(q) ? 0 : 1) || a.name.length - b.name.length).slice(0, limit);
}
