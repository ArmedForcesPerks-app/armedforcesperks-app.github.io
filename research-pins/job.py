#!/usr/bin/env python3
"""TEMPORARY research job (never merged into main): for each candidate address (research-pins/in*.json)
  1. finds its position with the U.S. Census Bureau's free batch geocoder (and, for the addresses it cannot find,
     OpenStreetMap's free Nominatim search at no more than 1 request a second, accepted only on a matching house number, street and state),
  2. reads the business's own offer page the way tools/local-shops/recheck.py reads it (robots.txt honored,
     one request at a time per website, 1.5 s pause) and lists the sentences that name the military offer,
  3. checks that each literal quote saved in the deal row is on the page, and whether the street shows on the page.
Writes research-pins/out.json. Usage: python3 research-pins/job.py in.json out.json [--pages-only|--geo-only|--osm-only]"""
import csv, concurrent.futures as cf, io, json, os, re, sys, time, urllib.error, urllib.parse, urllib.request, uuid

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'tools', 'local-shops'))
import recheck as R  # noqa: E402

GEO_URL = 'https://geocoding.geo.census.gov/geocoder/locations/addressbatch'
UA = R.UA

# --- A gentle pace for sites that rate-limit us (booksy.com): one request every SLOW_PAUSE seconds in all, and
# the whole site is skipped for the rest of the run (and for later input files in the same run) after its first
# 403 or 429. A refusal is never retried and never routed around.
SLOW_PAUSE = {'booksy.com': float(os.environ.get('BOOKSY_PAUSE', '8'))}
TRIPPED = {}


def _slow_key(host):
    host = (host or '').lower()
    return next((h for h in SLOW_PAUSE if host == h or host.endswith('.' + h)), None)


def _tripfile(key):
    return os.path.join(os.path.dirname(os.path.abspath(__file__)), '.tripped-' + key)


def _skip_if_tripped(key):
    if key in TRIPPED or os.path.exists(_tripfile(key)):
        TRIPPED.setdefault(key, 'earlier in this run')
        raise RuntimeError(f'skipped: {key} refused us {TRIPPED[key]}')


_orig_polite, _orig_get = R.polite, R.get


def _polite(host):
    key = _slow_key(host)
    if key is None:
        return _orig_polite(host)
    _skip_if_tripped(key)
    with R._lock:
        now = time.time()
        wait = max(0.0, R._next.get(key, 0) - now)
        R._next[key] = max(now, R._next.get(key, 0)) + SLOW_PAUSE[key]
    if wait:
        time.sleep(wait)
    _skip_if_tripped(key)  # a page ahead of this one may have been refused while it waited its turn


def _get(url):
    try:
        return _orig_get(url)
    except urllib.error.HTTPError as e:
        key = _slow_key(urllib.parse.urlsplit(url).hostname)
        if key and e.code in (403, 429):
            TRIPPED.setdefault(key, f'with HTTP {e.code}')
            try:
                open(_tripfile(key), 'w').write(TRIPPED[key])
            except OSError:
                pass
        raise


R.polite, R.get = _polite, _get

MIL = re.compile(r"\b(military|veterans?|active[- ]duty|active military|service ?members?|armed forces|dd[- ]?214|troops?|first responders?|heroes?)\b", re.I)
OFFER = re.compile(r"(%|\$\s?\d|\bdiscounts?\b|\boff\b|\bsave\b|\bsavings?\b|\bfree\b|\bspecial\b|\bhalf\b|\brates?\b|\bwaive|\bcomplimentary|\bperks?\b|\bbenefits?\b|\breduced|\bprice|\bdeals?\b)", re.I)
NEG = re.compile(r"\b(no longer|not currently|do not offer|don't offer|does not offer|doesn't offer|not offer|unable to offer|discontinued|have ended|has ended|expired|cannot offer|can't offer|sorry)\b", re.I)
BOT = re.compile(r"(just a moment|checking your browser|access denied|enable javascript|verify you are human|attention required|request rejected|are you a robot|pardon our interruption)", re.I)

AMT = re.compile(r'\$\s?\d[\d,]*(?:\.\d+)?|\d+(?:\.\d+)?\s?%|\b\d+\s?(?:percent|cents?)\b', re.I)


def amt_norm(t):
    return re.sub(r'\s+', '', t.lower()).replace('percent', '%').replace(',', '')


def amts_missing(summary, raw):
    """Dollar amounts and percents of the saved offer text that are not anywhere on the page text now (a changed price shows up here even when the saved quote still matches)."""
    pg = amt_norm(raw)
    out = []
    for a in AMT.findall(summary or ''):
        a = a.rstrip(',')
        if amt_norm(a) not in pg and a not in out:
            out.append(a)
    return out
NUM = re.compile(r"\d+(?:\.\d+)?\s?%|\$\s?\d+(?:\.\d{2})?")


def clean_q(street):
    """Street as the geocoders like it: no periods ("N.W." -> "NW"), single spaces."""
    return re.sub(r'\s+', ' ', re.sub(r'\.', '', street or '')).strip(' ,')


