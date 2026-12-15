// Level-by-level planner: feats, class options, ability increases, HP, skills, spells, cascade with locks.
import { ABILS, ABILITY_METHODS, POINT_COST, RATINGS } from "./const.js";
import { norm, baseName, mulberry32, learnedPairs } from "./util.js";
const bare = (n) => norm(n).replace(/\s*\(.*\)\s*$/, "");
const hasName = (set, n) => set.has(norm(n)) || set.has(bare(n));
const ordinal = (n) => `${n}${n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"}`;
const FALLBACK_FEATS = ["Toughness", "Iron Will", "Improved Initiative", "Lightning Reflexes", "Great Fortitude", "Dodge", "Combat Reflexes", "Alertness", "Skill Focus", "Weapon Focus", "Blind-Fight", "Endurance", "Run"];
import { buildIndex, findItemSync, loadDescriptions, descriptionOf, getDoc, entryByUuid, entriesOfType } from "./compendium.js";
import { prereqsFor, evaluate } from "./prereq.js";
import { isRemoved, freeGrantsAt, NEW_FEAT_MAP, NEW_FEATS } from "./feattax.js";
import { combinedRatings, ratedNames, ratingOf } from "./data.js";
import { archetypeDef, applyArchetypeToPlan } from "./playready.js";

// ------------------------------------------------------------------ rules helpers
export const mod = (s) => Math.floor((Number(s) - 10) / 2);
export function pointCost(base) { let t = 0; for (const a of ABILS) t += POINT_COST[base[a]] ?? NaN; return t; }
/** Point budget of a method (null for fixed arrays). */
export function pbBudget(method, custom = 20) {
  const m = ABILITY_METHODS[method];
  return m?.custom ? Math.max(0, Number(custom) || 0) : m?.pb ?? null;
}

/** Array for a method; a custom budget starts from the best preset that fits and spends the rest in priority order. */
function methodArray(method, custom) {
  const m = ABILITY_METHODS[method];
  if (!m?.custom) return [...(m?.array ?? ABILITY_METHODS.pb20.array)];
  const budget = pbBudget(method, custom);
  const presets = Object.values(ABILITY_METHODS).filter((x) => x.pb != null && x.pb <= budget).sort((a, b) => b.pb - a.pb);
  const arr = [...(presets[0]?.array ?? [10, 10, 10, 10, 10, 10])];
  const cost = () => arr.reduce((t, v) => t + POINT_COST[v], 0);
  for (let guard = 0; guard < 60; guard++) {
    const i = arr.findIndex((v) => v < 18 && cost() - POINT_COST[v] + POINT_COST[v + 1] <= budget);
    if (i < 0) break;
    arr[i]++;
  }
  return arr.sort((a, b) => b - a);
}

export function assignArray(priority, method, custom) {
  const arr = methodArray(method, custom);
  const order = [...new Set([...(priority ?? []), ...ABILS])].slice(0, 6);
  const out = {}; order.forEach((a, i) => (out[a] = arr[i])); return out;
}

/** Racial modifier values of a fixed-modifier race, highest first (e.g. [2, 2, -2]). Flexible races (human…) have none. */
export const racialValues = (race) => (race && !race.flexible ? Object.values(race.mods ?? {}).sort((a, b) => b - a) : []);

/** House rule "free racial modifiers": a list of abilities, one per value of racialValues(race), all different. */
export function validRacialAssign(race, assign) {
  const vals = racialValues(race);
  return Array.isArray(assign) && assign.length === vals.length && assign.every((a) => ABILS.includes(a)) && new Set(assign).size === assign.length;
}

/** Bonuses to the build's top abilities, penalties to the ones it needs least. */
export function autoRacialAssign(race, priority) {
  const vals = racialValues(race), order = [...new Set([...(priority ?? []), ...ABILS])];
  const used = new Set(), out = [];
  for (const v of vals) {
    const list = v >= 0 ? order : [...order].reverse();
    const a = list.find((x) => !used.has(x));
    used.add(a); out.push(a);
  }
  return out;
}

