# TravAtlas – map for Travian: Legends

Interactive map of any running Travian: Legends game world: every village coloured by tribe or alliance, filters, a sortable players & villages list, farms, oases, attacks, trade routes, a village builder and a troop recruitment planner. ROG (Rise of Governors) worlds, marked "· ROG" in the world picker, also get the 87 official region outlines.

**Live page:** published to GitHub Pages by the workflow below. Pick the game world at the top; `?w=<world>` in the link (e.g. `?w=rog.x2.europe`) opens a world directly.

Not affiliated with Travian Games. Map data comes from each world's public `map.sql`.

## Finding your way around

The menu on the left is a tree; the button at the top left folds it to icons, and it stays the way you left it.

- **Home**: your villages at a glance, and one line per tool that opens its page. Before you have added a village it shows an example with made-up data, marked as such; nothing of it is saved.
- **Map**
- **Notifications**: the reminders of the last 30 days
- **My villages**: Villages (All villages, Village, Build plans), Training supply, Crop forecast, Trade routes, Going away, Culture and settling
- **Alliance**: Region plans, Front line, Members (Region plans and Front line only on worlds with plans)
- **World**: Farms (Farm finder, My farm lists), Oases, Neighbour watch, Punishments, All changes
- **Tools**: Troop calculator, Attack timing
- **Settings**: My account, Phone and reminders, Backup

Every page has its own address (`#supply`, `#members` …), and the browser's Back button returns to the page before. Links from before the menu (`#dashboard`, `#builder`, `#recruit`, map links without a name) still work.

## Search and the player panel

**⌘K** (Ctrl+K on Windows and Linux), or Search at the top, opens the search from any page. It finds players, alliances, villages, regions, coordinates (`12|-39`), your own villages and the pages themselves, also by older or other names (`potential farms`, `backup`). Arrow keys choose, Enter opens. Old alliance names that TravAtlas knows lead to the present one.

A click on a player's name, in any list or in Attack timing, opens the **player panel** beside the page; so does a click on a village on the zoomed-in map. It shows the player's rank, alliance and villages, their population day by day, whether they are growing, and what happened: villages founded, conquered, lost or destroyed, population drops of 10% or more in a village, likely punishments, a new alliance or name. It starts with the last 8 days; one click loads all saved ones. A click elsewhere on the row still does what it did before.

The search and the panel are not on phones, which show only Home.

## My account

Set once per game world, under Settings, and used by every tool:

