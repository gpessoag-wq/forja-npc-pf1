export function norm(s) {
  return (s ?? "").toString().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[’`´]/g, "'").replace(/\s+/g, " ").trim();
}
/** "Short Sword" and "Shortsword" → "shortsword". */
export const compact = (s) => norm(s).replace(/[^a-z0-9]/g, "");
/** "Longbow, Composite" and "Composite Longbow" → "composite longbow". */
export const sortedWords = (s) => norm(s).replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(Boolean).sort().join(" ");
/** Flattens pf1 learnedAt data ({ class: { wizard: 3 } } or { class: [["wizard", 3]] }) into [category, name, level]. */
export function learnedPairs(learnedAt) {
  const out = [];
  for (const [cat, val] of Object.entries(learnedAt ?? {})) {
    if (Array.isArray(val)) { for (const p of val) if (Array.isArray(p)) out.push([cat, String(p[0]), Number(p[1])]); }
    else if (val && typeof val === "object") for (const [k, l] of Object.entries(val)) out.push([cat, k, Number(l)]);
  }
  return out;
}
/** Name without "(Ex)", "(Su)", "(Sp)" and trailing punctuation. */
export function baseName(s) {
  return norm(s).replace(/\s*\((ex|su|sp)\)\s*$/i, "").replace(/[.:]+$/, "").trim();
}
export const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
export const stripHTML = (h) => String(h ?? "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|li|h\d)>/gi, "\n").replace(/<[^>]+>/g, " ")
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&ndash;|&mdash;/g, "-").replace(/[ \t]+/g, " ").trim();
export const clone = (x) => (globalThis.foundry?.utils?.deepClone ? foundry.utils.deepClone(x) : structuredClone(x));
export const pick = (arr, rnd = Math.random) => arr[Math.floor(rnd() * arr.length)];
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const signed = (n) => (n >= 0 ? `+${n}` : `${n}`);
