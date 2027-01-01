# Development

TravAtlas is a static site: a [React](https://react.dev) app in TypeScript, built with [Vite](https://vite.dev) and [Mantine](https://mantine.dev), published on GitHub Pages. There is no account system and no server of its own, apart from the optional [reminder service](#the-reminder-service).

## Run it

Node 24:

```bash
npm install
npm run dev
```

`npm run build` checks the types and writes the site to `dist/`.

## Map data

The map data lives in a separate repo, [travatlas-data](https://github.com/RokSkrbec/travatlas-data): every hour its workflow downloads the public `map.sql` of every running world (the list comes from the lobby's public game world list), keeps the last 30 days and publishes them to GitHub Pages (only when a world changed). GitHub starts scheduled runs late, often by hours, so the hourly schedule is what keeps the data fresh; no outside trigger is needed. The builder is [`build/travatlas_data.py`](../build/travatlas_data.py); the data repo's own files are mirrored in [`build/data-repo/`](../build/data-repo/).

The page itself is static, a [React](https://react.dev) app built with [Vite](https://vite.dev) and [Mantine](https://mantine.dev) components, written in TypeScript: [`.github/workflows/update-map.yml`](../.github/workflows/update-map.yml) builds and deploys it on every push to `main`. It loads the chosen world's data in the browser and works out the 8-day history (farms, changes, renames) there.

What the data repo serves:

```
servers.json                  worlds: id, url, name, speed, start, end, date, villages, size, days
<world>/latest.json           newest full snapshot: villages, players {id: [name, alliance id]}, alliances {id: tag}
<world>/days/YYYY-MM-DD.json  slim daily snapshot: [tile, player id, population, ...] + players + alliances
```

- Villages are stored by `map.sql`'s tile id, which holds the coordinates, so old days need no x and y.
- A download that fails keeps the old data and marks the world `stale` in `servers.json`.
- Days older than 30 are dropped. A world that has ended is kept for 30 days after its last snapshot.
- The data branch is always a single commit, so the repo doesn't grow.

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

## The reminder service

To run the service yourself: `cd worker && npm install && npx wrangler login && npm run deploy`, then put its address into `src/reminders/config.ts` and your site's origin into `worker/wrangler.jsonc`. It makes its own signing keys, so there are no secrets to set, and it fits the Workers Free plan.
