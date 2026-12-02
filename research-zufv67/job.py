#!/usr/bin/env python3
"""
TEMPORARY research job (San Diego gyms for the Near me map). Prints to the job log only.

1. OpenStreetMap (Overpass): named gyms and studios in San Diego County, plus anything at each
   gym's street address, so each shop in tools/local-shops/shops.json gets a real OSM ID.
2. Offer pages: reads each gym's page exactly the way tools/local-shops/recheck.py does (same
   user agent, robots.txt, text extraction and normalizing) and says whether the offer sentence
   is found, so the monthly recheck won't drop a shop just because its page can't be read.
3. Location pages: prints their visible text (addresses of each branch or studio).
"""
import json, os, re, sys, time, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'tools', 'local-shops'))
import recheck  # noqa: E402

UA = 'ArmedForcesPerks-research/1.0 (+https://armedforcesperks.com/contact.html)'
ENDPOINTS = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
]
BBOX = '32.53,-117.65,33.51,-116.08'  # San Diego County


def overpass(query):
    errors = []
    for attempt in range(3):
        for url in ENDPOINTS:
            try:
                req = urllib.request.Request(url, data=urllib.parse.urlencode({'data': query}).encode(),
                                             headers={'User-Agent': UA})
                with urllib.request.urlopen(req, timeout=200) as r:
                    return json.load(r)
            except Exception as e:  # busy server: try the next one
                errors.append(f'{url}: {e}')
                time.sleep(10)
        time.sleep(60)
    raise RuntimeError('; '.join(errors))


def show(el):
    t = el.get('tags', {})
    lat = el.get('lat', el.get('center', {}).get('lat'))
    lon = el.get('lon', el.get('center', {}).get('lon'))
    kind = ','.join(f'{k}={t[k]}' for k in ('leisure', 'amenity', 'sport', 'shop', 'club', 'building', 'office', 'healthcare') if k in t)
    addr = ' '.join(t.get(k, '') for k in ('addr:housenumber', 'addr:street', 'addr:unit', 'addr:city', 'addr:postcode')).strip()
    closed = ','.join(f'{k}={t[k]}' for k in t if re.match(r'^(disused|was|abandoned|demolished|razed|removed|closed)(:|$)', k) or k in ('opening_hours:covid19', 'end_date'))
    web = t.get('website') or t.get('contact:website') or t.get('url') or ''
    return f"{el['type'][0]}{el['id']} | {lat} {lon} | {t.get('name', '(no name)')} | {kind} | {addr} | {web} | {closed}"


# ---------------------------------------------------------------------------
# 1. OpenStreetMap
# ---------------------------------------------------------------------------
NAMES = ('YMCA|Kroc|Oceanside Gym|Legacy Gymnastics|LGA|Yoga ?Box|Atos|South Park Fitness|Odyssey|Fortius|'
         'Stay Classy|Pilates|Namaste|Yoga ?Lab|Legion|Escondido Combat|Victory|F45|CrossFit|Jiu|Salvation Army')
# (house number, street word) at each gym's own street address
ADDRESSES = [
    ('6845', 'University'), ('505', 'Mission'), ('1602', 'Precision Park'), ('4810', 'Mercury'),
    ('2211', '30th'), ('9240', 'Clair'), ('3760', 'Riley'), ('3167', 'Commercial'), ('1300', 'Orange'),
    ('2832', 'State'), ('2015', 'Birch'), ('2334', 'Proctor Valley'), ('1685', 'Metro'), ('8239', 'La Mesa'),
    ('7550', 'Miramar'), ('701', 'Escondido'), ('10625', 'Scripps Poway'),
]


