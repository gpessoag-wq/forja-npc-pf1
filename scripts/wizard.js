// NPC Forge wizard (quick + detailed modes).
// State changes go through the "transitions" section only; each documents what it keeps and what it recalculates.
import { MOD, RATINGS, RATING_ORDER, ROLES, ABILS, ABIL_LABEL, ABIL_NAME, SKILLS, SKILL_ABIL, ABILITY_METHODS, HP_MODES, STEPS, TIPS, FORGE_QUIPS } from "./const.js";
import { getData, combinedRatings, ratingOf, ratedNames, saveBuild } from "./data.js";
import { buildIndex, search, entriesOfType } from "./compendium.js";
import { openPicker, closePicker } from "./picker.js";
import { Planner, assignArray, racialMods, racialValues, validRacialAssign, autoRacialAssign, pbBudget, autoRaceRating, mod, pointCost, surpriseQueues } from "./engine.js";
import { resolvePlan, missingOf, forgeNPC, classLine } from "./builder.js";
import { randomName, randomAppearance, levelForCR, crForLevel } from "./extras.js";
import { norm, baseName, signed, clone, pick } from "./util.js";
import { FEAT_TAX_URL } from "./feattax.js";
import { playPreview } from "./playready.js";
import { packsFor, priceList, budgetFor, PACK_STYLES } from "./gear.js";
import { npcToolsAllowed, flexRacialFor, defaultMethod } from "./access.js";

const badge = (r) => (r ? { key: r, label: RATINGS[r].label, desc: RATINGS[r].desc, icon: RATINGS[r].icon } : { key: "none", label: "—", desc: "Not rated by any guide", icon: "fa-circle-question" });
const gp = (n) => `${Math.round(n).toLocaleString("en-US")} gp`;
const SPELL_TIERS = { full: "9th", fullSpont: "9th", six: "6th", four: "4th" };

function defaultState() {
  const actorType = npcToolsAllowed() ? "npc" : "character";
  return {
    mode: "detailed", step: 0, name: "", concept: "", appearance: "", img: "", level: 5, role: "", crTarget: "",
    method: defaultMethod(actorType), pbBudget: 40, actorType, favored: "hp", racialAssign: null, flexRacial: flexRacialFor(actorType), folder: "", hpMode: game.settings.get(MOD, "hpMode") ?? "avg",
    featTax: game.settings.get(MOD, "featTax") ?? true,
    classId: null, raceId: null, buildId: null, buildPinned: false, premadeId: null, archetype: "",
    base: Object.fromEntries(ABILS.map((a) => [a, 10])), flexAbility: "str", increases: {}, locks: {}, picks: null, queues: null,
    traits: ["", ""], skillsManual: false, skills: {}, spells: null, levelClass: {}, favoredClass: "", storyOk: {}, spellsBy: {}, gear: [], gearManual: false, gearPack: "", goldManual: false, gold: 0, tactics: null,
    replacements: {}, premadeSearch: "", surpriseKeepClass: false, surpriseKeepRace: false, surpriseLog: [], destination: "world", groupCount: 4, groupVary: true, theme: "all", showAllClasses: false, showAllBuilds: false, buildFilter: "all", buildSearch: ""
  };
}

