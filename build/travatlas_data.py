#!/usr/bin/env python3
"""TravAtlas data builder: map.sql of every running Travian: Legends game world -> static JSON files.

Only public data is used: the lobby's public game world list (the one travian.com's start page loads)
and each world's public /map.sql. No login, nothing else on the game servers is requested.

Output (the data repo, served by GitHub Pages):
  servers.json                     every world we have data for: id, url, name, speed, start, end, days
  <id>/latest.json                 newest full snapshot (what the map draws)
  <id>/days/YYYY-MM-DD.json        one slim snapshot per day, at most KEEP_DAYS of them

latest.json
  {date, size, v:[[field, villageId, tribe, playerId, pop, name, flags, victoryPoints, region]],
   p:{playerId:[name, allianceId]}, a:{allianceId: tag}}
  field = map.sql's tile id: x = (field-1) % (2*size+1) - size, y = size - (field-1) // (2*size+1)
  flags = 1 capital, 2 city, 4 harbour
days/<date>.json
  {date, v:[field, playerId, pop, field, playerId, pop, ...], p:{playerId:[name, allianceId]}, a:{allianceId: tag}}
  Village names are left out of old days (they change little and are the bulk of the file).

The date of a snapshot is the UTC date when we first saw that map.sql. Worlds renew map.sql at their own
midnight, so run this every few hours: unchanged files (same hash) are skipped.

Usage:  python3 build/travatlas_data.py OUT_DIR [--only id,id] [--days 30] [--workers 8]
"""
import argparse, concurrent.futures as cf, datetime, hashlib, json, os, re, shutil, subprocess, sys, time

LOBBY = 'https://lobby.legends.travian.com/api/metadata'
UA = 'TravAtlas map builder (+https://github.com/RokSkrbec/travian-map)'
KEEP_DAYS = 30

S = r"'((?:[^'\\]|\\.)*)'"
ROW = re.compile(r"VALUES \((\d+),(-?\d+),(-?\d+),(\d+),(\d+)," + S + r",(\d+)," + S + r",(\d+)," + S +
                 r",(\d+),(?:NULL|" + S + r"),(TRUE|FALSE|NULL),(TRUE|FALSE|NULL),(TRUE|FALSE|NULL),(\d+|NULL)\);")
unescape = lambda s: re.sub(r"\\(.)", r"\1", s or '')
dump = lambda o: json.dumps(o, separators=(',', ':'), ensure_ascii=False)


def get(url, timeout=90):
    # curl, not urllib: python.org builds of Python on macOS often have no certificate store
    return subprocess.run(['curl', '-fsSL', '--max-time', str(timeout), '-A', UA, url],
                          check=True, capture_output=True).stdout


def world_id(url):
    # https://rog.x2.europe.travian.com/ -> rog.x2.europe ; https://finals.travian.com/ -> finals
    host = re.sub(r'^https?://', '', url).split('/')[0]
    return re.sub(r'\.travian\.com$', '', host)


def running_worlds(now):
    out = []
    for w in json.loads(get(LOBBY)):
        m = w.get('metadata') or {}
        if not m.get('url') or w.get('start', now) > now or (w.get('end') and w['end'] < now):
            continue
        out.append({'id': world_id(m['url']), 'url': m['url'].rstrip('/'), 'name': m.get('name') or w.get('name'),
                    'speed': m.get('speed', 1), 'start': w['start'], 'end': w.get('end')})
    return out


def parse(sql):
    v, p, a, bad, size = [], {}, {}, 0, 0
    for line in sql.splitlines():
        if not line.startswith('INSERT'):
            continue
        m = ROW.search(line)
        if not m:
            bad += 1
            continue
        g = m.groups()
        x, y, pid, aid = int(g[1]), int(g[2]), int(g[6]), int(g[8])
        size = max(size, abs(x), abs(y))
        flags = (g[12] == 'TRUE') | ((g[13] == 'TRUE') << 1) | ((g[14] == 'TRUE') << 2)
        v.append([int(g[0]), int(g[4]), int(g[3]), pid, int(g[10]), unescape(g[5]), flags,
                  0 if g[15] == 'NULL' else int(g[15]), unescape(g[11])])
        p[pid] = [unescape(g[7]), aid]
        if aid:
            a[aid] = unescape(g[9])
    v.sort()
    return v, p, a, bad, size


