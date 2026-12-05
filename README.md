# ForeverUtil

A World of Warcraft Forever toolkit built with TypeScript 7, Effect 4, and Vite. The item comparison tool scores two items using editable stat weights and end-game Rogue presets for Mutilate, Hemo, Hemo Seal Fate, Sinister Strike, Venom, and Backstab. Comparisons and custom weights are stored locally in the browser.

## Use

Search results appear as you type at least two characters of an item name. Select an item in the app, or submit a Wowhead URL or item ID. Wowhead URLs retain their `bonus` IDs; bonus IDs can also be entered in the optional field (separate multiple IDs with colons). Stats can also be entered manually. Hover over an imported item's name or icon for its Wowhead tooltip. Imports use Wowhead's Forever dataset and require a network connection.

Name search loads the community-maintained [Forever item cache](https://github.com/Napalmsteak/WoW-Classic-Item-Caches) on first use (approximately 19 MB uncompressed), then keeps it in memory for the session. It primarily covers uncommon-or-better gear, so it may not contain every item or be fully up to date. A Wowhead URL or item ID can be used for items missing from the index. Item data and icons are from Blizzard Entertainment and Wowhead; the search index is unofficial.

The appearance follows your system's light or dark preference until you choose a mode with the theme button. Your choice is saved in the browser.

Scores sum stat values multiplied by their weights, plus weapon DPS multiplied by the selected hand's weight. End-game stat presets are imported from the [Rogue Handbook](https://wowrogue.gg/) for Assassination Mutilate, Subtlety Hemo, Subtlety Hemo Seal Fate, Combat Sinister Strike, Combat Venom, and Combat Backstab. Assassination Mutilate is the default; the leveling Questing preset has been removed. Custom weights remain editable and stored locally. The default 9.81 main-hand and 1.92 off-hand EP per weapon DPS are editable estimates from the existing level-60 benchmark, not validated per-spec weapon values. Compare weapons for the same hand. Melee weapon DPS and speed are imported from Wowhead; weapon DPS can also be entered manually. Ranged weapons are not imported as melee weapon DPS.

Wowhead's Forever tooltips sometimes show equipped hit and critical strike bonuses as percentages instead of rating. The app estimates their rating using the level-60 conversion of 10 hit rating or 14 crit rating per 1%, as reflected in the [level-60 benchmark](https://sixtysim.com/guides/rogue/assassination/stats/); tooltip rounding can make the inferred rating inexact, and these end-game weights are not a leveling simulation. Previously saved item comparisons retain their editable stats; import an item again to update its values.

The separate combat effects of weapon speed and type, poisons, procs, set bonuses, gems, enchants, caps, and other effects are not modeled. A DPS-only estimate can rank weapons incorrectly, especially when speeds differ. Verify imported stats against the tooltip and use a character-specific simulation for a more reliable comparison.

## My gear

Paste an export from the [SimC addon](https://github.com/simulationcraft/simc-addon) into **My gear** to compare equipped items and gear listed in bags by slot. Importing replaces the saved gear list, but does not change the two-item comparison or weights. Add candidates using a name, Wowhead URL, or ID; remove items individually or refresh their Wowhead data. Gear references are saved locally, and item data is reloaded when the page opens.

Choose a weapon setup in **My gear**. Subtlety / Ambush swap and Combat / non-dagger rank non-dagger rotation main hands; Dagger / Backstab ranks dagger main hands; Mutilate requires daggers in both hands. The dagger off-hand option is enabled by default and can be changed except for Mutilate. Custom accepts any supported rogue weapon type. These are selection rules, not universal claims about the best build. The setup and off-hand preference are saved separately from gear and weights.

Weapons are evaluated as distinct items in compatible hands, using the same editable weights as Item compare. For the Ambush swap setup, the highest-DPS eligible main-hand dagger other than the selected off hand is shown separately, not added to the rotation pair's score. A candidate may not be owned; verify it is available in game. The ranking does not optimize the three weapons together, account for swaps, or score Ambush damage. A missing separate dagger is reported, even if moving the off-hand dagger might be possible in game.

Weapon type and speed are shown alongside DPS. When another compatible weapon is slower in the main hand or faster in the off hand, the app flags the tradeoff, but it does not score speed or type effects. The highest-EP pair is an estimate, not a character simulation: verify class, level, proficiency and other restrictions in game. Results are provisional while items or weapon speeds are unresolved. Unknown or unsupported weapon types, two-handers, ranged DPS, unique restrictions, unmodeled SimC modifiers, failed lookups, and bonuses that cannot be verified are excluded from ranking and shown in the list. Multiple bonuses require manual verification. For rings and trinkets, the highest individual score does not determine the best legal pair. Enchants and other export modifiers are not applied, and item levels or scaling encoded in modifiers may differ from the displayed base item.

## Dungeon upgrades

Open **Dungeons** and paste a complete Rogue SimC addon export including the character class and level. Select the weapon setup separately from the weight profile, then find upgrades. After importing, choose a compatible equipped or bag weapon as the comparison baseline for each hand. The weapon lists show estimated total EP for that hand using the current weights, along with item quality and icons when available. Equipped weapons are selected initially when compatible; otherwise choose a baseline or that hand is not compared. The same item cannot be selected for both hands, and unique weapons cannot be selected twice. Changes to the baselines, weights or weapon setup update the results without another import; changing the setup clears any incompatible baseline. The selections only affect dungeon comparisons; this import is independent of **My gear** and does not replace saved gear.

The community Forever item cache supplies dungeon, boss and tooltip data. Only indexed dungeon drops with boss names and an unambiguous dungeon source are included. Dire Maul and Stratholme are split by wing using the indexed boss names; drops with unknown or mixed-wing boss associations are excluded. The cache is unofficial and incomplete; boss associations, availability, and drops should be verified in game. Entries with unknown eligible stats, missing boss data, ambiguous sources, unsupported requirements, or unverified equipped item bonuses and modifiers are excluded. The status identifies equipped slots that could not be compared. Rogue armor slots require leather; only supported Rogue weapons and the chosen hand setup are considered. Class and level restrictions are checked; other restrictions and unique categories still need verification.

The dungeon total adds the best positive gain for each equipped slot, with distinct drops for paired slots. Rings and trinkets are compared against the weakest known equipped item in each pair, so the total counts at most one upgrade for each of those groups. Alternative drops are shown but not all counted. This is potential EP, not expected value per run: drop chances, lockouts, travel and clear times are not available. Enchants and other effects are not scored, and proc-only items are not ranked. Equipped enchant IDs and numeric `content_tuning` fields are ignored; imported base stats may differ from in-game values. Other unmodeled modifiers are excluded, and multiple or unverifiable bonuses remain unresolved. Empty or unresolved slots are not treated as zero. Weapon DPS scoring remains an estimate and does not model speed effects or weapon abilities.

## Run locally

Install Node.js 22.18 or newer, then run:

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. Run `npm test` for the focused tests and `npm run build` for type checking and a production build in `dist`.

## Deploy to GitHub Pages

In the repository's **Settings > Pages**, set the source to **GitHub Actions**. Push to `main` or `master` to run the included test, build, and deployment workflow. The site will be available at `https://<username>.github.io/ForeverUtil/` once the workflow completes.

The workflow builds and uploads the Pages artifact before starting a separate deployment job. Each build attempt uses a distinct artifact name so rerunning a build does not confuse deployment with an older artifact.

World of Warcraft is a trademark of Blizzard Entertainment. Item information and tooltips are provided by Wowhead.