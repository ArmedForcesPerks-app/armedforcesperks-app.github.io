#!/usr/bin/env python3
"""
TEMPORARY research job, part 6: the Fayetteville (Fort Bragg) gyms, AFP-1235 to AFP-1238, for the Near me
map. Prints to the job log only.

A. Fit4Life Health Clubs: every club, with its address and whether it is open.
B. FirstHealth Fitness: each center's page (address, open or not).
C. Each offer page read the way tools/local-shops/recheck.py reads it, with candidate quotes.
D. OpenStreetMap entries by name, and Census positions for every address found.
Pages are read politely through recheck.py's own reader (robots.txt, pauses).
"""
import os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import job5  # noqa: E402
from job5 import page, addrs, overpass  # noqa: E402

FH = 'https://www.firsthealth.org/wellness-fitness/firsthealth-fitness/'
QUOTES = {
    'https://fit4lifehealthclubs.com/memberships/': [
        'Yes. We proudly offer special discounted rates for military members, veterans, and first responders. Please mention your service when you sign up or contact us so we can apply the appropriate discount.',
        'We proudly offer special discounted rates for military members, veterans, and first responders.',
        'Do you offer military, first responder, or veteran discounts?',
    ],
    'https://www.capefearvalley.com/healthplex-cape-fear-valley-health': [
        'We also offer discounts for many local business employees, military members, Cumberland County teachers, and CFVH Cape Fear Valley Health employees.',
        'discounts for many local business employees, military members',
    ],
    'https://www.crossfitraeford.com/pricing-2': [
        'Unlimited military, LEO, EMS, Teacher, Student Discount* $150',
        '*Military must be active duty, national guard, reserves or retired/ spouse or dependent of any of the following. (Must have a valid military issued ID)',
        '2 family members: $300/month ($270/month military)',
    ],
    FH + 'raeford-fitness-center/membership/': ['Military Rate $42/month* Monthly Membership Rate $60/month*', 'Military Rate $42/month', '*Must be Active Duty'],
    FH + 'richmond-fitness-center/richmond-membership/': ['Military Rate $44/month* Monthly Membership Rate $66/month*', 'Military Rate $44/month', 'Must be Active Duty'],
    FH + 'sanford-fitness-center/sanford-membership/': ['Military Rate $44/month Monthly Membership Rate $66/month', 'Military Rate $44/month', 'Active Duty'],
    FH + 'southern-pines-fitness-center/membership/': ['Military Rate $53/month* Monthly Membership Rate $62/month', 'Military Rate $53/month', 'Must be Active Duty'],
    FH + 'pinehurst-fitness-center/pinehurst-membership/': ['Military Rate: $53/month (must be active duty)', 'Military Rate: $53/month'],
}
FH_CENTERS = [FH + c + '/' for c in ('raeford-fitness-center', 'richmond-fitness-center', 'sanford-fitness-center',
                                     'southern-pines-fitness-center', 'pinehurst-fitness-center')]


def centers():
    print('=' * 100)
    print('PART B: FirstHealth Fitness centers')
    for u in [FH] + FH_CENTERS + ['https://www.crossfitraeford.com/contact', 'https://www.crossfitraeford.com/']:
        print('-' * 100)
        try:
            q = page(u)
        except Exception as e:
            print(u, 'unreadable:', e)
            continue
        a = addrs(q['full'])
        print(u)
        print('   title:', q['title'][:140])
        print('   headings:', ' | '.join(q['heads'][:15])[:700])
        print('   addresses:', a[:6])
        for x in a[:3]:
            job5.FOUND_ADDRESSES[x] = u
        print('   main text start:', q['text'][:700])


BBOX = '33.75,-84.35,36.6,-75.4'  # North Carolina


def osm():
    print('=' * 100)
    print('PART D1: OpenStreetMap by name')
    q = (f'[out:json][timeout:180];\n(\n'
         f'  nwr["name"~"Fit ?4 ?Life|First ?Health|Health ?Plex|CrossFit Raeford|Raeford CrossFit",i]({BBOX});\n'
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


if __name__ == '__main__':
    job5.QUOTES = QUOTES
    steps = [
        lambda: job5.association('Fit4Life Health Clubs', 'https://fit4lifehealthclubs.com/',
                                 r'fit4lifehealthclubs\.com/(?:locations?|clubs?|gyms?)/[a-z0-9-]+',
                                 fallback=r'^/[a-z0-9-]+/?$', limit=45),
        centers, job5.quotes, osm, job5.census,
    ]
    for step in steps:
        try:
            step()
        except Exception as e:
            print('STEP FAILED:', e)
