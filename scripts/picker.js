// Choice picker: a searchable popover listing every option for a slot, rated and validated.
// Used by the Timeline (detailed mode) and the level-by-level preview (quick mode).
import { RATINGS } from "./const.js";
import { esc, compact } from "./util.js";

let OPEN = null;

export function closePicker() {
  if (!OPEN) return;
  OPEN.el.remove();
  document.removeEventListener("pointerdown", OPEN.outside, true);
  OPEN = null;
}

/**
 * @param {HTMLElement} anchor   element the popover opens under
 * @param {object} o
 * @param {string} o.title
 * @param {Array<{name:string, rating?:string|null, ok?:boolean, why?:string, note?:string, later?:number|null, unchecked?:boolean}>} o.items
 * @param {string} [o.current]   name currently in the slot
 * @param {boolean} [o.locked]   the slot holds a manual choice (offers "back to the build")
 * @param {(name:string)=>void} o.onPick
 * @param {()=>void} [o.onClear]
 */
export function openPicker(anchor, { title, items, current = "", locked = false, onPick, onClear }) {
  closePicker();
  const root = anchor.closest(".window-content") ?? document.body;
  const el = document.createElement("div");
  el.className = "forge-picker";
  el.innerHTML = `
    <div class="fp-head"><strong>${esc(title)}</strong><a class="fp-close" title="Close"><i class="fas fa-xmark"></i></a></div>
    <div class="fp-tools">
      <input type="text" class="fp-search" placeholder="Search…" value="">
      <label class="fp-toggle" title="Also list choices no guide or note rates"><input type="checkbox" class="fp-unrated"> unrated</label>
      <label class="fp-toggle" title="Also list choices you cannot take yet, with the reason"><input type="checkbox" class="fp-invalid"> blocked</label>
    </div>
    <div class="fp-list"></div>
    <div class="fp-foot">
      ${locked && onClear ? `<a class="fp-clear"><i class="fas fa-rotate-left"></i> Back to the build's choice</a>` : ""}
      <span class="fp-count small muted"></span>
    </div>`;
  root.appendChild(el);

  const r = anchor.getBoundingClientRect();
  const w = 380, h = 420;
  const left = Math.min(r.left, globalThis.innerWidth - w - 8);
  const top = r.bottom + h + 8 > globalThis.innerHeight ? Math.max(8, r.top - h - 4) : r.bottom + 4;
  Object.assign(el.style, { left: `${left}px`, top: `${top}px`, width: `${w}px`, maxHeight: `${h}px` });

  const list = el.querySelector(".fp-list"), search = el.querySelector(".fp-search"), showBad = el.querySelector(".fp-invalid");
  const showUnrated = el.querySelector(".fp-unrated");
  // few rated choices (or none): show everything from the start
  showUnrated.checked = items.filter((i) => i.rating && i.ok !== false).length < 8;
  const count = el.querySelector(".fp-count");
  const cur = compact(current);

  const draw = () => {
    const q = compact(search.value);
    const rows = items.filter((i) => compact(i.name) === cur || ((!q || compact(i.name).includes(q)) && (showBad.checked || i.ok !== false) && (showUnrated.checked || q || i.rating)));
    const shown = rows.slice(0, 200);
    let html = shown.map((i) => {
      const rt = i.rating ? RATINGS[i.rating] : null;
      const seal = `<span class="seal mini r-${i.rating ?? "none"}">${rt ? `<i class="fas ${rt.icon}"></i> ${rt.label}` : "—"}</span>`;
      const notes = [i.ok === false ? i.why || "Prerequisites not met" : "", i.later ? `taken at level ${i.later} — that slot will be refilled` : "", i.note].filter(Boolean);
      const tip = [i.source ? `Rated by: ${i.source}` : "", i.unchecked ? "Some prerequisites could not be checked automatically." : ""].filter(Boolean).join("\n");
      return `<div class="fp-row ${i.ok === false ? "bad" : ""} ${compact(i.name) === cur ? "current" : ""}" data-name="${esc(i.name)}" title="${esc(tip)}">
        ${seal}<span class="fp-name">${esc(i.name)}</span>${notes.length ? `<span class="fp-why">${esc(notes.join(" · "))}</span>` : ""}</div>`;
    }).join("");
    const exact = q && items.some((i) => compact(i.name) === q);
    if (q && !exact) html += `<div class="fp-row custom" data-name="${esc(search.value.trim())}"><span class="seal mini r-none">?</span><span class="fp-name">Use “${esc(search.value.trim())}” as typed</span><span class="fp-why">not in the list — it will be checked when the timeline recalculates</span></div>`;
    list.innerHTML = html || `<p class="small muted">Nothing matches.</p>`;
    const valid = items.filter((i) => i.ok !== false).length;
    const rated = items.filter((i) => i.ok !== false && i.rating).length;
    count.textContent = `${rated} recommended · ${valid} valid of ${items.length}${rows.length > shown.length ? ` · showing ${shown.length}` : ""}`;
  };

  list.addEventListener("click", (ev) => {
    const row = ev.target.closest(".fp-row");
    if (!row || row.classList.contains("bad")) return;
    const name = row.dataset.name;
    closePicker();
    onPick(name);
  });
  search.addEventListener("input", draw);
  search.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") { ev.preventDefault(); closePicker(); }
    if (ev.key === "Enter") {
      ev.preventDefault();
      const first = list.querySelector(".fp-row:not(.bad)");
      if (first) { const n = first.dataset.name; closePicker(); onPick(n); }
    }
  });
  showBad.addEventListener("change", draw);
  showUnrated.addEventListener("change", draw);
  el.querySelector(".fp-close").addEventListener("click", closePicker);
  el.querySelector(".fp-clear")?.addEventListener("click", () => { closePicker(); onClear(); });

  const outside = (ev) => { if (!el.contains(ev.target) && ev.target !== anchor) closePicker(); };
  document.addEventListener("pointerdown", outside, true);
  OPEN = { el, outside };
  draw();
  search.focus();
}
