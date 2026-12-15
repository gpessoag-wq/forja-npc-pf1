// House rule: "Feat Taxes in Pathfinder" by Michael Iantorno
// https://michaeliantorno.com/feat-taxes-in-pathfinder/
import { norm } from "./util.js";

export const FEAT_TAX_URL = "https://michaeliantorno.com/feat-taxes-in-pathfinder/";

/** Feats that no longer exist as selectable feats. */
const REMOVED = [
  "Weapon Finesse", "Agile Maneuvers", "Combat Expertise", "Power Attack", "Deadly Aim", "Point-Blank Shot", "Mobility",
  "Improved Two-Weapon Fighting", "Improved Trip", "Improved Disarm", "Improved Dirty Trick", "Improved Feint",
  "Improved Reposition", "Improved Steal", "Improved Bull Rush", "Improved Drag", "Improved Overrun", "Improved Sunder"
];
const REMOVED_SET = new Set(REMOVED.map(norm));
export const isRemoved = (name) => REMOVED_SET.has(norm(name));

/** Granted for free (outside feat slots). */
export const FREE_GRANTS = [
  { name: "Weapon Finesse", minBab: 0, why: "Finesse is a weapon property under the feat-tax rule." },
  { name: "Agile Maneuvers", minBab: 0, why: "DEX to CMB with finesse weapons under the feat-tax rule." },
  { name: "Power Attack", minBab: 1, why: "Combat option for anyone with BAB +1 under the feat-tax rule." },
  { name: "Deadly Aim", minBab: 1, why: "Combat option for anyone with BAB +1 under the feat-tax rule." },
  { name: "Combat Expertise", minBab: 1, why: "Combat option for anyone with BAB +1 under the feat-tax rule." }
];

/** How a prerequisite on a removed feat is rewritten. */
const REQ_MAP = {
  "power attack": { bab: 1 }, "deadly aim": { bab: 1 }, "combat expertise": { bab: 1 },
  "weapon finesse": null, "agile maneuvers": null, "point-blank shot": null, "point blank shot": null,
  "improved trip": { feat: "Deft Maneuvers" }, "improved disarm": { feat: "Deft Maneuvers" }, "improved dirty trick": { feat: "Deft Maneuvers" },
  "improved feint": { feat: "Deft Maneuvers" }, "improved reposition": { feat: "Deft Maneuvers" }, "improved steal": { feat: "Deft Maneuvers" },
  "improved bull rush": { feat: "Powerful Maneuvers" }, "improved drag": { feat: "Powerful Maneuvers" },
  "improved overrun": { feat: "Powerful Maneuvers" }, "improved sunder": { feat: "Powerful Maneuvers" },
  "mobility": { feat: "Dodge" }, "improved two-weapon fighting": { feat: "Greater Two-Weapon Fighting" }
};
export function rewriteReq(featName) {
  const k = norm(featName);
  if (!(k in REQ_MAP)) return undefined; // not affected
  return REQ_MAP[k];                     // null = requirement removed
}

/** New or revised feats created in the module's compendium. Prerequisites override the compendium text. */
export const NEW_FEATS = [
  {
    name: "Deft Maneuvers", base: null, prereq: "",
    text: "You do not provoke an attack of opportunity when performing a trip, disarm, dirty trick, feint, reposition or steal combat maneuver, and you gain a +2 bonus on checks made to perform those maneuvers. This feat counts as Improved Trip, Improved Disarm, Improved Dirty Trick, Improved Feint, Improved Reposition and Improved Steal for prerequisites."
  },
  {
    name: "Powerful Maneuvers", base: null, prereq: "",
    text: "You do not provoke an attack of opportunity when performing a bull rush, drag, overrun or sunder combat maneuver, and you gain a +2 bonus on checks made to perform those maneuvers. This feat counts as Improved Bull Rush, Improved Drag, Improved Overrun and Improved Sunder for prerequisites."
  },
  {
    name: "Dodge", base: "Dodge", prereq: "Dex 13",
    text: "You gain a +1 dodge bonus to your AC, which increases to +4 against attacks of opportunity provoked by moving out of or within a threatened area. A condition that makes you lose your Dexterity bonus to AC also makes you lose these benefits. (Includes Mobility.)"
  },
  {
    name: "Greater Two-Weapon Fighting", base: "Greater Two-Weapon Fighting", prereq: "Dex 17, Two-Weapon Fighting, base attack bonus +6",
    text: "You get a second attack with your off-hand weapon at a –5 penalty, in addition to the extra attack from Two-Weapon Fighting. At base attack bonus +11 you get a third off-hand attack at a –10 penalty. (Includes Improved Two-Weapon Fighting.)"
  }
];
export const NEW_FEAT_MAP = new Map(NEW_FEATS.map((f) => [norm(f.name), f]));

export function freeGrantsAt(bab) {
  return FREE_GRANTS.filter((g) => bab >= g.minBab);
}