def osm_part():
    print('=' * 100)
    print('PART 1: OpenStreetMap')
    q = f'[out:json][timeout:180];\n(\n  nwr["name"~"{NAMES}",i]({BBOX});\n'
    for num, street in ADDRESSES:
        q += f'  nwr["addr:housenumber"~"^{num}"]["addr:street"~"{street}",i]({BBOX});\n'
    q += ');\nout center tags;'
    try:
        data = overpass(q)
    except Exception as e:
        print('Overpass failed:', e)
        return
    print('OSM data as of', data.get('osm3s', {}).get('timestamp_osm_base'))
    els = data.get('elements', [])
    print(len(els), 'elements (name search + addresses)')
    for el in sorted(els, key=lambda e: (e.get('tags', {}).get('name', '~'), e['type'], e['id'])):
        print('  ', show(el))
    time.sleep(5)
    # Every named gym, studio, dojo and sports centre in the county (to catch other spellings).
    q2 = (f'[out:json][timeout:180];\n(\n'
          f'  nwr["leisure"~"^(fitness_centre|sports_centre|sports_hall|dance)$"]["name"]({BBOX});\n'
          f'  nwr["amenity"~"^(dojo|gym|community_centre)$"]["name"]({BBOX});\n'
          f'  nwr["sport"~"yoga|pilates|crossfit|martial|gymnastics|fitness|boxing|jiu|judo|karate|mma|muay|kickboxing|taekwondo|bjj",i]["name"]({BBOX});\n'
          f');\nout center tags;')
    try:
        data = overpass(q2)
    except Exception as e:
        print('Overpass (all gyms) failed:', e)
        return
    els = data.get('elements', [])
    print()
    print(len(els), 'named gyms, studios, dojos and sports centres in San Diego County')
    for el in sorted(els, key=lambda e: (e.get('tags', {}).get('name', '~').lower(), e['type'], e['id'])):
        print('  ', show(el))


# ---------------------------------------------------------------------------
# 2. Offer pages, read like recheck.py
# ---------------------------------------------------------------------------
CHECKS = [
    ('YMCA of San Diego County', 'https://www.ymcasd.org/membership',
     ['In appreciation for those who serve our country, we will waive the join fee and provide 10% off monthly membership dues to active, veteran and retired military who join the YMCA.']),
    ('Kroc Center San Diego', 'https://sd.kroccenter.org/kroc-san-diego/membership',
     ['Please enjoy a waived joiners fee plus 10% off selected membership package.', 'Must present valid military ID.', 'Discount not eligible for online sales.']),
    ('The Oceanside Gym', 'https://theoceansidegym.com/memberships',
     ['Valid military / first-responder ID required', 'Military / First Responder', 'Service discount.']),
    ('Legacy Gymnastics Academy', 'https://lgagymnastics.com/military-supporters/',
     ['Active Military Discount: 15% off monthly enrollments', 'Be prepared to show an active Military ID to receive a discount on future charges.']),
    ('Yoga Box', 'https://www.yogabox.com/faq/',
     ['We currently offer 20% off our unlimited membership for the all Active military, students, police and fire.']),
    ('Atos Jiu-Jitsu HQ', 'https://atosjiujitsuhq.com/faq/',
     ['offering membership discounts to military personnel and their immediate family members.']),
    ('South Park Fitness', 'https://southparkfitness.com/pricing/',
     ['We offer discounts for military and students.']),
    ('Odyssey Training Center', 'https://odysseytcsd.com/membership',
     ['Military Discount', 'Military Discount Contact Us For More Information']),
    ('CrossFit Fortius', 'https://www.crossfitfortius.com/',
     ['Military, first responders, teachers, nurses, students, and couples who join together pay $149 to $179.']),
    ('Stay Classy CrossFit', 'https://www.stayclassycrossfit.com/memberships',
     ['We proudly offer special pricing for military members and first responders.']),
    ('b.long Pilates Coronado', 'https://blongpilates.com/coronado',
     ['We proudly offer a 10% discount on membership for active duty, reserve, and veteran service members.']),
    ('b.long Pilates Carlsbad', 'https://blongpilates.com/carlsbad',
     ['We proudly offer a 10% military discount.']),
    ('Namaste Fitness', 'https://www.namastefitness.com/pricing',
     ['10% military personnel, students, health care providers, teachers, seniors (over 55), contact studio if you qualify under these categories.']),
    ('Yoga Lab San Diego', 'https://www.yogalabsd.com/pricing-full',
     ['Military, first responders, teacher, and senior (55+) 5% discount applies (must redeem in studio with ID)']),
    ('dr pilates (home)', 'https://drpilates.com/',
     ['we offer a 10% discount (in studio) to all active, reservist, veteran, and retired U.S. military personnel',
      'In appreciation of our service members, we offer a 10% discount (in studio) to all active, reservist, veteran, and retired U.S. military personnel, as well as all active First Responders and the spouses and dependents of both First Responders and active military personnel']),
    ('dr pilates (?loc=sd, on the map now)', 'https://drpilates.com/?loc=sd',
     ['In appreciation of our service members, we offer a 10% discount (in studio) to all active, reservist, veteran, and retired U.S. military personnel, as well as all active First Responders and the spouses and dependents of both First Responders and active military personnel']),
    ('Legion American Jiu-Jitsu', 'https://legionsandiego.com/legion-jiu-jitsu-membership-pricing/',
     ['A big discount for active duty military, veterans and first responders.']),
    ('Escondido Combat Academy', 'https://escondidocombatacademy.com/memberships',
     ['Military & Veterans', 'Membership Discounts Available']),
    ('MCCS F45 Miramar', 'https://miramar.usmc-mccs.org/recreation-fitness/fitness/f45-studio',
     ['Free for active duty']),
    ('Victory MMA (Needs review)', 'https://victorygyms.com/faq/are-there-military-or-law-enforcement-discounts/',
     ['bringing that down to $130.00 a month']),
    ('Trilogy Sanctuary (on the map now)', 'https://www.trilogysanctuary.com/pricing',
     ['Student/Military/Police & Fire/Senior (65+) in-person 20% off discount 10 Class Pass or Unlimited (auto-Pay)']),
]

