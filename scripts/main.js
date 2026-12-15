import { MOD, HP_MODES, ABILITY_METHODS } from "./const.js";
import { actorToolsAllowed } from "./access.js";
import { NPCWizard } from "./wizard.js";
import { GuideManager } from "./manager.js";
import { buildIndex } from "./compendium.js";
import { getData, importObject } from "./data.js";
import { ensureCompendiums } from "./setup.js";
import { levelUpPreview, applyLevelUp } from "./builder.js";
import { Planner } from "./engine.js";
import { esc } from "./util.js";
import { openPanel } from "./panel.js";
import { togglePreCombat, preCombatBuffs } from "./playready.js";

Hooks.once("init", () => {
  const S = (k, o) => game.settings.register(MOD, k, o);
  S("customData", { scope: "world", config: false, type: Object, default: { classes: {}, races: {}, guides: {}, disabled: [] } });
  S("savedBuilds", { scope: "world", config: false, type: Object, default: {} });
  S("setupVersion", { scope: "world", config: false, type: Number, default: 0 });
  S("featTax", { name: "Feat-tax house rule", hint: "Feat Taxes in Pathfinder (Michael Iantorno): Weapon Finesse, Agile Maneuvers, Power Attack, Deadly Aim and Combat Expertise become free; maneuver feats merge into Deft/Powerful Maneuvers; Mobility merges into Dodge; Improved TWF merges into Greater TWF.", scope: "world", config: true, type: Boolean, default: true });
  S("hpMode", { name: "Default hit points", scope: "world", config: true, type: String, choices: HP_MODES, default: "avg" });
  S("learningMode", { name: "Apprentice mode", hint: "Show short explanations of Pathfinder concepts in the wizard.", scope: "client", config: true, type: Boolean, default: false });
  const methods = Object.fromEntries(Object.entries(ABILITY_METHODS).map(([k, v]) => [k, v.label]));
  S("pcMethod", { name: "Ability scores: player characters", hint: "Default method when forging a player character.", scope: "world", config: true, type: String, choices: methods, default: "pb40" });
  S("npcMethod", { name: "Ability scores: NPCs", hint: "Default method when forging an NPC. Important NPCs may deserve more points than the heroes.", scope: "world", config: true, type: String, choices: methods, default: "pb20" });
  S("flexRacial", { name: "Free racial modifiers (house rule)", hint: "Racial ability modifiers (e.g. +2/+2/−2) may be assigned to any abilities, each to a different one.", scope: "world", config: true, type: String,
    choices: { off: "Off (rules as written)", pc: "Player characters only", all: "Everyone (PCs and NPCs)" }, default: "pc" });
  S("allowAdapted", { name: "Allow classes adapted from D&D 3.5", hint: "Prestige classes converted from 3.5 (marked 3.5 → PF1) appear in the timeline for NPCs and players.", scope: "world", config: true, type: Boolean, default: true });
  S("freeStoryReqs", { name: "Free story requirements of prestige classes", hint: "Requirements the module cannot check (alignment, organization, deity, region, deeds) count as met. Off: confirm them per character in the Timeline.", scope: "world", config: true, type: Boolean, default: false });
  S("playerNpcTools", { name: "Let players use NPC tools", hint: "Players always get the character wizard. When on, they also get premades, groups, CR targets, NPC level-up, compendium destinations and saving builds.", scope: "world", config: true, type: Boolean, default: false });
  game.settings.registerMenu(MOD, "manager", { name: "Guides & builds", label: "Open manager", hint: "Edit, import and export guides, classes, races and saved builds.", icon: "fas fa-book", type: GuideManager, restricted: true });

  Handlebars.registerHelper("forgeEq", (a, b) => a === b);
  foundry.applications.handlebars.loadTemplates([`modules/${MOD}/templates/wizard.hbs`, `modules/${MOD}/templates/manager.hbs`, `modules/${MOD}/templates/build-card.hbs`, `modules/${MOD}/templates/summary.hbs`, `modules/${MOD}/templates/panel.hbs`]);
});

