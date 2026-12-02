#!/usr/bin/env python3
"""
TEMPORARY research job, part 2 (San Diego gyms for the Near me map). Prints to the job log only.

1. YMCA of San Diego County: the branch pages listed in its sitemap, with each branch's address.
2. Yoga Box: its San Diego County studio pages (from the home page's links), with each address and
   whether the page says "coming soon".
3. Street addresses of gyms that aren't on OpenStreetMap, placed with the U.S. Census Bureau's free
   geocoder (public domain), for their map pins.
Pages are read politely through tools/local-shops/recheck.py's own reader (robots.txt, pauses).
"""
import json, os, re, sys, time, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'tools', 'local-shops'))
import recheck  # noqa: E402


def raw(url):
    if not recheck.allowed(url):
        raise RuntimeError('blocked by robots.txt')
    return recheck.get(url)


def visible(html_text):
    p = recheck.Text()
    p.feed(html_text)
    return re.sub(r'\s+', ' ', ' '.join(p.out)).strip()


ADDR = re.compile(r'\d{2,5} [A-Za-z0-9 .#,\'-]{3,60}?,? ?(?:Suite \w+,? )?[A-Za-z .]{3,30},? (?:CA|California),? ?9\d{4}')


def addresses(text):
    return sorted(set(m.group(0) for m in ADDR.finditer(text)))


def ymca():
    print('=' * 100)
    print('PART 1: YMCA of San Diego County branches')
    urls = set()
    todo = ['https://www.ymcasd.org/sitemap.xml', 'https://www.ymcasd.org/sitemap_index.xml']
    seen = set()
    while todo and len(seen) < 40:
        u = todo.pop(0)
        if u in seen:
            continue
        seen.add(u)
        try:
            x = raw(u)
        except Exception as e:
            print('  sitemap', u, 'unreadable:', e)
            continue
        for loc in re.findall(r'<loc>\s*([^<\s]+)\s*</loc>', x):
            if loc.endswith('.xml') and ('location' in loc or 'page' in loc or 'sitemap' in loc) and loc not in seen:
                todo.append(loc)
            elif '/locations/' in loc:
                urls.add(loc.rstrip('/'))
    print(len(urls), 'location pages in the sitemap')
    found = []
    for u in sorted(urls):
        try:
            t = visible(raw(u))
        except Exception as e:
            print('-', u, 'unreadable:', e)
            continue
        title = t[:90]
        print('-', u, '|', title)
        print('     addresses:', addresses(t)[:4])
        found += addresses(t)[:1]
        for m in list(re.finditer(r'militar|veteran', t, re.I))[:2]:
            print('     ...', t[max(0, m.start() - 150): m.end() + 150])
    return found


def yogabox():
    print('=' * 100)
    print('PART 2: Yoga Box studios')
    found = []
    try:
        home = raw('https://www.yogabox.com/')
    except Exception as e:
        print('home page unreadable:', e)
        return found
    links = sorted(set(re.findall(r'href="(https://(?:www\.)?yogabox\.com/[a-z0-9-]+/?)"', home)))
    print(len(links), 'links:', ' '.join(links))
    skip = ('faq', 'pricing', 'classes', 'career', 'teacher', 'privacy', 'terms', 'accessibility', 'merch', 'gift', 'my-account',
            'what-is', 'studio-near-me', 'shop', 'blog', 'contact', 'about', 'cart', 'checkout', 'sign', 'book', 'schedule')
    for u in links:
        slug = u.rstrip('/').rsplit('/', 1)[-1]
        if any(s in slug for s in skip):
            continue
        try:
            t = visible(raw(u))
        except Exception as e:
            print('-', u, 'unreadable:', e)
            continue
        addr = addresses(t)
        soon = 'coming soon' in t.lower()
        ca = [a for a in addr if re.search(r'\bCA\b|California', a)]
        if not ca and not re.search(r'San Diego|Chula Vista|Encinitas|Oceanside|La Mesa|La Jolla|Escondido', t):
            print('-', u, '| not California')
            continue
        print('-', u, '| addresses:', addr[:3], '| says coming soon:', soon)
        found += ca[:1]
        m = re.search(r'coming soon', t, re.I)
        if m:
            print('     ...', t[max(0, m.start() - 200): m.end() + 100])
    return found


GEOCODE = [
    '6845 University Ave, San Diego, CA 92115',
    '4810 Mercury St, San Diego, CA 92111',
    '3167 Commercial St, San Diego, CA 92113',
    '1685 Metro Ave, Chula Vista, CA 91915',
    '8239 La Mesa Blvd, La Mesa, CA 91942',
    '7550 Miramar Rd, San Diego, CA 92126',
    '505 Mission Ave, Oceanside, CA 92054',
    '1602 Precision Park Ln, San Diego, CA 92173',
    '3760 Riley St, San Diego, CA 92110',
    '2832 State St, Carlsbad, CA 92008',
    '1300 Orange Ave, Coronado, CA 92118',
    '701 S Escondido Blvd, Escondido, CA 92025',
    '2334 Proctor Valley Rd, Chula Vista, CA 91914',
    '2015 Birch Rd, Chula Vista, CA 91915',
    '4701 Mesa Dr, Oceanside, CA 92056',
    '1201 Paseo Magda, Chula Vista, CA 91910',
]


def census(extra):
    print('=' * 100)
    print('PART 3: Census geocoder')
    for a in GEOCODE + extra:
        url = 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?' + urllib.parse.urlencode(
            {'address': a, 'benchmark': 'Public_AR_Current', 'format': 'json'})
        try:
            req = urllib.request.Request(url, headers={'User-Agent': recheck.UA})
            with urllib.request.urlopen(req, timeout=40) as r:
                d = json.load(r)
            ms = d['result']['addressMatches']
            print('-', a, '|', [(m['matchedAddress'], round(m['coordinates']['y'], 6), round(m['coordinates']['x'], 6)) for m in ms[:2]] or 'NO MATCH')
        except Exception as e:
            print('-', a, '| failed:', e)
        time.sleep(1)


if __name__ == '__main__':
    extra = ymca()
    extra += yogabox()
    census(extra)
