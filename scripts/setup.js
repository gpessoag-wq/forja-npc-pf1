// Creates the module's world compendiums on first activation (GM only).
import { MOD } from "./const.js";
import { NEW_FEATS, FEAT_TAX_URL } from "./feattax.js";
import { esc } from "./util.js";
import { buildIndex, findItemSync, getDoc } from "./compendium.js";

const PACKS = {
  feats: { name: "npc-forge-feats", label: "NPC Forge: Feat Tax Feats", type: "Item" },
  builds: { name: "npc-forge-builds", label: "NPC Forge: Premade Builds", type: "JournalEntry" },
  npcs: { name: "npc-forge-npcs", label: "NPC Forge: NPCs", type: "Actor" }
};
const SETUP_VERSION = 3;

export const packId = (key) => `world.${PACKS[key].name}`;

async function ensurePack(key) {
  const def = PACKS[key];
  let pack = game.packs.get(packId(key));
  if (!pack) {
    pack = await CompendiumCollection.createCompendium({ label: def.label, name: def.name, type: def.type, package: "world" });
  }
  return pack;
}

async function fillFeats(pack) {
  await buildIndex(true);
  const docs = [];
  for (const f of NEW_FEATS) {
    let data = null;
    if (f.base) {
      const entry = findItemSync(null, f.base, { types: ["feat"], subType: "feat" });
      const doc = entry && !entry.module ? await getDoc(entry) : null;
      if (doc) { data = doc.toObject(); delete data._id; }
    }
    data ??= { name: f.name, type: "feat", img: "icons/skills/melee/maneuver-sword-katana-yellow.webp", system: { subType: "feat", tags: ["Combat"] } };
    data.name = f.name;
    data.system.description = { value: `${f.prereq ? `<p><strong>Prerequisites</strong>: ${esc(f.prereq)}.</p>` : ""}<p><strong>Benefit</strong>: ${esc(f.text)}</p><p><em>House rule: <a href="${FEAT_TAX_URL}">Feat Taxes in Pathfinder</a> (Michael Iantorno). Added by NPC Forge.</em></p>` };
    data.flags = { ...(data.flags ?? {}), [MOD]: { featTax: true } };
    docs.push(data);
  }
  await Item.createDocuments(docs, { pack: pack.collection });
}

async function fillBuilds(pack, data) {
  const docs = [];
  for (const p of data.premades.premades) {
    const cls = data.classes.find((c) => c.id === p.classId);
    const b = cls?.builds?.find((x) => x.id === p.buildId);
    if (!b) continue;
    const html = `<h2>${esc(p.name)}</h2><p><em>${esc(p.blurb)}</em></p>
<p><strong>${esc(cls.name)}</strong> · build <strong>${esc(b.name)}</strong> · levels ${p.levels[0]}–${p.levels[1]} · default race ${esc(p.race)}</p>
<p>${esc(b.concept)}</p><h3>How it works</h3><ol>${b.engine.map((e) => `<li>${esc(e)}</li>`).join("")}</ol>
<h3>Power spikes</h3><ul>${b.powerSpikes.map((s) => `<li>Level ${s.level}: ${esc(s.text)}</li>`).join("")}</ul>
<h3>Tactics</h3><ul>${Object.entries(b.tactics ?? {}).map(([k, v]) => `<li><strong>${esc(k)}:</strong> ${esc(v)}</li>`).join("")}</ul>
<p><em>Open the NPC Forge and pick "${esc(p.name)}" in Quick mode to create it.</em></p>`;
    docs.push({ name: `${data.premades.themes[p.theme] ?? p.theme}: ${p.name}`, pages: [{ name: p.name, type: "text", text: { content: html, format: 1 } }], flags: { [MOD]: { premade: p.id } } });
  }
  await JournalEntry.createDocuments(docs, { pack: pack.collection });
}

export async function ensureCompendiums(data, { force = false } = {}) {
  if (!game.user.isGM) return;
  const done = game.settings.get(MOD, "setupVersion") ?? 0;
  if (done >= SETUP_VERSION && !force && game.packs.get(packId("feats"))) return;
  try {
    const feats = await ensurePack("feats");
    if (force || !(await feats.getIndex()).size) { if (force) await deleteAll(feats); await fillFeats(feats); }
    const builds = await ensurePack("builds");
    const refresh = force || done < 3; // v3: 88 premades — rewrite the premade journals
    if (refresh || !(await builds.getIndex()).size) { if ((await builds.getIndex()).size) await deleteAll(builds); await fillBuilds(builds, data); }
    await ensurePack("npcs");
    await game.settings.set(MOD, "setupVersion", SETUP_VERSION);
    await buildIndex(true);
    ui.notifications.info("NPC Forge: compendiums ready.");
  } catch (e) {
    console.error(`${MOD} | setup failed`, e);
    ui.notifications.error(`NPC Forge: could not create compendiums (${e.message}).`);
  }
}

async function deleteAll(pack) {
  const ids = (await pack.getIndex()).map((e) => e._id);
  if (ids.length) await pack.documentClass.deleteDocuments(ids, { pack: pack.collection });
}
