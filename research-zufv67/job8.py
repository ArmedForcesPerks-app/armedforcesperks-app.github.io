#!/usr/bin/env python3
"""
TEMPORARY research job, part 8 (Norfolk and Fayetteville gym pins). Prints to the job log only.
A. Fit4Life Mayfaire and Murraysville: what their pages say (open?).
B. Map positions embedded in the gyms' own pages (Google map embeds, map blocks), to place Fit4Life Gillis Hill.
C. Every gym checked on 2026-12-01 (San Diego, Norfolk, Fayetteville): its quote, read the way the monthly check reads it.
"""
import html as H, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import job5  # noqa: E402
from job5 import page, recheck  # noqa: E402

F4L = 'https://fit4lifehealthclubs.com/'


def part_a():
    print('=' * 100)
    print('PART A: Fit4Life Mayfaire and Murraysville')
    for c in ('fit4life-mayfaire', 'fit4life-murraysville', 'fit4life-gillis-hill'):
        try:
            q = page(F4L + c + '/')
        except Exception as e:
            print(c, 'unreadable:', e)
            continue
        t = q['full']
        i = t.find('LOCATION OVERVIEW')
        j = t.find('CONTACT DETAILS')
        print('-' * 100)
        print(F4L + c + '/', '|', q['title'])
        print('   OVERVIEW:', t[max(0, i - 600): i + 900] if i >= 0 else '(none)')
        print('   CONTACT:', t[j: j + 900] if j >= 0 else '(none)')
        for m in re.finditer(r'coming soon|opening|presale|pre-sale|now open|closed|hours', t, re.I):
            print('   ...', t[max(0, m.start() - 150): m.end() + 150])


COORD = [
    (r'!3d(-?\d{1,3}\.\d+)!(?:2d|4d)(-?\d{1,3}\.\d+)', 'lat_lon'),
    (r'!2d(-?\d{1,3}\.\d+)!3d(-?\d{1,3}\.\d+)', 'lon_lat'),
    (r'[?&](?:ll|q|center|daddr|destination)=(-?\d{1,3}\.\d{3,}),\s*(-?\d{1,3}\.\d{3,})', 'lat_lon'),
    (r'@(-?\d{1,3}\.\d{3,}),(-?\d{1,3}\.\d{3,})', 'lat_lon'),
    (r'"(?:markerLat|mapLat|lat|latitude)"\s*:\s*"?(-?\d{1,3}\.\d+)"?\s*,\s*"(?:markerLng|mapLng|lng|lon|longitude)"\s*:\s*"?(-?\d{1,3}\.\d+)', 'lat_lon'),
    (r'data-lat(?:itude)?="(-?\d{1,3}\.\d+)"[^>]*data-(?:lng|lon|longitude)="(-?\d{1,3}\.\d+)"', 'lat_lon'),
]


def part_b():
    print('=' * 100)
    print('PART B: map positions embedded in the pages')
    pages = [F4L + c + '/' for c in ('fit4life-gillis-hill', 'fit4life-fayetteville-all-american', 'fit4life-hope-mills', 'fit4life-spring-lake',
                                     'fit4life-jacksonville', 'fit4life-mt-olive', 'fit4life-mayfaire', 'fit4life-murraysville')]
    pages += ['https://www.crossfitraeford.com/contact']
    for u in pages:
        try:
            q = page(u)
        except Exception as e:
            print(u, 'unreadable:', e)
            continue
        raw = H.unescape(q['html'])
        found = []
        for pat, order in COORD:
            for m in re.finditer(pat, raw):
                a, b = float(m.group(1)), float(m.group(2))
                lat, lon = (a, b) if order == 'lat_lon' else (b, a)
                if 24 < lat < 50 and -125 < lon < -66:
                    found.append((round(lat, 6), round(lon, 6)))
        links = sorted({l for l in q['links'] if re.search(r'google\.[a-z.]+/maps|goo\.gl/maps|maps\.app\.goo\.gl|maps\.apple|bing\.com/maps', l)})
        iframes = sorted(set(re.findall(r'<iframe[^>]+src="([^"]+)"', raw)))
        print('-' * 100)
        print(u)
        print('   positions:', sorted(set(found))[:10])
        print('   map links:', links[:6])
        print('   iframes:', [x[:300] for x in iframes if 'map' in x.lower()][:4])


def part_c():
    print('=' * 100)
    print('PART C: quotes of every gym checked on 2026-12-01, read the way the monthly check reads them')
    shops = [s for s in json.load(open(recheck.SHOPS, encoding='utf-8'))['shops'] if s['checked'] == '2026-12-01']
    urls = sorted({s['source'] for s in shops})
    texts = {u: recheck.page_text(u) for u in urls}
    bad = 0
    for s in shops:
        t = texts[s['source']]
        ok = t is not None and recheck.norm(s['quote']) in t
        bad += not ok
        print(f"{'FOUND    ' if ok else ('UNREADABLE' if t is None else 'NOT FOUND')} | {recheck.shop_key(s)} | {s['name']} | {s['source']}")
    print(f'{len(shops) - bad} of {len(shops)} gyms: quote found on their page ({len(urls)} pages read)')


if __name__ == '__main__':
    for step in (part_a, part_b, part_c):
        try:
            step()
        except Exception as e:
            print('STEP FAILED:', e)
