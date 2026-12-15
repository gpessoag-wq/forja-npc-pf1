// Data loading: classes, races, premades, names, guides; custom overrides; combined ratings.
import { MOD, RATINGS, scoreToRating } from "./const.js";
import { baseName } from "./util.js";

let BUILTIN = null;
const RATING_CACHE = new Map();

async function loadJSON(path) {
  const r = await fetch(`modules/${MOD}/${path}`, { cache: "no-cache" });
  if (!r.ok) throw new Error(`Could not load ${path}`);
  return r.json();
}

export async function loadBuiltin(force = false) {
  if (BUILTIN && !force) return BUILTIN;
  const [classes, races, premades, names, guideIndex, play, featNotes, dips] = await Promise.all([
    loadJSON("data/classes.json"), loadJSON("data/races.json"), loadJSON("data/premades.json"),
    loadJSON("data/names.json"), loadJSON("data/guides/index.json"), loadJSON("data/playready.json"), loadJSON("data/featnotes.json"), loadJSON("data/dips.json")
  ]);
  const guides = await Promise.all(guideIndex.map((g) => loadJSON(`data/guides/${g.id}.json`).catch(() => null)));
  BUILTIN = { classes, races, premades, names, play, featNotes, dips, guides: guides.filter(Boolean) };
  RATING_CACHE.clear();
  return BUILTIN;
}

export function getCustom() {
  const c = game.settings.get(MOD, "customData") ?? {};
  return { classes: c.classes ?? {}, races: c.races ?? {}, guides: c.guides ?? {}, disabled: c.disabled ?? [] };
}
/** Every write goes through here so open windows can refresh (hook "forja-npc-pf1.dataChanged"). */
export async function setCustom(data) { RATING_CACHE.clear(); await game.settings.set(MOD, "customData", data); Hooks.callAll(`${MOD}.dataChanged`); }

export function getSavedBuilds() { return game.settings.get(MOD, "savedBuilds") ?? {}; }
export async function saveBuild(build) {
  const all = getSavedBuilds();
  all[build.id] = build;
  await game.settings.set(MOD, "savedBuilds", all);
  Hooks.callAll(`${MOD}.dataChanged`);
}
export async function deleteSavedBuild(id) {
  const all = getSavedBuilds(); delete all[id];
  await game.settings.set(MOD, "savedBuilds", all);
  Hooks.callAll(`${MOD}.dataChanged`);
}

/** Everything merged: built-in + custom + saved builds attached to their class. */
export async function getData() {
  const b = await loadBuiltin();
  const c = getCustom();
  const classes = new Map(b.classes.map((x) => [x.id, { ...x, _source: "built-in" }]));
  for (const [id, x] of Object.entries(c.classes)) classes.set(id, { ...x, id, _source: classes.has(id) ? "customized" : "imported" });
  for (const id of c.disabled) classes.delete(id);
  const saved = getSavedBuilds();
  for (const sb of Object.values(saved)) {
    const cls = classes.get(sb.classId);
    if (cls) cls.builds = [...(cls.builds ?? []).filter((x) => x.id !== sb.id), { ...sb, _saved: true }];
  }
  const races = new Map(b.races.map((x) => [x.id, { ...x, _source: "built-in" }]));
  for (const [id, x] of Object.entries(c.races)) races.set(id, { ...x, id, _source: races.has(id) ? "customized" : "imported" });
  const guides = new Map(b.guides.map((g) => [g.id, { ...g, _source: "built-in" }]));
  for (const [id, g] of Object.entries(c.guides)) guides.set(id, { ...g, id, _source: guides.has(id) ? "customized" : "imported" });
  return {
    classes: [...classes.values()].sort((a, b) => a.name.localeCompare(b.name)),
    races: [...races.values()].sort((a, b) => a.name.localeCompare(b.name)),
    guides: [...guides.values()],
    premades: b.premades, names: b.names, play: b.play, featNotes: b.featNotes ?? {}, dips: b.dips ?? { dips: [], noDip: [] }
  };
}

/**
 * Combined ratings for one class.
 * returns { byName: Map(normName → {name, rating, score, sources:[{guide, rating, category, level}], categories:Set, levels:Set}) }
 */
