#!/usr/bin/env python3
"""
TEMPORARY research job, part 3 (San Diego gyms for the Near me map). Prints to the job log only.

1. Yoga Box: each San Diego County studio page, with the site's menus, header and footer left out,
   so a studio's own "coming soon" notice can be told apart from the menu's list of new studios.
2. Namaste Fitness: whether its military line covers both studios (Otay Ranch and Eastlake).
3. YMCA of San Diego County: what each branch has (fitness center, pool...), and what the
   Shepherd YMCA Firehouse is.
4. Map positions: OpenStreetMap address points, then the U.S. Census Bureau's free geocoder.
Pages are read politely through tools/local-shops/recheck.py's own reader (robots.txt, pauses).
"""
import json, os, re, sys, time, urllib.parse, urllib.request
from html.parser import HTMLParser

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'tools', 'local-shops'))
import recheck  # noqa: E402

UA = 'ArmedForcesPerks-research/1.0 (+https://armedforcesperks.com/contact.html)'
SKIP = ('script', 'style', 'noscript', 'template', 'svg', 'nav', 'header', 'footer')


class Main(HTMLParser):
    """Visible text without menus, header and footer; also collects headings, title and links."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.skip, self.out, self.heads, self.title, self.links = 0, [], [], '', []
        self._head = None
        self._in_title = False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'a' and a.get('href'):
            self.links.append(a['href'])
        cls = (a.get('class') or '') + ' ' + (a.get('id') or '')
        if tag in SKIP or re.search(r'\b(menu|navbar|nav-|site-header|site-footer|elementor-location-header|elementor-location-footer)', cls):
            if tag in SKIP or tag in ('div', 'section', 'ul'):
                self.skip += 1
                self._stack = getattr(self, '_stack', []) + [tag]
                return
        self._stack = getattr(self, '_stack', []) + [None]
        if tag == 'title':
            self._in_title = True
        if tag in ('h1', 'h2', 'h3'):
            self._head = [tag, '']
        self.out.append(' ')

    def handle_endtag(self, tag):
        st = getattr(self, '_stack', [])
        # pop back to the matching tag (HTML is often not well formed)
        while st:
            t = st.pop()
            if t is not None:
                self.skip = max(0, self.skip - 1)
            if t == tag or t is None:
                break
        if tag == 'title':
            self._in_title = False
        if tag in ('h1', 'h2', 'h3') and self._head:
            if self._head[1].strip():
                self.heads.append(f'{self._head[0]}: {self._head[1].strip()}')
            self._head = None

    def handle_startendtag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'a' and a.get('href'):
            self.links.append(a['href'])

    def handle_data(self, data):
        if self._in_title:
            self.title += data
        if self.skip:
            return
        self.out.append(data)
        if self._head is not None:
            self._head[1] += data


def page(url):
    if not recheck.allowed(url):
        raise RuntimeError('blocked by robots.txt')
    html = recheck.get(url)
    p = Main()
    p.feed(html)
    text = re.sub(r'\s+', ' ', ' '.join(p.out)).strip()
    full = recheck.Text()
    full.feed(html)
    return {'html': html, 'text': text, 'full': re.sub(r'\s+', ' ', ' '.join(full.out)).strip(),
            'heads': p.heads, 'title': re.sub(r'\s+', ' ', p.title).strip(), 'links': p.links}


ADDR = re.compile(r'\d{2,5}\s+[A-Za-z0-9 .#,\'-]{3,60}?,?\s?(?:Suite \w+,? )?[A-Za-z .]{3,30},?\s(?:CA|California),?\s?9\d{4}')


def windows(text, pat, before=250, after=250, limit=4):
    out = []
    for m in list(re.finditer(pat, text, re.I))[:limit]:
        out.append(text[max(0, m.start() - before): m.end() + after])
    return out


# ---------------------------------------------------------------------------
def yogabox():
    print('=' * 100)
    print('PART 1: Yoga Box San Diego County studios (menus, header and footer left out)')
    slugs = ['pacific-beach', 'ocean-beach', 'north-park', 'hillcrest', 'normal-heights', 'college-area', 'downtown',
             'tierrasanta', 'la-jolla', 'city-heights', 'mission-valley', 'la-mesa', 'encinitas', 'oceanside',
             'escondido', 'third-avenue-chula-vista', 'chula-vista', 'chula-vista-broadway']
    # every studio link on the San Diego and North County pages (to find La Mesa and Escondido)
    for hub in ('https://www.yogabox.com/san-diego/', 'https://www.yogabox.com/north-county/', 'https://www.yogabox.com/'):
        try:
            p = page(hub)
        except Exception as e:
            print('hub', hub, 'unreadable:', e)
            continue
        links = sorted({l for l in p['links'] if re.search(r'mesa|escondido|encinitas|mission|valley|county', l, re.I)})
        print('hub', hub, '-> links with mesa/escondido/encinitas/mission:', links)
        for s in re.findall(r'yogabox\.com/([a-z0-9-]+)/?', ' '.join(links)):
            if s not in slugs:
                slugs.append(s)
    for slug in slugs:
        url = f'https://www.yogabox.com/{slug}/'
        print('-' * 100)
        try:
            p = page(url)
        except Exception as e:
            print(url, 'unreadable:', e)
            continue
        t = p['text']
        print(url)
        print('   title:', p['title'][:150])
        print('   headings:', ' | '.join(p['heads'][:14])[:900])
        print('   addresses (main text):', sorted(set(m.group(0) for m in ADDR.finditer(t)))[:4])
        print('   addresses (whole page):', sorted(set(m.group(0) for m in ADDR.finditer(p['full'])))[:4])
        print('   schedule widget:', sorted(set(re.findall(r'(momence|mindbody|marianatek|mariana tek|walla|zen ?planner|wellnessliving|arketa|glofox|healcode|bsport)', p['html'], re.I)))[:6])
        for w in windows(t, r'coming soon|opening|grand opening|now open|pre-?sale|founding member', 220, 220, 5):
            print('   ...', w)
        print('   main text start:', t[:700])


# ---------------------------------------------------------------------------
def namaste():
    print('=' * 100)
    print('PART 2: Namaste Fitness pricing and studio pages')
    try:
        home = page('https://www.namastefitness.com/')
    except Exception as e:
        print('home unreadable:', e)
        home = {'links': []}
    links = sorted({l for l in home['links'] if re.search(r'eastlake|otay|pricing|location|multi', l, re.I)})
    print('links:', links)
    urls = ['https://www.namastefitness.com/pricing'] + [urllib.parse.urljoin('https://www.namastefitness.com/', l) for l in links]
    seen = set()
    for u in urls:
        u = u.split('#')[0].rstrip('/')
        if u in seen or 'namastefitness.com' not in u:
            continue
        seen.add(u)
        print('-' * 100)
        try:
            p = page(u)
        except Exception as e:
            print(u, 'unreadable:', e)
            continue
        print(u)
        print('   headings:', ' | '.join(p['heads'][:30])[:1500])
        for w in windows(p['full'], r'militar', 400, 200, 12):
            print('   ...', w)
        if u.endswith('/pricing'):
            print('   FULL TEXT:', p['full'][:9000])


# ---------------------------------------------------------------------------
YMCA = ['border-view-family-ymca', 'cameron-family-ymca', 'copley-price-family-ymca', 'dan-mckinney-family-ymca',
        'escondido-ymca-campus-community-well-being', 'jackie-robinson-family-ymca', 'john-davis-family-ymca',
        'magdalena-ecke-family-ymca', 'mcgrath-family-ymca', 'mission-valley-ymca', 'rancho-family-ymca',
        'shepherd-ymca-firehouse', 'south-bay-family-ymca', 't-claude-and-gladys-b-ryan-family-ymca', 'toby-wells-ymca']
AMENITY = r'fitness cent(er|re)|group fitness|weight|cardio|pool|gymnasium|gym\b|child watch|locker|wellness floor|egym'


def ymca():
    print('=' * 100)
    print('PART 3: YMCA of San Diego County branches: what each one has')
    for slug in YMCA:
        url = f'https://www.ymcasd.org/locations/{slug}'
        print('-' * 100)
        try:
            p = page(url)
        except Exception as e:
            print(url, 'unreadable:', e)
            continue
        t = p['text']
        print(url)
        print('   headings:', ' | '.join(p['heads'][:20])[:900])
        found = sorted({m.group(0).lower() for m in re.finditer(AMENITY, t, re.I)})
        print('   amenity words in main text:', found)
        for w in windows(t, r'amenit', 60, 700, 2):
            print('   ...', w)
        for w in windows(t, r'hours', 60, 300, 1):
            print('   hours ...', w)
        if slug == 'shepherd-ymca-firehouse':
            print('   MAIN TEXT:', t[:4000])


# ---------------------------------------------------------------------------
ENDPOINTS = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
]
BBOX = '32.53,-117.65,33.51,-116.08'  # San Diego County
# (house number, street as OpenStreetMap writes it, the address on the gym's own site)
POINTS = [
    ('8881', 'Dallas Street', '8881 Dallas St, La Mesa, CA 91942'),
    ('7877', 'Herschel Avenue', '7877 Herschel Ave, La Jolla, CA 92037'),
    ('909', 'Grand Avenue', '909 Grand Ave, San Diego, CA 92109'),
    ('2204', 'Sunset Cliffs Boulevard', '2204 Sunset Cliffs Blvd, San Diego, CA 92107'),
    ('430', 'West Washington Street', '430 W Washington St, San Diego, CA 92103'),
    ('6161', 'El Cajon Boulevard', '6161 El Cajon Blvd, San Diego, CA 92115'),
    ('1120', 'F Street', '1120 F St, San Diego, CA 92101'),
    ('7843', 'Girard Avenue', '7843 Girard Ave, La Jolla, CA 92037'),
    ('3727', 'University Avenue', '3727 University Ave, San Diego, CA 92105'),
    ('7510', 'Hazard Center Drive', '7510 Hazard Center Dr, San Diego, CA 92108'),
    ('269', 'Third Avenue', '269 3rd Ave, Chula Vista, CA 91910'),
    ('1655', 'Broadway', '1655 Broadway, Chula Vista, CA 91911'),
    ('349', 'North Cleveland Street', '349 N Cleveland St, Oceanside, CA 92054'),
    ('6845', 'University Avenue', '6845 University Ave, San Diego, CA 92115'),
    ('4810', 'Mercury Street', '4810 Mercury St, San Diego, CA 92111'),
    ('3167', 'Commercial Street', '3167 Commercial St, San Diego, CA 92113'),
    ('1685', 'Metro Avenue', '1685 Metro Ave, Chula Vista, CA 91915'),
    ('8239', 'La Mesa Boulevard', '8239 La Mesa Blvd, La Mesa, CA 91942'),
    ('425', 'Santa Fe Drive', '425 Santa Fe Dr, Encinitas, CA 92024'),
]


def overpass(query):
    errors = []
    for attempt in range(2):
        for url in ENDPOINTS:
            try:
                req = urllib.request.Request(url, data=urllib.parse.urlencode({'data': query}).encode(),
                                             headers={'User-Agent': UA})
                with urllib.request.urlopen(req, timeout=120) as r:
                    return json.load(r)
            except Exception as e:  # busy server: try the next one
                errors.append(f'{url}: {e}')
                time.sleep(10)
        time.sleep(30)
    raise RuntimeError('; '.join(errors))


def positions():
    print('=' * 100)
    print('PART 4: map positions')
    q = '[out:json][timeout:90];\n(\n'
    for num, street, _ in POINTS:
        q += f'  nwr["addr:housenumber"="{num}"]["addr:street"="{street}"]({BBOX});\n'
    q += ');\nout center tags;'
    try:
        data = overpass(q)
        print('OSM data as of', data.get('osm3s', {}).get('timestamp_osm_base'))
        for el in data.get('elements', []):
            t = el.get('tags', {})
            lat = el.get('lat', el.get('center', {}).get('lat'))
            lon = el.get('lon', el.get('center', {}).get('lon'))
            kind = ','.join(f'{k}={t[k]}' for k in ('leisure', 'amenity', 'sport', 'shop', 'building', 'office') if k in t)
            print(f"  OSM {el['type'][0]}{el['id']} | {lat} {lon} | {t.get('name', '(no name)')} | {kind} | "
                  f"{t.get('addr:housenumber', '')} {t.get('addr:street', '')} {t.get('addr:unit', '')} {t.get('addr:city', '')} {t.get('addr:postcode', '')}")
    except Exception as e:
        print('Overpass failed:', e)
    for _, _, a in POINTS:
        url = 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?' + urllib.parse.urlencode(
            {'address': a, 'benchmark': 'Public_AR_Current', 'format': 'json'})
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA})
            with urllib.request.urlopen(req, timeout=40) as r:
                d = json.load(r)
            ms = d['result']['addressMatches']
            print('  Census', a, '|', [(m['matchedAddress'], round(m['coordinates']['y'], 6), round(m['coordinates']['x'], 6)) for m in ms[:2]] or 'NO MATCH')
        except Exception as e:
            print('  Census', a, '| failed:', e)
        time.sleep(1)


if __name__ == '__main__':
    for part in (positions, ymca, namaste, yogabox):
        try:
            part()
        except Exception as e:
            print('PART FAILED:', part.__name__, e)
