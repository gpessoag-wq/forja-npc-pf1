// Who may use what. Players always get the character wizard; NPC tools (premades, groups, CR targets, NPC level-up,
// compendium destinations, saving builds) are opened to them by the GM with the "Let players use NPC tools" setting.
import { MOD } from "./const.js";

export const npcToolsAllowed = () => game.user.isGM || !!game.settings.get(MOD, "playerNpcTools");

/** House rule: racial ability modifiers may go to any abilities (setting "off" | "pc" | "all"). */
export function flexRacialFor(actorType) {
  const m = game.settings.get(MOD, "flexRacial");
  return m === "all" || (m === "pc" && actorType === "character");
}

export const defaultMethod = (actorType) => game.settings.get(MOD, actorType === "character" ? "pcMethod" : "npcMethod");

/** NPC Forge tools on an actor's sheet / token: its owners, and for NPCs only when NPC tools are allowed. */
export const actorToolsAllowed = (actor) => !!actor?.isOwner && (actor.type === "character" || npcToolsAllowed());
