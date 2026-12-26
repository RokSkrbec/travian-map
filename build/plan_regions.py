#!/usr/bin/env python3
"""Keeps the regions in plans.json up to date from the daily map data (run by .github/workflows/update-plans.yml).

The game's rule, replayed over the saved days: a region unlocks once its five biggest alliances have 4,000 population
together; an alliance with more than half of that population on two daily snapshots in a row holds it, and at half or
less it has lost it. Only changes of holder since the last run are written, so what the leaders set by hand stays
until that region really changes hands. Alliances that are not in the plans are never added.

Usage: plan_regions.py plans.json [--data URL or folder] [--until YYYY-MM-DD]   (exit code 0; prints what changed)
"""
import argparse, collections, json, os, sys, time, urllib.request

WORLD, KEEP = 'rog.x2.europe', 40   # KEEP: how many automatic changes stay listed in plans.json
W = 401
xy = lambda f: ((f - 1) % W, (f - 1) // W)


def loader(base):
    fresh = int(time.time())   # GitHub Pages caches files for 10 minutes
    def get(path):
        if '://' not in base:
            with open(os.path.join(base, path)) as f: return json.load(f)
        with urllib.request.urlopen(f'{base}/{path}?t={fresh}', timeout=60) as r: return json.load(r)
    return get


def majority(by):
    """(alliance with more than half of the top five's population or '', the top five's population)"""
    top = sorted(((n, a) for a, n in by.items() if a), reverse=True)[:5]
    total = sum(n for n, _ in top)
    return (top[0][1] if total and top[0][0] * 2 > total else ''), total


def renames(a, b):
    """tags of day a that carry a new tag on day b: the same alliance id, or at least 75% of the players under a tag that is new"""
    old, new, out = set(a['a'].values()), set(b['a'].values()), {}
    for tag in old - new:
        ids = {i for i, t in a['a'].items() if t == tag}
        to = next((b['a'][i] for i in ids if i in b['a']), '')
        if not to:
            players = [p for p, x in a['p'].items() if str(x[1]) in ids]
            now = collections.Counter(b['a'].get(str(b['p'][p][1]), '') for p in players if p in b['p'])
            best, n = now.most_common(1)[0] if now else ('', 0)
            if best and n >= 3 and n >= .75 * len(players): to = best
        if to and to not in old: out[tag] = (to, sum(str(x[1]) in ids for x in a['p'].values()))
    # when several alliances join under one new tag, it is the new name of the biggest only
    return {t: to for t, (to, n) in out.items() if n == max(k for x, k in out.values() if x == to)}


def replay(get, days, latest, unlocked, base):
    """→ holders at the end of day `base` and today, both by today's tags, and every rename on the way"""
    region = {xy(r[0]): r[8] for r in latest['v'] if r[8]}
    known = list(region)
    def region_of(f):   # a village that is gone today belongs to the region of the nearest one that is left
        p = xy(f)
        if p not in region: region[p] = region[min(known, key=lambda k: (k[0] - p[0]) ** 2 + (k[1] - p[1]) ** 2)]
        return region[p]
    held, last, before, ren, prev = {}, {}, {}, {}, None
    for d in days:
        j = get(f'{WORLD}/days/{d}.json')
        if prev:
            new = renames(prev, j)
            if new:
                for m in (held, last, before):
                    for r, a in m.items(): m[r] = new.get(a, a)
                ren = {o: new.get(n, n) for o, n in ren.items()} | new
        pop = collections.defaultdict(collections.Counter)
        v = j['v']
        for i in range(0, len(v), 3):
            pop[region_of(v[i])][j['a'].get(str(j['p'].get(str(v[i + 1]), ['', 0])[1]), '')] += v[i + 2]
        now = {}
        for r, by in pop.items():
            m, total = majority(by)
            # regions of villages that are gone are guessed, so older days say nothing certain about the 4,000
            if total >= 4000 and d >= base: unlocked.add(r)
            now[r] = m if r in unlocked else ''
        held = {r: m for r, m in now.items() if m and (held.get(r) == m or last.get(r) == m)}
        last, prev = now, j
        if d <= base: before = dict(held)
    return before, held, ren


def update(plan, get, until=None):
    info = next(w for w in get('servers.json')['worlds'] if w['id'] == WORLD)
    days = [d for d in sorted(info['days']) if not until or d <= until]
    if len(days) < 3: return []
    today = days[-1]
    # plans saved before this ran for the first time count as right on the day they were saved
    base = plan.get('auto') or min(plan.get('updated', '')[:10] or days[-2], days[-2])
    if base >= today: return []
    if base < days[1]: raise SystemExit(f'the last run was on {base}, before the saved days begin: check the regions by hand')
    latest = get(f'{WORLD}/latest.json')
    if not until and latest['date'] != today: return []   # caught in the middle of an update: the next run gets it
    sizes = [len(get(f'{WORLD}/days/{d}.json')['v']) for d in days[-2:]]
    if sizes[1] < .7 * sizes[0]: raise SystemExit('the last day has far fewer villages than the day before: nothing changed')

    taken = {r for a in plan['alliances'] for r in a['taken']}
    unlocked = taken | {r[8] for r in latest['v'] if r[7]}   # only secured regions give victory points
    before, now, ren = replay(get, days, latest, set(unlocked), base)
    canon = lambda t: ren.get(t, t)
    changes = []
    for r in sorted(set(before) | set(now)):
        a, b = before.get(r, ''), now.get(r, '')
        if a == b: continue
        touched = False
        for p in plan['alliances']:
            mine = canon(p['tag']) == b
            if mine:
                if r not in p['taken']: p['taken'] = sorted(p['taken'] + [r]); touched = True
                p['planned'] = [x for x in p['planned'] if x['region'] != r]
            # a new holder ends every other claim; when nobody holds it, only the one who lost it is taken off
            elif r in p['taken'] and (b or canon(p['tag']) == a): p['taken'].remove(r); touched = True
        if touched: changes.append({'day': today, 'region': r, 'from': a, 'to': b})
    if changes:
        plan['auto'] = today
        plan['changes'] = (changes + plan.get('changes', []))[:KEEP]
    return changes


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('plans'); ap.add_argument('--until')
    ap.add_argument('--data', default='https://rokskrbec.github.io/travatlas-data')
    o = ap.parse_args()
    with open(o.plans) as f: plan = json.load(f)
    done = update(plan, loader(o.data), o.until)
    for c in done: print(f"{c['region']}: {c['from'] or 'nobody'} → {c['to'] or 'nobody'}")
    if done:
        with open(o.plans, 'w') as f: f.write(json.dumps(plan, indent=2, ensure_ascii=False) + '\n')
    else: print('no region changed hands', file=sys.stderr)
