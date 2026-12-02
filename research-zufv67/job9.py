#!/usr/bin/env python3
"""
TEMPORARY research job, part 9 (Killeen gym pin, master AFP-1274). Prints to the job log only.
A. Armed Services YMCA Killeen: its offer sentences read the way tools/local-shops/recheck.py reads them,
   and its street address from its own locations page.
B. OpenStreetMap entries near Killeen and Harker Heights by name, and anything mapped at or near its address.
C. The Census position for its address.
"""
import json, os, re, sys, time, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import job5  # noqa: E402
from job5 import page, recheck, windows, UA  # noqa: E402
from job3 import overpass  # noqa: E402

MEMBERSHIP = 'https://killeen.asymca.org/membership/'
LOCATIONS = 'https://killeen.asymca.org/locations/'
CANDIDATES = [
    'All active duty military E6 and below (and their dependents) get 40% off of everything we have to offer',
    'Active duty military pay no joiner’s fees.',
]
ADDRESS = '110 Mountain Lion Rd, Harker Heights, TX 76548'
BBOX = '30.98,-97.98,31.22,-97.52'


def part_a():
    print('=' * 100)
    print('PART A: offer page and locations page')
    text = recheck.page_text(MEMBERSHIP)
    print(MEMBERSHIP, '|', 'UNREADABLE' if text is None else f'readable, {len(text)} characters')
    if text is not None:
        for c in CANDIDATES:
            print('   ', 'FOUND    ' if recheck.norm(c) in text else 'NOT FOUND', '|', c)
    for u in (MEMBERSHIP, LOCATIONS):
        try:
            p = page(u)
        except Exception as e:
            print(u, 'context unreadable:', e)
            continue
        print('-' * 100)
        print(u, '|', p['title'])
        for w in windows(p['full'], r'militar|active duty|E6|E-6', 250, 300, 4):
            print('    ...', w)
        for w in windows(p['full'], r'Mountain Lion|Harker Heights|Wellness Center|Hours|coming soon|closed', 200, 250, 6):
            print('    ...', w)


def part_b():
    print('=' * 100)
    print('PART B: OpenStreetMap')
    q = (f'[out:json][timeout:120];\n(\n'
         f'  nwr["name"~"YMCA|Armed Services|ASYMCA",i]({BBOX});\n'
         f'  nwr["addr:street"~"Mountain Lion",i]({BBOX});\n'
         f'  nwr["name"~"Mountain Lion",i]({BBOX});\n'
         f');\nout center tags;')
    try:
        data = overpass(q)
    except Exception as e:
        print('Overpass failed:', e)
        return
    print('OSM data as of', data.get('osm3s', {}).get('timestamp_osm_base'))
    for el in sorted(data.get('elements', []), key=lambda e: (e.get('tags', {}).get('name', '~'), e['type'], e['id'])):
        t = el.get('tags', {})
        lat = el.get('lat', el.get('center', {}).get('lat'))
        lon = el.get('lon', el.get('center', {}).get('lon'))
        kind = ','.join(f'{k}={t[k]}' for k in ('leisure', 'amenity', 'sport', 'shop', 'club', 'building', 'office', 'highway', 'landuse') if k in t)
        addr = ' '.join(t.get(k, '') for k in ('addr:housenumber', 'addr:street', 'addr:city', 'addr:postcode')).strip()
        web = t.get('website') or t.get('contact:website') or ''
        print(f"   {el['type'][0]}{el['id']} | {lat} {lon} | {t.get('name')} | {kind} | {addr} | {web}")


def part_c():
    print('=' * 100)
    print('PART C: Census position')
    url = 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?' + urllib.parse.urlencode(
        {'address': ADDRESS, 'benchmark': 'Public_AR_Current', 'format': 'json'})
    try:
        req = urllib.request.Request(url, headers={'User-Agent': UA})
        with urllib.request.urlopen(req, timeout=40) as r:
            d = json.load(r)
        ms = d['result']['addressMatches']
        print('  ', ADDRESS, '|', [(m['matchedAddress'], round(m['coordinates']['y'], 6), round(m['coordinates']['x'], 6)) for m in ms[:3]] or 'NO MATCH')
        for m in ms[:1]:
            lat, lon = m['coordinates']['y'], m['coordinates']['x']
            q = (f'[out:json][timeout:60];\n(\n  nwr(around:250,{lat},{lon})["leisure"];\n  nwr(around:250,{lat},{lon})["amenity"];\n'
                 f'  nwr(around:250,{lat},{lon})["building"]["name"];\n  nwr(around:120,{lat},{lon})["building"];\n);\nout center tags;')
            data = overpass(q)
            print('   OSM within 250 m of the Census point:')
            for el in data.get('elements', []):
                t = el.get('tags', {})
                kind = ','.join(f'{k}={t[k]}' for k in ('leisure', 'amenity', 'sport', 'building') if k in t)
                print(f"     {el['type'][0]}{el['id']} | {t.get('name')} | {kind} | {t.get('addr:housenumber', '')} {t.get('addr:street', '')}")
    except Exception as e:
        print('  ', ADDRESS, '| failed:', e)


if __name__ == '__main__':
    for step in (part_a, part_b, part_c):
        try:
            step()
        except Exception as e:
            print('STEP FAILED:', e)