export function racialMods(race, flex, assign = null) {
  const out = Object.fromEntries(ABILS.map((a) => [a, 0]));
  if (!race) return out;
  if (race.flexible) out[ABILS.includes(flex) ? flex : "str"] += 2;
  else if (assign && validRacialAssign(race, assign)) racialValues(race).forEach((v, i) => (out[assign[i]] += v));
  else for (const [k, v] of Object.entries(race.mods ?? {})) out[k] += v;
  return out;
}
export function babAt(type, L) { return type === "high" ? L : type === "med" ? Math.floor((L * 3) / 4) : Math.floor(L / 2); }
/** Base save of one class. Prestige classes: good +1 at 1st (ceil(L/2)), poor floor((L+1)/3). */
export const saveBase = (good, L, prestige = false) => (L <= 0 ? 0 : prestige ? (good ? Math.ceil(L / 2) : Math.floor((L + 1) / 3)) : good ? 2 + Math.floor(L / 2) : Math.floor(L / 3));
const aliasesOf = (cls) => {
  const out = new Set();
  for (const n of [cls.id, cls.name, ...(cls.compendiumName ?? [])]) { out.add(norm(n)); out.add(norm(n).replace(/\s*\(.*\)$/, "")); }
  return out;
};
export function maxSpellLevel(prog, L) {
  switch (prog) {
    case "full": return Math.min(9, Math.ceil(L / 2));
    case "fullSpont": return L < 4 ? 1 : Math.min(9, Math.floor(L / 2));
    case "six": return Math.min(6, Math.floor((L + 2) / 3));
    case "four": return L < 4 ? 0 : Math.min(4, Math.floor((L - 1) / 3));
    default: return -1;
  }
}
export function autoRaceRating(race, cls) {
  const w = { gold: 3, blue: 2, green: 1, orange: 0, red: -0.5 };
  const weights = Object.fromEntries(ABILS.map((a) => [a, w[cls?.abilities?.[a]] ?? 0.5]));
  let score = 0;
  if (race.flexible) score = Math.max(...Object.values(weights)) + 1;
  else for (const [k, v] of Object.entries(race.mods ?? {})) score += (v * weights[k]) / 2;
  const key = ABILS.filter((a) => cls?.abilities?.[a] === "gold");
  if (!race.flexible && key.length) {
    if (key.some((a) => (race.mods?.[a] ?? 0) < 0)) return "red";
    if (!key.some((a) => (race.mods?.[a] ?? 0) > 0)) score = Math.min(score, 2);
  }
  return score >= 3.5 ? "blue" : score >= 2 ? "green" : score >= 0.5 ? "orange" : "red";
}

/** Class info from the compendium, with JSON fallbacks. */
async function loadClassInfo(cls) {
  const info = {
    hd: cls.hd ?? 8, bab: cls.bab ?? "med", skillRanks: cls.skillRanks ?? 2,
    saves: Object.fromEntries(["fort", "ref", "will"].map((s) => [s, (cls.goodSaves ?? []).includes(s)])),
    classSkills: new Set(cls.classSkills ?? []), features: [], entry: null, found: false, tag: null, prestige: !!cls.prestige
  };
  // classes defined by the module (3.5 adaptations): features come from the data, with their text and effects
  if (cls.adapted) {
    info.tag = cls.tag ?? cls.id;
    info.features = (cls.features ?? []).map((f) => ({ level: f.level, name: f.name, text: f.text, changes: f.changes, adapted: true, classId: cls.id }));
    return info;
  }
  await buildIndex();
  const entry = findItemSync(null, cls.compendiumName ?? [cls.name], { types: ["class"] });
  info.entry = entry;
  const doc = await getDoc(entry);
  if (doc) {
    const s = doc.system;
    info.found = true;
    info.tag = s.tag ?? null;
    info.hd = Number(s.hd) || info.hd;
    info.bab = s.bab || info.bab;
    info.skillRanks = Number(s.skillsPerLevel) || info.skillRanks;
    if (s.savingThrows) for (const k of ["fort", "ref", "will"]) if (s.savingThrows[k]?.value) info.saves[k] = s.savingThrows[k].value === "high";
    if (s.classSkills) { const cs = Object.entries(s.classSkills).filter(([, v]) => v).map(([k]) => k); if (cs.length) info.classSkills = new Set(cs); }
    const assoc = s.links?.classAssociations ?? [];
    for (const a of assoc) {
      let uuid = a.uuid ?? (a.compendium && a.id ? `Compendium.${a.compendium}.Item.${a.id}` : a.id);
      if (uuid && /^Compendium\.[^.]+\.[^.]+\.[^.]+$/.test(uuid) && !uuid.includes(".Item.")) uuid = uuid.replace(/^(Compendium\.[^.]+\.[^.]+)\.([^.]+)$/, "$1.Item.$2");
      const e = entryByUuid(uuid);
      const name = e?.name ?? a.name ?? null;
      if (name) info.features.push({ level: Number(a.level) || 1, name, uuid });
    }
    info.features.sort((a, b) => a.level - b.level);
  }
  return info;
}

// ------------------------------------------------------------------ planner
export class Planner {
  constructor(data) { this.data = data; }

  async prepare(state) {
    this.cls = this.data.classes.find((c) => c.id === state.classId) ?? null;
    this.race = this.data.races.find((r) => r.id === state.raceId) ?? null;
    this.build = this.cls?.builds?.find((b) => b.id === state.buildId) ?? null;
    this.role = state.role || null;
    await buildIndex();
    await loadDescriptions(["feat"]);
    this.clsMap = new Map(this.data.classes.map((c) => [c.id, c]));
    this.infos = new Map();
    for (const id of this.classIdsFor(state)) {
      const c = this.clsMap.get(id);
      if (c) this.infos.set(id, await loadClassInfo(c));
    }
    this.info = this.cls ? this.infos.get(this.cls.id) : null;
    this.ratingsBy = new Map();
    this.ratings = combinedRatings(this.data, this.cls);
    this.prereqCache = new Map();
    // name sets for the prerequisite parser
    const classes = new Set();
    for (const c of this.data.classes) for (const n of [c.id, c.name, ...(c.compendiumName ?? [])]) { classes.add(norm(n)); classes.add(norm(n).replace(/\s*\(.*\)$/, "")); }
    this.aliasesBy = new Map([...this.clsMap.values()].map((c) => [c.id, aliasesOf(c)]));
    const races = new Map(this.data.races.map((r) => [norm(r.name), r.id]));
    for (const r of this.data.races) races.set(norm(r.name) + "s", r.id);
    this.ctxNames = {
      classes, races,
      isFeat: (n) => !!findItemSync(null, n, { types: ["feat"], subType: "feat" }) || NEW_FEAT_MAP.has(norm(n)),
      isOption: (n) => !!findItemSync(null, n, { types: ["feat"] })
    };
    this.ratedFeatCandidates = ratedNames(this.ratings, ["feat", "other"])
      .filter((e) => RATINGS[e.rating].score >= 2)
      .map((e) => ({ ...e, entry: findItemSync(null, e.name, { types: ["feat"], subType: "feat" }) }))
      .filter((e) => e.entry);
    this.prepared = true;
  }

