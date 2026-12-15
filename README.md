# NPC Forge (Pathfinder 1e) — v3.2.0

Guided NPC creation for **Foundry VTT v13** and the **pf1** system (target: Foundry 13, pf1 11.x).

Pick a premade or a class, race and build; the forge plans every level using community optimization guides, validates prerequisites, explains each choice and creates a ready-to-play actor with a stat block and tactics.

## Install
1. In Foundry, go to **Add-on Modules → Install Module** and paste the manifest URL:
   `https://github.com/gpessoag-wq/forja-npc-pf1/releases/latest/download/module.json`
   (or copy the `forja-npc-pf1` folder into `Data/modules/`).
2. Enable the module in your pf1 world.
3. On first load (as GM) the module creates three world compendiums:
   - **NPC Forge: Feat Tax Feats** — Deft Maneuvers, Powerful Maneuvers, revised Dodge and Greater Two-Weapon Fighting.
   - **NPC Forge: Premade Builds** — one journal entry per premade, explaining how it works.
   - **NPC Forge: NPCs** — an optional destination for forged NPCs.
4. Open it from the **NPC Forge** button in the Actors tab, or with `game.modules.get("forja-npc-pf1").api.open()`.

## Three tabs
The wizard opens in Detailed mode and starts over after each forge. **Surprise** rolls a whole character for a role.
- **Quick** — one screen: pick one of 88 premades (city, wilds, villains, military, temple, arcane, underworld, court, Faerûn) or a class/race/build, set the level (or a target CR), and hit **Forge!**. A compact level-by-level preview shows what the NPC gets.
- **Detailed** — ten steps: Concept → Class → Race → Build → Ability Scores → Timeline → Skills → Spells → Gear → Forge.

## Players and settings (v2.3)
- **Hero Forge**: players with permission to create actors get the wizard too and forge player characters.
- **Let players use NPC tools** (off): premades, groups, CR targets, NPC level-up, compendium destinations, saving builds.
- **Free racial modifiers** (player characters only by default): racial modifiers may go to any abilities.
- **Ability scores** for player characters (point buy 40) and NPCs (point buy 20); point buy goes from 15 to 50, or a custom budget.
- Every choice in the timeline opens a picker with all valid alternatives for that level.

## Gear packs (v2.4)
Each build offers up to five packs that spend the character's whole wealth by level (Core Rulebook table 12-4): the build's own list, Balanced, Offense, Defense and Toolkit. Pick one in the Gear step, the Forge step or Quick mode, then edit the list freely. Feats no guide rates get the Forge's own notes by role.

## Multiclass, prestige and Faerûn (v3.0)
- Pick the class of every level on the **Timeline**, or use a build that already has a progression. Prestige entry requirements are checked as you go; story requirements are confirmed with a checkbox (or freed by the GM setting **Free story requirements of prestige classes**).
- 10 core prestige classes and 30 **Faerûn** prestige classes adapted from D&D 3.5 (purple **3.5 → PF1** seal; GM setting **Allow classes adapted from D&D 3.5**).
- The Build step suggests **dips**; level up follows the progression and lets you swap the class.

