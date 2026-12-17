#!/usr/bin/env python3
"""Build the TravAtlas page: build/template.html + the region outlines -> travian-regions.html.

The map data is no longer inlined: the page loads it from the travatlas-data repo (see travatlas_data.py).
Region outlines (regions.json, from the in-game region pages) are the same on every world that has regions.

Usage:  python3 build/build_app.py
"""
import json, os

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'travian-regions.html')

regions = json.load(open(os.path.join(HERE, 'regions.json'), encoding='utf-8'))
blob = json.dumps([{'id': int(k), 'n': r['n'], 'd': r['d']} for k, r in sorted(regions.items(), key=lambda kv: int(kv[0]))],
                  separators=(',', ':'), ensure_ascii=False).replace('</', '<\\/')
html = open(os.path.join(HERE, 'template.html'), encoding='utf-8').read().replace('__REGIONS__', blob)
with open(OUT, 'w', encoding='utf-8') as f:
    f.write(html)
print(f'{len(regions)} regions -> {os.path.normpath(OUT)}')