  featEntry(name) { return findItemSync(null, name, { types: ["feat"], subType: "feat", preferModule: this.featTax && NEW_FEAT_MAP.has(norm(name)) }); }
  optionEntry(name) { return findItemSync(null, name, { types: ["feat"] }); }

  groupsFor(name, entry) {
    const k = norm(name) + "|" + (this.featTax ? 1 : 0);
    if (!this.prereqCache.has(k)) this.prereqCache.set(k, prereqsFor(name, descriptionOf(entry), this.ctxNames, this.featTax));
    return this.prereqCache.get(k);
  }

  checkFeat(name, ctx, filter = null) {
    if (!name) return { ok: false, missing: ["empty"], unchecked: [], missingFeats: [] };
    if (this.featTax && isRemoved(name)) return { ok: false, missing: ["Granted for free by the feat-tax rule"], unchecked: [], missingFeats: [], removed: true };
    const entry = this.featEntry(name);
    if (filter && entry) {
      if (filter.names && !filter.names.some((n) => norm(n) === norm(name))) return { ok: false, missing: ["Not allowed for this bonus feat"], unchecked: [], missingFeats: [], entry };
      if (filter.tags && entry.tags.length && !entry.tags.some((t) => filter.tags.some((f) => norm(f) === norm(t)))) return { ok: false, missing: [`Must be a ${filter.tags.join("/")} feat`], unchecked: [], missingFeats: [], entry };
    }
    const r = evaluate(this.groupsFor(name, entry), ctx);
    return { ...r, entry, found: !!entry || NEW_FEAT_MAP.has(norm(name)) };
  }

  checkOption(name, ctx) {
    const entry = this.optionEntry(name);
    const r = evaluate(this.groupsFor(name, entry), ctx);
    return { ...r, entry, found: !!entry };
  }

  abilitiesAt(s, L) {
    const rm = racialMods(this.race, s.flexAbility, s.flexRacial ? s.racialAssign : null);
    const out = {};
    for (const a of ABILS) out[a] = (Number(s.base?.[a]) || 10) + rm[a];
    for (let l = 4; l <= L; l += 4) { const a = s.increases?.[l] ?? this.priority()[0]; out[a] += 1; }
    return out;
  }

  priority() {
    if (this.build?.priority) return this.build.priority;
    const w = { gold: 4, blue: 3, green: 2, orange: 1, red: 0 };
    const ab = this.cls?.abilities ?? {};
    return [...ABILS].sort((a, b) => (w[ab[b]] ?? 1) - (w[ab[a]] ?? 1));
  }

  /** Feat slots gained at character level L, where the level taken is class level `cl` of `cls`. */
  featSlotsAt(L, cls = this.cls, cl = L) {
    const slots = [];
    if (L % 2 === 1) slots.push({ id: `g${L}`, kind: "general", label: "Feat" });
    if (L === 1 && this.race?.bonusFeat) slots.push({ id: "r1", kind: "racial", label: `${this.race.name} bonus feat` });
    if (cls?.bonusFeats?.levels?.includes(cl)) slots.push({ id: `b${L}`, kind: "bonus", label: cls.bonusFeats.label, filter: cls.bonusFeats.filter ?? null });
    return slots;
  }

  // ---------------------------------------------------------------- multiclass
  /** Every class the state may use (to load their compendium data before planning). */
  classIdsFor(s) {
    const ids = new Set([s.classId, ...(this.build?.progression ?? []).map((p) => p[0]), ...(s.progression ?? []).map((p) => p[0]), ...Object.values(s.levelClass ?? {})]);
    return [...ids].filter((id) => id && this.clsMap.has(id));
  }

  /** Class taken at each character level (1–20): the build's progression, your per-level changes, prestige caps. */
  classSeq(s) {
    const base = this.cls?.id;
    const prog = s.progression ?? this.build?.progression ?? [[base, 20]];
    const seq = [];
    for (const [id, n] of prog) for (let i = 0; i < n && seq.length < 20; i++) seq.push(this.infos.has(id) ? id : base);
    const count = (id, upTo) => seq.slice(0, upTo).filter((x) => x === id).length;
    while (seq.length < 20) {
      const last = seq.at(-1) ?? base;
      seq.push(count(last, seq.length) < (this.clsMap.get(last)?.maxLevel ?? 20) ? last : base);
    }
    for (const [L, id] of Object.entries(s.levelClass ?? {})) if (this.infos.has(id) && L >= 1 && L <= 20) seq[L - 1] = id;
    if (s.allowAdapted === false) for (let i = 0; i < 20; i++) if (this.clsMap.get(seq[i])?.adapted) seq[i] = base;
    for (let i = 0; i < 20; i++) if (count(seq[i], i + 1) > (this.clsMap.get(seq[i])?.maxLevel ?? 20)) seq[i] = base;
    return seq;
  }