export function combinedRatings(data, cls) {
  if (!cls) return { byName: new Map() };
  const key = cls.id + "|" + data.guides.length;
  if (RATING_CACHE.has(key)) return RATING_CACHE.get(key);
  const byName = new Map();
  const add = (name, rating, guide, category, level = null) => {
    if (!name || !RATINGS[rating]) return;
    const k = baseName(name);
    if (!byName.has(k)) byName.set(k, { name, sources: [], categories: new Set(), levels: new Set() });
    const e = byName.get(k);
    e.sources.push({ guide, rating, category, level });
    e.categories.add(category);
    if (level !== null && level !== undefined) e.levels.add(Number(level));
  };
  const coreLabel = "Core notes";
  for (const f of cls.feats ?? []) add(f.name, f.rating, coreLabel, "feat");
  for (const f of cls.traits ?? []) add(f.name, f.rating, coreLabel, "trait");
  for (const f of cls.archetypes ?? []) add(f.name, f.rating, coreLabel, "archetype");
  for (const [lvl, list] of Object.entries(cls.spells ?? {})) for (const s of list) add(s.name, s.rating, coreLabel, "spell", lvl);
  for (const g of data.guides) {
    if (!g.classes?.includes(cls.id)) continue;
    for (const it of g.items ?? []) add(it.name, it.rating, g.title, it.category, it.level ?? null);
  }
  // Feats no class guide rates: the Forge's own notes for the class's roles, then other classes' guides (one step lower, at most Blue).
  const roles = new Set(["all", ...(cls.roles ?? [])]);
  const noteFits = (n) => n.roles.some((r) => roles.has(r)) && (!n.classes || n.classes.includes(cls.id)) && (!n.caster || !!cls.caster);
  for (const [name, n] of Object.entries(data.featNotes ?? {})) {
    if (byName.has(baseName(name)) || !noteFits(n)) continue;
    add(name, n.rating, "Forge notes (general, by role)", "feat");
    byName.get(baseName(name)).forgeNote = n.note;
  }
  const others = new Map();
  for (const g of data.guides) {
    if (g.classes?.includes(cls.id) || g.classes?.includes("_any")) continue;
    for (const it of g.items ?? []) {
      if (it.category !== "feat" || !RATINGS[it.rating] || byName.has(baseName(it.name))) continue;
      const note = data.featNotes?.[it.name];
      if (note && !noteFits(note)) continue; // known to be for other roles or classes
      const k = baseName(it.name);
      if (!others.has(k)) others.set(k, { name: it.name, scores: [] });
      others.get(k).scores.push(RATINGS[it.rating].score);
    }
  }
  // guides written for any class (a theme, e.g. item mastery feats): one step lower, only where nothing above rated the feat
  for (const g of data.guides.filter((x) => x.classes?.includes("_any"))) for (const it of g.items ?? []) {
    if (!RATINGS[it.rating] || byName.has(baseName(it.name))) continue;
    const note = data.featNotes?.[it.name];
    if (note && !noteFits(note)) continue;
    add(it.name, scoreToRating(Math.max(0, RATINGS[it.rating].score - 1)), `${g.title} (general)`, it.category, it.level ?? null);
  }
  for (const o of others.values()) {
    if (o.scores.length < 2) continue; // one guide of another class is not enough evidence
    const sc = Math.min(3, Math.max(0, o.scores.reduce((a, b) => a + b, 0) / o.scores.length - 1));
    add(o.name, scoreToRating(sc), `Other class guides (${o.scores.length})`, "feat");
  }
  for (const e of byName.values()) {
    const notes = (cls.feats ?? []).concat(cls.traits ?? [], cls.archetypes ?? []).find((f) => baseName(f.name) === baseName(e.name))?.note ?? "";
    e.note = notes || e.forgeNote || "";
    e.score = e.sources.reduce((a, s) => a + RATINGS[s.rating].score, 0) / e.sources.length;
    e.rating = scoreToRating(e.score);
  }
  const out = { byName };
  RATING_CACHE.set(key, out);
  return out;
}

export function ratingOf(ratings, name) {
  return ratings?.byName?.get(baseName(name)) ?? null;
}

/** Rated names in a category list, best first. */
export function ratedNames(ratings, categories, { level = null } = {}) {
  const out = [];
  for (const e of ratings.byName.values()) {
    if (categories && ![...e.categories].some((c) => categories.includes(c))) continue;
    if (level !== null && e.levels.size && !e.levels.has(Number(level))) continue;
    if (level !== null && !e.levels.size) continue;
    out.push(e);
  }
  return out.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}

/** Import JSON: class guide, rating guide, race, arrays or {classes,races,guides}. */
/** A single build (saved or exported): has a class and a plan, but no builds of its own. */
const isBuild = (x) => !!x?.classId && !("builds" in x) && (Array.isArray(x.feats) || Array.isArray(x.progression));

export async function importObject(obj) {
  const c = getCustom();
  let n = 0;
  const builds = [];
  const put = (x) => {
    if (!x?.id) throw new Error("Object without an 'id'.");
    if (isBuild(x)) { builds.push(x); n++; return; }
    if (Array.isArray(x.items) && x.title) c.guides[x.id] = x;
    else if (("mods" in x || "flexible" in x) && !("builds" in x)) c.races[x.id] = x;
    else c.classes[x.id] = x;
    c.disabled = c.disabled.filter((d) => d !== x.id);
    n++;
  };
  if (Array.isArray(obj)) obj.forEach(put);
  else if (obj.classes || obj.races || obj.guides || obj.builds) [...(obj.classes ?? []), ...(obj.races ?? []), ...(obj.guides ?? []), ...(obj.builds ?? [])].forEach(put);
  else put(obj);
  if (builds.length) {
    const all = getSavedBuilds();
    for (const b of builds) all[b.id] = { ...b, id: b.id.startsWith("saved-") ? b.id : `saved-${b.id}` };
    await game.settings.set(MOD, "savedBuilds", all);
  }
  await setCustom(c);
  return n;
}
