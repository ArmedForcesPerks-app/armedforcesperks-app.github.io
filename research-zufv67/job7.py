#!/usr/bin/env python3
"""
TEMPORARY research job, part 7: loose ends for the Norfolk and Fayetteville gym pins. Prints to the job log only.
A. Context on pages: Fit4Life clubs ("coming soon"?), YMCA of the Virginia Peninsulas branches ("closed for"?),
   what the YMCA Health and Wellness Center is, and the street addresses on CrossFit Raeford, HealthPlex,
   CrossFit Krypton and Simon Family JCC pages.
B. Census positions for clean street addresses.
C. OpenStreetMap address points and named places near the ones Census can't place.
"""
import json, os, re, sys, time, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import job5  # noqa: E402
from job5 import page, overpass  # noqa: E402

UA = job5.UA
F4L = 'https://fit4lifehealthclubs.com/'
CLUBS = ['fit4life-mcgees-crossroads', 'fit4life-cameron', 'fit4life-clayton-us-70', 'fit4life-clayton-cleveland-rd', 'durham',
         'fit4life-fayetteville-all-american', 'fit4life-gillis-hill', 'fit4life-garner', 'fit4life-hope-mills',
         'fit4life-jacksonville', 'fit4life-mt-olive', 'fit4life-raeford', 'fit4life-raleigh', 'fit4life-richlands',
         'fit4life-spring-lake', 'fit4life-mayfaire', 'fit4life-murraysville', 'fit4life-wilmington-shipyard']
VP = 'https://www.ymcavp.org/locations/'
VP_PAGES = ['fort-monroe-ymca', 'greater-west-point-family-ymca', 'hampton-family-ymca', 'luter-family-ymca', 'mathews-family-ymca',
            'middlesex-family-ymca', 'northumberland-family-ymca', 'rf-wilkinson-family-ymca', 'surry-county-family-ymca',
            'tom-ann-hunnicutt-family-ymca', 'victory-family-ymca', 'ymca-health-wellness-center']
PAT = r'coming soon|opening soon|grand opening|pre-?sale|now open|temporar|closed for|closure|renovat|relocat|moved to|permanently'


def ctx(text, pat, before=220, after=260, limit=6):
    seen, out = set(), []
    for m in re.finditer(pat, text, re.I):
        w = text[max(0, m.start() - before): m.end() + after]
        k = w[:80]
        if k in seen:
            continue
        seen.add(k)
        out.append(w)
        if len(out) >= limit:
            break
    return out


def show(u, pat, limit=6, before=220, after=260, head=0):
    print('-' * 100)
    try:
        q = page(u)
    except Exception as e:
        print(u, 'unreadable:', e)
        return None
    print(u, '|', q['title'][:120])
    if head:
        i = q['full'].find(q['title'].split('|')[0].strip()[:30], 2000)
        print('   FULL TEXT (from the second mention of the title):', q['full'][max(0, i):max(0, i) + head])
    for w in ctx(q['full'], pat, before, after, limit):
        print('   ...', w)
    return q


def part_a():
    print('=' * 100)
    print('PART A: page context')
    for c in CLUBS:
        show(F4L + c + '/', PAT + r'|hours|open 24', limit=5)
    for c in VP_PAGES:
        show(VP + c, PAT + r'|Enos Farm|Coliseum', limit=6, head=2500 if c in ('ymca-health-wellness-center', 'surry-county-family-ymca') else 0)
    show('https://www.crossfitraeford.com/contact', r'Lindsay|CrossFit Lane|Fayetteville Rd|Midway|behind', limit=8)
    show('https://www.capefearvalley.com/healthplex-cape-fear-valley-health', r'Skibo|Fayetteville, N|address|located', limit=6)
    show('https://www.crossfitkrypton.com/memberships', r'Bruton|Chesapeake', limit=4)
    show('https://www.crossfitkrypton.com/', r'Bruton|Chesapeake|location', limit=4)
    show('https://jcc.jewishva.org/military-membership', r'Corporate Woods|Sandler', limit=4)


