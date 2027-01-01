<div align="center">

<img src="public/logo.svg" alt="" width="96">

# TravAtlas

**An interactive map and a set of planning tools for Travian: Legends.**<br>See who holds what, plan attacks with your alliance and keep your villages busy.

[![Open TravAtlas](https://img.shields.io/badge/open-TravAtlas-1f6f5c?style=for-the-badge)](https://rokskrbec.github.io/travian-map/)

[![Deploy app](https://github.com/RokSkrbec/travian-map/actions/workflows/update-map.yml/badge.svg)](https://github.com/RokSkrbec/travian-map/actions/workflows/update-map.yml) ![React 19](https://img.shields.io/badge/React-19-2f8d76) ![TypeScript](https://img.shields.io/badge/TypeScript-7-2f8d76)

[Features](#features) · [Get started](#get-started) · [Your data](#your-data) · [Under the hood](#under-the-hood) · [Guide](docs/guide.md) · [Development](docs/development.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/map-dark.webp">
  <img src="docs/images/map-light.webp" alt="The TravAtlas map of a game world, with its regions coloured by the alliance that holds them">
</picture>

<br>

</div>

Free, in the browser, with nothing to install and no account. It covers every running game world, with map data of the last 30 days. ROG (Rise of Governors) worlds also get their 87 region outlines.

## Features

### 🗺️ Map

Every village, coloured by tribe or alliance, with filters and a sortable list. Go back to any saved day, or compare two days to see what was founded, conquered or lost. Any view can be shared as a link.

### ⚔️ Attack planner

Many players, villages, targets, landing times and waves in one plan. It works out when everyone has to send, points out likely mistakes, and gives each player their own list, in-game message and reminders. Defence works the same way.

<img src="docs/images/attack-timeline.webp" alt="Attack planner: a timeline with one bar per attack, from sending to landing">

### 🏘️ Your villages

One page for what to build next, which troop queues run dry and which celebration ends. Behind it are build plans by role, training supply, a crop forecast, trade routes, a check before you go away, and the dates of your next village slots.

<table>
  <tr>
    <td width="50%"><img src="docs/images/home.webp" alt="Home: villages with their next builds, troop queues and celebrations"></td>
    <td width="50%"><img src="docs/images/culture.webp" alt="Culture and settling: the dates of the next three village slots and a settling checklist"></td>
  </tr>
  <tr>
    <td align="center">Home</td>
    <td align="center">Culture and settling</td>
  </tr>
</table>

### 🛡️ Alliance and world

See which regions are about to fall, how every member is doing, and what changed around your villages since your last visit. The farm finder lists players who stopped growing and can check your own farm lists.

<table>
  <tr>
    <td width="50%"><img src="docs/images/front.webp" alt="Front line: held regions ranked by how easily they are lost"></td>
    <td width="50%"><img src="docs/images/neighbours.webp" alt="Neighbour watch: new, conquered and vanished villages near your own"></td>
  </tr>
  <tr>
    <td align="center">Front line</td>
    <td align="center">Neighbour watch</td>
  </tr>
</table>

### 📱 Phone app and reminders

Connect your phone to get a notification when a building is done, a celebration ends, a troop queue runs dry or an attack has to be sent, even when TravAtlas is closed.

<p align="center">
  <img src="docs/images/phone.webp" alt="Phone app: timers of what comes next" width="250">
  &nbsp;&nbsp;&nbsp;
  <img src="docs/images/phone-home.webp" alt="Dashboard on the phone: villages with their builds and queues" width="250">
</p>

*All player, village and alliance names in the pictures are made up.*

## Get started

1. Open **[TravAtlas](https://rokskrbec.github.io/travian-map/)** and pick your game world at the top.
2. Under **Settings → My account**, choose your player. Your villages and alliance come from the map.
3. Add build plans for your villages there. Home and the village tools work from them.
4. Want reminders on your phone? Connect it under **Settings → Phone and reminders**.

The [guide](docs/guide.md) explains every page and what its numbers count.

## Your data

- **It stays in your browser.** Villages, farm lists, attack plans and settings are saved there, separately for each world. Settings → Backup moves them to another browser as a file.
- **Connected phones are the exception.** A small service passes your timers and villages between your devices, encrypted with a secret only they have.
- **The map is public data.** It comes from each world's `map.sql`, which Travian renews once a day, so it shows the world at the end of the day before. TravAtlas never logs in to the game.

## Under the hood

TravAtlas is a static single-page app: the browser works everything out from public map files. Only the reminders on your phone need a server.

| | Built with |
|---|---|
| **App** | [React 19](https://react.dev) and [TypeScript 7](https://www.typescriptlang.org) in strict mode |
| **Build** | [Vite 8](https://vite.dev), with each page loaded only when it is opened |
| **UI components** | [Mantine 9](https://mantine.dev): core, hooks, modals and notifications |
| **Icons** | [Tabler Icons](https://tabler.io/icons) |
| **Styling** | Mantine's theme and CSS variables, [PostCSS](https://postcss.org) with Mantine's preset |
| **State** | [Zustand](https://zustand.docs.pmnd.rs), saved in localStorage, IndexedDB and the address bar |
| **Map** | Our own renderer on HTML canvas, without a map library |
| **Phone app** | Installable PWA with a service worker and Web Push; pairing codes drawn with [uqr](https://github.com/unjs/uqr) |
| **Reminder service** | [Cloudflare Workers](https://workers.cloudflare.com) with Durable Objects |
| **Encryption** | The browser's Web Crypto: AES-GCM, with keys derived by HKDF |
| **Map data** | Python 3, standard library only |
| **Hosting** | GitHub Pages, deployed by GitHub Actions on every push to `main` |

**Design.** The look is Mantine with a small [theme](src/theme.ts) of our own: a main colour everyone can pick (green to start with), compact controls for pages full of numbers, the system's own font, and a light and a dark version of everything, the map included. Tables, pickers and page frames are [shared components](src/components), so every page works the same way.

**How the parts connect**

```mermaid
flowchart TB
  game["Travian map.sql<br>every running world"] -->|hourly, GitHub Actions| data["travatlas-data<br>30 days of JSON"]
  data -->|GitHub Pages| app["TravAtlas<br>in your browser"]
  app <-->|encrypted| worker["Reminder service<br>Cloudflare Worker"]
  worker <-->|encrypted| phone["Phone app<br>push notifications"]
```

## Development

With Node 24:

```bash
npm install
npm run dev
```

[Development](docs/development.md) covers the files, the map data and running your own reminder service. The daily map data lives in [travatlas-data](https://github.com/RokSkrbec/travatlas-data).

---

*TravAtlas is a fan project and is not affiliated with Travian Games.*