def first_city(city):
    return re.split(r',| and ', city or '')[0].strip()


def geocode(items, size=250):
    out = {}
    for i in range(0, len(items), size):
        chunk = items[i:i + size]
        buf = io.StringIO()
        w = csv.writer(buf)
        for it in chunk:
            w.writerow([it['k'], clean_q(it['street']), first_city(it['city']), it['state'], it['zip']])
        boundary = uuid.uuid4().hex
        body = (f'--{boundary}\r\nContent-Disposition: form-data; name="benchmark"\r\n\r\nPublic_AR_Current\r\n'
                f'--{boundary}\r\nContent-Disposition: form-data; name="addressFile"; filename="a.csv"\r\nContent-Type: text/csv\r\n\r\n'
                f'{buf.getvalue()}\r\n--{boundary}--\r\n').encode()
        text = None
        for attempt in range(4):
            try:
                req = urllib.request.Request(GEO_URL, data=body, headers={'Content-Type': f'multipart/form-data; boundary={boundary}', 'User-Agent': UA})
                text = urllib.request.urlopen(req, timeout=240).read().decode('utf-8', 'replace')
                break
            except Exception as e:  # noqa: BLE001
                print(f'geocode chunk {i // size} attempt {attempt + 1} failed: {e}', flush=True)
                time.sleep(20 * (attempt + 1))
        if text is None:
            continue
        for row in csv.reader(io.StringIO(text)):
            if len(row) < 3:
                continue
            k, _inp, match = row[0], row[1], row[2]
            g = {'match': match}
            if match == 'Match' and len(row) >= 6:
                g['type'] = row[3]
                g['matched'] = row[4]
                try:
                    lon, lat = (float(v) for v in row[5].split(','))
                    g['lat'], g['lon'] = round(lat, 5), round(lon, 5)
                except ValueError:
                    g['match'] = 'bad_coords'
            out[k] = g
        print(f'geocoded {min(i + size, len(items))}/{len(items)}', flush=True)
    return out


LD = {}  # url -> structured addresses found in the page's HTML (JSON-LD, microdata, <address> tags)


def ld_addresses(html):
    """Street addresses a page publishes in structured form: schema.org JSON-LD, itemprop microdata and <address> tags (max 10)."""
    import html as _h
    out = []
    for m in re.finditer(r'<script[^>]*application/ld\+json[^>]*>(.*?)</script>', html, re.S | re.I):
        blob = m.group(1).strip()
        try:
            data = json.loads(blob)
        except Exception:  # noqa: BLE001
            try:
                data = json.loads(re.sub(r'[\x00-\x1f]+', ' ', blob))
            except Exception:  # noqa: BLE001
                continue
        stack, n = [data], 0
        while stack and n < 600:
            n += 1
            x = stack.pop()
            if isinstance(x, list):
                stack.extend(x)
                continue
            if not isinstance(x, dict):
                continue
            a = x.get('address')
            if isinstance(a, list) and a:
                a = a[0]
            cand = a if isinstance(a, dict) and a.get('streetAddress') else (x if isinstance(x.get('streetAddress'), str) else None)
            if cand:
                out.append({'t': str(x.get('@type'))[:40], 'name': str(x.get('name') or '')[:80], 'street': str(cand.get('streetAddress'))[:100],
                            'city': str(cand.get('addressLocality') or '')[:50], 'state': str(cand.get('addressRegion') or '')[:30],
                            'zip': str(cand.get('postalCode') or '')[:10], 'tel': str(x.get('telephone') or '')[:25]})
            for v in x.values():
                if isinstance(v, (dict, list)):
                    stack.append(v)
    for m in re.finditer(r'itemprop=["\']streetAddress["\'][^>]*>\s*([^<]{3,100}?)\s*<', html, re.I):
        tail = html[m.end():m.end() + 700]

        def prop(name):
            mm = re.search(r'itemprop=["\']' + name + r'["\'][^>]*>\s*([^<]{1,50}?)\s*<', tail, re.I)
            return mm.group(1) if mm else ''
        out.append({'t': 'microdata', 'name': '', 'street': _h.unescape(m.group(1)), 'city': _h.unescape(prop('addressLocality')),
                    'state': _h.unescape(prop('addressRegion')), 'zip': prop('postalCode'), 'tel': ''})
    for m in re.finditer(r'<address[^>]*>(.*?)</address>', html, re.S | re.I):
        t = re.sub(r'\s+', ' ', _h.unescape(re.sub(r'<[^>]+>', ' ', m.group(1)))).strip()
        if 8 <= len(t) <= 160:
            out.append({'t': 'address-tag', 'text': t})
    seen, res = set(), []
    for o in out:
        k = json.dumps(o, sort_keys=True)
        if k not in seen:
            seen.add(k)
            res.append(o)
    return res[:10]


LINKS = {}
LINKSALL = {}
WANT_ALL = set()
COORDS = {}


