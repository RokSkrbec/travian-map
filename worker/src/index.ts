// TravAtlas reminders: a Cloudflare Worker that keeps each user's timer list and sends the notifications on time.
// Lists and texts arrive encrypted and only the user's devices can read them. What the service does see: when a reminder is due, how many
// there are and the push addresses of the devices. A list nobody used for 60 days is deleted.
import { DurableObject } from 'cloudflare:workers';
import { newVapid, send, unb64, type Device, type Vapid as VapidKeys } from './webpush';

interface Env { ROOM: DurableObjectNamespace<Room>; PAIR: DurableObjectNamespace<Pair>; VAPID: DurableObjectNamespace<Vapid>; ORIGINS: string; SITE: string; ALLOW_LOCAL?: string }
interface Item { id: string; at: number; c: string }
/** a reminder on its way: the devices it still has to reach */
interface Out { c: string; topic: string; to: string[]; tries: number; at: number }
interface Meta { auth: string; ver: number; used: number }

const DAY = 864e5, LATE = 30 * 60000, KEEP = 60 * DAY, MAX_DEVICES = 6, MAX_ITEMS = 300, MAX_DOC = 200_000, MAX_TEXT = 3000;
const str = (x: unknown, max: number): x is string => typeof x === 'string' && x.length > 0 && x.length <= max;
/** only real push services, so nobody can use this one to call other addresses */
const PUSH = /^https:\/\/(?:fcm\.googleapis\.com|(?:[\w-]+\.)*push\.apple\.com|(?:[\w-]+\.)*push\.services\.mozilla\.com|(?:[\w-]+\.)*notify\.windows\.com)\//;
type Answer = { status: number; body?: unknown };

