#!/usr/bin/env python3
"""
TEMPORARY research job, part 5: the Hampton Roads (Norfolk) gyms, AFP-1207 to AFP-1213, for the
Near me map. Prints to the job log only.

A. YMCA of South Hampton Roads and YMCA of the Virginia Peninsulas: every location, with its address
   and what the page says it is.
B. Each offer page read the way tools/local-shops/recheck.py reads it, with candidate quotes.
C. FIT4MOM Southwest Chesapeake: where its classes meet.
D. OpenStreetMap entries by name, and Census positions for every address found.
Pages are read politely through recheck.py's own reader (robots.txt, pauses).
"""
import json, os, re, sys, time, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'tools', 'local-shops'))
sys.path.insert(0, HERE)
import recheck  # noqa: E402
from job3 import Main, overpass  # noqa: E402

UA = 'ArmedForcesPerks-research/1.0 (+https://armedforcesperks.com/contact.html)'
ADDR = re.compile(r'\b\d{1,6}\s+[A-Za-z0-9 .#,\'-]{3,60}?,?\s?(?:(?:Suite|Ste\.?|Unit|#)\s*\w+,?\s)?[A-Za-z .]{3,30},?\s(?:VA|Virginia|NC|North Carolina)\.?,?\s?2\d{4}')
FOUND_ADDRESSES = {}


def page(url):
    if not recheck.allowed(url):
        raise RuntimeError('blocked by robots.txt')
    html = recheck.get(url)
    p = Main()
    p.feed(html)
    full = recheck.Text()
    full.feed(html)
    return {'html': html, 'text': re.sub(r'\s+', ' ', ' '.join(p.out)).strip(),
            'full': re.sub(r'\s+', ' ', ' '.join(full.out)).strip(), 'heads': p.heads,
            'title': re.sub(r'\s+', ' ', p.title).strip(), 'links': p.links}


def addrs(text):
    return sorted(set(re.sub(r'\s+', ' ', m.group(0)).strip() for m in ADDR.finditer(text)))


def windows(text, pat, before=200, after=200, limit=3):
    return [text[max(0, m.start() - before): m.end() + after] for m in list(re.finditer(pat, text, re.I))[:limit]]


# ---------------------------------------------------------------------------
def association(name, hub, pattern, fallback=r'ymca|branch|location|center|centre|family|club', limit=60):
    print('=' * 100)
    print(f'PART A: {name} locations ({hub})')
    try:
        p = page(hub)
    except Exception as e:
        print('hub unreadable:', e)
        return
    print('   hub addresses:', addrs(p['full']))
    print('   hub headings:', ' | '.join(p['heads'][:60])[:3000])
    links = []
    for l in p['links']:
        u = urllib.parse.urljoin(hub, l).split('#')[0].split('?')[0]
        if re.search(pattern, u) and u.rstrip('/') != hub.rstrip('/') and u not in links:
            links.append(u)
    print('   location links:', len(links))
    if len(links) < 5:  # the site may use another address pattern: show what the hub links to, and read likely ones
        seen = []
        for l in p['links']:
            u = urllib.parse.urljoin(hub, l).split('#')[0]
            if u not in seen:
                seen.append(u)
        print('   all hub links:', seen[:150])
        host = urllib.parse.urlsplit(hub).hostname
        for u in seen:
            u2 = u.split('?')[0]
            if (urllib.parse.urlsplit(u2).hostname == host and u2 not in links and u2.rstrip('/') != hub.rstrip('/')
                    and re.search(fallback, urllib.parse.urlsplit(u2).path, re.I)
                    and not re.search(r'donat|career|job|privacy|news|blog|event|contact|login|account|policy|terms', u2, re.I)):
                links.append(u2)
        links = links[:limit]
        print('   fallback links:', len(links))
    for u in links:
        print('-' * 100)
        try:
            q = page(u)
        except Exception as e:
            print(u, 'unreadable:', e)
            continue
        a = addrs(q['full'])
        print(u)
        print('   title:', q['title'][:140])
        print('   headings:', ' | '.join(q['heads'][:12])[:600])
        print('   addresses:', a[:4])
        for x in a[:2]:
            FOUND_ADDRESSES[x] = u
        words = sorted({m.group(0).lower() for m in re.finditer(
            r'fitness cent(?:er|re)|wellness cent(?:er|re)|group (?:fitness|exercise)|weight room|cardio|pool|gymnasium|child watch|'
            r'locker|coming soon|now open|temporarily closed|permanently closed|closed for|camp|child care|childcare|preschool|'
            r'early learning|before and after school|teen center|pre-?sale|grand opening|opening soon|relocat|moved to', q['full'], re.I)})
        print('   words:', words)
        print('   main text start:', q['text'][:500])