DUMPS = [
    'https://www.ymcasd.org/locations',
    'https://www.yogabox.com/',
    'https://www.yogabox.com/locations/',
    'https://blongpilates.com/',
    'https://www.namastefitness.com/',
    'https://drpilates.com/',
    'https://theoceansidegym.com/',
    'https://lgagymnastics.com/',
    'https://atosjiujitsuhq.com/',
    'https://southparkfitness.com/',
    'https://www.crossfitfortius.com/',
    'https://www.stayclassycrossfit.com/',
    'https://www.yogalabsd.com/',
    'https://legionsandiego.com/',
    'https://escondidocombatacademy.com/',
    'https://sd.kroccenter.org/kroc-san-diego',
]


def visible(url):
    """Readable visible text (not normalized), or an error string."""
    try:
        if not recheck.allowed(url):
            return None, 'blocked by robots.txt'
        p = recheck.Text()
        p.feed(recheck.get(url))
        return re.sub(r'\s+', ' ', ' '.join(p.out)).strip(), ''
    except Exception as e:
        return None, f'{type(e).__name__}: {e}'


def pages_part():
    print('=' * 100)
    print('PART 2: offer pages, read the way recheck.py reads them')
    for name, url, quotes in CHECKS:
        print('-' * 100)
        print(name, '|', url)
        text, err = visible(url)
        if text is None:
            print('   UNREADABLE:', err)
            continue
        norm = recheck.norm(text)
        print(f'   readable, {len(norm)} characters')
        for q in quotes:
            print('   ', 'FOUND    ' if recheck.norm(q) in norm else 'NOT FOUND', '|', q)
        for m in list(re.finditer(r'militar|veteran|service member|active duty', text, re.I))[:12]:
            a, b = max(0, m.start() - 250), min(len(text), m.end() + 250)
            print('    ...', text[a:b].replace('\n', ' '), '...')
    print('=' * 100)
    print('PART 3: location pages (visible text)')
    for url in DUMPS:
        print('-' * 100)
        print(url)
        text, err = visible(url)
        if text is None:
            print('   UNREADABLE:', err)
            continue
        print('  ', text[:15000])


if __name__ == '__main__':
    osm_part()
    pages_part()
