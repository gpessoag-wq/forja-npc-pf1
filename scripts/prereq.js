// Prerequisite parser/evaluator. Reads the "Prerequisite(s):" line of compendium descriptions.
import { norm, stripHTML } from "./util.js";
import { rewriteReq, NEW_FEAT_MAP } from "./feattax.js";

const ABIL_RX = /^(str|dex|con|int|wis|cha)(?:ength|terity|stitution|elligence|dom|risma)?\s*(\d+)\b/i;
const BAB_RX = /(?:base attack bonus|\bbab)\s*\+?\s*(\d+)/i;
const CL_RX = /caster level\s*(\d+)/i;
const CHARLVL_RX = /(?:character level\s*(\d+)|(\d+)(?:st|nd|rd|th)[- ]level character)/i;
const CLASSLVL_RX = [/^([a-z][a-z' ()-]*?)\s+level\s*(\d+)/i, /^(\d+)(?:st|nd|rd|th)[- ]level\s+([a-z][a-z' ()-]*)/i, /^([a-z][a-z' ()-]*?)\s+(\d+)(?:st|nd|rd|th)?$/i];
const RANKS_RX = /^(.+?)\s+(\d+)\s+ranks?\b/i;
const FEATURE_RX = /class feature|class ability|ability to|channel energy|sneak attack|rage|ki pool|bloodline|mystery|domain|spellcasting|cast \w+ spells|arcane pool|grit|panache|judgment|bardic|wild shape|mutagen|bomb|hex|smite|lay on hands|favored enemy|weapon training|armor training|evasion|trapfinding|familiar|animal companion|eidolon|deity|alignment|patron|curse|implement|phrenic|kinetic|burn|studied target|challenge|order|fervor|blessing|inspire|performance/i;

const SKILL_NAMES = {
  acrobatics: "acr", appraise: "apr", bluff: "blf", climb: "clm", diplomacy: "dip", "disable device": "dev", disguise: "dis",
  "escape artist": "esc", fly: "fly", "handle animal": "han", heal: "hea", intimidate: "int", "knowledge (arcana)": "kar",
  "knowledge (dungeoneering)": "kdu", "knowledge (engineering)": "ken", "knowledge (geography)": "kge", "knowledge (history)": "khi",
  "knowledge (local)": "klo", "knowledge (nature)": "kna", "knowledge (nobility)": "kno", "knowledge (planes)": "kpl",
  "knowledge (religion)": "kre", linguistics: "lin", perception: "per", ride: "rid", "sense motive": "sen",
  "sleight of hand": "slt", spellcraft: "spl", stealth: "ste", survival: "sur", swim: "swm", "use magic device": "umd"
};

/** Pulls the prerequisite line out of an HTML description. */
function extractPrereqText(html) {
  if (!html) return null;
  const t = stripHTML(html).replace(/\n+/g, " ");
  const m = t.match(/prerequisites?\s*[:\-–]\s*(.+?)(?=\s*(?:benefits?|normal|special|note|$)\s*[:\-–]?)/i);
  if (!m) return null;
  return m[1].replace(/\.\s*$/, "").trim();
}

function parseToken(tok, ctxNames) {
  const t = tok.trim().replace(/^(and|or)\s+/i, "").replace(/\.$/, "");
  if (!t || /^none$/i.test(t)) return null;
  let m;
  if ((m = t.match(ABIL_RX))) return { kind: "ability", ability: m[1].toLowerCase(), value: Number(m[2]), text: t };
  if ((m = t.match(BAB_RX))) return { kind: "bab", value: Number(m[1]), text: t };
  if ((m = t.match(CL_RX))) return { kind: "casterLevel", value: Number(m[1]), text: t };
  if ((m = t.match(CHARLVL_RX))) return { kind: "charLevel", value: Number(m[1] ?? m[2]), text: t };
  if ((m = t.match(RANKS_RX))) {
    const key = SKILL_NAMES[norm(m[1])] ?? (norm(m[1]).startsWith("knowledge") ? "k*" : null);
    return key ? { kind: "skill", skill: key, value: Number(m[2]), text: t } : { kind: "unchecked", text: t };
  }
  for (const rx of CLASSLVL_RX) {
    if ((m = t.match(rx))) {
      const [a, b] = /^\d/.test(m[1]) ? [m[2], m[1]] : [m[1], m[2]];
      const cls = norm(a);
      if (ctxNames.classes.has(cls)) return { kind: "classLevel", cls, value: Number(b), text: t };
    }
  }
  const racesHit = ctxNames.races.get(norm(t));
  if (racesHit) return { kind: "race", race: racesHit, text: t };
  if (FEATURE_RX.test(t) && !ctxNames.isFeat(t)) return { kind: "unchecked", text: t };
  const base = t.replace(/\s*\(.*?\)\s*$/, "").trim();
  if (ctxNames.isFeat(base) || ctxNames.isFeat(t)) return { kind: "feat", name: ctxNames.isFeat(t) ? t : base, text: t };
  if (ctxNames.isOption(base)) return { kind: "option", name: base, text: t };
  return { kind: "unchecked", text: t };
}

/** Parse "Str 13, Power Attack, base attack bonus +1" → list of requirement groups (each group: alternatives). */
function parsePrereqs(text, ctxNames) {
  if (!text) return [];
  const parts = text.split(/[;,](?![^()]*\))/).map((s) => s.trim()).filter(Boolean);
  const groups = [];
  for (const p of parts) {
    const alts = p.split(/\s+or\s+/i).map((x) => parseToken(x, ctxNames)).filter(Boolean);
    if (alts.length) groups.push(alts);
  }
  return groups;
}

/** Applies the feat-tax rule to parsed groups. */
function applyFeatTax(groups) {
  const out = [];
  for (const g of groups) {
    const alts = [];
    let dropped = false;
    for (const r of g) {
      if (r.kind !== "feat") { alts.push(r); continue; }
      const rw = rewriteReq(r.name);
      if (rw === undefined) alts.push(r);
      else if (rw === null) dropped = true;
      else if (rw.bab) alts.push({ kind: "bab", value: rw.bab, text: `BAB +${rw.bab} (feat tax: ${r.name})` });
      else alts.push({ kind: "feat", name: rw.feat, text: `${rw.feat} (feat tax: ${r.name})` });
    }
    if (dropped && !alts.length) continue;
    if (alts.length) out.push(alts);
  }
  // drop requirements that now duplicate (e.g. "Deft Maneuvers" twice)
  const seen = new Set();
  return out.filter((g) => { const k = g.map((r) => r.kind + (r.name ?? r.value)).join("|"); if (seen.has(k)) return false; seen.add(k); return true; });
}

/** Builds requirement groups for a named item. */
export function prereqsFor(name, description, ctxNames, featTax) {
  if (featTax) {
    const nf = NEW_FEAT_MAP.get(norm(name));
    if (nf) return parsePrereqs(nf.prereq, ctxNames);
  }
  const groups = parsePrereqs(extractPrereqText(description), ctxNames);
  return featTax ? applyFeatTax(groups) : groups;
}

/**
 * ctx: { abilities, bab, charLevel, classLevels:{name:level}, casterLevel, feats:Set(norm), options:Set(norm), skills:{key:ranks}, race }
 * returns { ok, missing:[text], unchecked:[text], missingFeats:[name] }
 */
const has = (set, name) => { const n = norm(name); return set.has(n) || set.has(n.replace(/\s*\(.*\)\s*$/, "")); };
export function evaluate(groups, ctx) {
  const missing = [], unchecked = [], missingFeats = [];
  for (const g of groups) {
    let ok = false, onlyUnchecked = true;
    for (const r of g) {
      let pass = false;
      switch (r.kind) {
        case "ability": pass = (ctx.abilities[r.ability] ?? 10) >= r.value; onlyUnchecked = false; break;
        case "bab": pass = ctx.bab >= r.value; onlyUnchecked = false; break;
        case "casterLevel": pass = (ctx.casterLevel ?? 0) >= r.value; onlyUnchecked = false; break;
        case "charLevel": pass = ctx.charLevel >= r.value; onlyUnchecked = false; break;
        case "classLevel": pass = (ctx.classLevels[r.cls] ?? 0) >= r.value; onlyUnchecked = false; break;
        case "skill": pass = r.skill === "k*" ? Object.entries(ctx.skills).some(([k, v]) => k.startsWith("k") && v >= r.value) : (ctx.skills[r.skill] ?? 0) >= r.value; onlyUnchecked = false; break;
        case "race": pass = ctx.race === r.race; onlyUnchecked = false; break;
        case "feat": pass = has(ctx.feats, r.name) || has(ctx.options, r.name); onlyUnchecked = false; break;
        case "option": pass = has(ctx.options, r.name) || has(ctx.feats, r.name); onlyUnchecked = false; break;
        default: pass = true;
      }
      if (pass) { ok = true; break; }
    }
    if (!ok) {
      missing.push(g.map((r) => r.text).join(" or "));
      const f = g.find((r) => r.kind === "feat");
      if (f && g.length === 1) missingFeats.push(f.name);
    } else if (onlyUnchecked) unchecked.push(g.map((r) => r.text).join(" or "));
  }
  return { ok: missing.length === 0, missing, unchecked, missingFeats };
}