## Megapack (v3.0)
169 builds in all. The megapack adds 130: community classics (credited to their authors, rewritten in the Forge's own words, official Paizo options only), one build per prestige and Faerûn class, and simple NPCs. Each comes with its own gear list by level. Filter them on the Build step.

## How suggestions work
- **Ratings** (Gold / Blue / Green / Orange / Red) combine every guide that covers the class. Hover a rating seal to see each guide's opinion and any missing prerequisite.
- **Builds** are plans: feat order, bonus feats, class options (rage powers, talents, hexes…), ability priority, skills, spells, gear by level tier, tactics, plus a short "how it works" and the levels where the build spikes.
- **Timeline**: every level shows HP, BAB, feats, class options, ability increases, free feat-tax grants, automatic class features and power spikes. Change any choice and it is **locked** (padlock); everything after it is recalculated. Locked choices only change if they become invalid, with a warning.
- **Prerequisites** are read from the "Prerequisites:" line of your pf1 compendium items and enforced. Missing feat prerequisites are pulled in automatically when they are valid.
- **Feat-tax house rule** ([Feat Taxes in Pathfinder](https://michaeliantorno.com/feat-taxes-in-pathfinder/), Michael Iantorno) is on by default (module settings). Weapon Finesse, Agile Maneuvers, Power Attack, Deadly Aim and Combat Expertise are granted free; maneuver feats merge into Deft/Powerful Maneuvers; Mobility merges into Dodge; Improved TWF merges into Greater TWF; Point-Blank Shot is removed.

## What gets created
Race, class at the chosen level (HP by average / max / roll + favored class), feats, free feats, class options, picks (bloodline, domains, order… when they exist as items), traits, automatic class features, spells (prepared casters with a spellbook get extra spells), skill ranks, spellbook setup, gear (with +N / masterwork), configured token (size, vision, HP bar) and a biography with appearance, build summary, tactics and a PF1-style stat block.
Items not found in your compendiums are listed on the **Forge** step: replace them (search suggestions), drop them, or keep them as placeholders.

## Play-ready sheet (v2.1)
- **Gear equipped**: two melee weapons and one ranged weapon, one armor, one shield and one item per slot are equipped; magic items identified.
- **Daily uses full**: every class feature with a daily pool (rage, ki, channel, lay on hands, bombs, arcane pool…) starts at its maximum.
- **Spells ready**: prepared casters get their slots filled with the chosen spells; spontaneous casters respect the spells-known table; clerics get domain spells.
- **Buffs**: class buffs (Rage, Bloodrage, Mutagen, Inspire Courage, Judgment, Bane, Smite Evil, Studied Target, Challenge, Favored Enemy, Arcane Pool, Sacred Weapon, Elemental Overflow) and self-buff spells from the build. pf1 compendium buffs are used when they exist, otherwise NPC Forge's own table. Long-duration buffs are flagged **pre-combat** and toggle together.
- **Attacks**: weapons ready to roll, Monk Unarmed Strike (damage by level), Magus **Spellstrike** both as a combined attack (weapon + touch spell, crit multiplies the spell) and as an option on the weapon, Furious Focus as an attack option.
- **Consumables**: potions for martials, scrolls and a wand of key spells for full casters, scaled by level.
- **Archetypes applied**: 26 archetypes (all used by the builds) remove the replaced class features and add their own.
- **Companions**: animal companion / mount (druid, ranger, cavalier, samurai), familiar (wizard, witch, arcanist with the Familiar exploit), eidolon (summoner) and summon sheets for the build's Summon Monster / Summon Nature's Ally spells, created as separate actors in the NPC's folder and linked in the biography.
- **Forge panel**: a hammer button on the token HUD (and on the sheet header) with attacks, buff toggles, the Pre-combat button, daily uses, consumables, companions and tactics.

## After forging
- **Level up**: forged NPCs get a "Level up" button on their sheet header. It follows the saved timeline and shows a preview first.
- **Save as build**: on the Forge step; saved builds appear with the class's builds and can be exported.
- **Surprise me** randomizes feats/options within similar ratings, race (among Gold/Blue), name and look.
- **Forge a group** creates N variations in a new folder (e.g. 4 Town Guards).

## Guides & data
`data/classes.json` (72 classes: 32 base, 10 Paizo prestige, 30 adapted Faerûn prestige; 169 builds), `data/races.json` (24), `data/premades.json` (88), `data/names.json`, and `data/guides/*.json` (30 converted community guides, ~9,000 ratings; only names, ratings and section headings are stored). Use **Settings → NPC Forge → Guides & builds** to edit, import or export JSON. Customizations live in the world.

## Known limits
- Prestige classes outside the core 10 (Hellknight, Nature Warden, Battle Herald, Master Chymist…) are not included yet.
- Adapted Faerûn classes are rebalanced house material, not official Paizo content.
- Perform, Craft and Profession ranks go to one fixed sub-skill (oratory, calligraphy, scribe); rename it on the sheet if you like.
- Archetype features written by NPC Forge are descriptions; mechanical side effects (e.g. Kensai's reduced spells per day) are not applied.
- Companions start from bestiary creatures with companion advancement applied as a buff; eidolon evolutions and celestial/fiendish summon templates are added by hand.
- Size changes from Enlarge Person / Righteous Might are not automated (the buffs give the ability changes).
- Prerequisites that describe class features in free text are shown as "not verified" instead of blocking.

## Project layout
| File | Responsibility |
| --- | --- |
| `scripts/main.js` | Settings, hooks (Actors tab button, sheet header buttons, token HUD), public API |
| `scripts/const.js` | Static tables: ratings, roles, skills, ability methods, steps, tips |
| `scripts/util.js` | Pure helpers: name normalization (`norm`, `compact`, `sortedWords`), `learnedPairs`, RNG |
| `scripts/data.js` | Loads `data/*.json`, merges world customizations and saved builds, combines guide ratings; fires `forja-npc-pf1.dataChanged` on every write |
| `scripts/compendium.js` | Item index of every compendium; name matching (exact → compact → word order → gear prefix); descriptions for prerequisites |
| `scripts/prereq.js` | Parses and evaluates "Prerequisites:" lines |
| `scripts/feattax.js` | The feat-tax house rule (removed feats, free grants, rewritten prerequisites, new feats) |
| `scripts/engine.js` | `Planner`: level-by-level plan (feats, options, locks/cascade, HP, skills, spells with real class levels and known limits) |
| `scripts/playready.js` | Play-ready pass: equipment, buffs, attacks, spellstrike, domain spells, consumables, daily uses, spell slots, companions |
| `scripts/builder.js` | Plan → item resolution → actor data → actor; stat block and biography; level-up |
| `scripts/setup.js` | Creates the module's world compendiums |
| `scripts/wizard.js` | The wizard UI. All state changes go through its "transitions" section (`setRole`, `setClass`, `setRace`, `setBuild`, `setLevel`, `setPremade`, `surprise`) |
| `scripts/panel.js` | The Forge panel (token HUD) |
| `scripts/manager.js` | Guides & builds manager |
| `scripts/extras.js` | Names, appearance, CR ↔ level |
| `scripts/picker.js` | The searchable choice picker |
| `scripts/gear.js` | Wealth by level, prices, gear packs |
| `scripts/access.js` | Player/GM access rules and house-rule defaults |

### Wizard transitions (what each choice keeps)
| Change | Keeps | Recalculates |
| --- | --- | --- |
| Role | everything; a build you picked yourself stays | the build, when it was chosen automatically; class, build and premade lists are filtered |
| Class | name, level, race, role | best build for role and race; all build defaults |
| Race | every choice and lock | ratings; the floating +2 follows the build's main ability |
| Build | name, level, race, role | abilities, locks, picks, spells, skills, gear, tactics |
| Level | every choice | gear, unless you edited it by hand; clears a stale CR target |
| Premade | name (if set) | class, build, race and role of the premade |


## About this project

The code for this module was written by AI. The idea, the planning and what it should do came from me (Gabriel), based on what I needed as a GM. I built it only for personal use in my own campaigns. Once I realized it could be useful to other GMs, I decided to release it completely free, at no cost.

Since it is a personal project, it may have bugs: please open an issue if you find one.
