# Changelog

## 3.1.0 — premades
- **88 premades** (was 21) in nine themes: City, Wilds, Villains, Military, Temple, Arcane, Underworld, Court and Faerûn (3.5 → PF1). They use the megapack builds, from street urchins and town guards to liches, red wizards and sky knights. Search box above the cards; Faerûn premades hide when adapted classes are off.
- **Complete the details**: picking a premade opens a "Your <premade>" panel with name, race (the premade's race first, then the build's, then every race rated for the class), level or CR, gear pack, actor type, destination and appearance. Class, build and role stay in a collapsible section.
- **Generic names**: a premade forged without a name is called by the premade's name ("Town Guard") and its token gets Foundry's random adjective ("Grumpy Town Guard"), so a group is easy to tell apart. Type a name and it is used as is. Groups forged without a name all share the premade's name, each with its own adjective.
- Picking a premade no longer hides the premades of other roles (the role filter applies only when you chose the role yourself, and not while searching).
- The premade journals in the "NPC Forge: Premade Builds" compendium are rewritten once with the new list.

## 3.0.3 — Surprise tab, Combat tab, CR and XP
- Tabs in order **Detailed · Quick · Surprise**. Surprise is its own tab: pick a role and a level and roll a whole character (class, build, race, feats and class choices, gear pack, name and look); keep the class or the race and reroll the rest; forge it or fine-tune it in Detailed mode. The other tabs no longer have a Surprise button.
- **Combat tab**: every weapon now gets a linked attack item (what pf1's "Create attack" does), with the weapon's enhancement, masterwork, special-ability damage and conditionals, so attacks show up and roll from the Combat tab.
- **CR and XP**: NPCs get their CR (level − 1, 1st level = CR 1/2, or the CR target), so the sheet shows CR and the XP award. Player characters get the experience for their level on the world's XP track. Level up updates both.
- The Forge panel no longer lists a weapon twice when it has an attack.

## 3.0.2 — wording and buttons
- Wording follows the Core Rulebook: **Ability Scores** step (full names, base score, racial, level increases, modifier), "Ability score +1" on the Timeline, character level, class skill, ranks spent, 1st-level spells / cantrips / orisons, tactics as Before Combat / During Combat / Morale, gold left over.
- **Surprise me** always does something and says what: with nothing chosen it picks a class, build and race for the role; with a class it rerolls feats, class choices, traits, gear pack, name and look (half the time the race too).
- Footer: "Next" names the next step, "Back" is hidden on the first step, and **Forge!** is available from any step once there is a plan.
- Click a selected class, race or build card again to move on to the next step.
- **Start over** asks before clearing; the Quick-mode "items not found" link jumps straight to Detailed › Forge.
- Guides manager asks before deleting a saved build, reverting edits, hiding a class or rebuilding the compendiums.
- Fixed the "not usually a …" note showing the role's internal key.

## 3.0.1 — smoother flow
- The wizard opens in **Detailed** mode.
- After forging, the wizard starts over for the next character (keeps the destination, folder and actor type).
- Forged sheets get a single **Forge** header button with a menu (Pre-combat buffs, Stat block, Forge panel, Level up), so the sheet's own Close button is no longer pushed out of view.

## 3.0.0 — multiclass, prestige, Faerûn and the megapack
- **Multiclassing**: every level of the Timeline has a class selector. Builds can carry a progression (e.g. Fighter 1 / Wizard 5 / Eldritch Knight 10 / Wizard 4). BAB and saves add up per class (prestige saves use the prestige formula); each class gets its own class item, hit dice, class skills and spellbook; the favored class is the class with the most levels unless you pick another in Concept.
- **Prestige classes**: the 10 core Paizo prestige classes. Entry requirements (BAB, skill ranks, feats, spell levels by kind, caster level, race) are checked level by level; a level that can't be taken yet becomes a level of the main class, with the reason. Story requirements (alignment, membership…) are confirmed with a checkbox on the Timeline, or freed for everyone by the GM setting **Free story requirements of prestige classes**. Prestige spellcasting adds caster levels to the right book; Mystic Theurge advances both.
- **Dips**: the Build step suggests short dips that fit the build (with a note on why), one click to add or remove. Full casters get a note instead of bad dips.
- **Faerûn classes (3.5 → PF1)**: 30 prestige classes from the Forgotten Realms, rebalanced for PF1 and marked with a purple **3.5 → PF1** seal. Each has a class item and class features with effects where it makes sense. GM setting **Allow classes adapted from D&D 3.5** (on). Elven High Mage and Netherese Arcanist (epic-only) were replaced by Halruaan Elder and Mage-Killer; Mage-Killer, Runescarred Berserker, Thayan Gladiator, Orc Warlord and Harper Scout are loose adaptations.
- **Megapack**: 130 new builds — community classics from the Guide to the Builds (Zenith Games) rewritten as Forge builds with the original author credited, one build for every core prestige class and every Faerûn class, and 11 simple NPCs (guard, bandit, cultist, hedge wizard…). Each build has its own gear list by level. New classes: Ninja, Gunslinger, Brawler and Antipaladin. The Build step gets filters (Core, Megapack, Prestige, 3.5 → PF1, Simple NPCs, Yours) and a search box. Builds left out are listed in a separate review PDF.
- **Level up** follows the build's progression; the dialog lets you swap the class of each new level.
- **Special abilities** on weapons now work on the sheet: energy (flaming, frost, shock, corrosive) and burst damage, aligned damage (holy, unholy, axiomatic, anarchic) and bane as conditional damage, keen crit range. Speed, ghost touch, fortification and arrow deflection are noted on the item.
- **Stat block** button on forged sheets: send it to the GM, to everyone, or to a journal entry.
- **Why this pick**: in apprentice mode, each Timeline choice says why it was chosen.
- **Export a single saved build** from the manager, and import it back (a file with one build goes to saved builds).
- Perform, Craft and Profession get ranks when a prestige class needs them (Perform (oratory), Craft (calligraphy), Profession (scribe)).
- Performance: the wizard caches plans, packs and item resolution between renders.

## 2.4.0 — gear packs and better recommendations
- Gear packs: every build gets up to five priced packs that spend the full wealth for its level (Core Rulebook table 12-4; level 1 uses the class's maximum starting gold): the build's own list topped up, Balanced, Offense, Defense and Toolkit. No item costs more than half the wealth; heavy armor is swapped for one the character can afford at low level; high levels add special abilities (flaming, holy, speed, fortification), Belts/Headbands of Physical/Mental Might and Perfection, and inherent-bonus tomes. Pick a pack in the Gear step (cards with every item and price), in the Forge step or in Quick mode; the list follows level changes until you edit it, and leftover money goes to the coins.
- Gear lines: "x3" sets the quantity; "Potion/Scroll/Wand of <spell>" are made from the spell; "+5 Greatsword (flaming)" applies the bonus and notes the special abilities on the item; "Mithral" is noted. With a pack chosen, the old automatic consumables are not added (the pack already buys them).
- Recommendations for feats no class guide rates: the Forge's own notes by role (≈160 feats, filtered by class and by spellcasting), then theme guides and other classes' guides one step lower (only when at least two agree). Item-mastery feats no longer show as Blue for every class.
- Picker: shows only recommended choices by default ("unrated" and "blocked" toggles), the guide that rated each choice on hover, and no more "prerequisites not verifiable" on every line.

## 2.3.0 — your choices, everyone's forge
- Choice picker: click any feat, class option, class pick or trait to open a searchable list of every alternative for that exact level, rated by the guides. Blocked choices show why (prerequisites, already taken); "show blocked" reveals them. Works in the Timeline and in Quick mode's level-by-level list. Your pick is locked and the rest of the timeline adapts; "Back to the build's choice" undoes it.
- Players: the wizard is open to every user who can create actors. Players forge player characters (linked, friendly token, set as their character if they have none). New setting "Let players use NPC tools" (off by default) opens premades, groups, CR targets, NPC level-up, compendium destinations and saving builds.
- Free racial modifiers (house rule, setting): racial +2/+2/−2 (or +4/−2/−2/−2) go to any abilities, each to a different one, with an "optimize" button. Default: player characters only.
- Point buy 30, 35, 40, 45, 50 and a custom budget. Separate default methods for player characters (40) and NPCs (20).

## 2.2.0 — stability and cohesion
- Role is respected through the whole flow: Class and Build steps show only what fits the role (with "show all"), Quick mode splits classes by role and filters premades, a premade sets its role, and changing the role re-picks an automatically chosen build.
- Item matching: compact names ("Short Sword" = "Shortsword"), word order ("Composite Longbow" = "Longbow, Composite") and gear prefixes ("Studded Leather" → "Studded Leather Armor"). "+1 X" / "Masterwork X" find the base item and apply the bonus to it. The Forge step lists every name that was matched.
- Spells are placed at the level the class really casts them (compendium data), spells from other lists are filtered out, and spontaneous casters show their spells-known limit.
- Race and level changes no longer wipe your locks or hand-edited gear; a manual level clears a stale CR target.
- Open wizards refresh after edits in the Guides manager or after saving a build.
- Side panel explains what to do when nothing is selected; free builds get their own card; compact footer that fits the window.
- Code cleanup: removed unused functions, exports, imports, the unused language file and dead data fields; one source of truth for companion eligibility; wizard state changes centralized.

## 2.1.0 — play-ready sheet
Equipment, daily uses, buffs, attacks, spellstrike, consumables, archetypes, companions, Forge panel.

## 2.0.0 — production
Quick and detailed modes, level-by-level planner with prerequisites and locks, 28 classes, premades, guides.

## 3.2.0
- Compatible with Foundry VTT v13 and the PF1 system 11.x.
- Global helpers replaced with foundry.utils.*; loadTemplates uses the v13 namespace.