- **Your player**, picked by name or by one village's coordinates. Alliance, tribe and villages then come from the map and follow it every day. Neighbour watch watches these villages, Members opens your alliance, the farm finder measures from a village you pick, and Attack timing and Oases start at your villages.
- **Your villages:** add a build plan for all of them, or one by one, and set each one's role. The map has no building levels, so a new plan starts empty.
- **Bonuses:** the +25% production bonus, the hero's training helmets, the Trainer's Talent artifacts (large −25% or unique −50% for the whole account, and small −50% ones in the villages you pick; in its village the small one counts, they don't add up) and the alliance recruitment level. Training supply, Crop forecast and Going away count with them, and the Troop calculator does too unless you switch it to its own numbers to compare.

It stays in this browser, like all personal data; a connected phone gets it encrypted.

## Village pages

**All villages** puts the villages from the build plans next to each other: how far each plan is, whether the village pays for its own training, the crop left per hour, what stops or fills up first in the next 24 hours, its trade routes and culture points. Every column sorts; a click opens the village.

**Village** is one village on one page: building timers and next builds, queues, celebration, resources and troops per hour, what runs out while you are away with the stock and queue times it needs, and the trade routes that reach and leave it. It shows and edits the same data as the tools, so a change here is a change there. The arrows and the list at the top right go to another village, and Build plans opens the plan of the same one. Click a village's name on Home, in Training supply, Going away or My account to get here.

The address names the village (`#village=…`), so Back and a reload return to it. The name in it only means something in your own browser.

## How it updates

The map data lives in a separate repo, [travatlas-data](https://github.com/RokSkrbec/travatlas-data): every hour its workflow downloads the public `map.sql` of every running world (the list comes from the lobby's public game world list), keeps the last 30 days and publishes them to GitHub Pages (only when a world changed). GitHub starts scheduled runs late, often by hours, so the hourly schedule is what keeps the data fresh; no outside trigger is needed. The builder is [`build/travatlas_data.py`](build/travatlas_data.py); the data repo's own files are mirrored in [`build/data-repo/`](build/data-repo/).

The page itself is static, a [React](https://react.dev) app built with [Vite](https://vite.dev) and [Mantine](https://mantine.dev) components, written in TypeScript: [`.github/workflows/update-map.yml`](.github/workflows/update-map.yml) builds and deploys it on every push to `main`. It loads the chosen world's data in the browser and works out the 8-day history (farms, changes, renames) there.

Personal data (farms, plans, routes, settings) stays in the browser's localStorage, separately for each world. The one exception is a list of timers, and only if you connect a phone: see [Reminders and the phone app](#reminders-and-the-phone-app).

**Backup.** Settings → Backup (on a phone the ⚙ button) exports everything TravAtlas keeps in the browser, for all worlds, to one JSON file (`travatlas-settings-YYYY-MM-DD.json`), and imports such a file again, for example in another browser or after clearing site data. An import replaces the settings that are in the file and leaves the rest alone, then reloads the page. The Alliance plans GitHub token is never exported.

## Day & changes (map)

The **Day & changes** panel on the map shows the map at the end of any saved day (the daily snapshots in travatlas-data, loaded when picked). **Compare with** an earlier day colours every village by what changed in between: new, conquered, grew, dropped, no change, and villages that are gone drawn as ×; each kind can be hidden (Grew and No change start hidden). Hovering a village shows the change, and the Players & villages list gets a Change column. Village type and victory points aren't in the snapshots, so older days use today's. Both choices go into the link (`day`, `cmp`).

**Renamed alliances.** On an older day the alliance list shows that day's alliances. Renamed ones are listed under today's name with "was …" (for example BPhxU was B.U.), so picking today's name also selects its villages from before the rename; the search finds old names too. Alliances whose name no longer exists are listed as "old". The snapshots have no alliance id, so the build recognises a rename by its players: a tag that is gone the next day, where at least 3 players and 75% of them now carry one tag that didn't exist the day before (when several gone tags moved into one new tag, the biggest counts as the rename and the others as having joined it).

## Shareable links

The page keeps its settings in the address bar: map position and zoom (`v=x,y,zoom`), display options and filters that differ from the defaults (`o`), colour mode (`by`), highlighted regions (`r`), shown tribes (`t`), player (`p`), minimum population (`pop`), alliance filter (`a`), overlay alliances hidden (`hide`) and the open side panel (`panel`, `list`). **🔗 Copy link** copies it. A link with any of these replaces the settings saved in the browser; a plain link keeps them.

## Region plans and Front line

**Region plans** lists friendly and enemy alliances. Enemy alliances are just a list of the regions they hold. For each friendly alliance it holds its teams, the region each team is settling now, the regions already taken and the regions planned next, with live numbers from `map.sql` for each region. On the map, the **Alliance plans overlay** panel colours each plan alliance's regions in its own colour (taken = the alliance's colour, settling now = darker, planned next = lighter; enemy regions hatched). Each alliance's colour is a hex code saved in `plans.json`, set with the colour picker on its card. B.U., BUPhx, BU-UN, NEFES, NnFn and C&D default to the coalition map's colours; other alliances get a generated colour (cool for friendly, warm for enemy); each viewer can tick which alliances to show. The plan is stored in `plans.json` in this repo, so everyone sees the same plan. Anyone can view it. To edit, open **Editor access** and paste a GitHub token with write access to this repo; the token stays in that browser. Saves are commits marked `[skip ci]`, so they don't trigger a rebuild, and the page always reads the latest `plans.json` straight from GitHub.

**Regions update themselves.** `.github/workflows/update-plans.yml` runs `build/plan_regions.py`, which replays the game's rule over the saved days: an alliance with more than half of the population of a region's five biggest alliances on two daily snapshots in a row holds it (once the region has reached 4,000), and at half or less it has lost it. When a region changes hands, it is added to or removed from the alliances in the plans, and the page lists the change. Regions set by hand stay as they are until they really change hands. Alliances that are not in the plans are never added.

**Front line**, a page of its own, ranks the friendly regions by how easily they are lost: how many villages an enemy has to conquer, and how many enemies live in and around the region.

## Farms, members and changes

The data repo keeps a slim daily copy of each world's `map.sql` (village, owner, population) for 30 days, in `<world>/days/YYYY-MM-DD.json`. These pages use the last 8 days:

- **Neighbour watch**: what changed around your villages since your last visit (or in the last 1–7 days): new, conquered and vanished villages, players who stopped growing for 2 days or started again, population drops and alliance changes (renames are left out). Pick your player once (see My account) and all of their villages are watched, new ones included; choose one, several or all of them and how many fields around them count (15 by default). Your player and the last visit are remembered in this browser only.
- **Members** (under Alliance): all alliances side by side over the last 1–7 days: population growth of today's members (joining and leaving doesn't change it), members without growth for 2 days or more, players who joined and left, and villages conquered from or lost to outsiders. Click an alliance for its members, each marked as lost villages, punished (see below), pop drop (a village lost 10% or more), not growing, left, joined or growing, with what happened to them. Starts with your own alliance once My account knows your player. Renamed alliances count as the same one, and villages passed on inside an alliance are not counted as lost.
- **Punishments**: players of the whole server whose villages all lost population between two daily snapshots. A punishment for breaking the rules takes about the same share from every village, so even losses are marked as likely and uneven ones (attacks, demolishing) as possible. One village may already have been rebuilt past its old size; players with a single village are left out. Covers the last days, or every saved day on request.
- **Farm finder**: villages of players none of whose villages has grown for N days and who haven't founded or conquered a village (or, optionally, judged by just the village's population; total population isn't used because catapult and conquest losses would hide growth), with distance from your coordinates, filters for distance, population and alliance (friendly plan alliances are left out by default), and a copyable list. Active players almost always grow every day, so no growth usually means inactive. It can't see troops or hidden resources.
- **My farm lists**: paste the rally point's Farm List page (select all, copy) and the page reads every list. The page text has no coordinates, so each target is matched to the village with that name at that distance from the list's own village (taken from the village list on the same page). Each target gets a status: inactive, growing, new owner, gone, or not found (oases, renamed villages). The page also reads each target's last raid (troops, time, loot) and shows how full the raid came back (loot ÷ troops × carry per unit, with carry read from the best raid in the paste), a fill rate per list, and advice: more troops (came back full), fewer (under 30%), empty (check or remove), remove (gone or new owner), with a suggested number of troops. Paste again after a raid round to refresh it. The farm finder and All changes get a Farm list column, and the farm finder an "in / not in my farm lists" filter. The lists stay in that browser only (localStorage) and the pasted text isn't kept.
- **All changes**: new villages (and new players), conquered villages, villages that disappeared, deleted accounts (players whose villages all disappeared and who are gone from the map, one row per player with village count, last population and their biggest village; players conquered out are not counted), population drops (catapults, conquest; summed per village, with % of its peak), and alliance joins/leaves/switches since a chosen day.

Travian makes `map.sql` at about midnight UTC, so the file downloaded on a day shows the world at the end of the day before; the pages label every date that way (the snapshot `days/2026-12-17.json` is the end of 16 Dec). The history only goes back as far as the data repo has kept that world. The last village clicked in any of the tables (its row or its Travian link) stays highlighted, remembered per browser.

## Oases

Lists free oases with animals near one of your villages. map.sql has no oases, so the data comes from the game's own map: open the map in Travian with the browser's developer tools on the Network tab, pan around at 50% or 100% zoom (at 10% the game sends no oasis details), then right-click → Save all as HAR (sanitized) and load or drop that file into the page. Only the `position` responses in it are read. Single responses can also be copied and pasted instead (several at once are fine); the game only loads the strip of tiles that comes into view, so the HAR file is the easy way to get a whole area. Tiles are merged by coordinates and kept in this browser's localStorage only; nothing is sent anywhere and the page makes no requests to the game. **+ Add village** opens a popup: pick the village you raid from by alliance → player → village (or type x|y) and tick its regions (the village's own region starts ticked). Villages are kept in the **Village** list, each with its own regions (for example one village with Cherusci and Castra Regina, another with Ravenna, Pisae and Brundisium), and switching villages switches the regions with it. Remove takes a village off the list. The **Regions** filter limits the list to the regions you tick (regions with pasted oases come first, with their count; "Map highlights" takes the regions highlighted on the map); the table has a Region column, and the choice is remembered in this browser.