export class Room extends DurableObject<Env> {
  private s = this.ctx.storage;
  /** the room, when the password fits; the first device sets it */
  private async enter(auth: string, create = false): Promise<Meta | number> {
    const m = await this.s.get<Meta>('meta'), h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(auth)))].map(b => b.toString(16).padStart(2, '0')).join('');
    if (!m) return create ? { auth: h, ver: 0, used: 0 } : 404;
    return m.auth === h ? m : 403;
  }
  async read(auth: string): Promise<Answer> {
    const m = await this.enter(auth); if (typeof m === 'number') return { status: m };
    if (m.used < Date.now() - DAY) await this.s.put('meta', { ...m, used: Date.now() });
    return { status: 200, body: { ver: m.ver, doc: await this.s.get('doc') } };
  }
  async write(auth: string, b: { ver?: unknown; doc?: unknown; items?: unknown }): Promise<Answer> {
    if (!str(b.doc, MAX_DOC) || !Array.isArray(b.items) || b.items.length > MAX_ITEMS || !b.items.every((i: Item) => str(i?.id, 32) && /^[\w-]+$/.test(i.id) && Number.isFinite(i.at) && str(i.c, MAX_TEXT))) return { status: 400 };
    const m = await this.enter(auth, true); if (typeof m === 'number') return { status: m };
    if (b.ver !== m.ver) return { status: 409 };
    const now = Date.now(), fired = await this.s.get<Record<string, number>>('fired') ?? {}, items = (b.items as Item[]).filter(i => !(i.id in fired) && i.at > now - LATE).map(({ id, at, c }) => ({ id, at, c }));
    await this.s.put({ meta: { auth: m.auth, ver: m.ver + 1, used: now }, doc: b.doc, items });
    await this.plan();
    return { status: 200, body: { ver: m.ver + 1 } };
  }
  async device(auth: string, d: Partial<Device>, add: boolean): Promise<Answer> {
    const m = await this.enter(auth); if (typeof m === 'number') return { status: m };
    const l = (await this.s.get<Device[]>('devices') ?? []).filter(x => x.endpoint !== d.endpoint);
    if (add) {
      if (!str(d.endpoint, 1000) || !str(d.p256dh, 100) || !str(d.auth, 40) || !(PUSH.test(d.endpoint) || (this.env.ALLOW_LOCAL === '1' && /^http:\/\/(localhost|127\.0\.0\.1):/.test(d.endpoint)))) return { status: 400 };
      try { if (unb64(d.p256dh).length !== 65 || unb64(d.auth).length !== 16) return { status: 400 }; } catch { return { status: 400 }; }
      l.push({ endpoint: d.endpoint, p256dh: d.p256dh, auth: d.auth });
    }
    await this.s.put('devices', l.slice(-MAX_DEVICES)); return { status: 200, body: { devices: Math.min(l.length, MAX_DEVICES) } };
  }
  async test(auth: string, c: unknown): Promise<Answer> {
    const m = await this.enter(auth); if (typeof m === 'number') return { status: m }; if (!str(c, MAX_TEXT)) return { status: 400 };
    const l = await this.s.get<Device[]>('devices') ?? [], r = await this.deliver({ c, topic: 'test', to: l.map(d => d.endpoint), tries: 0, at: Date.now() });
    return { status: 200, body: { sent: l.length - r.length } };
  }
  async wipe(auth: string): Promise<Answer> { const m = await this.enter(auth); if (typeof m === 'number') return { status: m }; await this.s.deleteAlarm(); await this.s.deleteAll(); return { status: 200, body: {} }; }

  /** the next time there is something to do: a reminder, a second try, or clearing an unused room */
  private async plan() {
    const m = await this.s.get<Meta>('meta'); if (!m) return;
    const items = await this.s.get<Item[]>('items') ?? [], out = await this.s.list<Out>({ prefix: 'out:' });
    await this.s.setAlarm(Math.max(Date.now(), Math.min(m.used + KEEP, ...items.map(i => i.at), ...[...out.values()].map(o => o.at))));
  }
  async alarm() {
    const now = Date.now(), m = await this.s.get<Meta>('meta'); if (!m) return;
    if (m.used + KEEP <= now) { await this.s.deleteAll(); return; }
    const items = await this.s.get<Item[]>('items') ?? [], due = items.filter(i => i.at <= now).slice(0, 100);   // the rest right after
    if (due.length) {
      // first note what goes out, then send: an interruption can repeat a notification (it replaces itself), never lose one
      const to = (await this.s.get<Device[]>('devices') ?? []).map(d => d.endpoint), fired = Object.fromEntries(Object.entries(await this.s.get<Record<string, number>>('fired') ?? {}).filter(([, t]) => t > now - 2 * DAY));
      for (const i of due) fired[i.id] = now;
      await this.s.put({ items: items.filter(i => !due.includes(i)), fired, ...(to.length ? Object.fromEntries(due.map(i => ['out:' + i.id, { c: i.c, topic: i.id, to, tries: 0, at: now }])) : {}) });
    }
    await Promise.all([...await this.s.list<Out>({ prefix: 'out:' })].filter(([, o]) => o.at <= now).map(async ([k, o]) => {
      const to = await this.deliver(o), tries = o.tries + 1;
      if (to.length && tries < 4) await this.s.put(k, { ...o, to, tries, at: Date.now() + 30000 * tries }); else await this.s.delete(k);
    }));
    await this.plan();
  }
  /** sends to the devices; returns the ones to try again. Devices that are gone are forgotten */
  private async deliver(o: Out): Promise<string[]> {
    const v = await this.env.VAPID.get(this.env.VAPID.idFromName('v')).keys(), l = await this.s.get<Device[]>('devices') ?? [], again: string[] = [], gone: string[] = [];
    await Promise.all(l.filter(d => o.to.includes(d.endpoint)).map(async d => {
      const s = await send(v, d, o.c, this.env.SITE, o.topic).catch(() => 0);
      if (s === 404 || s === 410) gone.push(d.endpoint); else if (s < 200 || s >= 300) again.push(d.endpoint);
    }));
    if (gone.length) await this.s.put('devices', (await this.s.get<Device[]>('devices') ?? []).filter(d => !gone.includes(d.endpoint)));
    return again;
  }
}

