// Names, appearance, CR helpers.
import { pick } from "./util.js";

export function randomName(names, raceId, rnd = Math.random) {
  const g = names?.group?.[raceId] ?? "human";
  const pool = names?.names?.[g] ?? names?.names?.human;
  if (!pool) return "";
  return `${pick(pool.first, rnd)} ${pick(pool.last, rnd)}`;
}

export function randomAppearance(names, raceName = "", rnd = Math.random) {
  const a = names?.appearance;
  if (!a) return "";
  const build = pick(a.build, rnd);
  return `${/^[aeiou]/i.test(build) ? "An" : "A"} ${build} ${raceName.toLowerCase()} with ${pick(a.hair, rnd)}, ${pick(a.eyes, rnd)} and ${pick(a.feature, rnd)}; ${pick(a.demeanor, rnd)}.`.replace(/\s+/g, " ");
}

/** NPCs with PC classes: CR = level − 1 (level 1 = CR 1/2). */
export const levelForCR = (cr) => Math.max(1, Math.min(20, Math.round(Number(cr)) + 1));
export const crForLevel = (level) => (level <= 1 ? "1/2" : String(level - 1));