export class NPCWizard extends Application {
  constructor(options = {}) {
    super(options);
    this.state = defaultState();
    if (options.state) Object.assign(this.state, clone(options.state));
    this.data = null;
    this.planner = null;
    this.plan = null;
    this._dataHook = Hooks.on(`${MOD}.dataChanged`, () => { this.data = null; this.planner = null; this.render(); });
  }

  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "npc-forge-wizard", title: "NPC Forge — Pathfinder 1e", template: `modules/${MOD}/templates/wizard.hbs`,
      width: 1080, height: 800, resizable: true, classes: ["npc-forge"], scrollY: [".forge-body", ".forge-side"]
    });
  }

  async close(options) { closePicker(); Hooks.off(`${MOD}.dataChanged`, this._dataHook); return super.close(options); }

  // ---------------------------------------------------------------- accessors
  get cls() { return this.data?.classes.find((c) => c.id === this.state.classId) ?? null; }
  get race() { return this.data?.races.find((r) => r.id === this.state.raceId) ?? null; }
  get build() { return this.cls?.builds?.find((b) => b.id === this.state.buildId) ?? null; }
  get steps() { return STEPS.filter((s) => s.id !== "spells" || this.cls?.caster || this.plan?.spellbooks?.length); }
  get stepId() { return this.steps[Math.min(this.state.step, this.steps.length - 1)].id; }
  get ratings() { return combinedRatings(this.data, this.cls); }

  classFitsRole(c, role = this.state.role) { return !role || (c.roles ?? []).includes(role); }
  buildFitsRole(b, role = this.state.role) { return !role || b.role === role; }
  get premade() { return this.state.premadeId ? this.data?.premades?.premades.find((p) => p.id === this.state.premadeId) ?? null : null; }
  premadeRole(p) { return this.data.classes.find((c) => c.id === p.classId)?.builds?.find((b) => b.id === p.buildId)?.role ?? null; }

  raceRating(race, cls = this.cls) {
    const g = cls?.races?.[race.id];
    if (g) return { rating: g[0], why: g[1] ?? "", fromGuide: true };
    const r = ratingOf(this.ratings, race.name);
    if (r && [...r.categories].includes("race")) return { rating: r.rating, why: `Rated by ${r.sources.length} guide(s)`, fromGuide: true };
    return { rating: cls ? autoRaceRating(race, cls) : "green", why: "Estimated from ability modifiers", fromGuide: false };
  }

  /** Best build of a class for the current role and race (role weighs most). */
  bestBuild(cls = this.cls) {
    const s = this.state;
    const scored = (cls?.builds ?? []).map((b) => ({ b, score: (this.buildFitsRole(b) && s.role ? 3 : 0) + (s.raceId && b.races?.includes(s.raceId) ? 2 : 0) - (b.difficulty ?? 1) * 0.1 }));
    return scored.sort((a, b) => b.score - a.score)[0]?.b ?? null;
  }

  // ---------------------------------------------------------------- transitions
  async reprepare() {
    if (!this.state.classId) { this.planner = null; return; }
    this.planner = new Planner(this.data);
    await this.planner.prepare(this.state);
  }

  /** Loads a build's defaults. Resets level-by-level choices; keeps name, level, race, role and options of the concept step. */
  applyBuild() {
    const s = this.state, b = this.build;
    s.archetype = b?.archetype ?? "";
    const pr = b?.priority ?? this.planner?.priority() ?? ABILS;
    s.base = assignArray(pr, s.method, s.pbBudget);
    s.flexAbility = pr[0];
    s.racialAssign = null;
    Object.assign(s, { increases: {}, locks: {}, picks: null, queues: null, spells: null, spellsBy: {}, skillsManual: false, replacements: {}, gearManual: false, levelClass: {}, favoredClass: "" });
    s.tactics = clone(b?.tactics ?? {});
    const traits = b?.traits ?? ratedNames(this.ratings, ["trait"]).slice(0, 2).map((t) => t.name);
    s.traits = [...traits.slice(0, 2)]; while (s.traits.length < 2) s.traits.push("");
    s.gearPack = Object.keys(b?.gear ?? {}).length ? "build" : "balanced";
  }

  /** Gear packs for the current class, build and level (wealth by level, Core Rulebook table 12-4). */
  gearPacks() {
    if (!this.cls) return [];
    const p = this.plan, chosen = p?.spells?.chosen ?? {};
    const key = JSON.stringify([this.cls.id, this.build?.id, this.state.level, chosen, this.planner?.priority()]);
    if (this._packs?.key === key) return this._packs.list;
    this._packs = { key, list: this.computePacks(p, chosen) };
    return this._packs.list;
  }

  computePacks(p, chosen) {
    const spellLevel = (n) => { for (const [l, list] of Object.entries(chosen)) if (list.some((x) => baseName(x) === baseName(n))) return Number(l); return null; };
    return packsFor({ build: this.build, cls: this.cls, level: this.state.level, priority: this.planner?.priority(), spells: chosen, spellLevel, maxSpell: p?.spells?.max ?? 0 });
  }

  /** Keeps the gear list in step with the chosen pack until the user edits it by hand. */
  syncGear() {
    const s = this.state;
    if (s.gearManual || !this.cls) return;
    if (!s.gearPack || !PACK_STYLES[s.gearPack] || (s.gearPack === "build" && !Object.keys(this.build?.gear ?? {}).length)) s.gearPack = Object.keys(this.build?.gear ?? {}).length ? "build" : "balanced";
    const pack = this.gearPacks().find((x) => x.id === s.gearPack);
    if (!pack) return;
    s.gear = [...pack.lines];
    if (!s.goldManual) s.gold = pack.gold;
  }

  /** Compendium resolution of the current plan, reused across renders until something it depends on changes. */
  async resolved() {
    const p = this.plan, s = this.state;
    const key = JSON.stringify([p.classes.map((c) => c.id + c.levels), p.feats.map((f) => f.name), p.options.map((o) => o.name), p.picks, p.freeFeats,
      (p.spellbooks ?? []).map((b) => b.chosen), s.gear, s.traits, s.replacements, s.raceId, p.features.length]);
    if (this._resolved?.key !== key) this._resolved = { key, value: await resolvePlan(p, s, this.planner) };
    return this._resolved.value;
  }

  packCards() {
    const s = this.state;
    return this.gearPacks().map((p) => ({ ...p, selected: !s.gearManual && p.id === s.gearPack, totalText: gp(p.total), budgetText: gp(p.budget), goldText: gp(p.gold),
      rows: p.rows.map((r) => ({ line: r.line, price: r.price == null ? "?" : gp(r.price) })) }));
  }

  /** Role: re-picks the build unless the user chose one explicitly. */
  async setRole(role) {
    const s = this.state;
    s.role = role; s.roleByPremade = false;
    if (!s.classId || s.buildPinned) return;
    const best = this.bestBuild();
    if (best && best.id !== s.buildId) { s.buildId = best.id; await this.reprepare(); this.applyBuild(); }
  }

  /** Class: picks the best build for role/race, then loads it. */
  async setClass(id) {
    const s = this.state;
    if (s.classId === id) return;
    s.classId = id; s.premadeId = null; s.buildPinned = false;
    s.buildId = this.bestBuild()?.id ?? null;
    if (!s.raceId) s.raceId = this.build?.races?.[0] ?? "human";
    await this.reprepare();
    this.applyBuild();
  }

  /** Race: keeps every choice; only the floating +2 follows the build's main ability. */
  async setRace(id) {
    const s = this.state;
    s.raceId = id;
    if (this.race?.flexible) s.flexAbility = (this.build?.priority ?? this.planner?.priority() ?? ["str"])[0];
    s.racialAssign = null;
    await this.reprepare();
  }

  /** Build: explicit choice, pinned against role changes. */
  async setBuild(id) {
    const s = this.state;
    s.buildId = id || null; s.buildPinned = true;
    await this.reprepare();
    this.applyBuild();
  }

  /** Level: gear follows the build's tiers unless edited by hand. */
  setLevel(level, { fromCR = false } = {}) {
    const s = this.state;
    s.level = Math.max(1, Math.min(20, Number(level) || 1));
    if (!fromCR) s.crTarget = "";
  }

  /** Class taken at one character level (multiclass). Same as the build's → back to the build. */
  async setLevelClass(L, id) {
    const s = this.state;
    s.levelClass ??= {};
    const buildSeq = this.planner?.classSeq({ ...s, levelClass: {} }) ?? [];
    if (!id || buildSeq[L - 1] === id) delete s.levelClass[L]; else s.levelClass[L] = id;
    await this.reprepare();
  }

  /** Adds a dip: `levels` levels of a class starting at character level `at`. */
  async addDip(id, levels, at = 2) {
    const s = this.state;
    s.levelClass ??= {};
    for (let i = 0; i < levels; i++) s.levelClass[at + i] = id;
    await this.reprepare();
  }

  async removeDip(id) {
    const s = this.state;
    for (const [L, x] of Object.entries(s.levelClass ?? {})) if (x === id) delete s.levelClass[L];
    await this.reprepare();
  }

  /** Dips worth considering for this build (own notes), or why none. */
  dipSuggestions() {
    const d = this.data.dips ?? { dips: [] }, cls = this.cls, s = this.state;
    if (!cls) return { list: [], note: "" };
    if ((d.noDip ?? []).includes(cls.id)) return { list: [], note: d.noDipNote };
    const role = this.build?.role ?? s.role ?? cls.roles?.[0];
    const prio = this.planner?.priority() ?? [];
    const have = new Set(Object.values(s.levelClass ?? {}));
    const list = (d.dips ?? []).filter((x) => x.dip !== cls.id && this.data.classes.some((c) => c.id === x.dip) && x.for.includes(role)
      && (!x.needs || x.needs.some((a) => prio.slice(0, 3).includes(a))))
      .map((x) => ({ ...x, name: this.data.classes.find((c) => c.id === x.dip).name, badge: badge(x.rating), applied: have.has(x.dip) }));
    return { list, note: "" };
  }

  /** Premade: class + build + race + role in one go. */
  async setPremade(id) {
    const p = this.data.premades.premades.find((x) => x.id === id);
    if (!p) return;
    const s = this.state;
    Object.assign(s, { premadeId: id, classId: p.classId, buildId: p.buildId, raceId: p.race, buildPinned: true, roleByPremade: !s.role || s.roleByPremade, role: this.premadeRole(p) ?? s.role });
    this.setLevel(Math.min(Math.max(s.level, p.levels[0]), p.levels[1]));
    // the name stays empty on purpose: an empty name forges as "<premade name>" with an adjective on the token
    await this.reprepare();
    this.applyBuild();
  }

  /** Surprise tab: rolls a whole character for the role (class, build, race, choices, gear pack, name and look).
   *  "Keep class" / "Keep race" hold those and reroll the rest. Returns the list of what came out. */
  async surprise() {
    const s = this.state, changed = [];
    const newClass = !this.planner || !s.surpriseKeepClass;
    if (newClass) {
      let classes = this.data.classes.filter((c) => !c.prestige && this.classFitsRole(c) && (c.builds ?? []).length);
      if (!classes.length) classes = this.data.classes.filter((c) => !c.prestige && (c.builds ?? []).length);
      const others = classes.filter((c) => c.id !== s.classId);
      const keepRace = s.surpriseKeepRace && s.raceId ? s.raceId : null;
      await this.setClass(pick(others.length ? others : classes).id);
      const builds = (this.cls.builds ?? []).filter((b) => this.buildFitsRole(b));
      await this.setBuild(builds.length ? pick(builds).id : "");
      const races = (this.build?.races ?? []).filter((id) => this.data.races.some((r) => r.id === id));
      await this.setRace(keepRace ?? (races.length ? pick(races) : pick(this.data.races.filter((r) => ["gold", "blue"].includes(this.raceRating(r).rating))).id));
      changed.push(`${this.cls.name}${this.build ? ` — ${this.build.name}` : " (free build)"}`, this.race?.name);
    } else {
      s.locks = {}; s.picks = null;
      if (!s.surpriseKeepRace) {
        const goodRaces = this.data.races.filter((r) => r.id !== s.raceId && ["gold", "blue"].includes(this.raceRating(r).rating));
        if (goodRaces.length) { await this.setRace(pick(goodRaces).id); changed.push(this.race?.name); }
      }
    }
    // vary the choices around the build (feats, class options), then traits and gear
    await this.reprepare();
    s.queues = surpriseQueues(this.planner, s);
    const traits = ratedNames(this.ratings, ["trait"]).slice(0, 8).map((t) => t.name);
    if (traits.length >= 2) { const a = pick(traits); s.traits = [a, pick(traits.filter((t) => t !== a))]; }
    this.plan = this.planner.plan(s);
    const packs = this.gearPacks();
    if (packs.length) { s.gearPack = pick(packs).id; s.gearManual = false; s.goldManual = false; changed.push(`${packs.find((p) => p.id === s.gearPack)?.label} gear`); }
    s.name = randomName(this.data.names, s.raceId);
    s.appearance = randomAppearance(this.data.names, this.race?.name ?? "");
    s.surpriseLog = changed.filter(Boolean);
    return s.surpriseLog;
  }

  // ---------------------------------------------------------------- template data
  async getData() {
    if (!this.data) { this.data = await getData(); await buildIndex(); }
    const s = this.state, cls = this.cls, race = this.race, build = this.build;
    if (cls && (!this.planner || this.planner.cls?.id !== s.classId || this.planner.race?.id !== s.raceId || this.planner.build?.id !== s.buildId
      || this.planner.classIdsFor(s).some((id) => !this.planner.infos.has(id)))) await this.reprepare();
    if (!npcToolsAllowed()) { s.actorType = "character"; s.destination = "world"; s.premadeId = null; }
    s.flexRacial = flexRacialFor(s.actorType);
    s.ignoreSettingReqs = !!game.settings.get(MOD, "freeStoryReqs");
    s.allowAdapted = !!game.settings.get(MOD, "allowAdapted");
    if (s.flexRacial && race && !validRacialAssign(race, s.racialAssign)) s.racialAssign = autoRacialAssign(race, this.build?.priority ?? this.planner?.priority());
    this.plan = this.planner ? this.planner.plan(s) : null;
    this.syncGear();

    const ctx = {
      s, cls, race, build, plan: this.plan, quick: s.mode === "quick", detailed: s.mode === "detailed", surpriseMode: s.mode === "surprise",
      ratings: RATING_ORDER.map((k) => ({ key: k, ...RATINGS[k] })),
      learning: game.settings.get(MOD, "learningMode"), featTaxUrl: FEAT_TAX_URL,
      roles: Object.entries(ROLES).map(([k, v]) => ({ key: k, ...v, selected: s.role === k })),
      roleLabel: ROLES[s.role]?.label ?? "",
      header: [s.name, race?.name, cls ? (this.plan ? classLine(this.plan, this.planner) : `${cls.name} ${s.level}`) : null, build?.name].filter(Boolean).join(" · "),
      crLabel: crForLevel(s.level),
      buildCard: build ? this.buildCard(build) : null,
      freeBuild: !!cls && !build,
      summary: this.plan ? this.summary() : null,
      destinations: this.destinations(),
      npcTools: npcToolsAllowed(), isPC: s.actorType === "character", isCustomPB: !!ABILITY_METHODS[s.method]?.custom
    };
    if (s.mode === "quick" || s.mode === "surprise") return this.quickData(ctx);
    ctx.steps = this.steps.map((st, i) => ({ ...st, index: i, active: i === s.step, done: i < s.step }));
    ctx.step = { [this.stepId]: true };
    ctx.isFirst = s.step === 0; ctx.isLast = s.step === this.steps.length - 1;
    ctx.nextLabel = this.steps[s.step + 1]?.label ?? "";
    ctx.tip = TIPS[this.stepId];
    await this[`step_${this.stepId}`]?.(ctx);
    return ctx;
  }

  buildCard(b) {
    return {
      ...b, roleLabel: ROLES[b.role]?.label ?? b.role, roleIcon: ROLES[b.role]?.icon ?? "fa-user",
      stars: "★".repeat(b.difficulty ?? 1) + "☆".repeat(3 - (b.difficulty ?? 1)),
      racesText: (b.races ?? []).map((id) => this.data.races.find((r) => r.id === id)?.name ?? id).join(", "),
      progressionText: b.progression?.length > 1 ? b.progression.map(([id, n]) => `${this.data.classes.find((c) => c.id === id)?.name ?? id} ${n}`).join(" / ") : "",
      adapted: (b.progression ?? []).some(([id]) => this.data.classes.find((c) => c.id === id)?.adapted),
      prestigeBuild: (b.progression ?? []).some(([id]) => this.data.classes.find((c) => c.id === id)?.prestige),
      spikes: (b.powerSpikes ?? []).map((p) => ({ ...p, reached: p.level <= this.state.level }))
    };
  }

  summary() {
    const p = this.plan, info = p.info, s = this.state, ab = p.abilities;
    return {
      hp: Math.round(p.hpDice) + mod(ab.con) * p.level + (s.favored === "hp" ? (p.classes.find((c) => c.favored)?.levels ?? p.level) : 0), bab: signed(p.bab), cr: crForLevel(p.level),
      fort: signed(p.saves.fort + mod(ab.con)), ref: signed(p.saves.ref + mod(ab.dex)), will: signed(p.saves.will + mod(ab.wis)),
      classLine: classLine(p, this.planner), multiclass: p.multiclass,
      abilities: ABILS.map((a) => ({ key: a, label: ABIL_LABEL[a], value: ab[a], mod: signed(mod(ab[a])) })),
      feats: p.feats.map((f) => f.name), free: p.freeFeats, options: p.options.map((o) => o.name),
      picks: Object.entries(p.picks).map(([k, v]) => ({ label: this.cls.options.find((o) => o.key === k)?.label ?? k, value: v.join(", ") })),
      warnings: p.warnings, classFound: info.found, play: playPreview(p, this.planner, this.data.play),
      roleMismatch: !!s.role && !this.classFitsRole(this.cls), roleLabel: ROLES[s.role]?.label ?? s.role
    };
  }

  destinations() {
    const list = [{ id: "world", name: "World (Actors tab)" }];
    if (!npcToolsAllowed()) return list;
    for (const p of game.packs.filter((p) => p.documentName === "Actor" && !p.locked)) list.push({ id: p.collection, name: `Compendium: ${p.metadata.label}` });
    return list.map((d) => ({ ...d, selected: d.id === this.state.destination }));
  }
  folders() { return game.folders.filter((f) => f.type === "Actor").map((f) => ({ id: f.id, name: f.name, selected: this.state.folder === f.id })); }

  // ---------------------------------------------------------------- quick mode
  async quickData(ctx) {
    const s = this.state, themes = this.data.premades.themes;
    ctx.themes = [{ key: "all", label: "All", active: s.theme === "all" }, ...Object.entries(themes).map(([k, v]) => ({ key: k, label: v, active: s.theme === k }))];
    const allowAdapted = !!game.settings.get(MOD, "allowAdapted");
    const adaptedBuild = (p) => (this.data.classes.find((c) => c.id === p.classId)?.builds?.find((b) => b.id === p.buildId)?.progression ?? [])
      .some(([id]) => this.data.classes.find((c) => c.id === id)?.adapted);
    const q = norm(s.premadeSearch ?? "");
    const premades = npcToolsAllowed() ? this.data.premades.premades.filter((p) => (s.theme === "all" || p.theme === s.theme) && (allowAdapted || !adaptedBuild(p))
      && (!q || norm(`${p.name} ${p.blurb} ${p.classId} ${p.race}`).includes(q))) : [];
    // the role filters premades only when you chose it (not when a premade set it) and you are not searching
    const byRole = s.role && !s.roleByPremade && !q;
    ctx.premades = premades.filter((p) => !byRole || this.premadeRole(p) === s.role || p.id === s.premadeId).map((p) => ({
      ...p, selected: p.id === s.premadeId, adapted: adaptedBuild(p), className: this.data.classes.find((c) => c.id === p.classId)?.name ?? p.classId,
      raceName: this.data.races.find((r) => r.id === p.race)?.name ?? p.race
    }));
    ctx.premadesHidden = premades.length - ctx.premades.length;
    const pm = this.premade;
    if (pm) {
      ctx.premadeSel = { ...pm, className: this.cls?.name ?? pm.classId, roleLabel: ROLES[this.premadeRole(pm)]?.label ?? "", inRange: s.level >= pm.levels[0] && s.level <= pm.levels[1] };
      // races for this premade: its own first, then the build's, then every race rated for the class
      const order = [pm.race, ...(this.build?.races ?? [])];
      ctx.premadeRaces = this.data.races.map((r) => ({ id: r.id, name: r.name, rating: badge(this.raceRating(r).rating), selected: r.id === s.raceId,
        tag: r.id === pm.race ? " (premade)" : (this.build?.races ?? []).includes(r.id) ? " (build)" : "" }))
        .sort((a, b) => (order.indexOf(a.id) < 0 ? 99 : order.indexOf(a.id)) - (order.indexOf(b.id) < 0 ? 99 : order.indexOf(b.id)) || RATINGS[b.rating.key]?.score - RATINGS[a.rating.key]?.score || a.name.localeCompare(b.name));
    }
    ctx.classesFit = this.data.classes.filter((c) => !c.prestige && this.classFitsRole(c)).map((c) => ({ id: c.id, name: c.name, selected: c.id === s.classId }));
    ctx.classesOther = s.role ? this.data.classes.filter((c) => !c.prestige && !this.classFitsRole(c)).map((c) => ({ id: c.id, name: c.name, selected: c.id === s.classId })) : [];
    ctx.racesList = this.data.races.map((r) => ({ id: r.id, name: r.name, selected: r.id === s.raceId, rating: badge(this.raceRating(r).rating) }));
    ctx.buildsList = (this.cls?.builds ?? []).map((b) => ({ id: b.id, name: b.name, selected: b.id === s.buildId, saved: b._saved, fits: this.buildFitsRole(b) }))
      .sort((a, b) => b.fits - a.fits);
    if (this.plan) {
      ctx.missing = missingOf(await this.resolved()).length;
      ctx.packOptions = this.packCards();
      ctx.timelinePreview = this.plan.levels.map((l) => ({
        level: l.level,
        slots: [...l.feats, ...l.options].map((x) => ({ id: x.id, label: x.label, name: x.name || "—", locked: x.locked })),
        increase: l.increase ? ABIL_LABEL[l.increase] : "",
        spike: l.spikes[0]?.text
      }));
    }
    return ctx;
  }

  // ---------------------------------------------------------------- detailed steps
  async step_concept(ctx) {
    ctx.methods = Object.entries(ABILITY_METHODS).map(([k, v]) => ({ key: k, label: v.label, selected: this.state.method === k }));
    ctx.hpModes = Object.entries(HP_MODES).map(([k, v]) => ({ key: k, label: v, selected: this.state.hpMode === k }));
    ctx.folders = this.folders();
    if (this.plan?.multiclass) ctx.favoredOptions = this.plan.classes.map((c) => ({ id: c.id, name: `${c.cls?.name ?? c.id} (${c.levels})`, selected: c.favored }));
  }

  async step_class(ctx) {
    const s = this.state;
    const all = this.data.classes.filter((c) => !c.prestige).map((c) => ({
      ...c, selected: c.id === s.classId, match: !!s.role && this.classFitsRole(c),
      roleTags: (c.roles ?? []).map((r) => ({ label: ROLES[r]?.label ?? r, icon: ROLES[r]?.icon, current: r === s.role })),
      casterLabel: c.caster ? `${c.caster.type === "prepared" ? "Prepared" : "Spontaneous"} ${c.caster.kind} · ${SPELL_TIERS[c.caster.progression]}-level spells` : "No spells",
      guides: this.data.guides.filter((g) => g.classes?.includes(c.id)).map((g) => g.author ? `${g.title} (${g.author})` : g.title),
      nBuilds: (c.builds ?? []).filter((b) => this.buildFitsRole(b)).length
    })).sort((a, b) => b.match - a.match || a.name.localeCompare(b.name));
    ctx.classList = s.role && !s.showAllClasses ? all.filter((c) => c.match || c.selected) : all;
    ctx.hiddenClasses = all.length - ctx.classList.length;
  }

  async step_race(ctx) {
    const s = this.state;
    ctx.raceList = this.data.races.map((r) => {
      const rr = this.raceRating(r);
      const mods = r.flexible ? "+2 to any one ability score" : Object.entries(r.mods ?? {}).map(([k, v]) => `${signed(v)} ${ABIL_LABEL[k]}`).join(", ");
      return { ...r, ...rr, badge: badge(rr.rating), modsText: mods, inBuilds: (this.cls?.builds ?? []).filter((b) => b.races?.includes(r.id)).length, selected: r.id === s.raceId };
    }).sort((a, b) => RATINGS[b.rating].score - RATINGS[a.rating].score || b.inBuilds - a.inBuilds || (b.fromGuide - a.fromGuide) || a.name.localeCompare(b.name));
  }

  async step_build(ctx) {
    const s = this.state;
    ctx.dips = this.dipSuggestions();
    const all = (this.cls?.builds ?? []).map((b) => ({ ...this.buildCard(b), selected: b.id === s.buildId, roleMatch: !!s.role && this.buildFitsRole(b), raceMatch: (b.races ?? []).includes(s.raceId) }))
      .sort((a, b) => (b.roleMatch * 2 + b.raceMatch) - (a.roleMatch * 2 + a.raceMatch));
    const fit = all.filter((b) => b.roleMatch || b.selected);
    ctx.noBuildForRole = !!s.role && !all.some((b) => b.roleMatch);
    const shown = s.role && !s.showAllBuilds && !ctx.noBuildForRole ? fit : all;
    // origin filter + search (the megapack makes some classes carry 20+ builds)
    const kind = (b) => b._saved ? "saved" : b.id.startsWith("npc-") ? "npc" : b.adapted ? "adapted" : b.prestigeBuild ? "prestige" : b.megapack ? "mega" : "core";
    const q = norm(s.buildSearch ?? "");
    const pass = (b) => (s.buildFilter === "all" || kind(b) === s.buildFilter || (s.buildFilter === "prestige" && b.prestigeBuild)) &&
      (!q || norm([b.name, b.concept, b.archetype, b.progressionText, b.credit].join(" ")).includes(q));
    ctx.buildList = shown.filter((b) => pass(b) || b.selected);
    const counts = {}; for (const b of shown) { counts[kind(b)] = (counts[kind(b)] ?? 0) + 1; if (b.prestigeBuild && kind(b) !== "prestige") counts.prestige = (counts.prestige ?? 0) + 1; }
    ctx.buildFilters = [["all", "All"], ["core", "Core"], ["mega", "Megapack"], ["prestige", "Prestige"], ["adapted", "3.5 → PF1"], ["npc", "Simple NPCs"], ["saved", "Yours"]]
      .map(([id, label]) => ({ id, label, n: id === "all" ? shown.length : counts[id] ?? 0, active: s.buildFilter === id }))
      .filter((f) => f.id === "all" || f.n || f.active);
    ctx.showBuildFilters = all.length > 6;
    ctx.hiddenBuilds = all.length - ctx.buildList.length;
    ctx.freeSelected = !s.buildId;
    ctx.archetypes = (this.cls?.archetypes ?? []).map((a) => {
      const r = ratingOf(this.ratings, a.name);
      const applied = (this.data.play?.archetypes ?? []).some((x) => x.classId === this.cls.id && norm(x.name) === norm(a.name));
      return { ...a, badge: badge(r?.rating ?? a.rating), selected: a.name === s.archetype, applied };
    }).sort((a, b) => (RATINGS[b.badge.key]?.score ?? 0) - (RATINGS[a.badge.key]?.score ?? 0));
  }

  async step_abilities(ctx) {
    const s = this.state, race = this.race;
    const rm = racialMods(race, s.flexAbility, s.flexRacial ? s.racialAssign : null);
    const prio = this.planner?.priority() ?? ABILS;
    const fin = this.plan?.abilities ?? {};
    ctx.abilRows = ABILS.map((a) => ({
      key: a, label: ABIL_LABEL[a], name: ABIL_NAME[a], base: s.base[a], racial: rm[a] ? signed(rm[a]) : "",
      inc: (fin[a] ?? 0) - (Number(s.base[a]) || 10) - rm[a] || "", total: fin[a], mod: signed(mod(fin[a] ?? 10)),
      rating: badge(this.cls?.abilities?.[a]), prio: prio.indexOf(a) + 1
    }));
    ctx.flexOptions = ABILS.map((a) => ({ key: a, label: ABIL_NAME[a], selected: s.flexAbility === a }));
    ctx.isFlex = !!race?.flexible;
    if (s.flexRacial && racialValues(race).length) {
      ctx.racialSlots = racialValues(race).map((v, i) => ({ i, value: signed(v), bad: v < 0,
        options: ABILS.map((a) => ({ key: a, label: ABIL_NAME[a], selected: s.racialAssign?.[i] === a })) }));
      ctx.racialDupe = !validRacialAssign(race, s.racialAssign);
    }
    const pb = pbBudget(s.method, s.pbBudget);
    if (pb != null) { const c = pointCost(s.base); ctx.pb = { budget: pb, cost: isNaN(c) ? "?" : c, over: c > pb }; }
  }

  async step_timeline(ctx) {
    const s = this.state, p = this.plan;
    if (!p) return;
    const r = this.ratings;
    // every class of the character offers its own picks (order, bloodline, domains…)
    const myClasses = p.classes.map((c) => c.cls).filter(Boolean);
    ctx.pickRows = myClasses.flatMap((c) => c.options ?? []).filter((o) => o.pick).map((o) => {
      const chosen = p.picks[o.key] ?? [];
      return { key: o.key, label: o.label, slots: Array.from({ length: o.count ?? 1 }, (_, i) => ({ i, value: chosen[i] ?? "" })) };
    });
    const explain = (name, check) => {
      const rt = ratingOf(r, name);
      return {
        badge: badge(rt?.rating),
        why: [rt ? `${RATINGS[rt.rating].label}: ${rt.sources.map((x) => `${x.guide} (${RATINGS[x.rating].label})`).join("; ")}` : "Not rated by the guides",
          rt?.note ?? "", check?.missing?.length ? `Missing: ${check.missing.join("; ")}` : "", check?.unchecked?.length ? `Not verified: ${check.unchecked.join("; ")}` : "",
          check && !check.found ? "Not found in your compendiums" : ""].filter(Boolean).join("\n")
      };
    };
    const srcLabel = { locked: "your choice", build: "build", prereq: "prerequisite", guide: "guide pick", fallback: "filler", empty: "" };
    // plain-language "why this choice?" for each slot
    const reason = (x) => {
      const rt = x.name ? ratingOf(r, x.name) : null;
      const grade = rt ? `rated ${RATINGS[rt.rating].label}${rt.sources?.[0] ? ` by ${rt.sources[0].guide}` : ""}` : "not rated by the guides";
      const base = {
        locked: "You chose this; the rest of the timeline adapts around it.",
        build: `The ${this.build?.name ?? "build"} takes it at this level (${grade}).`,
        prereq: `Taken now because ${x.forName ?? "a later pick"} needs it.`,
        guide: `The best choice you qualify for at this level (${grade}).`,
        fallback: "Nothing rated fits yet, so a reliable general pick.",
        empty: "No valid choice found — open the picker to see why."
      }[x.source] ?? "";
      return [base, rt?.note].filter(Boolean).join(" ");
    };
    // class of each level: base classes, plus prestige classes (adapted ones when allowed), marked when they cannot be entered yet
    const allowAdapted = !!game.settings.get(MOD, "allowAdapted");
    const choices = this.data.classes.filter((c) => !c.adapted || allowAdapted)
      .sort((a, b) => (a.prestige - b.prestige) || a.name.localeCompare(b.name));
    const counts = {};
    ctx.multiclass = p.multiclass || Object.keys(s.levelClass ?? {}).length > 0;
    ctx.storyClasses = [...new Set(p.fullSeq.slice(0, p.level))].map((id) => this.data.classes.find((c) => c.id === id)).filter((c) => c?.requirements?.story?.length)
      .map((c) => ({ id: c.id, name: c.name, text: c.requirements.story.join("; "), ok: !!s.storyOk?.[c.id] || s.ignoreSettingReqs, freed: s.ignoreSettingReqs }));
    ctx.levels = p.levels.map((l) => ({
      classChoices: choices.map((c) => ({ id: c.id, label: `${c.prestige ? "★ " : ""}${c.name}${c.adapted ? " (3.5 → PF1)" : ""}`, selected: c.id === l.classId })),
      classTag: `${l.className} ${(counts[l.classId] = (counts[l.classId] ?? 0) + 1)}`, adapted: !!this.data.classes.find((c) => c.id === l.classId)?.adapted,
      changedClass: !!s.levelClass?.[l.level], blocked: l.blockedClass ?? null, advances: l.advances.map((id) => this.data.classes.find((c) => c.id === id)?.name ?? id),
      ...l,
      feats: l.feats.map((f) => ({ ...f, ...explain(f.name, f.check), src: srcLabel[f.source], reason: reason(f) })),
      options: l.options.map((o) => ({ ...o, ...explain(o.name, o.check), src: srcLabel[o.source], reason: reason(o) })),
      incOptions: l.increase ? ABILS.map((a) => ({ key: a, label: ABIL_LABEL[a], selected: a === l.increase })) : null,
      hpText: Number.isInteger(l.hp) ? l.hp : l.hp.toFixed(1), hasSpike: l.spikes.length > 0
    }));
    ctx.traitRows = s.traits.map((t, i) => ({ i, name: t, ...explain(t, null) }));
  }

  async step_skills(ctx) {
    const s = this.state, p = this.plan;
    if (!p) return;
    const cs = p.info.classSkills ?? new Set();
    const prio = this.build?.skills ?? [];
    const used = Object.values(p.skills.ranks).reduce((a, b) => a + (Number(b) || 0), 0);
    ctx.skillRows = Object.entries(SKILLS).map(([k, label]) => {
      const rank = Number(p.skills.ranks[k]) || 0, isClass = cs.has(k);
      const bonus = rank + mod(p.abilities[SKILL_ABIL[k]]) + (isClass && rank > 0 ? 3 : 0);
      return { key: k, label, rank, isClass, abil: ABIL_LABEL[SKILL_ABIL[k]], bonus: signed(bonus), suggested: prio.includes(k), over: rank > s.level };
    }).sort((a, b) => (b.suggested - a.suggested) || (b.isClass - a.isClass) || a.label.localeCompare(b.label));
    ctx.skillTotal = p.skills.total; ctx.skillUsed = used; ctx.skillOver = used > p.skills.total;
  }

  async step_spells(ctx) {
    const p = this.plan;
    if (!p?.spellbooks?.length) return;
    ctx.books = p.spellbooks.map((b, i) => {
      const bc = this.data.classes.find((c) => c.id === b.classId), c = bc.caster;
      const casterText = `${c.type === "prepared" ? "Prepared" : "Spontaneous"} ${c.kind} caster (${ABIL_NAME[c.ability]}) · caster level ${b.casterLevel} · highest spell level ${b.max}${c.grimoire ? " · spellbook gets extra spells" : ""}${c.type === "spontaneous" ? " · limited by spells known" : ""}`;
      const spellLevels = [];
      for (let l = b.from; l <= b.max; l++) {
        const chosen = b.chosen[l] ?? [];
        const cands = this.planner.spellCandidates(l, bc);
        const names = new Set(cands.map((x) => baseName(x.name)));
        const rows = cands.slice(0, 40).map((x) => ({ ...x, badge: badge(x.rating), checked: chosen.some((n) => baseName(n) === baseName(x.name)),
          why: x.sources.map((y) => `${y.guide} (${RATINGS[y.rating].label})`).join("; ") }));
        spellLevels.push({ level: l, label: l === 0 ? (c.kind === "divine" ? "Orisons (0-level)" : "Cantrips (0-level)") : `${l}${l === 1 ? "st" : l === 2 ? "nd" : l === 3 ? "rd" : "th"}-level spells`, rows, count: chosen.length, cap: b.known?.[l] ?? null,
          extra: chosen.filter((n) => !names.has(baseName(n))).join(", "), grimoire: (b.grimoire?.[l] ?? []).join(", "), book: i === 0 ? "" : b.classId });
      }
      return { title: p.spellbooks.length > 1 ? `${bc.name}` : "", casterText, spellLevels, book: i === 0 ? "" : b.classId };
    });
  }

  async step_gear(ctx) {
    const s = this.state;
    ctx.gearText = s.gear.join("\n");
    ctx.packs = this.packCards();
    const chosen = this.plan?.spells?.chosen ?? {};
    const spellLevel = (n) => { for (const [l, list] of Object.entries(chosen)) if (list.some((x) => baseName(x) === baseName(n))) return Number(l); return null; };
    const cur = priceList(s.gear, spellLevel), budget = budgetFor(s.level, this.cls?.id);
    ctx.wealth = { budget: gp(budget), total: gp(cur.total), gold: gp(s.gold), over: cur.total + (Number(s.gold) || 0) > budget * 1.001, unpriced: cur.unpriced.join(", "),
      pct: Math.min(100, Math.round(((cur.total + (Number(s.gold) || 0)) / budget) * 100)), level: s.level, custom: s.gearManual };
  }

  async step_review(ctx) {
    if (!this.plan) return;
    const resolved = await this.resolved();
    const typesFor = (r) => (r.kind === "Gear" ? ["weapon", "equipment", "consumable", "loot"] : r.kind.startsWith("Spell") ? ["spell"] : ["feat"]);
    ctx.missing = missingOf(resolved).map((r) => ({ ...r, suggestions: search(r.name, { types: typesFor(r), limit: 5 }).map((e) => e.name) }));
    ctx.matched = resolved.filter((r) => r.entry && !r.dropped && r.matchedAs).map((r) => ({ name: r.name, as: r.matchedAs }));
    ctx.dropped = resolved.filter((r) => r.dropped);
    ctx.found = resolved.filter((r) => r.entry && !r.dropped).length;
    ctx.optionalMissing = resolved.filter((r) => !r.entry && r.optional && !r.generated).map((r) => `${r.kind}: ${r.name}`);
    ctx.tactics = this.state.tactics ?? {};
    ctx.packOptions = this.packCards();
  }

  // ---------------------------------------------------------------- listeners
  activateListeners(html) {
    super.activateListeners(html);
    closePicker();
    const s = this.state;
    const rerender = () => this.render();
    const ACTIONS = {
      mode: (d) => { s.mode = d.mode; },
      next: () => this.goto(s.step + 1),
      prev: () => this.goto(s.step - 1),
      goto: (d) => this.goto(Number(d.index)),
      theme: (d) => { s.theme = d.theme; },
      premade: (d) => this.setPremade(d.id),
      // clicking the card that is already selected moves on to the next step
      "select-class": (d) => (d.id === s.classId ? this.goto(s.step + 1) : this.setClass(d.id)),
      "select-race": (d) => (d.id === s.raceId ? this.goto(s.step + 1) : this.setRace(d.id)),
      "select-build": (d) => ((d.id || null) === (s.buildId || null) && s.buildPinned ? this.goto(s.step + 1) : this.setBuild(d.id)),
      "show-all-classes": () => { s.showAllClasses = !s.showAllClasses; },
      "show-all-builds": () => { s.showAllBuilds = !s.showAllBuilds; },
      "build-filter": (d) => { s.buildFilter = d.id || "all"; },
      surprise: () => this.surprise(),
      "random-name": () => { s.name = randomName(this.data.names, s.raceId); s.appearance = randomAppearance(this.data.names, this.race?.name ?? ""); },
      "auto-abilities": () => { s.base = assignArray(this.planner?.priority() ?? ABILS, s.method, s.pbBudget); },
      "auto-racial": () => { s.racialAssign = autoRacialAssign(this.race, this.build?.priority ?? this.planner?.priority()); },
      unlock: (d) => { delete s.locks[d.slot]; },
      "add-dip": (d) => this.addDip(d.id, Number(d.levels) || 1, Number(d.at) || 2),
      "remove-dip": (d) => this.removeDip(d.id),
      "story-ok": (d) => { s.storyOk ??= {}; s.storyOk[d.id] = !s.storyOk[d.id]; },
      "unlock-all": () => { s.locks = {}; },
      "reroll-hp": (d) => { s.hpRolls ??= {}; delete s.hpRolls[d.level]; },
      "auto-skills": () => { s.skillsManual = false; },
      "clear-skills": () => { s.skillsManual = true; s.skills = {}; },
      "auto-spells": () => { s.spells = null; s.spellsBy = {}; },
      "auto-gear": () => { s.gearManual = false; s.goldManual = false; },
      "use-pack": (d) => { s.gearPack = d.pack; s.gearManual = false; s.goldManual = false; },
      replace: (d) => { s.replacements[d.key] = d.name; },
      drop: (d) => { s.replacements[d.key] = ""; },
      restore: (d) => { delete s.replacements[d.key]; },
      manager: () => game.modules.get(MOD).api.openManager(),
      reset: async () => {
        if (s.classId && !(await Dialog.confirm({ title: "Start over", content: "<p>Clear every choice and start a new character?</p>", rejectClose: false }))) return;
        this.state = defaultState(); this.planner = null; this.plan = null;
      },
      "fix-missing": () => { s.mode = "detailed"; s.step = this.steps.length - 1; },
      "toggle-learning": () => game.settings.set(MOD, "learningMode", !game.settings.get(MOD, "learningMode"))
    };
    html.find("[data-action]").on("click", async (ev) => {
      ev.preventDefault();
      const el = ev.currentTarget, a = el.dataset.action;
      if (a === "forge") return this.forge(el, 1);
      if (a === "forge-group") return npcToolsAllowed() ? this.forge(el, Math.max(1, Number(s.groupCount) || 1)) : null;
      if (a === "save-build") return npcToolsAllowed() ? this.saveAsBuild() : null;
      if (!ACTIONS[a]) return;
      const stepBefore = s.step;
      const r = await ACTIONS[a](el.dataset);
      if (!["next", "prev", "goto"].includes(a) && !(a.startsWith("select-") && s.step !== stepBefore)) rerender();
      return r;
    });

    html.find("[data-field]").on("change", async (ev) => {
      const el = ev.currentTarget, f = el.dataset.field;
      let v = el.type === "checkbox" ? el.checked : el.value;
      if (el.dataset.dtype === "Number") v = Number(v) || 0;
      switch (f) {
        case "role": await this.setRole(v); break;
        case "classId": await this.setClass(v); break;
        case "raceId": await this.setRace(v); break;
        case "buildId": await this.setBuild(v); break;
        case "level": this.setLevel(v); break;
        case "gold": s.gold = Math.max(0, v); s.goldManual = true; break;
        case "favoredClass": s.favoredClass = v; break;
        case "buildSearch": s.buildSearch = String(v ?? ""); break;
        case "premadeSearch": s.premadeSearch = String(v ?? ""); break;
        case "gearPack": if (v) { s.gearPack = v; s.gearManual = false; s.goldManual = false; } break;
        case "crTarget": s.crTarget = v; if (v !== "") this.setLevel(levelForCR(v), { fromCR: true }); break;
        case "method": s.method = v; s.base = assignArray(this.planner?.priority() ?? ABILS, s.method, s.pbBudget); break;
        case "pbBudget": s.pbBudget = Math.max(0, Math.min(102, v)); s.base = assignArray(this.planner?.priority() ?? ABILS, s.method, s.pbBudget); break;
        case "actorType": {
          const was = defaultMethod(s.actorType);
          s.actorType = npcToolsAllowed() ? v : "character";
          if (s.method === was) { s.method = defaultMethod(s.actorType); s.base = assignArray(this.planner?.priority() ?? ABILS, s.method, s.pbBudget); }
          s.racialAssign = null;
          break;
        }
        default: foundry.utils.setProperty(s, f, v);
      }
      rerender();
    });

    // Choice pickers (timeline slots, class picks, traits) — same popover in quick and detailed modes.
    html.find("[data-slot]").on("click", (ev) => {
      ev.preventDefault();
      const el = ev.currentTarget, id = el.dataset.slot;
      openPicker(el, {
        title: el.dataset.label || "Choose", items: this.planner?.alternatives(id) ?? [], current: el.value ?? el.textContent.trim(),
        locked: !!s.locks[id], onPick: (n) => { s.locks[id] = n; rerender(); }, onClear: () => { delete s.locks[id]; rerender(); }
      });
    });
    html.find("[data-racial]").on("change", (ev) => {
      const i = Number(ev.currentTarget.dataset.racial), v = ev.currentTarget.value;
      const cur = [...(s.racialAssign ?? [])];
      const j = cur.indexOf(v);
      if (j >= 0 && j !== i) cur[j] = cur[i]; // swap so every ability stays different
      cur[i] = v; s.racialAssign = cur;
      rerender();
    });
    html.find("[data-level-class]").on("change", async (ev) => { await this.setLevelClass(Number(ev.currentTarget.dataset.levelClass), ev.currentTarget.value); rerender(); });
    html.find("[data-increase]").on("change", (ev) => { s.increases[ev.currentTarget.dataset.increase] = ev.currentTarget.value; rerender(); });
    html.find("[data-pick]").on("click", (ev) => {
      const el = ev.currentTarget, key = el.dataset.pick, i = Number(el.dataset.i);
      const opt = this.cls?.options?.find((o) => o.key === key);
      const cur = [...(s.picks?.[key] ?? this.plan?.picks?.[key] ?? [])];
      const others = new Set(cur.filter((_, j) => j !== i).map(norm));
      const items = (opt ? this.planner.optionCandidates(opt) : []).map((n) => {
        const rt = ratingOf(this.ratings, n);
        return { name: n, rating: rt?.rating ?? null, score: rt ? RATINGS[rt.rating].score : -1, note: rt?.note ?? "", ok: !others.has(norm(n)), why: "Already picked" };
      }).sort((a, b) => (b.ok - a.ok) || (b.score - a.score) || a.name.localeCompare(b.name));
      openPicker(el, {
        title: opt?.label ?? "Choose", items, current: el.value,
        onPick: (n) => { cur[i] = n; s.picks ??= {}; s.picks[key] = cur.filter(Boolean); rerender(); }
      });
    });
    html.find("[data-trait]").on("click", (ev) => {
      const el = ev.currentTarget, i = Number(el.dataset.trait);
      const others = new Set(s.traits.filter((_, j) => j !== i).map(norm));
      const rated = ratedNames(this.ratings, ["trait"]);
      const names = new Map(rated.map((t) => [norm(t.name), t.name]));
      for (const e of entriesOfType("feat", "trait")) if (!names.has(norm(e.name))) names.set(norm(e.name), e.name);
      const items = [...names.values()].map((n) => {
        const rt = ratingOf(this.ratings, n);
        return { name: n, rating: rt?.rating ?? null, score: rt ? RATINGS[rt.rating].score : -1, note: rt?.note ?? "", ok: !others.has(norm(n)), why: "Already picked" };
      }).sort((a, b) => (b.ok - a.ok) || (b.score - a.score) || a.name.localeCompare(b.name));
      openPicker(el, { title: `Trait ${i + 1}`, items, current: el.value, onPick: (n) => { s.traits[i] = n; rerender(); } });
    });
    html.find("[data-skill]").on("change", (ev) => {
      if (!s.skillsManual) { s.skills = { ...(this.plan?.skills.ranks ?? {}) }; s.skillsManual = true; }
      s.skills[ev.currentTarget.dataset.skill] = Math.max(0, Number(ev.currentTarget.value) || 0);
      rerender();
    });
    // spells: the first caster class writes state.spells, the others state.spellsBy[classId]
    const bookOf = (id) => {
      const sb = this.plan?.spellbooks?.find((b) => b.classId === id) ?? this.plan?.spells;
      if (!id) return (s.spells ??= clone(sb?.chosen ?? {}));
      s.spellsBy ??= {};
      return (s.spellsBy[id] ??= clone(sb?.chosen ?? {}));
    };
    html.find("[data-spell-level][data-spell-name]").on("change", (ev) => {
      const el = ev.currentTarget, l = el.dataset.spellLevel, n = el.dataset.spellName;
      const book = bookOf(el.dataset.book || "");
      const list = (book[l] ??= []);
      const i = list.findIndex((x) => baseName(x) === baseName(n));
      if (el.checked && i < 0) list.push(n); else if (!el.checked && i >= 0) list.splice(i, 1);
      rerender();
    });
    html.find("[data-spell-extra]").on("change", (ev) => {
      const el = ev.currentTarget, l = el.dataset.spellExtra, id = el.dataset.book || "";
      const book = bookOf(id);
      const known = new Set(this.planner.spellCandidates(Number(l), id ? this.data.classes.find((c) => c.id === id) : this.cls).map((x) => baseName(x.name)));
      const kept = (book[l] ?? []).filter((n) => known.has(baseName(n)));
      book[l] = [...kept, ...el.value.split(",").map((x) => x.trim()).filter(Boolean)];
      rerender();
    });
    html.find("[data-gear]").on("change", (ev) => { s.gear = ev.currentTarget.value.split("\n").map((x) => x.trim()).filter(Boolean); s.gearManual = true; rerender(); });
    html.find("[data-tactic]").on("change", (ev) => { s.tactics ??= {}; s.tactics[ev.currentTarget.dataset.tactic] = ev.currentTarget.value; });
    html.find("[data-replace-input]").on("change", (ev) => { const v = ev.currentTarget.value.trim(); if (v) s.replacements[ev.currentTarget.dataset.replaceInput] = v; rerender(); });
  }

  goto(i) {
    i = Math.max(0, Math.min(this.steps.length - 1, i));
    if (i >= 2 && !this.state.classId) { ui.notifications.warn("Pick a class first."); i = 1; }
    this.state.step = i;
    this.render();
  }

  // ---------------------------------------------------------------- forging
  async forge(btn, count = 1) {
    if (!this.planner) return ui.notifications.warn("Pick a class (or a premade) first.");
    btn.disabled = true;
    const base = clone(this.state);
    const pack = base.destination === "world" ? null : base.destination;
    try {
      let folder = base.folder || null;
      if (count > 1 && !pack) folder = (await Folder.create({ name: `${base.name || this.build?.name || this.cls.name} (group)`, type: "Actor" }))?.id ?? folder;
      const made = [];
      // no personal name: the actor takes the premade's (or a generic) name and its token gets an adjective ("Angry Town Guard")
      const generic = !base.name?.trim();
      const genericName = this.premade?.name ?? `${this.race?.name ?? ""} ${this.build?.name ?? this.cls.name}`.trim();
      for (let i = 0; i < count; i++) {
        ui.notifications.info(`Forge: ${FORGE_QUIPS[i % FORGE_QUIPS.length]}`);
        const st = clone(base);
        st.folder = folder;
        if (generic) { st.name = genericName; st.genericName = true; }
        if (count > 1) {
          if (!generic) st.name = randomName(this.data.names, st.raceId);
          st.appearance = randomAppearance(this.data.names, this.race?.name ?? "");
          if (base.groupVary) st.queues = surpriseQueues(this.planner, st, Date.now() + i * 7919);
          st.hpRolls = {};
        }
        const { actor, placeholders } = await forgeNPC(st, this.planner, { pack, companions: count === 1 });
        if (count === 1 && !pack && actor.type === "character" && !game.user.isGM && !game.user.character) await game.user.update({ character: actor.id });
        made.push(actor);
        if (count === 1) {
          ui.notifications.info(placeholders.length ? `${actor.name} is forged! ${placeholders.length} placeholder(s) listed in the biography.` : `${actor.name} is forged!`);
          actor.sheet?.render(true);
        }
      }
      if (count > 1) ui.notifications.info(`NPC Forge: ${made.length} NPCs forged.`);
      // start over for the next character; keep where things go and who they are for
      const keep = { destination: base.destination, folder: base.folder, actorType: base.actorType, mode: base.mode, groupCount: base.groupCount, groupVary: base.groupVary };
      this.state = Object.assign(defaultState(), keep);
      this.planner = null; this.plan = null;
      this.render();
    } catch (e) {
      console.error(e);
      ui.notifications.error(`NPC Forge: ${e.message}`);
    } finally { btn.disabled = false; }
  }

  async saveAsBuild() {
    const p = this.plan, s = this.state, cls = this.cls;
    if (!p) return;
    const name = await Dialog.prompt({
      title: "Save as build", content: `<p>Build name:</p><input type="text" name="n" value="${s.name ? s.name + "'s build" : "My build"}" style="width:100%">`,
      callback: (html) => html.find("input[name=n]").val(), rejectClose: false
    });
    if (!name) return;
    const build = {
      id: `saved-${foundry.utils.randomID(8)}`, classId: cls.id, name, role: s.role || this.build?.role || cls.roles?.[0] || "melee",
      difficulty: this.build?.difficulty ?? 1, archetype: s.archetype, concept: s.concept || this.build?.concept || "",
      engine: this.build?.engine ?? [], powerSpikes: this.build?.powerSpikes ?? [], priority: [...ABILS].sort((a, b) => (s.base[b] ?? 10) - (s.base[a] ?? 10)), races: [s.raceId],
      feats: p.feats.filter((f) => f.kind !== "bonus").map((f) => f.name), bonusFeats: p.feats.filter((f) => f.kind === "bonus").map((f) => f.name),
      options: Object.fromEntries([...Object.entries(p.picks), ...(cls.options ?? []).filter((o) => !o.pick).map((o) => [o.key, p.options.filter((x) => x.key === o.key).map((x) => x.name)])]),
      traits: s.traits.filter(Boolean), skills: Object.entries(p.skills.ranks).sort((a, b) => b[1] - a[1]).map(([k]) => k),
      spells: p.spells?.chosen ?? {}, gear: { 1: s.gear }, tactics: s.tactics ?? {}
    };
    // multiclass: keep the class of every level, compressed ([["fighter", 1], ["wizard", 5], …])
    if (p.multiclass) {
      build.progression = [];
      for (const id of p.seq) { const last = build.progression.at(-1); if (last?.[0] === id) last[1]++; else build.progression.push([id, 1]); }
      build.spellsBy = Object.fromEntries((p.spellbooks ?? []).slice(1).map((b) => [b.classId, b.chosen]));
    }
    await saveBuild(build);
    Object.assign(s, { buildId: build.id, buildPinned: true });
    ui.notifications.info(`Build "${name}" saved. It now appears with the ${cls.name} builds.`);
  }
}
