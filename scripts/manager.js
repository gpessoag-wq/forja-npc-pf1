import { MOD } from "./const.js";
import { getData, getCustom, setCustom, importObject, getSavedBuilds, deleteSavedBuild, loadBuiltin } from "./data.js";
import { ensureCompendiums } from "./setup.js";
import { esc } from "./util.js";

const strip = (o) => { const x = foundry.utils.deepClone(o); delete x._source; delete x._saved; return x; };

export class GuideManager extends FormApplication {
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "npc-forge-manager", title: "NPC Forge — Guides & Builds", template: `modules/${MOD}/templates/manager.hbs`,
      width: 760, height: 680, resizable: true, classes: ["npc-forge"], tabs: [{ navSelector: ".tabs", contentSelector: ".forge-body", initial: "classes" }]
    });
  }

  async getData() {
    const d = await getData();
    const saved = Object.values(getSavedBuilds());
    return {
      classes: d.classes.map((c) => ({ id: c.id, name: c.name, source: c._source, builds: c.builds?.length ?? 0, custom: c._source !== "built-in" })),
      races: d.races.map((r) => ({ id: r.id, name: r.name, source: r._source, custom: r._source !== "built-in" })),
      guides: d.guides.map((g) => ({ id: g.id, title: g.title, classes: (g.classes ?? []).join(", "), count: g.items?.length ?? 0, source: g._source, custom: g._source !== "built-in" })),
      saved: saved.map((b) => ({ id: b.id, name: b.name, classId: b.classId }))
    };
  }
  async _updateObject() {}

  activateListeners(html) {
    super.activateListeners(html);
    html.find("[data-act]").on("click", async (ev) => {
      ev.preventDefault();
      const { act, kind, id } = ev.currentTarget.dataset;
      const d = await getData();
      const list = kind === "race" ? d.races : kind === "guide" ? d.guides : d.classes;
      const obj = list.find((x) => x.id === id);
      const c = getCustom();
      const sure = (title, text) => Dialog.confirm({ title, content: `<p>${text}</p>`, rejectClose: false });
      switch (act) {
        case "edit": return this.editJSON(kind, strip(obj));
        case "export": return saveDataToFile(JSON.stringify(strip(obj), null, 2), "application/json", `${kind}-${id}.json`);
        case "export-all": return saveDataToFile(JSON.stringify({ classes: d.classes.map(strip), races: d.races.map(strip), guides: d.guides.map(strip) }, null, 2), "application/json", "npc-forge-data.json");
        case "export-build": { const b = getSavedBuilds()[id]; return b ? saveDataToFile(JSON.stringify(b, null, 2), "application/json", `build-${b.name.replace(/\W+/g, "-").toLowerCase()}.json`) : null; }
        case "export-saved": return saveDataToFile(JSON.stringify(Object.values(getSavedBuilds()), null, 2), "application/json", "npc-forge-saved-builds.json");
        case "import": return this.importFile();
        case "revert": { if (!(await sure("Revert", `Throw away your edits to "${esc(obj?.name ?? obj?.title ?? id)}" and go back to the module's version?`))) return; delete c[kind === "race" ? "races" : kind === "guide" ? "guides" : "classes"][id]; await setCustom(c); return this.render(); }
        case "hide": { if (!(await sure("Hide class", `Hide "${esc(obj?.name ?? id)}" from the wizard? The eye button at the top shows hidden classes again.`))) return; delete c.classes[id]; if (!c.disabled.includes(id)) c.disabled.push(id); await setCustom(c); return this.render(); }
        case "unhide-all": { ui.notifications.info(c.disabled.length ? `NPC Forge: ${c.disabled.length} hidden class(es) shown again.` : "NPC Forge: no hidden classes."); c.disabled = []; await setCustom(c); return this.render(); }
        case "delete-saved": if (!(await sure("Delete build", `Delete the saved build "${esc(getSavedBuilds()[id]?.name ?? id)}"? This can't be undone (export it first if you want a copy).`))) return;
          await deleteSavedBuild(id); return this.render();
        case "rebuild": if (!(await sure("Rebuild compendiums", "Recreate the NPC Forge compendiums (feat-tax feats and premade journals)? Actors in the NPC Forge: NPCs compendium are kept."))) return;
          await ensureCompendiums({ ...d, premades: (await loadBuiltin()).premades }, { force: true }); return;
      }
    });
  }

  editJSON(kind, obj) {
    if (!obj) return;
    new Dialog({
      title: `Edit ${kind}: ${obj.name ?? obj.title}`,
      content: `<p class="hint">Saving creates a world-level customization; module files are untouched.</p><textarea class="forge-json" style="width:100%;height:470px;font-family:monospace;font-size:12px">${esc(JSON.stringify(obj, null, 2))}</textarea>`,
      buttons: {
        save: { icon: '<i class="fas fa-save"></i>', label: "Save", callback: async (html) => {
          try {
            const parsed = JSON.parse(html.find("textarea.forge-json").val());
            const c = getCustom();
            c[kind === "race" ? "races" : kind === "guide" ? "guides" : "classes"][parsed.id] = parsed;
            await setCustom(c); ui.notifications.info("Saved."); this.render();
          } catch (e) { ui.notifications.error(`Invalid JSON: ${e.message}`); }
        } },
        cancel: { label: "Cancel" }
      }, default: "save"
    }, { width: 760, height: 620, resizable: true }).render(true);
  }

  importFile() {
    const input = document.createElement("input");
    input.type = "file"; input.accept = ".json,application/json";
    input.onchange = async () => {
      const f = input.files?.[0]; if (!f) return;
      try { const n = await importObject(JSON.parse(await readTextFromFile(f))); ui.notifications.info(`${n} item(s) imported.`); this.render(); }
      catch (e) { ui.notifications.error(`Import failed: ${e.message}`); }
    };
    input.click();
  }
}