  /** What a character described by ctx still lacks to enter a prestige class (empty = may enter). */
  entryMissing(cls, ctx, ignoreSetting = false) {
    const r = cls.requirements ?? {};
    const miss = [];
    if (r.bab && ctx.bab < r.bab) miss.push(`base attack bonus +${r.bab}`);
    for (const [k, n] of Object.entries(r.skills ?? {})) if ((ctx.skills?.[k] ?? 0) < n) miss.push(`${n} ranks in ${k}`);
    for (const f of r.feats ?? []) if (!hasName(ctx.feats, f) && !(this.featTax && isRemoved(f))) miss.push(f);
    for (const kind of ["arcane", "divine", "psychic", "any"]) if (r.spells?.[kind] && (ctx.spellLevel?.[kind] ?? -1) < r.spells[kind]) miss.push(`cast ${ordinal(r.spells[kind])}-level ${kind === "any" ? "" : kind + " "}spells`.replace("  ", " "));
    if (r.casterLevel && ctx.casterLevel < r.casterLevel) miss.push(`caster level ${r.casterLevel}`);
    for (const [id, n] of Object.entries(r.classLevels ?? {})) if ((ctx.levelsById?.[id] ?? 0) < n) miss.push(`${n} level(s) of ${this.clsMap.get(id)?.name ?? id}`);
    if (r.races?.length && this.race && !r.races.includes(this.race.id)) miss.push(`race: ${r.races.join(" or ")}`);
    if (r.story?.length && !ignoreSetting && !this.storyOk?.[cls.id]) miss.push(`story requirements to confirm (${r.story.join("; ")})`);
    return miss;
  }

  ratingsFor(cls) {
    if (!cls || cls.id === this.cls?.id) return this.ratings;
    if (!this.ratingsBy.has(cls.id)) this.ratingsBy.set(cls.id, combinedRatings(this.data, cls));
    return this.ratingsBy.get(cls.id);
  }

  hpAt(s, L, hd) {
    if (L === 1) return hd;
    if (s.hpMode === "max") return hd;
    if (s.hpMode === "roll") {
      s.hpRolls ??= {};
      if (!s.hpRolls[L]) s.hpRolls[L] = 1 + Math.floor(Math.random() * hd);
      return s.hpRolls[L];
    }
    return hd / 2 + 1;
  }

  /** Favored class: chosen in the Concept step, else the class with the most levels. */
  favoredClass(s, seq) {
    if (s.favoredClass && seq.includes(s.favoredClass)) return s.favoredClass;
    const n = {}; for (const id of seq) n[id] = (n[id] ?? 0) + 1;
    return Object.entries(n).sort((a, b) => b[1] - a[1])[0]?.[0] ?? this.cls?.id;
  }

  skillPlan(s, seq = this.classSeq(s).slice(0, Math.max(1, Math.min(20, Number(s.level) || 1)))) {
    const fav = this.favoredClass(s, seq);
    const classSkills = new Set();
    for (const id of new Set(seq)) for (const k of this.infos.get(id)?.classSkills ?? []) classSkills.add(k);
    let total = 0;
    seq.forEach((id, i) => {
      const info = this.infos.get(id), L = i + 1;
      const int = this.abilitiesAt(s, L).int;
      total += Math.max(1, (info?.skillRanks ?? 2) + mod(int)) + (this.race?.bonusSkill ? 1 : 0) + (s.favored === "skill" && id === fav ? 1 : 0);
    });
    if (s.skillsManual && s.skills) return { ranks: { ...s.skills }, total, classSkills };
    const prio = [...(this.build?.skills ?? [])];
    if (!prio.includes("per")) prio.push("per");
    for (const k of classSkills) if (!prio.includes(k)) prio.push(k);
    // prestige requirements need ranks early: raise those skills first
    for (const id of new Set(seq)) for (const k of Object.keys(this.clsMap.get(id)?.requirements?.skills ?? {})) if (!prio.slice(0, 3).includes(k)) { prio.splice(prio.indexOf(k), prio.includes(k) ? 1 : 0); prio.unshift(k); }
    const needed = new Set([...new Set(seq)].flatMap((id) => Object.keys(this.clsMap.get(id)?.requirements?.skills ?? {})));
    const ranks = {}; let left = total;
    // prestige requirements first, exactly as many ranks as needed, so a long priority list can't starve them
    for (const id of new Set(seq)) for (const [k, n] of Object.entries(this.clsMap.get(id)?.requirements?.skills ?? {})) {
      const r = Math.max(0, Math.min(n, s.level, left) - (ranks[k] ?? 0)); if (r) { ranks[k] = (ranks[k] ?? 0) + r; left -= r; }
    }
    for (const k of prio) {
      if (left <= 0) break;
      if (["crf", "prf", "pro"].includes(k) && !needed.has(k)) continue;
      const r = Math.min(s.level - (ranks[k] ?? 0), left); if (r > 0) { ranks[k] = (ranks[k] ?? 0) + r; left -= r; }
    }
    return { ranks, total, classSkills };
  }