Enter your village's coordinates, a minimum crop upkeep (rat/spider/snake/bat 1, boar/wolf 2, bear/crocodile/tiger 3, elephant 5; the hero gets 1 XP per crop of upkeep killed) and optionally a max distance. Empty and occupied oases are left out. Sort by distance, crop upkeep, number of animals, your last report on the oasis or its loot, as the map showed them. Animal counts are as of the load: oases whose data is older than the "stale after" setting (6 h by default) are greyed out and tagged, or hidden with "hide stale", so load fresh data before raiding.

## Attack timing

Plans group attacks with fakes, or defence (support that has to arrive before a time); switch with the Attack / Defence toggle. A summary strip on top shows targets, villages, sends, the landing times, a countdown to the next send and the server clock. The page works in four numbered steps that tick off as they are done: 1 targets, 2 sending villages, 3 landing times and the travel-time grid, 4 schedule and messages.

Add targets and sending villages by alliance → player → village (or all of a player's villages), or by coordinates. Each sending village has one unit, which sets the speed; the slowest unit is picked when the village is added. The ⚡ speed button opens Tournament Square level, whether the hero goes, the hero's speed, hero boots and a Titan boots artifact.

Travel time = distance / (unit speed × 2 for this x2 server × artifact); beyond 20 fields the rest of the way is sped up by +20% per TS level plus the boots (boots only when the hero goes). Checked against the game: a Gaul swordsman over √2 fields takes 7:04.

**Landing times.** A plan can have several landing times (A, B, C …), for example fakes and real attacks at 22:30 and another round at 22:45. Each landing shows its sends and its earliest possible time (now + its longest travel time); "Use" sets it to the next full minute after that.

**Planning sends.** Each target is planned as real or fake (click its tag in step 1 to switch). Above the grid, pick what a click adds: the landing and As target (the target's planned kind), Real or Fake. Clicking a cell adds that send; clicking it again removes it, and clicking it with the other kind switches it. Real/fake belongs to the send, not the target, so one target can get real attacks from one player and fakes from another. A village → target pair can have one send per landing; small A/B tags in the cell show them. The grid's send times follow the selected landing.

The schedule lists every send in order of send time (with the landing when there are several), live countdowns and the next send highlighted. Sends from the same village less than 20 s apart are marked ⚠ and counted in the summary. Under "In-game messages", each player's button copies their sends grouped by landing and shows a preview; "Copy all" copies every send. All times are server time; the server's UTC offset is part of the plan. "Copy plan link" puts the whole plan in a link (nothing is stored on a server), and "Show on map" draws the sends as lines on the map (red real, blue dashed fake, green support), for all landings or one. Older plans and links open as a single landing A.

**Reminders.** Tick the 🔔 box on your own sends in the schedule (or tick all of one player's sends from the list above it) to be reminded 10 minutes before each send; the number of minutes can be changed. "Test" shows a sample and says what to check when no system notification appears. Ticks are not part of the plan link. See [Reminders and the phone app](#reminders-and-the-phone-app).

## Trade routes

Paste a village's **Marketplace → Trade routes** page (⌘A / Ctrl+A, copy, paste). The village the page belongs to and the positions of your villages come from the village list on the page; other targets are looked up by name in map.sql. Each village is stored separately in this browser (localStorage only); pasting it again replaces its routes.

- **Per hour, by village:** what arrives and what leaves each village per hour (a day's deliveries / 24), by resource, with the net.
- **Per hour / Per day:** the switch in the header shows all amounts per hour (a day's deliveries / 24) or per day; the choice is remembered.
- **Routes:** per pasted village, each route with its travel time, start times (rows with the same load grouped, e.g. "every hour"), merchants, load, resources per hour and the next arrival.
- **Active / inactive:** the copied page doesn't say whether a route is switched off in the game, so set it here: the checkbox by a route turns it all on or off, the one by a group of start times turns that group, and **times ▾** lets you switch single start times. Inactive ones are left out of the totals and the map, and stay off when the village is pasted again.
- **Map overlay:** "Show on map" (or *Trade routes & merchants* under Map display) draws each route as an arrow and the merchants on the road now: a pie of what they carry on the way there, a hollow dot on the way back. Hover a merchant for the load, departure and arrival (server time and your time). Positions follow from the start time and the travel time on the page.

## Home and the village tools

The villages from the build plans at a glance, one row each (cards on narrow screens): role, the next 2 builds, the troop queues to keep full, the celebration and about how many culture points a day it gives. Everything is stored with the builder's villages, in this browser only; the app can't read the game, so it shows what you ticked.

- **One line per tool:** Going away, Next village slots, Settling, Cheapest culture points and Reminders show their short answer on Home; a click opens the whole tool on its page. On a phone they fold out on the Dashboard itself.
- **Star** the villages in focus; once one is starred, the others are folded under "Other villages".
- **Next builds:** tick a build when it is done and the next one moves up; the message at the top has an Undo. Click a village's name to open its page.
- **Keep queued:** preset by role from the military buildings that stand (offence: barracks, stable, workshop; defence: barracks, stable); the pencil changes it.
- **Celebration:** type the time left shown in the game (`7:30:00`, `7:30` or `7h 30m`). It counts down; after it ends, Start suggests the same length again.
- **Building timers:** type what is being built and the time left; it counts down next to the next builds.
- **Going away?** Enter how many hours you will be offline and it lists, village by village and soonest first, what stops or gets lost before you are back: training queues that run dry (with how many units to add and what they cost), celebrations that end, a warehouse or granary that fills up (with how much would be lost) and a granary that runs empty. It needs the time left in the queues and the stock, entered under "Enter queue times and stock"; stock older than 12 hours is not used, and what isn't known is listed. Production comes from Training supply, trade route deliveries from Trade routes, storage sizes from the builder's levels (support article 33) unless typed in. Troops that finish while you are away are counted as eaters. Building queues and raids are not counted.
- **Next village slots:** a bar with your culture points on the way to the next slot, and a timeline with the dates of the next three. They count your points now, the points a day and every queued celebration, which pays when it starts (a running one has paid already). Enter your points once; they count on from there. If your hero has a culture helmet, set its points a day and how many hours a day it is worn; the dates use that average, and the card shows how much sooner the next slot opens. The amounts needed are Travian's official list per server speed (support article 51, up to 50 villages). Set what is queued behind a running celebration next to its timer; its points and length are worked out from the town hall and the village (support article 82, the length is an approximation).
- **Settling the next village:** a checklist of what it still needs: culture points, a residence, palace or command center level with a free slot, three settlers, the resources (750 of each to found it included) and a spot. It shows when each is ready, which one holds you back, the latest time to start building and training so that they are done when the culture points are, and when the settlers would arrive. The quickest village is picked unless you choose one; enter how many villages were founded from it and how many settlers it has. The spot is checked against the latest map, which has no oases. "It is founded" adds the village to the builder. Slots and building times are Travian's own (support articles 216 and 33), settler costs come from Kirilloid's Travian model, those of Spartans and Vikings from community tables.
- **Cheapest culture points:** enter how many resources you want to spend, for all villages or the ones you pick, and it lists what to build for the most culture points a day, how much each costs and how much sooner the next three village slots open. Costs and points are those of Travian's own building tables (support article 33); a building shows up only when its requirements are met and a slot is free. Tick a build to set its level in the builder. Building time and storage size are not counted.

## Reminders and the phone app

Reminders come for attack sends (ticked in Attack timing), celebrations that end, buildings that are done and troop queues that run dry; switch them on or off under **Settings → Phone and reminders**. While TravAtlas is open they are a system notification with a sound. On a computer it goes away after 10 seconds, or sooner if the system hides it earlier; a click on it opens **Notifications**. On a phone it stays until you tap or dismiss it. If the browser may not show system notifications, a popup in the page takes their place for 10 seconds. Each comes once, however many tabs are open, and one that was missed because the computer slept is still shown for half an hour.

**Notifications** (in the menu, and the bell at the top with the number of new ones) lists the reminders of the last 30 days, newest first, for all game worlds. That includes the ones sent to this browser while TravAtlas was closed. Reminders that came due while nothing was running, up to a week back, are added when you open TravAtlas and marked "Not announced". Click one to open the page it is about. The history is kept in this browser only and is not part of a settings backup. The phone app has its own list of what reached that phone, behind the bell; tapping a notification there opens it.

**Phone.** `app.html` is a small app for the phone that can be installed (Android: Install app; iPhone, iOS 16.4 or newer: Share → Add to Home Screen, which an iPhone needs for notifications). It shows what needs you now and what comes next, and lets you type in new times, which go back to the computer. Connect it under Settings → Phone and reminders with a code that works once and for 10 minutes. The timers load no map and open without a connection. A hospital is only listed while it heals or troops wait to be healed; how many wait is set with the pencil next to a village's queues on Home.

**Dashboard on the phone.** On a phone TravAtlas itself shows only the Dashboard, made for a small screen, with a button back to the timers. A connected phone shows the villages, culture points, stock and trade routes of the computer; what you change there goes back to it. The map and the other pages need a computer or tablet.

**The reminder service.** A closed app can't remind anyone, so connected devices use a small Cloudflare Worker ([`worker/`](worker/)) that keeps the timer list and sends the notifications on time. The list, the villages for the phone's Dashboard and the texts are encrypted in the browser with a secret only your devices have; the service sees when reminders are due, how many there are, and the push addresses of the devices. Lists unused for 60 days are deleted, and "Disconnect all" deletes yours right away. Without a connected device nothing is sent anywhere. The connection is not part of a settings backup.

To run the service yourself: `cd worker && npm install && npx wrangler login && npm run deploy`, then put its address into `src/reminders/config.ts` and your site's origin into `worker/wrangler.jsonc`. It makes its own signing keys, so there are no secrets to set, and it fits the Workers Free plan.

## Build plans

A build order for one village: pick the tribe, the field layout (4-4-4-6, the 3-4-5-6 style mixes, the 7- and 9-crop layouts, 15c) and the role: offence, defence, support / economy (marketplace, trade office, resource bonus buildings, settlers, celebrations), or CP feeder (culture points). "Capital" swaps the residence for a palace (Huns use the command center elsewhere). The orders follow Travian's own guides on support.travian.com (Developing resource villages, Types of capitals, Operational hammer, Defensive play). Every village starts the same way: main building 10, fields 2, rally point, one cropland 5, storage, marketplace and residence 1, main building 14–15. After that the roles differ. Offence starts barracks early, then fills the economy (fields 8, one of each 10, resource buildings), then runs barracks, stable and workshop to 20 with smithy, tournament square 20 and hospital. Defence is mostly barracks with a high wall, a small stable (about 1 per 3–4 barracks, none for Romans), tournament square 15 and hospital. Support / economy builds all fields to 10 with the resource buildings first, then marketplace 20, trade office, academy, town hall and the cheap culture-point buildings. A capital gets main building 20 first, fields past 10 (croplands highest), a palace and a stonemason's lodge; 15-croppers only build the grain mill and bakery. The plan goes top to bottom, with fields raised evenly by type (croplands first in 9c and 15c villages) between the buildings; prerequisites are put in front of whatever needs them (for example barracks 3 before the academy, rally point 10 before the Roman horse drinking trough), and tribe buildings are added (Gaul trapper, Roman horse drinking trough, Teuton brewery in an offence capital, Egyptian waterworks). The summary shows progress, the next step, and how many of the 22 building slots the plan uses.

Ticking a step sets the village's levels to it, unticking sets them back to where the step starts; **Skip** leaves a step out without marking it built: it stays in the list marked "skipped" (shown apart from "done", and in the progress bar), is never the next step, and Unskip brings it back; "hide done and skipped" hides both; **Current levels** shows and edits every field and building level. **Paste from the game**: the Resources page copies its 18 field levels as one run of digits in slot order (all at 10 = `1010…10`); the reader splits it into 18 levels and maps the slots to wood, clay, iron and crop for the layouts whose slot order is known (4-4-4-6, 3-4-5-6, 4-5-3-6, 5-3-4-6, 3-3-3-9, 1-1-1-15; for the others only when every field has the same level). The village centre page has no building levels in its copied text, so buildings are read from a building's own page ("Main Building Level 15"); several can be pasted one after another. Lines from the construction list ("Woodcutter Level 9" followed by the time left) are shown as under construction and not counted as built. Several villages can be planned; everything stays in this browser.

**CP feeder**: the cheapest culture points first. Embassy, marketplace, academy and cranny come right after the first main building levels, then town hall 1 for celebrations, main building 20, embassy / marketplace / academy 15, the economy, and those three to 20. The order is our own, ranked by resources per culture point (building costs from Kirilloid's Travian model); each step shows the culture points it adds. For every role the summary shows about how many culture points a day the village gives now and will give when the plan is built (base × 1.2^level per building, which matches [Travian's list](https://support.travian.com/en/articles/174-passive-culture-points)). Skipped steps, celebrations and extra crannies are not counted.

**Apollodorus** (Rise of Governors worlds): tick "Apollodorus active here" and pick his level. From level 3 he raises the maximum of the main building, warehouse and granary to 21 and of the sawmill, brickyard, iron foundry, grain mill and bakery to 6; at level 5 to 22 and 7 ([rules](https://support.travian.com/en/articles/241)). The plan adds those levels, marked "Apollodorus": main building and resource buildings after the economy part, storage after its level 20. He can be active in one village at a time, so ticking him in another village moves him. Levels already built stay when he leaves. Great warehouse and great granary are raised too in the game, but the builder doesn't plan them.

## Coordinates

Everywhere coordinates are typed (Go to on the map, From in the farm finder, adding targets and villages to an attack plan, adding a raiding village for oases) there are two fields, x and y. Pasting `12|-39` or the game's `(12|−39)` into either field fills both; Enter adds or goes.

## Troop calculator, Training supply and Crop forecast

Plans troop training: pick the tribe, the barracks, stable and workshop levels (and the great barracks or great stable if you use them), the hero helmets, the Trainer's Talent artifacts (account-wide and in the village) and the alliance recruitment bonus, then add units. For 1 hour, 24 hours, 3 days or a week it shows how many of each unit the buildings train and the wood, clay, iron and crop needed, per unit and in total, plus the crop upkeep of the new troops. Units in the same building share its time (equal shares by default, editable). Training time = base time ÷ server speed (of the world picked at the top) × 0.9^(level − 1) × helmet × artifact × alliance bonus; the great buildings have their own queue and cost 3×. The settings stay in the browser.

**Training supply** (under My villages) works with the villages of the build plans. It adds up what their training queues cost per hour, sets it against what the villages make and what the saved trade routes move, and shows how much of the time the account can keep every queue running, which villages are short of what, and what to send every hour from which village, with the travel time and the merchants it takes.

- Queues are the ones under "Keep queued" on Home; the unit in each can be changed. Great barracks and great stable count as level 20 until changed.
- Production is estimated from the field and resource building levels with Travian's own tables (support article 33), without oases, the hero and the crop troops eat. Typing in the game's numbers replaces the estimate. A village whose crop is only estimated is never asked to send crop, and its spare crop isn't counted.
- Sends go from the nearest village with something over, never more than it has over or its free merchants can carry. Merchant loads come from the tribe and trade office, or from the saved routes when those carry more (alliance bonus); merchant speed is measured on the saved routes, else the troop speed of the world is used.
- Buildings, celebrations and healing are not counted.
- For Romans the horse drinking trough's faster cavalry training and lower upkeep are counted (support article 81).
- **Crop forecast** (its own page under My villages): for villages whose crop per hour is typed in (there or under Training supply, it is the same number), what is left once the queues are done and after some days of full queues, when the balance goes below zero, and when the granary is empty if its stock is known. Each unit counts from the moment it is trained; Travian's help pages don't state this outright.

## Light and dark theme

The ☀ / ☾ button in the top bar switches the whole page, including the map, between dark and light. The choice is saved in the browser; the first visit follows the system setting.

## Files

- `index.html` — the page shell; `src/main.tsx` starts the React app.
- `src/app/` — the app shell (`App.tsx`: header, world picker, addresses), the page tree (`pages.ts`, `NavTree.tsx`), the map state (`store.ts`, zustand) and the Mantine theme.
- `src/data/` — loading a world from travatlas-data and working out its history (`world.ts`), the lookups every page uses (`worldIndex.ts`) and per-world browser storage (`storage.ts`).
- `src/map/` — the map: canvas drawing (`render.ts`, `MapCanvas.tsx`), region outlines on the tile grid (`geometry.ts`), colours, the sidebar and the side panels.
- `src/reminders/` — the timer list, notifications, encryption and sync; `src/companion/` — the phone app (`app.html`); `worker/` — the reminder service.
- `src/features/` — one folder per subject (plans, farms, oases, attacks, trade, builder, recruit, dashboard): its logic in plain TypeScript (`model.ts`) and its React UI.
- `src/components/` — shared pieces: the page frame, the sortable data table, the x|y input, the village picker, the region checklist.
- `public/data/regions.json` — official region outlines from the in-game region pages (they don't change).
- `build/travatlas_data.py` — the data builder that runs in the travatlas-data repo.

Run locally (Node 24):

```bash
npm install
npm run dev
```

`npm run build` typechecks and writes the site to `dist/`; the workflow does that on every push to `main`.