/** a code for connecting a device: kept for 10 minutes, given out once */
export class Pair extends DurableObject<Env> {
  async leave(c: unknown): Promise<Answer> {
    if (!str(c, 500)) return { status: 400 }; if (await this.ctx.storage.get('c')) return { status: 409 };
    await this.ctx.storage.put('c', c); await this.ctx.storage.setAlarm(Date.now() + 10 * 60000); return { status: 200, body: {} };
  }
  async take(): Promise<Answer> { const c = await this.ctx.storage.get('c'); if (!c) return { status: 404 }; await this.ctx.storage.deleteAlarm(); await this.ctx.storage.deleteAll(); return { status: 200, body: { c } }; }
  async alarm() { await this.ctx.storage.deleteAll(); }
}

/** the sender's keys: made once by the service itself, so there is no secret to set up */
export class Vapid extends DurableObject<Env> {
  async keys(): Promise<VapidKeys> { return this.ctx.blockConcurrencyWhile(async () => { let v = await this.ctx.storage.get<VapidKeys>('v'); if (!v) await this.ctx.storage.put('v', v = await newVapid()); return v; }); }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const origin = req.headers.get('origin') ?? '', ok = env.ORIGINS.split(',').includes(origin), [, what, id, sub] = new URL(req.url).pathname.split('/');
    const cors = { 'access-control-allow-origin': ok ? origin : 'null', vary: 'origin', 'cache-control': 'no-store' };
    const reply = (a: Answer) => (a.body ? Response.json(a.body, { status: a.status, headers: cors }) : new Response(null, { status: a.status, headers: cors }));
    if (!ok) return reply({ status: 403 });
    if (req.method === 'OPTIONS') return new Response(null, { headers: { ...cors, 'access-control-allow-methods': 'GET, PUT, POST, DELETE', 'access-control-allow-headers': 'authorization, content-type', 'access-control-max-age': '86400' } });
    let b: Record<string, unknown> = {};
    if (req.method !== 'GET') {
      if (+(req.headers.get('content-length') ?? 0) > 1_500_000) return reply({ status: 413 });
      const t = await req.text(); if (t.length > 1_500_000) return reply({ status: 413 });
      if (t) try { b = JSON.parse(t) as typeof b; if (!b || typeof b !== 'object') throw 0; } catch { return reply({ status: 400 }); }
    }
    if (what === 'key' && req.method === 'GET') return reply({ status: 200, body: { key: (await env.VAPID.get(env.VAPID.idFromName('v')).keys()).pub } });
    if (what === 'pair' && /^[2-9A-Z]{4}$/.test(id ?? '')) {
      const p = env.PAIR.get(env.PAIR.idFromName(id)); return reply(await (req.method === 'PUT' ? p.leave(b.c) : req.method === 'POST' ? p.take() : { status: 405 }) as Answer);
    }
    const auth = /^Bearer ([\w-]{32})$/.exec(req.headers.get('authorization') ?? '')?.[1];
    if (what === 'room' && /^[\w-]{32}$/.test(id ?? '') && auth) {
      const r = env.ROOM.get(env.ROOM.idFromName(id)), m = req.method;
      return reply(await (sub === 'device' && (m === 'PUT' || m === 'DELETE') ? r.device(auth, b as Partial<Device>, m === 'PUT') : sub === 'test' && m === 'POST' ? r.test(auth, b.c)
        : sub ? { status: 404 } : m === 'GET' ? r.read(auth) : m === 'PUT' ? r.write(auth, b) : m === 'DELETE' ? r.wipe(auth) : { status: 405 }) as Answer);
    }
    return reply({ status: 404 });
  },
} satisfies ExportedHandler<Env>;