def write(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        f.write(dump(obj))
    os.replace(tmp, path)


def update_world(w, out, prev, today, keep):
    """Download one world's map.sql; write latest + today's slim day. Returns the servers.json entry."""
    d = os.path.join(out, w['id'])
    entry = {**w, **{k: prev[k] for k in ('hash', 'date', 'villages', 'size') if k in prev}}
    try:
        body = get(w['url'] + '/map.sql')
        if b'INSERT INTO' not in body:
            raise ValueError('not map data (%d bytes)' % len(body))
        h = hashlib.sha1(body).hexdigest()[:16]
        if h != prev.get('hash') or not os.path.exists(os.path.join(d, 'latest.json')):
            v, p, a, bad, size = parse(body.decode('utf-8', 'replace'))
            if not v:
                raise ValueError('no villages parsed (%d bad lines)' % bad)
            size = 200 if size <= 200 else size          # standard worlds are -200..200
            write(os.path.join(d, 'latest.json'), {'date': today, 'size': size, 'v': v, 'p': p, 'a': a})
            write(os.path.join(d, 'days', today + '.json'),
                  {'date': today, 'v': [n for r in v for n in (r[0], r[3], r[4])], 'p': p, 'a': a})
            entry.update(hash=h, date=today, villages=len(v), size=size)
            entry['_new'] = True
            if bad:
                entry['unparsed'] = bad
        entry.pop('stale', None)
    except Exception as e:                                # keep yesterday's data, mark the world stale
        entry['stale'] = str(e)[:200]
    days_dir = os.path.join(d, 'days')
    days = sorted(f[:10] for f in os.listdir(days_dir)) if os.path.isdir(days_dir) else []
    for old in days[:-keep] if len(days) > keep else []:
        os.remove(os.path.join(days_dir, old + '.json'))
    entry['days'] = days[-keep:]
    return entry


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('out')
    ap.add_argument('--only', help='comma-separated world ids, e.g. rog.x2.europe')
    ap.add_argument('--days', type=int, default=KEEP_DAYS)
    ap.add_argument('--workers', type=int, default=8)
    args = ap.parse_args()
    now = time.time()
    today = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%d')
    os.makedirs(args.out, exist_ok=True)
    sj = os.path.join(args.out, 'servers.json')
    prev = {w['id']: w for w in json.load(open(sj, encoding='utf-8'))['worlds']} if os.path.exists(sj) else {}

    worlds = running_worlds(now)
    if args.only:
        keep_ids = set(args.only.split(','))
        worlds = [w for w in worlds if w['id'] in keep_ids]
    with cf.ThreadPoolExecutor(args.workers) as ex:
        entries = list(ex.map(lambda w: update_world(w, args.out, prev.get(w['id'], {}), today, args.days), worlds))

    # worlds that ended (or left the lobby list): keep their data KEEP_DAYS after the last snapshot, then delete
    seen, removed = {e['id'] for e in entries}, 0
    cutoff = (datetime.date.today() - datetime.timedelta(days=args.days)).isoformat()
    for wid, e in prev.items():
        if wid in seen or (args.only and wid not in args.only.split(',')):
            if wid not in seen:
                entries.append(e)
            continue
        if e.get('date', '') >= cutoff:
            entries.append({**e, 'ended': True})
        else:
            shutil.rmtree(os.path.join(args.out, wid), ignore_errors=True)
            removed += 1

    changed = sum(1 for e in entries if e.pop('_new', False)) + removed
    entries.sort(key=lambda e: (e.get('ended', False), -e['start']))
    write(sj, {'updated': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%MZ'),
               'worlds': entries})
    ok = sum(1 for e in entries if not e.get('stale') and not e.get('ended'))
    stale = [e['id'] + ': ' + e['stale'] for e in entries if e.get('stale')]
    print(f'{ok} worlds up to date, {changed} changed, {len(stale)} stale, {len(entries)} in servers.json')
    if os.environ.get('GITHUB_OUTPUT'):                  # the workflow skips saving and deploying when nothing changed
        with open(os.environ['GITHUB_OUTPUT'], 'a') as f:
            f.write(f'changed={changed}\n')
    for s in stale:
        print('  stale', s)


if __name__ == '__main__':
    sys.exit(main())