# ---------------------------------------------------------------------------
QUOTES = {
    'https://www.ymcashr.org/page/military-membership': [
        'NEVER PAY A JOINING FEE A savings of up to $100 (to have this waived, please stop by the Welcome Desk at any facility with your military ID)',
        'A savings of up to $100 (to have this waived, please stop by the Welcome Desk at any facility with your military ID)',
        'As an active duty service member, we would like you to enjoy these exclusive membership benefits',
        'COMPLIMENTARY $40 VOUCHER To be used for any program of your choice',
    ],
    'https://www.ymcavp.org/military-membership': [
        'military personnel (active duty E1-E5) are eligible for a special discounted membership rate. The join fees will also be waived, saving you up to $100. Additonally, all active duty members and veterans will receive a waived join fee on all membership types.',
        'all active duty members and veterans will receive a waived join fee on all membership types.',
        'Adult (E1-E5) Monthly Dues: $48',
    ],
    'https://jcc.jewishva.org/military-membership': [
        'Eligible military households save 25% on month-to-month memberships.',
        'Military discounts start at 25% off the pricing above.',
    ],
    'https://f45training.com/studio/kingsgrant/': ['Ask about our military and first responder discounts'],
    'https://www.crossfitkrypton.com/memberships': [
        '*10% off Individual Unlimited memberships for Military, First Responders,Teachers, and Students.',
        '10% off Individual Unlimited memberships for Military',
    ],
    'https://southernusa.salvationarmy.org/KrocHamptonRoads/membership': [
        'Military and First Responder Discounts Discounts may be available to eligible military members and first responders.',
        'Discounts may be available to eligible military members and first responders.',
    ],
    'https://southwestchesapeake.fit4mom.com/pricing': ['INQUIRE ABOUT MILITARY DISCOUNTS AND MONTHLY ENROLLMENT SPECIALS'],
}


def quotes():
    print('=' * 100)
    print('PART B: offer pages, read the way recheck.py reads them')
    for url, cands in QUOTES.items():
        print('-' * 100)
        text = recheck.page_text(url)
        print(url, '|', 'UNREADABLE' if text is None else f'readable, {len(text)} characters')
        if text is None:
            continue
        for c in cands:
            print('   ', 'FOUND    ' if recheck.norm(c) in text else 'NOT FOUND', '|', c)
        try:
            p = page(url)
            for w in windows(p['full'], r'militar', 250, 250, 3):
                print('    ...', w)
            print('    addresses:', addrs(p['full'])[:3])
            for x in addrs(p['full'])[:1]:
                FOUND_ADDRESSES[x] = url
        except Exception as e:
            print('    context unreadable:', e)


# ---------------------------------------------------------------------------
def fit4mom():
    print('=' * 100)
    print('PART C: FIT4MOM Southwest Chesapeake class locations')
    for u in ('https://southwestchesapeake.fit4mom.com/locations', 'https://southwestchesapeake.fit4mom.com/schedule'):
        try:
            p = page(u)
        except Exception as e:
            print(u, 'unreadable:', e)
            continue
        print(u)
        print('   headings:', ' | '.join(p['heads'][:40])[:1500])
        print('   addresses:', addrs(p['full'])[:12])
        print('   main text:', p['text'][:3000])


# ---------------------------------------------------------------------------
BBOX = '35.8,-79.3,38.3,-75.2'  # Hampton Roads, the Eastern Shore, Southside Virginia and northeastern North Carolina


def osm():
    print('=' * 100)
    print('PART D1: OpenStreetMap by name')
    q = (f'[out:json][timeout:120];\n(\n'
         f'  nwr["name"~"YMCA|Simon Family|Sandler|JCC|Jewish Community|F45|Krypton|Kroc|FIT4MOM",i]({BBOX});\n'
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
        kind = ','.join(f'{k}={t[k]}' for k in ('leisure', 'amenity', 'sport', 'shop', 'club', 'building', 'office', 'healthcare') if k in t)
        addr = ' '.join(t.get(k, '') for k in ('addr:housenumber', 'addr:street', 'addr:unit', 'addr:city', 'addr:postcode')).strip()
        life = ','.join(f'{k}={t[k]}' for k in t if re.match(r'^(disused|was|abandoned|demolished|razed|removed|closed)(:|$)', k) or k in ('end_date', 'opening_hours'))
        web = t.get('website') or t.get('contact:website') or ''
        print(f"   {el['type'][0]}{el['id']} | {lat} {lon} | {t.get('name')} | {kind} | {addr} | {web} | {life}")


def census():
    print('=' * 100)
    print('PART D2: Census positions for the addresses found')
    for a, src in sorted(FOUND_ADDRESSES.items()):
        clean = re.sub(r'^\D*(?=\d)', '', a)
        url = 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?' + urllib.parse.urlencode(
            {'address': clean, 'benchmark': 'Public_AR_Current', 'format': 'json'})
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA})
            with urllib.request.urlopen(req, timeout=40) as r:
                d = json.load(r)
            ms = d['result']['addressMatches']
            print('  ', clean, '|', src, '|', [(m['matchedAddress'], round(m['coordinates']['y'], 6), round(m['coordinates']['x'], 6)) for m in ms[:2]] or 'NO MATCH')
        except Exception as e:
            print('  ', clean, '| failed:', e)
        time.sleep(1)


if __name__ == '__main__':
    steps = [
        lambda: association('YMCA of South Hampton Roads', 'https://www.ymcashr.org/locations', r'ymcashr\.org/locations?/[a-z0-9-]+'),
        lambda: association('YMCA of the Virginia Peninsulas', 'https://www.ymcavp.org/locations', r'ymcavp\.org/locations?/[a-z0-9-]+'),
        quotes, fit4mom, osm, census,
    ]
    for step in steps:
        try:
            step()
        except Exception as e:
            print('STEP FAILED:', e)