def html_coords(html):
    """Coordinates a page publishes for its map (JSON-LD geo, itemprop, data- attributes, map links with @lat,lon or ll=/q=/center=), max 8."""
    out = []

    def add(a, b):
        try:
            la, lo = float(a), float(b)
        except ValueError:
            return
        if 18 <= la <= 72 and -170 <= lo <= -60 and (round(la, 5), round(lo, 5)) not in out:
            out.append((round(la, 5), round(lo, 5)))
    for m in re.finditer(r'"(?:latitude|lat)"\s*:\s*"?(-?\d{1,3}\.\d+)"?\s*,\s*"(?:longitude|lng|lon|long)"\s*:\s*"?(-?\d{1,3}\.\d+)', html, re.I):
        add(m.group(1), m.group(2))
    for m in re.finditer(r'"(?:longitude|lng|lon|long)"\s*:\s*"?(-?\d{1,3}\.\d+)"?\s*,\s*"(?:latitude|lat)"\s*:\s*"?(-?\d{1,3}\.\d+)', html, re.I):
        add(m.group(2), m.group(1))
    for m in re.finditer(r'@(-?\d{1,3}\.\d{3,}),(-?\d{1,3}\.\d{3,})', html):
        add(m.group(1), m.group(2))
    for m in re.finditer(r'[?&;](?:ll|center|q|destination|daddr|sll|query)=(-?\d{1,3}\.\d{3,})(?:,|%2C)(-?\d{1,3}\.\d{3,})', html):
        add(m.group(1), m.group(2))
    for m in re.finditer(r'data-(?:lat|latitude)=["\'](-?\d{1,3}\.\d+)["\'][^>]{0,80}?data-(?:lng|lon|long|longitude)=["\'](-?\d{1,3}\.\d+)["\']', html, re.I):
        add(m.group(1), m.group(2))
    for m in re.finditer(r'itemprop=["\']latitude["\'][^>]*?content=["\'](-?\d{1,3}\.\d+)["\'][\s\S]{0,200}?itemprop=["\']longitude["\'][^>]*?content=["\'](-?\d{1,3}\.\d+)["\']', html, re.I):
        add(m.group(1), m.group(2))
    return out[:150]


