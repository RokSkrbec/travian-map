# Public launch plan

Goal: open the map to every Travian server and every player, free, with as little infrastructure as possible.
No accounts, no backend. Personal settings live in the browser (localStorage) or in the URL.

## 1. Name and logo

**Name: TravAtlas.** "Trav" is recognisable to players, "atlas" = a book of maps.
Data repo: `travatlas-data`.

**Logo:** green map tile with a grid and a yellow pin, in [public/logo.svg](../public/logo.svg).

Still to do: check the domain (travatlas.com / .app / .eu) or use the free github.io address.
Add a footer line: "Not affiliated with Travian Games. Map data from the public map.sql."

## 2. Hosting (all free, GitHub only)

- **App repo** (this one): the static app, served by GitHub Pages as today. A custom domain is optional (~€10/year).
- **Data repo** (new, e.g. `travatlas-data`): only map data, served by its own GitHub Pages site
  (GitHub Pages sends `Access-Control-Allow-Origin: *`, so the app can fetch it).
  - The nightly workflow commits to an orphan branch and **force-pushes a single commit**, so git history
    never grows; the repo is always just "the last 30 days".
  - Size check: GitHub Pages allows 1 GB per site and ~100 GB traffic a month.
- The app no longer has data inlined: it loads `servers.json`, then the chosen server's files.

### Data layout (built by `build/travatlas_data.py`)

```
servers.json                      worlds: id, url, name, speed, start, end, date, villages, size, days
<world>/latest.json               newest full snapshot: villages, players {id:[name, allianceId]}, alliances {id: tag}
<world>/days/YYYY-MM-DD.json      slim daily snapshot: [tile, playerId, pop, ...] + players + alliances
```

Villages are stored by map.sql's tile id, which encodes the coordinates, so old days need no x/y.
Alliance ids are kept, so alliance renames are exact instead of guessed.

Measured on 2026-12-17: 66 running worlds, 516k villages. One day = 37 MB (latest 24 MB + slim days 13 MB),
so 30 days is about 420 MB, under the 1 GB Pages limit. A full run takes ~30 s.

### Game world list

The lobby's public list `https://lobby.legends.travian.com/api/metadata` (used by travian.com's own start page,
no login): every world with url, name, speed, start and end. Worlds that started and haven't ended are fetched.

### Workflow (in the data repo: `build/data-repo/` holds its files)

- Every hour (GitHub starts scheduled runs late, so hourly keeps the gaps short): check out the builder from the app repo, clone the `data` branch, run the builder,
  commit as one orphan commit, force-push, deploy to Pages.
- map.sql is renewed at each world's own midnight; unchanged files (same hash) are skipped.
- Days older than 30 are dropped. An ended world is kept 30 days after its last snapshot, then removed.
- A failed fetch keeps the old data and marks the world `stale` in servers.json.

## 3. How much history to keep: 30 days

What uses history today:
- Inactive farms: 8 days (7 days without growth is the usual "inactive" rule).
- Day & changes: compare today with any saved day. Weekly is the common use.

14 days would cover both. 30 days adds "what happened this month" (conquests, alliance growth) and,
with the slim format, costs little. Nothing in the app needs more than 30 days. So: **30 days**.

## 4. Personal settings: browser and URL only

- **URL** (shareable view): server, map position and zoom, filters, highlighted alliance/player, selected tab.
- **localStorage, keyed per server** (`travatlas:<server>:...`): own villages, region names and presets,
  oasis farm lists, attack plans, trade routes, reminders, village builder queues.
- **Export / import** all settings as one JSON file, for moving to another device or browser.
- **Alliance plans** currently save through a GitHub token. Replace this with "share as link / file":
  a leader exports the plan, members open the link or import the file. No accounts needed.

## 5. Make the app server-independent

- Server picker on first visit (search by name / region, remembers the last one).
- Remove alliance- and server-specific defaults (region presets, names, our own coordinates).
- Map size and tribes from the server (some servers have different sizes and special tribes).
- Performance pass for large servers (30–40k villages): draw only what is in view, parse in a worker.
- Empty state for every tab: short explanation, link to the tutorial video.
- Clean the public repo history of anything personal before announcing.

## 6. UI overhaul (in progress, branch `ui-overhaul`)

Today the app is one large script with hand-written CSS and vanilla JS. The overhaul goes in phases so the site
keeps working after each one.

**Phase 1 (done):** foundation.
- Vite build, Web Awesome 3 (free, MIT) from npm: default theme, green brand, utilities.
- The original app runs unchanged as `src/legacy/app.js`; the loader is an ES module in `src/`.
- The app's colour variables come from Web Awesome tokens (`src/styles/theme.css`), light and dark.
- New header: logo, world picker (`wa-select`, grouped by region), theme and copy-link buttons (`wa-button`).

