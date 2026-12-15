// Forge panel: quick access to a forged NPC's attacks, buffs, daily uses, companions and tactics.
import { MOD } from "./const.js";
import { togglePreCombat } from "./playready.js";

class ForgePanel extends Application {
  constructor(actor, options = {}) {
    super(options);
    this.actor = actor;
    this._hook = Hooks.on("updateItem", (item) => { if (item.parent?.id === this.actor.id) this.render(); });
  }
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      template: `modules/${MOD}/templates/panel.hbs`, width: 360, height: "auto", resizable: true, classes: ["npc-forge", "npc-forge-panel"]
    });
  }
  get id() { return `npc-forge-panel-${this.actor.id}`; }
  get title() { return `${this.actor.name} — NPC Forge`; }

  async close(o) { Hooks.off("updateItem", this._hook); return super.close(o); }

  getData() {
    const a = this.actor;
    const st = a.getFlag(MOD, "state") ?? {};
    // attack items first; a weapon only when it has no attack of its own (avoids "Longsword" twice)
    const atkItems = a.items.filter((i) => i.type === "attack");
    const linked = new Set(a.items.filter((i) => i.type === "weapon").filter((w) => (w.system?.links?.children ?? []).length || atkItems.some((x) => x.name === w.name)).map((w) => w.id));
    const attacks = [...atkItems, ...a.items.filter((i) => i.type === "weapon" && i.system?.equipped && !linked.has(i.id))].map((i) => ({ id: i.id, name: i.name, img: i.img }));
    const buffs = a.items.filter((i) => i.type === "buff").map((i) => ({ id: i.id, name: i.name, img: i.img, active: !!i.system?.active, pre: !!i.getFlag(MOD, "preCombat") }))
      .sort((x, y) => (y.pre - x.pre) || x.name.localeCompare(y.name));
    const uses = a.items.filter((i) => Number(i.system?.uses?.max) > 0 && i.system?.uses?.per && i.type !== "spell").map((i) => ({ id: i.id, name: i.name, value: i.system.uses.value ?? 0, max: i.system.uses.max }));
    const consumables = a.items.filter((i) => i.type === "consumable").map((i) => ({ id: i.id, name: i.name, qty: i.system?.quantity ?? 1 }));
    const t = st.tactics ?? {};
    return {
      attacks, buffs, uses, consumables, hasPre: buffs.some((b) => b.pre),
      companions: a.getFlag(MOD, "companions") ?? [],
      tactics: [["Before combat", t.before], ["First round", t.round1], ["Following rounds", t.rounds], ["Morale", t.retreat]].filter(([, v]) => v).map(([k, v]) => ({ k, v })),
      hp: a.system?.attributes?.hp
    };
  }

  activateListeners(html) {
    super.activateListeners(html);
    html.find("[data-use]").on("click", async (ev) => { const it = this.actor.items.get(ev.currentTarget.dataset.use); try { await it?.use?.({}); } catch (e) { ui.notifications.error(e.message); } });
    html.find("[data-buff]").on("click", async (ev) => { const it = this.actor.items.get(ev.currentTarget.dataset.buff); await it?.update({ "system.active": !it.system.active }); });
    html.find("[data-action=pre]").on("click", () => togglePreCombat(this.actor));
    html.find("[data-action=sheet]").on("click", () => this.actor.sheet.render(true));
    html.find("[data-companion]").on("click", async (ev) => { const d = await fromUuid(ev.currentTarget.dataset.companion); d?.sheet?.render(true); });
    html.find("[data-restore]").on("click", async (ev) => { const it = this.actor.items.get(ev.currentTarget.dataset.restore); if (it) await it.update({ "system.uses.value": it.system.uses.max }); });
  }
}

export function openPanel(actor) {
  const id = `npc-forge-panel-${actor.id}`;
  const open = Object.values(ui.windows).find((w) => w.id === id);
  if (open) return open.bringToTop();
  new ForgePanel(actor).render(true);
}