def links_all(html, base, cap=600):
    """Every same-site link (url, text), for items that ask for linkpat (a location directory)."""
    from urllib.parse import urljoin, urlparse
    host = urlparse(base).netloc.lower()
    host = host[4:] if host.startswith('www.') else host
    out, seen = [], set()
    for m in re.finditer(r'<a\b[^>]*?href=["\']([^"\'#>]+)["\'][^>]*>(.*?)</a>', html, re.S | re.I):
        href = m.group(1).strip()
        if href.lower().startswith(('mailto:', 'tel:', 'javascript:')):
            continue
        u = urljoin(base, href).split('#')[0]
        pu = urlparse(u)
        h = pu.netloc.lower()
        h = h[4:] if h.startswith('www.') else h
        if pu.scheme not in ('http', 'https') or h != host or u in seen:
            continue
        seen.add(u)
        out.append([u[:200], re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', m.group(2))).strip()[:60]])
        if len(out) >= cap:
            break
    return out


def links_of(html, base):
    """Same-site links that look like contact, location, visit, hours or directions pages (max 8), for a second read of those pages."""
    from urllib.parse import urljoin, urlparse
    host = urlparse(base).netloc.lower()
    host = host[4:] if host.startswith('www.') else host
    out, seen = [], set()
    for m in re.finditer(r'<a\b[^>]*?href=["\']([^"\'#>]+)["\'][^>]*>(.*?)</a>', html, re.S | re.I):
        href = m.group(1).strip()
        txt = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', m.group(2))).strip()[:60]
        if href.lower().startswith(('mailto:', 'tel:', 'javascript:')):
            continue
        u = urljoin(base, href)
        pu = urlparse(u)
        h = pu.netloc.lower()
        h = h[4:] if h.startswith('www.') else h
        if pu.scheme not in ('http', 'https') or h != host:
            continue
        key = (pu.path.rstrip('/') or '/').lower()
        if key in seen or key == '/':
            continue
        if re.search(r'contact|location|visit|hours|direction|find-?us|where-|map|plan-your|about', key + ' ' + txt.lower()):
            seen.add(key)
            out.append([u.split('#')[0][:200], txt])
        if len(out) >= 8:
            break
    return out


def raw_text(url):
    """(raw visible text, error). Same reader as recheck.py; only a timeout, a 429 or a dropped connection is tried again (never a 403 or a robots refusal)."""
    err = None
    for attempt in range(3):
        try:
            if not R.allowed(url):
                return None, 'robots'
            html = R.get(url)
            try:
                LD[url] = ld_addresses(html)
            except Exception:  # noqa: BLE001
                LD[url] = []
            try:
                LINKS[url] = links_of(html, url)
            except Exception:  # noqa: BLE001
                LINKS[url] = []
            try:
                COORDS[url] = html_coords(html)
            except Exception:  # noqa: BLE001
                COORDS[url] = []
            if url in WANT_ALL:
                try:
                    LINKSALL[url] = links_all(html, url)
                except Exception:  # noqa: BLE001
                    LINKSALL[url] = []
            p = R.Text()
            p.feed(html)
            return re.sub(r'\s+', ' ', ' '.join(p.out)).strip(), None
        except Exception as e:  # noqa: BLE001
            err = f'{type(e).__name__}: {str(e)[:80]}'
            if not re.search(r'timed out|Timeout|Too Many Requests|reset|Connection|RemoteDisconnected', err):
                break
            time.sleep(6 * (attempt + 1))
    return None, err


def candidates(raw, summary):
    """Sentences around military words, best first (<= 300 chars each)."""
    want = set(re.sub(r'\s', '', n) for n in NUM.findall(summary or ''))
    seen, cands = set(), []
    for m in MIL.finditer(raw):
        a = max(0, m.start() - 170)
        b = min(len(raw), m.end() + 190)
        left = raw[a:m.start()]
        cut = max(left.rfind('. '), left.rfind('! '), left.rfind('? '), left.rfind(' | '), left.rfind(' • '))
        start = a + cut + 2 if cut >= 0 else (a + left.find(' ') + 1 if a > 0 and ' ' in left else a)
        right = raw[m.end():b]
        ends = [right.find(t) for t in ('. ', '! ', '? ', ' | ', ' • ') if right.find(t) >= 0]
        end = m.end() + (min(ends) + 1 if ends else (right.rfind(' ') if ' ' in right else len(right)))
        s = raw[start:end].strip(' |•-–—:;')
        if not (25 <= len(s) <= 300):
            continue
        nk = R.norm(s)
        if nk in seen:
            continue
        seen.add(nk)
        score = (3 if OFFER.search(s) else 0) + (2 if want and any(w in set(re.sub(r'\s', '', n) for n in NUM.findall(s)) for w in want) else 0)
        score += min(2, len(set(x.lower() for x in MIL.findall(s))))
        score -= 3 if NEG.search(s) else 0
        score -= 1 if len(s) > 220 else 0
        cands.append((score, s))
    cands.sort(key=lambda t: -t[0])
    return [s for sc, s in cands[:6] if sc >= 2]


def street_on_page(street, norm_text):
    m = re.match(r"\s*(\d+)[A-Za-z]?\s+(?:(?:n|s|e|w|ne|nw|se|sw|north|south|east|west)\.?\s+)?([A-Za-z0-9']+)", street, re.I)
    if not m:
        return None
    num, word = m.group(1), R.norm(m.group(2))
    return bool(re.search(rf"\b{num}\s+(?:(?:n|s|e|w|ne|nw|se|sw|north|south|east|west)\s+)?{re.escape(word)}\b", norm_text))



NOMINATIM = 'https://nominatim.openstreetmap.org/search'
NOM_UA = 'address-position-check/1.0'
STATE_NAMES = {'AL': 'Alabama', 'AK': 'Alaska', 'AZ': 'Arizona', 'AR': 'Arkansas', 'CA': 'California', 'CO': 'Colorado', 'CT': 'Connecticut', 'DE': 'Delaware', 'DC': 'District of Columbia', 'FL': 'Florida', 'GA': 'Georgia', 'HI': 'Hawaii', 'ID': 'Idaho', 'IL': 'Illinois', 'IN': 'Indiana', 'IA': 'Iowa', 'KS': 'Kansas', 'KY': 'Kentucky', 'LA': 'Louisiana', 'ME': 'Maine', 'MD': 'Maryland', 'MA': 'Massachusetts', 'MI': 'Michigan', 'MN': 'Minnesota', 'MS': 'Mississippi', 'MO': 'Missouri', 'MT': 'Montana', 'NE': 'Nebraska', 'NV': 'Nevada', 'NH': 'New Hampshire', 'NJ': 'New Jersey', 'NM': 'New Mexico', 'NY': 'New York', 'NC': 'North Carolina', 'ND': 'North Dakota', 'OH': 'Ohio', 'OK': 'Oklahoma', 'OR': 'Oregon', 'PA': 'Pennsylvania', 'RI': 'Rhode Island', 'SC': 'South Carolina', 'SD': 'South Dakota', 'TN': 'Tennessee', 'TX': 'Texas', 'UT': 'Utah', 'VT': 'Vermont', 'VA': 'Virginia', 'WA': 'Washington', 'WV': 'West Virginia', 'WI': 'Wisconsin', 'WY': 'Wyoming'}
_ABBR = {'st': 'street', 'ave': 'avenue', 'av': 'avenue', 'blvd': 'boulevard', 'rd': 'road', 'dr': 'drive', 'ln': 'lane', 'pkwy': 'parkway', 'hwy': 'highway', 'ct': 'court', 'pl': 'place', 'cir': 'circle', 'trl': 'trail', 'sq': 'square', 'ter': 'terrace', 'expy': 'expressway', 'fwy': 'freeway', 'mt': 'mount', 'ft': 'fort', 'n': 'north', 's': 'south', 'e': 'east', 'w': 'west', 'ne': 'northeast', 'nw': 'northwest', 'se': 'southeast', 'sw': 'southwest', 'saint': 'st'}
_SUFFIX = {'street', 'avenue', 'boulevard', 'road', 'drive', 'lane', 'parkway', 'highway', 'court', 'place', 'circle', 'trail', 'square', 'terrace', 'way', 'loop', 'pike', 'expressway', 'freeway', 'plaza', 'row', 'alley', 'path', 'run', 'pass', 'crossing', 'center', 'centre', 'park', 'route'}
_DIRS = {'north', 'south', 'east', 'west', 'northeast', 'northwest', 'southeast', 'southwest'}


_ORD = {'first': '1', 'second': '2', 'third': '3', 'fourth': '4', 'fifth': '5', 'sixth': '6', 'seventh': '7', 'eighth': '8', 'ninth': '9', 'tenth': '10', 'eleventh': '11', 'twelfth': '12'}


def _core(s):
    toks = [t for t in re.sub(r"[^a-z0-9 ]+", ' ', (s or '').lower().replace("'", '')).split()]
    toks = [_ORD.get(t, t) for t in toks]
    toks = [_ABBR.get(t, t) for t in toks]
    toks = [re.sub(r'(\d+)(?:st|nd|rd|th)$', r'\1', t) for t in toks]
    return [t for t in toks if t not in _DIRS and t not in _SUFFIX]


def road_ok(q, r):
    a, b = _core(re.sub(r'^\s*\d+[A-Za-z]?\s+', '', q or '')), _core(r)
    if not a or not b:
        return False
    return a == b or set(a) <= set(b) or set(b) <= set(a)


_DIRW = {'n': 'n', 'north': 'n', 's': 's', 'south': 's', 'e': 'e', 'east': 'e', 'w': 'w', 'west': 'w', 'ne': 'ne', 'northeast': 'ne', 'nw': 'nw', 'northwest': 'nw',
         'se': 'se', 'southeast': 'se', 'sw': 'sw', 'southwest': 'sw'}


def dir_axes(street):
    """North/south and east/west letters a street names right after the number or as its last word ("127 S Water St", "1656 Basin St SW")."""
    toks = re.sub(r"[^a-z0-9 ]+", ' ', (street or '').lower()).split()
    found = []
    if len(toks) > 2 and toks[0].isdigit() and toks[1] in _DIRW:
        found.append(_DIRW[toks[1]])
    if len(toks) > 2 and toks[-1] in _DIRW:
        found.append(_DIRW[toks[-1]])
    return ({c for d in found for c in d if c in 'ns'}, {c for d in found for c in d if c in 'ew'})


def dir_conflict(q, r):
    """True when both streets name a direction on the same axis and the directions differ (S Water St vs N Water St)."""
    a, b = dir_axes(q), dir_axes(r)
    return bool((a[0] and b[0] and a[0] != b[0]) or (a[1] and b[1] and a[1] != b[1]))


_STREET_TYPES = {'street', 'avenue', 'boulevard', 'road', 'drive', 'lane', 'parkway', 'highway', 'court', 'place', 'circle', 'trail', 'square', 'terrace', 'way', 'loop', 'pike', 'expressway', 'freeway'}


def _strict_core(s):
    toks = [t for t in re.sub(r"[^a-z0-9 ]+", ' ', (s or '').lower().replace("'", '')).split()]
    toks = [_ORD.get(t, t) for t in toks]
    toks = [_ABBR.get(t, t) for t in toks]
    toks = [re.sub(r'(\d+)(?:st|nd|rd|th)$', r'\1', t) for t in toks]
    return ''.join(t for t in toks if t not in _DIRS and t not in _STREET_TYPES)


def strict_road_ok(q, r):
    """Same street name (spelling slips allowed); a longer or different name ("Anastasia Park" for "Anastasia") does not count."""
    import difflib
    a = _strict_core(re.sub(r'^\s*\d+[A-Za-z]?\s+', '', q or ''))
    b = _strict_core(r)
    return bool(a and b and (a == b or difflib.SequenceMatcher(None, a, b).ratio() >= 0.85))


def house_num(street):
    m = re.match(r"\s*(\d+)", street or '')
    return m.group(1) if m else None


def nominatim_one(it, strict=False):
    """Accepts a result only when its house number and street match and it is in the right state."""
    num = house_num(it['street'])
    if not num:
        return {'match': 'no_house_number'}
    st_full = STATE_NAMES.get(it['state'])
    city = first_city(it['city'])
    street = clean_q(it['street'])
    tries = [{'street': street, 'city': city, 'state': st_full, 'country': 'United States'}]
    if it.get('zip'):
        tries.append({'street': street, 'postalcode': it['zip'], 'country': 'United States'})
    tries.append({'q': f"{street}, {city}, {st_full}"})
    for t in tries:
        qs = urllib.parse.urlencode({**t, 'format': 'jsonv2', 'addressdetails': 1, 'limit': 3, 'countrycodes': 'us'})
        time.sleep(1.1)
        try:
            req = urllib.request.Request(f'{NOMINATIM}?{qs}', headers={'User-Agent': NOM_UA, 'Accept-Language': 'en'})
            res = json.loads(urllib.request.urlopen(req, timeout=40).read().decode('utf-8', 'replace'))
        except Exception as e:  # noqa: BLE001
            return {'match': f'nominatim_error {type(e).__name__}'}
        for r in res:
            a = r.get('address') or {}
            hn = re.match(r'\d+', a.get('house_number') or '')
            if not hn or hn.group(0) != num:
                continue
            road = a.get('road') or a.get('pedestrian') or a.get('footway') or a.get('highway') or ''
            if not (strict_road_ok(it['street'], road) if strict else road_ok(it['street'], road)):
                continue
            if dir_conflict(it['street'], f"{a['house_number']} {road}"):
                continue
            if a.get('state') != st_full:
                continue
            c = a.get('city') or a.get('town') or a.get('village') or a.get('hamlet') or a.get('municipality') or a.get('suburb') or a.get('county') or ''
            return {'match': 'Match', 'type': 'Exact', 'via': 'OpenStreetMap search', 'matched': f"{a['house_number']} {road}, {c}, {it['state']}, {(a.get('postcode') or '')[:5]}".upper(),
                    'lat': round(float(r['lat']), 5), 'lon': round(float(r['lon']), 5), 'osm': f"{r.get('osm_type')}/{r.get('osm_id')}", 'name': r.get('name') or ''}
    return {'match': 'nominatim_no_match'}


def osm_only(items):
    """OpenStreetMap search only, strict about the street name and the direction (for rows whose Census match was on the wrong street or side)."""
    out = {}
    for n, it in enumerate(items, 1):
        out[it['k']] = nominatim_one(it, strict=True)
        if n % 10 == 0:
            print(f'  openstreetmap {n}/{len(items)}', flush=True)
    return out


def poi_only(items):
    """OpenStreetMap place search by NAME for places whose street address no lookup could find (museums, parks, ski areas, shops in new centers).
    Saves the raw top results for each query; the caller decides which one to trust (name, state, and distance are checked by hand)."""
    out = {}
    for n, it in enumerate(items, 1):
        tried = []
        for q in it['queries']:
            qs = urllib.parse.urlencode({'q': q, 'format': 'jsonv2', 'addressdetails': 1, 'limit': 5, 'countrycodes': 'us'})
            time.sleep(1.1)
            try:
                req = urllib.request.Request(f'{NOMINATIM}?{qs}', headers={'User-Agent': NOM_UA, 'Accept-Language': 'en'})
                res = json.loads(urllib.request.urlopen(req, timeout=40).read().decode('utf-8', 'replace'))
            except Exception as e:  # noqa: BLE001
                tried.append({'q': q, 'error': type(e).__name__})
                continue
            tried.append({'q': q, 'results': [{k: r.get(k) for k in ('name', 'display_name', 'lat', 'lon', 'class', 'type', 'osm_type', 'osm_id', 'importance', 'address')} for r in res]})
        out[it['k']] = {'match': 'poi_raw', 'tried': tried}
        if n % 20 == 0:
            print(f'  place search {n}/{len(items)}', flush=True)
    return out


def geocode_all(items):
    geo = geocode(items)
    def other_side(it):
        g0 = geo.get(it['k']) or {}
        return g0.get('match') == 'Match' and dir_conflict(it['street'], (g0.get('matched') or '').split(',')[0])
    miss = [it for it in items if (geo.get(it['k']) or {}).get('match') != 'Match' or other_side(it)]
    print(f'census missed or put it on the other side of the street for {len(miss)} of {len(items)}; trying OpenStreetMap search', flush=True)
    for n, it in enumerate(miss, 1):
        g = nominatim_one(it)
        if g['match'] == 'Match':
            geo[it['k']] = g
        else:
            g0 = geo.setdefault(it['k'], {'match': 'none'})
            g0['nominatim'] = g['match']
            if other_side(it):
                g0['dir_conflict'] = True
        if n % 25 == 0:
            print(f'  openstreetmap {n}/{len(miss)}', flush=True)
    return geo


def _trim(raw, a, b):
    """Cut raw[a:b] to whole words."""
    if a > 0 and raw[a - 1] != ' ':
        sp = raw.find(' ', a)
        a = sp + 1 if sp != -1 else a
    if b < len(raw) and raw[b] != ' ':
        sp = raw.rfind(' ', a, b)
        b = sp if sp != -1 else b
    return raw[a:b].strip(' |•-–—:;,*')


def wide_windows(raw, summary, max_w=8):
    """Windows of text around each military word, and around each deal amount that sits near a military word.
    Every window is a literal piece of the page text (so recheck.py's norm() finds it)."""
    want = [re.sub(r'\s', '', n) for n in NUM.findall(summary or '')]
    mils = list(MIL.finditer(raw))
    found = []
    seen = set()

    def add(w, bonus=0):
        if not (25 <= len(w) <= 300):
            return
        nk = R.norm(w)
        if nk in seen or not nk:
            return
        seen.add(nk)
        got = set(re.sub(r'\s', '', n) for n in NUM.findall(w))
        score = (3 if OFFER.search(w) else 0) + (3 if any(x in got for x in want) else 0) + bonus - (3 if NEG.search(w) else 0) - (1 if len(w) > 220 else 0)
        found.append((score, w))

    for m in mils[:60]:
        add(_trim(raw, max(0, m.start() - 150), min(len(raw), m.end() + 190)))
        add(_trim(raw, max(0, m.start() - 70), min(len(raw), m.end() + 110)), 1)
    if want and mils:
        for w in set(want):
            digits = re.escape(re.sub(r'[^\d.]', '', w))
            pat = (rf'\$\s?{digits}\b' if w.startswith('$') else rf'\b{digits}\s?(?:%|percent)')
            for nm in re.finditer(pat, raw, re.I):
                near = [m for m in mils if abs(m.start() - nm.start()) <= 230]
                if not near:
                    continue
                m = min(near, key=lambda x: abs(x.start() - nm.start()))
                a, b = min(nm.start(), m.start()) - 25, max(nm.end(), m.end()) + 45
                add(_trim(raw, max(0, a), min(len(raw), b)), 2)
    found.sort(key=lambda t: -t[0])
    return [w for sc, w in found[:max_w] if sc >= 3]


RISK = {
    'guns': re.compile(r"\b(firearms?|ammo|ammunition|handguns?|rifles?|pistols?|shotguns?|concealed carry|gun (?:shop|store|range|safes?|sales))\b", re.I),
    'medical': re.compile(r"\b(botox|dermal fillers?|injectables?|iv (?:therapy|drip|hydration|infusions?)|hormone (?:therapy|replacement)|bioidentical|testosterone|trt|semaglutide|tirzepatide|glp-?1|weight[- ]loss (?:program|injections?|medications?|clinic)|medical weight|peptides?|prescriptions?|med(?:ical)? ?spa|vitamin (?:shots?|injections?)|b-?12 (?:shots?|injections?)|ketamine|coolsculpt\w*|microneedling)\b", re.I),
    'tobacco': re.compile(r"\b(tobacco|cigars?|vape|vaping|e-?cig\w*|smoke ?shops?|cannabis|marijuana|dispensary|cbd|thc|kratom|hookah|delta-?8)\b", re.I),
    'alcohol': re.compile(r"\b(winery|wineries|brewery|breweries|distillery|distilleries|liquor (?:store|shop)|tasting room|taproom|homebrew\w*|wine club|beer club)\b", re.I),
    'hunting': re.compile(r"\b(hunting|bow ?hunting|archery|guns?|gunsmith\w*|sporting goods|gun ?racks?)\b", re.I),
    'season': re.compile(r"(?:closed|closing)\s+(?:for|until|till|through|during)\s+(?:the\s+)?(?:season|winter|off-?season|holidays?)|closed\s+(?:until|till)\s+(?:the\s+)?(?:spring|summer|may|april|march|june|2027)|(?:re-?open(?:s|ing)?|returns?)\s+(?:on\s+|in\s+|for\s+)?(?:the\s+)?(?:spring|summer|may|april|march|june|2027|next season)|open\s+seasonally|seasonal\s+(?:hours|schedule|operation|attraction|park)|off-?season|season has ended|winter break|(?:may|april|memorial day)[^.|]{0,30}(?:through|to|-|\u2013)[^.|]{0,30}(?:october|september|labor day|november)", re.I),
}


def risk_scan(raw):
    out = {}
    for cat, rx in RISK.items():
        ms = list(rx.finditer(raw))
        if ms:
            m = ms[0]
            out[cat] = {'n': len(ms), 'ex': raw[max(0, m.start() - 60):m.end() + 60]}
    return out


def read_all(items):
    urls = sorted({it['src'] for it in items})
    WANT_ALL.update(it['src'] for it in items if it.get('linkpat'))
    print(f'reading {len(urls)} pages', flush=True)
    done = [0]

    def one(u):
        raw, err = raw_text(u)
        done[0] += 1
        if done[0] % 100 == 0:
            print(f'  read {done[0]}/{len(urls)}', flush=True)
        return u, raw, err

    pages = {}
    with cf.ThreadPoolExecutor(12) as ex:
        for u, raw, err in ex.map(one, urls):
            pages[u] = (raw, err)
    return pages


def main():
    src, dst = sys.argv[1], sys.argv[2]
    mode = sys.argv[3] if len(sys.argv) > 3 else ''
    if 'poi' in os.path.basename(src):
        mode = '--poi-only'
    elif 'osm' in os.path.basename(src):
        mode = '--osm-only'
    elif 'geo' in os.path.basename(src):
        mode = '--geo-only'
    elif 'status' in os.path.basename(src):
        mode = '--status-only'
    elif 'pages' in os.path.basename(src):
        mode = '--pages-only'
    items = json.load(open(src, encoding='utf-8'))
    with cf.ThreadPoolExecutor(2) as ex:
        fg = ex.submit(lambda: {} if mode in ('--pages-only', '--status-only') else (poi_only(items) if mode == '--poi-only' else (osm_only(items) if mode == '--osm-only' else geocode_all(items))))
        fp = ex.submit(lambda: {} if mode in ('--geo-only', '--osm-only', '--poi-only') else read_all(items))
        geo, pages = fg.result(), fp.result()
    res = {}
    stats = {}
    for it in items:
        k = it['k']
        r = {'geo': geo.get(k, {'match': 'none'})}
        raw, err = pages.get(it.get('src'), (None, 'not read'))
        if mode == '--status-only':
            if raw is None:
                r['status'] = {'ok': False, 'err': err}
            else:
                rx = re.compile(r"(now open|we'?re open|we are open|open (?:daily|today|for the season|every day|7 days)|opening (?:day|date)|opened (?:on|for)|season (?:opens|begins|starts|ends)|reopen\w*|temporarily closed|closed (?:for the (?:season|winter)|until|through|for the year)|snow report|lifts? (?:open|running)|trails? open)", re.I)
                wins = []
                for m in rx.finditer(raw):
                    w = raw[max(0, m.start() - 110):m.end() + 130].replace('\n', ' ')
                    if not any(w[:60] in x for x in wins):
                        wins.append(w)
                    if len(wins) >= 8:
                        break
                r['status'] = {'ok': True, 'len': len(raw), 'head': raw[:500].replace('\n', ' '), 'wins': wins}
            res[k] = r
            continue
        if mode not in ('--geo-only', '--osm-only', '--poi-only'):
            if raw is None:
                r['page'] = {'ok': False, 'err': err}
            else:
                nt = R.norm(raw)
                hits = [q for q in it['quotes'] if R.norm(q) and R.norm(q) in nt]
                cands = candidates(raw, it['summary'])
                negs = [m.group(0) for m in re.finditer(r"[^.!?|]{0,120}\b(?:military|veterans?)\b[^.!?|]{0,120}", raw, re.I) if NEG.search(m.group(0))][:2]
                r['page'] = {'ok': True, 'len': len(raw), 'bot': bool(BOT.search(raw[:600])), 'mil': len(MIL.findall(raw)),
                             'quote_hits': hits, 'cands': cands, 'wide': wide_windows(raw, it['summary']), 'risk': risk_scan(raw), 'neg': negs, 'street_on_page': street_on_page(it['street'], nt),
                             'city_on_page': R.norm(it['city']) in nt, 'amts_missing': amts_missing(it['summary'], raw), 'enc': list(getattr(R, 'ENC', {}).get(it.get('src'), []))}
                if it.get('ld'):
                    r['page']['ld'] = LD.get(it.get('src'), [])
                if it.get('links'):
                    r['page']['links'] = LINKS.get(it.get('src'), [])
                if it.get('coords'):
                    r['page']['coords'] = COORDS.get(it.get('src'), [])
                if it.get('linkpat'):
                    lp = re.compile(it['linkpat'], re.I)
                    r['page']['linksall'] = [l for l in LINKSALL.get(it.get('src'), []) if lp.search(l[0])][:it.get('linkmax', 200)]
                if it.get('dump'):
                    mw, last = [], -10**6
                    for m in MIL.finditer(raw):
                        if m.start() - last < 140:
                            continue
                        last = m.start()
                        mw.append(raw[max(0, m.start() - 220):m.end() + 320].replace('\n', ' '))
                        if len(mw) >= 14:
                            break
                    r['page']['milwin'] = mw
                if it.get('dump_rx'):
                    rxx = re.compile(it['dump_rx'], re.I)
                    mw2, last2 = [], -10**6
                    for m in rxx.finditer(raw):
                        if m.start() - last2 < it.get('dump_gap', 60):
                            continue
                        last2 = m.start()
                        mw2.append(raw[max(0, m.start() - it.get('dump_before', 160)):m.end() + it.get('dump_after', 200)].replace('\n', ' '))
                        if len(mw2) >= it.get('dump_n', 12):
                            break
                    r['page']['rxwin'] = mw2
        res[k] = r
    ok = sum(1 for r in res.values() if r.get('page', {}).get('ok'))
    mt = sum(1 for r in res.values() if r['geo'].get('match') == 'Match')
    print(f'DONE: {len(res)} addresses; geocoded {mt}; pages read OK {ok}', flush=True)
    json.dump(res, open(dst, 'w', encoding='utf-8'), ensure_ascii=False)


if __name__ == '__main__':
    main()