  /** Main entry: builds the whole timeline. */
  plan(s) {
    if (!this.prepared) throw new Error("Planner not prepared");
    this.featTax = !!s.featTax;
    const N = Math.max(1, Math.min(20, Number(s.level) || 1));
    const tax = this.featTax;
    const keep = (n) => n && !(tax && isRemoved(n));
    const fullSeq = this.classSeq(s);
    const seq = fullSeq.slice(0, N);
    const queues = {
      feats: (s.queues?.feats ?? this.build?.feats ?? this.ratedFeatCandidates.filter((e) => RATINGS[e.rating].score >= 3).map((e) => e.entry.name)).filter(keep),
      bonus: (s.queues?.bonus ?? this.build?.bonusFeats ?? []).filter(keep),
      options: {}
    };
    const usedClasses = [...new Set(seq)].map((id) => this.clsMap.get(id)).filter(Boolean);
    for (const c of usedClasses) for (const opt of c.options ?? []) queues.options[opt.key] ??= [...(s.queues?.options?.[opt.key] ?? this.build?.options?.[opt.key] ?? [])];

    const skills = this.skillPlan(s, seq);
    const fav = this.favoredClass(s, seq);
    const taken = new Set(), optionsTaken = new Set();
    const picks = {};
    for (const c of usedClasses) for (const opt of (c.options ?? []).filter((o) => o.pick)) {
      const chosen = (s.picks?.[opt.key] ?? s.queues?.options?.[opt.key] ?? this.build?.options?.[opt.key] ?? opt.pool ?? []).slice(0, opt.count ?? 1);
      picks[opt.key] = chosen;
      chosen.forEach((x) => optionsTaken.add(norm(x)));
    }

    const levels = [], warnings = [], freeFeats = [];
    // Context of every slot at the moment it was filled: lets the picker validate alternatives for that exact slot.
    this.slotCtx = new Map();
    const snap = (ctx) => ({ ...ctx, feats: new Set(taken), options: new Set(optionsTaken) });
    const freeHad = new Set();
    const clvl = {}, eff = {}; // class levels, effective caster level per caster class
    const maxSL = (id) => { const c = this.clsMap.get(id)?.caster; return c ? maxSpellLevel(c.progression, eff[id] ?? 0) : -1; };
    const spellLevels = () => {
      const out = { arcane: -1, divine: -1, psychic: -1, any: -1 };
      for (const id of Object.keys(eff)) { const k = this.clsMap.get(id)?.caster?.kind, m = maxSL(id); if (k && m > (out[k] ?? -1)) out[k] = m; if (m > out.any) out.any = m; }
      return out;
    };
    const babNow = () => Object.entries(clvl).reduce((t, [id, n]) => t + babAt(this.infos.get(id)?.bab ?? "med", n), 0);
    const savesNow = () => Object.fromEntries(["fort", "ref", "will"].map((k) => [k, Object.entries(clvl).reduce((t, [id, n]) => {
      const inf = this.infos.get(id); return t + saveBase(!!inf?.saves?.[k], n, !!inf?.prestige);
    }, 0)]));
    const ctxNow = (L, abil) => {
      const classLevels = {}, levelsById = { ...clvl };
      for (const [id, n] of Object.entries(clvl)) for (const a of this.aliasesBy.get(id) ?? []) classLevels[a] = n;
      const skillsAt = Object.fromEntries(Object.entries(skills.ranks).map(([k, v]) => [k, Math.min(L, v)]));
      return { abilities: abil, bab: babNow(), charLevel: L, classLevels, levelsById, casterLevel: Math.max(0, ...Object.values(eff)), spellLevel: spellLevels(),
        feats: taken, options: optionsTaken, skills: skillsAt, race: this.race?.id };
    };

    for (let L = 1; L <= N; L++) {
      const abil = this.abilitiesAt(s, L);
      let id = seq[L - 1];
      let cls = this.clsMap.get(id);
      const lv = { level: L, classId: id, className: cls?.name ?? id, classLevel: 0, bab: 0, abilities: abil, feats: [], options: [], free: [], features: [], spikes: [], warnings: [], hp: 0, increase: null, advances: [] };
      // prestige entry: requirements must be met before taking the level
      if (cls?.prestige && !clvl[id]) {
        this.storyOk = s.storyOk ?? {};
        const miss = this.entryMissing(cls, ctxNow(L - 1, this.abilitiesAt(s, Math.max(1, L - 1))), !!s.ignoreSettingReqs);
        lv.entryMissing = miss;
        if (miss.length) {
          lv.warnings.push(`Cannot enter ${cls.name} yet (needs ${miss.join("; ")}); took a level of ${this.cls.name} instead.`);
          id = this.cls.id; cls = this.cls; seq[L - 1] = id; lv.classId = id; lv.className = cls.name; lv.blockedClass = this.clsMap.get(fullSeq[L - 1])?.name;
        }
      }
      const info = this.infos.get(id) ?? { hd: cls?.hd ?? 8, bab: cls?.bab ?? "med", features: [], saves: {} };
      const before = { bab: babNow(), sl: Object.fromEntries(Object.keys(eff).map((k) => [k, maxSL(k)])) };
      clvl[id] = (clvl[id] ?? 0) + 1;
      const cl = clvl[id];
      lv.classLevel = cl;
      if (cls?.caster) eff[id] = (eff[id] ?? 0) + 1;
      // prestige spellcasting: +1 caster level to an existing class of the right kind
      const cp = cls?.casterProgression;
      if (cp && (cp.levels ?? []).includes(cl)) {
        const kinds = cp.kind === "both" ? ["arcane", "divine"] : [cp.kind ?? "any"];
        for (const k of kinds) {
          const target = s.casterTarget?.[`${id}:${k}`] ?? Object.keys(eff).find((x) => k === "any" || this.clsMap.get(x)?.caster?.kind === k);
          if (target && eff[target] !== undefined) { eff[target]++; lv.advances.push(target); }
        }
      }
      const ctx = ctxNow(L, abil);
      lv.bab = ctx.bab;
      // free grants (feat-tax rule)
      if (tax) for (const g of freeGrantsAt(lv.bab)) if (!freeHad.has(g.name)) { freeHad.add(g.name); lv.free.push(g); freeFeats.push(g.name); taken.add(norm(g.name)); }
      lv.hp = this.hpAt(s, L, info.hd);
      if (L % 4 === 0) lv.increase = s.increases?.[L] ?? this.priority()[0];
      for (const slot of this.featSlotsAt(L, cls, cl)) {
        this.slotCtx.set(slot.id, { kind: "feat", level: L, ctx: snap(ctx), filter: slot.kind === "bonus" ? slot.filter : null });
        const c = this.choose(slot, ctx, queues, taken, s, lv.warnings);
        if (c.name) taken.add(norm(c.name));
        lv.feats.push({ ...slot, ...c, locked: c.source === "locked" });
      }
      for (const opt of (cls?.options ?? []).filter((o) => !o.pick && o.levels?.includes(cl))) {
        const oid = `o:${opt.key}:${L}`;
        this.slotCtx.set(oid, { kind: "option", level: L, ctx: snap(ctx), opt, cls });
        const c = this.chooseOption(opt, oid, ctx, queues.options[opt.key], optionsTaken, s, lv.warnings, cls);
        if (c.name) optionsTaken.add(norm(c.name));
        lv.options.push({ id: oid, key: opt.key, label: opt.label, ...c, locked: c.source === "locked" });
      }
      lv.features = info.features.filter((f) => f.level === cl).map((f) => ({ ...f, classId: id }));
      for (const k of Object.keys(eff)) {
        const m = maxSL(k);
        if (m > (before.sl[k] ?? -1) && m > 0) lv.spikes.push({ text: `New spell level: ${m}${usedClasses.filter((c) => c.caster).length > 1 ? ` (${this.clsMap.get(k).name})` : ""}`, auto: true });
      }
      for (const t of [6, 11, 16]) if (lv.bab >= t && before.bab < t) lv.spikes.push({ text: `Extra iterative attack (BAB +${t})`, auto: true });
      for (const p of this.build?.powerSpikes ?? []) if (p.level === L) lv.spikes.unshift({ text: p.text });
      warnings.push(...lv.warnings.map((w) => `Level ${L}: ${w}`));
      levels.push(lv);
    }
    const final = levels.at(-1);
    const classes = Object.entries(clvl).map(([id, n]) => ({ id, levels: n, cls: this.clsMap.get(id), info: this.infos.get(id), favored: id === fav, casterLevel: eff[id] ?? null }));
    const spellbooks = classes.filter((c) => c.cls?.caster).map((c, i) => ({ classId: c.id, book: ["primary", "secondary", "tertiary"][i] ?? "spelllike", ...this.spellPlan(s, c.cls, eff[c.id], i === 0) }));
    const out = {
      level: N, levels, warnings, skills, picks, freeFeats, seq, fullSeq, classes, favored: fav, saves: savesNow(),
      multiclass: classes.length > 1,
      feats: levels.flatMap((l) => l.feats.filter((f) => f.name).map((f) => ({ ...f, level: l.level }))),
      options: levels.flatMap((l) => l.options.filter((o) => o.name).map((o) => ({ ...o, level: l.level }))),
      features: levels.flatMap((l) => l.features),
      abilities: final.abilities, bab: final.bab,
      hpDice: levels.reduce((a, l) => a + l.hp, 0),
      spells: spellbooks[0] ?? null, spellbooks,
      info: this.info
    };
    this.takenAt = new Map();
    for (const l of levels) for (const x of [...l.feats, ...l.options]) if (x.name) this.takenAt.set(norm(x.name), { level: l.level, id: x.id });
    const arch = archetypeDef(this.data.play, this.cls, s.archetype);
    if (arch) applyArchetypeToPlan(out, arch);
    return out;
  }