**Phase 2 (done):** native styles and sidebar.
- Web Awesome's native styles (`native.css`) for every plain button, input, select, table and checkbox, so the
  app's ~100 inline handlers keep working on the same elements. Tuned in `theme.css`: compact controls (dense
  tool UI), labels inline beside their fields, quiet neutral buttons by default, brand green for `.primary`.
- Sidebar panels are `wa-details` (chevron first); open/closed state is still saved per panel.
- Swapping each field for `wa-input` / `wa-checkbox` / `wa-select` is left to phase 3, tab by tab, when that
  tab's code moves to a module and its handlers can be rewritten for the components' events.

**Phase 3 (started):** tabs into ES modules.
- The app script exposes a small bridge, `window.TA` (villages, map view, `setTab`, `draw`, `fitTiles`), and tab modules
  register in `TA.tabs` as `{render, drawMap?, hitHtml?}`; the loader starts them once the app script has run.
- Done: **trade routes** (`src/tabs/trade.js`) and **village builder** (`src/tabs/builder.js`, with its data and
  plan logic, no DOM, in `builder-plan.js`). Their controls are Web Awesome components (`wa-select`, `wa-input`,
  `wa-textarea`, `wa-radio-group`, `wa-switch`, `wa-checkbox`, `wa-button`), and confirmations use `wa-dialog`
  (`src/lib/confirm.js`) instead of the browser's `confirm()`. Shared helpers in `src/lib/util.js`.
- Done: **oasis farm** (`src/tabs/oases.js`), with its "Add village" popup as a `wa-dialog`. The bridge also gives the
  tabs the village picker (`buildPicker`), region lookup, the last clicked row and the map's highlighted regions.
- Notes: a `<label>` must not wrap a `wa-select` / `wa-input` (the click reaches it twice and the menu closes again);
  use `<span class="fl">`. `[hidden]` is forced to `display:none`, as Web Awesome's native styles can override it.
- The app script is built with a hashed file name (`assets/app-<hash>.js`, imported with `?url`): with a fixed name,
  browsers kept the old copy for up to 10 minutes after a deploy (GitHub Pages: `max-age=600`) and ran it with
  the new modules.
- Done: **farms & changes** (`src/tabs/farms.js`): potential farms, my farm lists and changes, with Web Awesome
  selects and inputs. Drop-downs use `all` instead of an empty value for "no filter" (older saved `''` falls back to the
  default); farm lists are picked by index. The x|y fields, row highlight and row → map stay in the legacy script for now,
  because Attacks and the map's Go to use them too.
- Done: **attacks** (`src/tabs/attacks.js`), with reminders and the map arrows (`drawMap`). The header (mode, lines
  on map, landing filter, buttons) and the time zone are Web Awesome; the tables keep small native inputs for now.
  Opening a plan link and the other questions use the `wa-dialog`. The village picker stays in the legacy script,
  because it reads the alliance list there.
- Done: **alliance plans** (`src/tabs/plans.js`): loading and saving plans.json, the cards and editing, and editor
  access. The header buttons, the add-alliance kind and the token field are Web Awesome; the cards keep their native
  inputs for now. The token is read from storage on every use, so removing it takes effect at once. The plan's map
  overlay, the overlay list and the side panel stay in the legacy script (they are part of the map) and read the plan
  through `TA.plan`.
- Done: **the map** (`src/map/`): the last of the legacy script, now ES modules. Region rasterising is its own module,
  the village picker and the x|y fields are shared modules, and the loader imports the map once the data is in (its
  own hashed chunk). The sidebar's toggles, inputs, selects and the two segmented choices are Web Awesome; the long
  lists (regions, alliances, overlay, change legend) keep native checkboxes for density. `src/legacy/` is gone; the
  `TA` bridge stays as the map's API for the tab modules.

**Next phases:**
4. Layout: map as the main view, tools in a side panel / bottom sheet on mobile.
5. Icons: Font Awesome Free self-hosted (no outside CDN), replacing the emoji and text symbols.
6. Shared colour tokens for tribes, resources and statuses, used by both the components and the canvas map.
7. Accessibility pass: keyboard navigation, contrast, focus states.

## 7. Before launch

- Read Travian Games' rules for fan sites and use of the name/logo; keep the "not affiliated" line.
- Privacy page: what data is shown (public map.sql only), that personal settings never leave the browser,
  a contact address for removal requests. No tracking cookies, so no cookie banner.
- Languages: English first, then German and others.
- Feedback link (GitHub issues or an email address).

## 8. Later: optional paid features

Only things that need a server can be paid for (anything in the static app can be unlocked by anyone):
alliance workspaces, longer history, alerts. That needs accounts, a small database and a merchant of
record (e.g. Lemon Squeezy / Paddle) for EU VAT. Not part of this plan.