ADDRESSES = [
    '2820 Hope Mills Road, Fayetteville, NC 28306', '980 Town Center Drive, Wilmington, NC 28405',
    '7835 Good Middling Drive, Fayetteville, NC 28304', '11694 Clayton Blvd, Clayton, NC 27520',
    '11694 US Highway 70 Business West, Clayton, NC 27520', '242 CrossFit Lane, Raeford, NC 28376',
    '8100 Fayetteville Road, Raeford, NC 28376', '230 Lindsay Road, Raeford, NC 28376', '1930 Skibo Road, Fayetteville, NC 28314',
    '105 Bruton Court, Chesapeake, VA 23322', '5000 Corporate Woods Drive, Virginia Beach, VA 23462',
    '5000 Corporate Woods Dr, Virginia Beach, VA', '5 Enos Farm Drive, Surry, VA 23883', '1536 Laskin Road, Virginia Beach, VA 23451',
    '4626 Taylor Road, Chesapeake, VA 23321', '1 YMCA Way, Hampton, VA 23669', '3135 King William Avenue, West Point, VA 23181',
    '1250 Western Boulevard, Jacksonville, NC 28546', '650 Shell Drive, Spring Lake, NC 28390',
]


def part_b():
    print('=' * 100)
    print('PART B: Census positions')
    for a in ADDRESSES:
        url = 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?' + urllib.parse.urlencode(
            {'address': a, 'benchmark': 'Public_AR_Current', 'format': 'json'})
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=40) as r:
                ms = json.load(r)['result']['addressMatches']
            print('  ', a, '|', [(m['matchedAddress'], round(m['coordinates']['y'], 6), round(m['coordinates']['x'], 6)) for m in ms[:2]] or 'NO MATCH')
        except Exception as e:
            print('  ', a, '| failed:', e)
        time.sleep(1)


def part_c():
    print('=' * 100)
    print('PART C: OpenStreetMap address points and places')
    q = """[out:json][timeout:180];
(
  nwr["addr:street"~"Corporate Woods",i](36.80,-76.25,36.90,-76.10);
  nwr["name"~"Simon|JCC|Jewish|Sandler",i](36.80,-76.25,36.90,-76.10);
  nwr["addr:street"~"Bruton",i](36.60,-76.35,36.80,-76.15);
  nwr["name"~"Krypton|CrossFit",i](36.60,-76.35,36.80,-76.15);
  nwr["name"~"CrossFit|Crossfit"](34.95,-79.30,35.10,-79.00);
  nwr["addr:street"~"CrossFit|Crossfit|Lindsay"](34.95,-79.30,35.10,-79.00);
  way["highway"]["name"~"CrossFit|Crossfit"](34.95,-79.30,35.10,-79.00);
  nwr["addr:street"~"Good Middling",i](34.95,-79.15,35.10,-78.95);
  nwr["name"~"Fit ?4 ?Life",i](34.0,-79.4,36.1,-77.3);
  nwr["addr:street"~"Enos Farm",i](37.05,-76.95,37.20,-76.75);
  nwr["name"~"YMCA",i](37.05,-76.95,37.20,-76.75);
  nwr["name"~"YMCA|Wellness",i](37.04,-76.42,37.08,-76.37);
  nwr["addr:housenumber"="980"]["addr:street"~"Town Center",i](34.20,-77.90,34.30,-77.80);
  nwr["addr:housenumber"="2820"]["addr:street"~"Hope Mills",i](34.95,-79.00,35.10,-78.85);
  nwr["addr:housenumber"="1930"]["addr:street"~"Skibo",i](35.00,-79.05,35.12,-78.90);
);
out center tags;"""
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
        kind = ','.join(f'{k}={t[k]}' for k in ('leisure', 'amenity', 'sport', 'shop', 'club', 'building', 'office', 'healthcare', 'highway') if k in t)
        addr = ' '.join(t.get(k, '') for k in ('addr:housenumber', 'addr:street', 'addr:unit', 'addr:city', 'addr:postcode')).strip()
        web = t.get('website') or t.get('contact:website') or ''
        print(f"   {el['type'][0]}{el['id']} | {lat} {lon} | {t.get('name')} | {kind} | {addr} | {web}")


if __name__ == '__main__':
    for step in (part_a, part_b, part_c):
        try:
            step()
        except Exception as e:
            print('STEP FAILED:', e)