  choose(slot, ctx, queues, taken, s, warn) {
    const filter = slot.kind === "bonus" ? slot.filter ?? null : null;
    const lock = s.locks?.[slot.id];
    const reserved = new Set(Object.entries(s.locks ?? {}).filter(([k]) => k !== slot.id).map(([, v]) => bare(v)));
    const blocked = (n) => hasName(taken, n) || reserved.has(bare(n));
    if (lock) {
      const v = this.checkFeat(lock, ctx, filter);
      if (v.ok && !hasName(taken, lock)) return { name: v.entry?.name ?? lock, source: "locked", check: v };
      warn.push(`Locked choice "${lock}" no longer fits (${v.missing.join("; ") || "already taken"}); replaced.`);
    }
    const lists = slot.kind === "bonus" ? [queues.bonus, queues.feats] : [queues.feats];
    for (const queue of lists) {
      for (let i = 0; i < queue.length; i++) {
        const n = queue[i];
        if (hasName(taken, n)) { queue.splice(i--, 1); continue; }
        if (reserved.has(bare(n))) continue;
        const v = this.checkFeat(n, ctx, filter);
        if (v.ok) { queue.splice(i, 1); return { name: v.entry?.name ?? n, source: "build", check: v }; }
        for (const mf of v.missingFeats) {
          if (blocked(mf) || (this.featTax && isRemoved(mf))) continue;
          const v2 = this.checkFeat(mf, ctx, filter);
          if (v2.ok) return { name: v2.entry?.name ?? mf, source: "prereq", check: v2, forName: n };
        }
      }
    }
    for (const e of this.ratedFeatCandidates) {
      if (blocked(e.entry.name)) continue;
      const v = this.checkFeat(e.entry.name, ctx, filter);
      if (v.ok) return { name: e.entry.name, source: "guide", check: v };
    }
    for (const n of FALLBACK_FEATS) {
      if (blocked(n) || !this.featEntry(n)) continue;
      const v = this.checkFeat(n, ctx, filter);
      if (v.ok) return { name: v.entry?.name ?? n, source: "fallback", check: v };
    }
    warn.push(`No valid feat found for ${slot.label}.`);
    return { name: "", source: "empty", check: null };
  }