Hooks.once("ready", async () => {
  if (game.system.id !== "pf1") return ui.notifications.warn("NPC Forge is made for the Pathfinder 1e (pf1) system.");
  game.modules.get(MOD).api = {
    open: (state) => new NPCWizard({ state }).render(true),
    openManager: () => new GuideManager().render(true),
    importGuide: (obj) => importObject(obj),
    reindex: () => buildIndex(true),
    levelUp: (actor) => openLevelUp(actor),
    panel: (actor) => openPanel(actor),
    preCombat: (actor) => togglePreCombat(actor)
  };
  if (game.user.isGM) { const d = await getData(); await ensureCompendiums(d); }
});

Hooks.on("renderActorDirectory", (app, html) => {
  if (!game.user.isGM && !game.user.can("ACTOR_CREATE")) return;
  const $html = html instanceof jQuery ? html : $(html);
  if ($html.find(".npc-forge-open").length) return;
  const btn = $(`<button type="button" class="npc-forge-open"><i class="fas fa-hammer"></i> ${game.user.isGM ? "NPC Forge" : "Hero Forge"}</button>`);
  btn.on("click", () => game.modules.get(MOD).api.open());
  const target = $html.find(".header-actions");
  if (target.length) target.append(btn); else $html.find(".directory-header").prepend(btn);
});

// One "Forge" header button with a small menu, so the sheet's own buttons (Close!) stay visible
Hooks.on("getActorSheetHeaderButtons", (sheet, buttons) => {
  if (!sheet.actor?.getFlag(MOD, "state") || !actorToolsAllowed(sheet.actor)) return;
  buttons.unshift({ label: "Forge", class: "npc-forge-menu-btn", icon: "fas fa-hammer", onclick: (ev) => openForgeMenu(ev, sheet.actor) });
});

function openForgeMenu(ev, actor) {
  ev?.preventDefault?.(); ev?.stopPropagation?.();
  document.querySelector(".npc-forge-menu")?.remove();
  const entries = [
    ...(preCombatBuffs(actor).length ? [["fa-shield-heart", "Pre-combat buffs", () => togglePreCombat(actor)]] : []),
    ["fa-scroll", "Stat block", () => shareStatBlock(actor)],
    ["fa-hammer", "Forge panel", () => openPanel(actor)],
    ["fa-arrow-up", "Level up", () => openLevelUp(actor)]
  ];
  const menu = document.createElement("div");
  menu.className = "npc-forge-menu";
  menu.innerHTML = entries.map(([icon, label], i) => `<a data-i="${i}"><i class="fas ${icon}"></i> ${esc(label)}</a>`).join("");
  const r = (ev?.currentTarget ?? ev?.target)?.getBoundingClientRect?.() ?? { left: ev?.clientX ?? 100, bottom: ev?.clientY ?? 100 };
  menu.style.left = `${Math.max(4, Math.min(globalThis.innerWidth - 190, r.left))}px`;
  menu.style.top = `${r.bottom + 2}px`;
  document.body.appendChild(menu);
  const close = () => { menu.remove(); document.removeEventListener("pointerdown", outside, true); };
  const outside = (e) => { if (!menu.contains(e.target)) close(); };
  menu.addEventListener("click", (e) => { const a = e.target.closest("a[data-i]"); if (!a) return; close(); entries[Number(a.dataset.i)][2](); });
  setTimeout(() => document.addEventListener("pointerdown", outside, true), 0);
}

Hooks.on("renderTokenHUD", (hud, html) => {
  const actor = hud.object?.actor;
  if (!actor?.getFlag(MOD, "state") || !actorToolsAllowed(actor)) return;
  const $html = html instanceof jQuery ? html : $(html);
  const btn = $(`<div class="control-icon npc-forge-hud" title="NPC Forge panel"><i class="fas fa-hammer"></i></div>`);
  btn.on("click", () => openPanel(actor));
  $html.find(".col.right").append(btn);
});