  /**
   * Every choice for one slot of the last plan, validated against that slot's own context (level, abilities, feats taken before it).
   * Sorted: valid first, then by guide rating, then by name. Invalid entries carry the reason so the picker can show why.
   */
  alternatives(id) {
    const sc = this.slotCtx?.get(id);
    if (!sc) return [];
    const names = sc.kind === "feat"
      ? [...(this.featTax ? NEW_FEATS.map((f) => f.name) : []), ...entriesOfType("feat", "feat").map((e) => e.name)]
      : this.optionCandidates(sc.opt, sc.cls);
    const seen = new Set(), out = [], role = this.build?.role ?? this.role ?? null;
    for (const n of names) {
      const k = norm(n);
      if (seen.has(k)) continue;
      seen.add(k);
      const v = sc.kind === "feat" ? this.checkFeat(n, sc.ctx, sc.filter) : this.checkOption(n, sc.ctx);
      const name = v.entry?.name ?? n, r = ratingOf(sc.cls ? this.ratingsFor(sc.cls) : this.ratings, name);
      const fit = role && (this.data.featNotes?.[name]?.roles ?? []).includes(role) ? 0.3 : 0;
      const dup = sc.ctx.feats.has(norm(name)) || sc.ctx.options.has(norm(name));
      const later = this.takenAt?.get(norm(name));
      out.push({
        name, rating: r?.rating ?? null, score: (r ? r.score : -1) + fit, note: r?.note ?? "", source: r?.sources?.[0]?.guide ?? "",
        ok: !!v.ok && !dup, why: dup ? "Already taken at an earlier level" : (v.missing ?? []).join("; "),
        later: later && later.id !== id ? later.level : null, unchecked: (v.unchecked ?? []).length > 0
      });
    }
    return out.sort((a, b) => (b.ok - a.ok) || (b.score - a.score) || a.name.localeCompare(b.name));
  }

  optionCandidates(opt, cls = this.cls) {
    const names = [...(opt.pool ?? [])];
    for (const e of ratedNames(this.ratingsFor(cls), ["classOption", "other"])) {
      const ent = this.optionEntry(e.name);
      if (!ent) continue;
      const tagOk = opt.tag && ent.tags.some((t) => norm(t).includes(norm(opt.tag)));
      if (tagOk || names.some((n) => baseName(n) === baseName(e.name))) names.push(e.name);
    }
    return [...new Map(names.map((n) => [baseName(n), n])).values()];
  }

  chooseOption(opt, id, ctx, queue, taken, s, warn, cls = this.cls) {
    const lock = s.locks?.[id];
    const reserved = new Set(Object.entries(s.locks ?? {}).filter(([k]) => k !== id).map(([, v]) => bare(v)));
    if (lock) {
      const v = this.checkOption(lock, ctx);
      if (v.ok && !hasName(taken, lock)) return { name: v.entry?.name ?? lock, source: "locked", check: v };
      warn.push(`Locked ${opt.label} "${lock}" no longer fits (${v.missing.join("; ") || "already taken"}); replaced.`);
    }
    for (let i = 0; i < (queue?.length ?? 0); i++) {
      const n = queue[i];
      if (hasName(taken, n)) { queue.splice(i--, 1); continue; }
      if (reserved.has(bare(n))) continue;
      const v = this.checkOption(n, ctx);
      if (v.ok) { queue.splice(i, 1); return { name: v.entry?.name ?? n, source: "build", check: v }; }
    }
    const cands = this.optionCandidates(opt, cls)
      .map((n) => ({ n, r: ratingOf(this.ratingsFor(cls), n) }))
      .sort((a, b) => (b.r?.score ?? 1.5) - (a.r?.score ?? 1.5));
    for (const { n } of cands) {
      if (hasName(taken, n) || reserved.has(bare(n))) continue;
      const v = this.checkOption(n, ctx);
      if (v.ok) return { name: v.entry?.name ?? n, source: "guide", check: v };
    }
    warn.push(`No valid ${opt.label} found.`);
    return { name: "", source: "empty", check: null };
  }

  /**
   * Real spell level for this class from the compendium's learnedAt data (e.g. Divine Power is a cleric 4th but a warpriest 4th-level
   * spell, Haste is a bard 3rd). Returns null when the compendium has no data, -1 when the spell is not on this class's list.
   */
  spellLevelFor(name, cls = this.cls) {
    const lists = (cls?.caster?.spellLists ?? [cls?.id]).map(norm);
    const entry = findItemSync(null, name, { types: ["spell"] });
    const pairs = learnedPairs(entry?.learnedAt).filter(([cat]) => /class/i.test(cat));
    if (!pairs.length) return null;
    const hit = pairs.find(([, c]) => c.split("/").map(norm).some((x) => lists.includes(x)));
    return hit ? hit[2] : -1;
  }

  /** Rated spells of one level for a class (guide level corrected by the compendium when possible). */
  spellCandidates(level, cls = this.cls) {
    this._spellPools ??= new Map();
    if (!this._spellPools.has(cls?.id)) this._spellPools.set(cls?.id, ratedNames(this.ratingsFor(cls), ["spell"]).map((e) => {
      const real = this.spellLevelFor(e.name, cls);
      const levels = real === null ? [...e.levels] : real >= 0 ? [real] : [];
      return { name: e.name, rating: e.rating, sources: e.sources, levels };
    }));
    return this._spellPools.get(cls?.id).filter((x) => x.levels.includes(Number(level)));
  }

  /**
   * Spells of one caster class. `casterLevel` counts prestige advancement; the first caster class reads your choices from
   * state.spells, the others from state.spellsBy[classId].
   */
  spellPlan(s, cls = this.cls, casterLevel = s.level, primary = true) {
    const c = cls?.caster;
    if (!c) return null;
    const mine = primary ? s.spells : s.spellsBy?.[cls.id];
    const own = primary || cls.id === this.cls?.id ? this.build?.spells : this.build?.spellsBy?.[cls.id];
    const max = maxSpellLevel(c.progression, casterLevel);
    const from = c.hasCantrips === false ? 1 : 0;
    const knownRow = c.type === "spontaneous" ? this.data.play?.known?.[c.progression]?.[Math.min(20, Math.max(1, casterLevel)) - 1] : null;
    // 1. wanted spells (user > build > guides), then 2. moved to the level this class really casts them at
    const wanted = {};
    for (let l = from; l <= max; l++) wanted[l] = mine?.[l] ?? own?.[l] ?? this.spellCandidates(l, cls).map((x) => x.name).slice(0, l === 0 ? 4 : 3);
    const chosen = {}, known = {}, grimoire = {};
    for (let l = from; l <= max; l++) chosen[l] = [];
    for (const [l, names] of Object.entries(wanted)) for (const n of names) {
      const real = mine?.[l] ? null : this.spellLevelFor(n, cls);
      const lvl = real === null ? Number(l) : real;
      if (lvl < from || lvl > max || lvl < 0) continue;
      if (!chosen[lvl].some((x) => baseName(x) === baseName(n))) chosen[lvl].push(n);
    }
    for (let l = from; l <= max; l++) {
      const cands = this.spellCandidates(l, cls).map((x) => x.name);
      if (knownRow) {
        const cap = knownRow[l] ?? 0;
        known[l] = cap;
        if (chosen[l].length > cap) chosen[l] = chosen[l].slice(0, cap);
        else if (!mine?.[l]) chosen[l] = [...chosen[l], ...cands.filter((n) => !chosen[l].some((p) => baseName(p) === baseName(n)))].slice(0, cap);
      }
      if (c.grimoire) grimoire[l] = cands.filter((n) => !chosen[l].some((p) => baseName(p) === baseName(n))).slice(0, Math.max(0, 6 - chosen[l].length));
    }
    return { max, from, chosen, grimoire, known: knownRow ? known : null, casterLevel, className: cls.name };
  }
}

/** Randomized queues for "Surprise me". */
export function surpriseQueues(planner, state, seed = Date.now()) {
  const rnd = mulberry32(seed);
  const pool = planner.ratedFeatCandidates.map((e) => e.entry.name);
  const shuffleIn = (list) => list.map((n) => {
    if (rnd() > 0.35) return n;
    const r = ratingOf(planner.ratings, n);
    const tier = r ? RATINGS[r.rating].score : 2;
    const alts = planner.ratedFeatCandidates.filter((e) => Math.abs(RATINGS[e.rating].score - tier) <= 1 && !list.includes(e.entry.name)).map((e) => e.entry.name);
    return alts.length ? alts[Math.floor(rnd() * alts.length)] : n;
  });
  const b = planner.build;
  const feats = shuffleIn([...(b?.feats ?? pool.slice(0, 10))]);
  const options = {};
  for (const opt of planner.cls?.options ?? []) {
    const base = [...(b?.options?.[opt.key] ?? [])];
    const cands = planner.optionCandidates(opt);
    options[opt.key] = opt.pick
      ? [cands[Math.floor(rnd() * Math.min(cands.length, 4))] ?? base[0]].filter(Boolean)
      : base.map((n) => (rnd() > 0.35 || !cands.length ? n : cands[Math.floor(rnd() * cands.length)]));
  }
  return { feats, bonus: [...(b?.bonusFeats ?? [])], options };
}