/** The stat block NPC Forge wrote in the biography, posted to chat or saved as a journal entry. */
async function shareStatBlock(actor) {
  const bio = actor.system?.details?.biography?.value ?? "";
  const m = bio.match(/<section class="npc-forge-statblock">[\s\S]*?<\/section>/);
  if (!m) return ui.notifications.warn("No NPC Forge stat block in this biography (forge or level up the actor again).");
  const html = m[0];
  return new Dialog({
    title: `Stat block: ${actor.name}`, content: `<div style="max-height:400px;overflow:auto">${html}</div>`,
    buttons: {
      chat: { icon: '<i class="fas fa-comment"></i>', label: "Post to chat (GM only)", callback: () => ChatMessage.create({ content: html, speaker: ChatMessage.getSpeaker({ actor }), whisper: ChatMessage.getWhisperRecipients("GM").map((u) => u.id) }) },
      public: { icon: '<i class="fas fa-bullhorn"></i>', label: "Post to chat (everyone)", callback: () => ChatMessage.create({ content: html, speaker: ChatMessage.getSpeaker({ actor }) }) },
      journal: { icon: '<i class="fas fa-book-open"></i>', label: "Journal entry", callback: async () => {
        const j = await JournalEntry.create({ name: `${actor.name} — stat block`, pages: [{ name: actor.name, type: "text", text: { content: html } }] });
        j?.sheet?.render(true);
      } }
    }, default: "journal"
  }, { width: 560 }).render(true);
}

async function openLevelUp(actor) {
  const st = actor.getFlag(MOD, "state");
  if (!st) return ui.notifications.warn("This actor was not created by NPC Forge.");
  const target = await Dialog.prompt({
    title: `Level up ${actor.name}`,
    content: `<p>${esc(actor.name)} is level ${st.level}. Level up to:</p><input type="number" name="lvl" min="${st.level + 1}" max="20" value="${Math.min(20, st.level + 1)}" style="width:100%">`,
    callback: (html) => Number(html.find("input[name=lvl]").val()), rejectClose: false
  });
  if (!target || target <= st.level) return;
  const data = await getData();
  // class of each new level: what the build asks for, changeable here
  const planner = new Planner(data);
  await planner.prepare({ ...st, level: target });
  const seq = planner.classSeq(st);
  const allowAdapted = game.settings.get(MOD, "allowAdapted");
  const opts = (sel) => data.classes.filter((c) => !c.adapted || allowAdapted).map((c) => `<option value="${c.id}" ${c.id === sel ? "selected" : ""}>${c.prestige ? "★ " : ""}${esc(c.name)}${c.adapted ? " (3.5 → PF1)" : ""}</option>`).join("");
  const lvRows = [];
  for (let L = st.level + 1; L <= target; L++) lvRows.push(`<label style="display:flex;gap:6px;align-items:center">Level ${L} <select name="cls${L}">${opts(seq[L - 1])}</select></label>`);
  const levelClass = await Dialog.prompt({
    title: `Classes for the new levels`, content: `<p>The build's classes are selected; change any level to multiclass.</p>${lvRows.join("")}`,
    callback: (html) => { const out = {}; for (let L = st.level + 1; L <= target; L++) out[L] = html.find(`select[name=cls${L}]`).val(); return out; }, rejectClose: false
  });
  if (!levelClass) return;
  const changes = Object.fromEntries(Object.entries(levelClass).filter(([L, id]) => seq[L - 1] !== id));
  if (Object.keys(changes).length) await actor.setFlag(MOD, "state", { ...st, levelClass: { ...(st.levelClass ?? {}), ...changes } });
  const preview = await levelUpPreview(actor, data, target);
  const rows = preview.additions.map((r) => `<li>${r.entry ? "" : '<i class="fas fa-triangle-exclamation" title="placeholder"></i> '}${esc(r.kind)}: <strong>${esc(r.name)}</strong></li>`).join("");
  const hasComp = (actor.getFlag(MOD, "companions") ?? []).length > 0;
  const ok = await Dialog.confirm({
    title: `Level ${preview.from} → ${target}`,
    content: `<p>Following the build, ${esc(actor.name)} gains:</p><ul>${rows || "<li>Hit points and ability/skill updates only.</li>"}</ul>${preview.plan.warnings.length ? `<p class="notes">${preview.plan.warnings.map(esc).join("<br>")}</p>` : ""}
      <p>Class buffs are recalculated for the new level.</p>${hasComp ? `<label><input type="checkbox" name="comp" checked> Recreate companions at the new level (replaces the old companion actors)</label>` : ""}<p>Apply?</p>`,
    yes: (html) => { preview.recreateCompanions = !!html.find?.("input[name=comp]")?.prop?.("checked"); return true; }, no: () => false
  });
  if (!ok) return;
  const res = await applyLevelUp(actor, preview);
  ui.notifications.info(`${actor.name} is now level ${target} (${res.added} new item(s)).`);
}
