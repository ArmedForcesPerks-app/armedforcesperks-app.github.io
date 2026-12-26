#!/usr/bin/env python3
"""TEMPORARY research job (never merged into main): for each candidate address (research-pins/in.json)
  1. finds its position with the U.S. Census Bureau's free batch geocoder,
  2. reads the business's own offer page the way tools/local-shops/recheck.py reads it (robots.txt honored,
     one request at a time per website, 1.5 s pause) and lists the sentences that name the military offer,
  3. checks that each literal quote saved in the deal row is on the page, and whether the street shows on the page.
Writes research-pins/out.json. Usage: python3 research-pins/job.py in.json out.json [--pages-only|--geo-only]"""
import csv, concurrent.futures as cf, io, json, os, re, sys, time, urllib.parse, urllib.request, uuid

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'tools', 'local-shops'))
import recheck as R  # noqa: E402

GEO_URL = 'https://geocoding.geo.census.gov/geocoder/locations/addressbatch'
UA = R.UA

MIL = re.compile(r"\b(military|veterans?|active[- ]duty|active military|service ?members?|armed forces|dd[- ]?214|troops?|first responders?|heroes?)\b", re.I)
OFFER = re.compile(r"(%|\$\s?\d|\bdiscounts?\b|\boff\b|\bsave\b|\bsavings?\b|\bfree\b|\bspecial\b|\bhalf\b|\brates?\b|\bwaive|\bcomplimentary|\bperks?\b|\bbenefits?\b|\breduced|\bprice|\bdeals?\b)", re.I)
NEG = re.compile(r"\b(no longer|not currently|do not offer|don't offer|does not offer|doesn't offer|not offer|unable to offer|discontinued|have ended|has ended|expired|cannot offer|can't offer|sorry)\b", re.I)
BOT = re.compile(r"(just a moment|checking your browser|access denied|enable javascript|verify you are human|attention required|request rejected|are you a robot|pardon our interruption)", re.I)
NUM = re.compile(r"\d+(?:\.\d+)?\s?%|\$\s?\d+(?:\.\d{2})?")


def geocode(items, size=250):
    out = {}
    for i in range(0, len(items), size):
        chunk = items[i:i + size]
        buf = io.StringIO()
        w = csv.writer(buf)
        for it in chunk:
            w.writerow([it['k'], it['street'], it['city'], it['state'], it['zip']])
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


def raw_text(url):
    """(raw visible text, error). Same reader as recheck.py."""
    try:
        if not R.allowed(url):
            return None, 'robots'
        p = R.Text()
        p.feed(R.get(url))
        return re.sub(r'\s+', ' ', ' '.join(p.out)).strip(), None
    except Exception as e:  # noqa: BLE001
        return None, f'{type(e).__name__}: {str(e)[:80]}'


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


def read_all(items):
    urls = sorted({it['src'] for it in items})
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
    items = json.load(open(src, encoding='utf-8'))
    geo = {} if mode == '--pages-only' else geocode(items)
    pages = {} if mode == '--geo-only' else read_all(items)
    res = {}
    stats = {}
    for it in items:
        k = it['k']
        r = {'geo': geo.get(k, {'match': 'none'})}
        raw, err = pages.get(it['src'], (None, 'not read'))
        if mode != '--geo-only':
            if raw is None:
                r['page'] = {'ok': False, 'err': err}
            else:
                nt = R.norm(raw)
                hits = [q for q in it['quotes'] if R.norm(q) and R.norm(q) in nt]
                cands = candidates(raw, it['summary'])
                negs = [m.group(0) for m in re.finditer(r"[^.!?|]{0,120}\b(?:military|veterans?)\b[^.!?|]{0,120}", raw, re.I) if NEG.search(m.group(0))][:2]
                r['page'] = {'ok': True, 'len': len(raw), 'bot': bool(BOT.search(raw[:600])), 'mil': len(MIL.findall(raw)),
                             'quote_hits': hits, 'cands': cands, 'neg': negs, 'street_on_page': street_on_page(it['street'], nt),
                             'city_on_page': R.norm(it['city']) in nt}
        res[k] = r
    ok = sum(1 for r in res.values() if r['page'].get('ok'))
    mt = sum(1 for r in res.values() if r['geo'].get('match') == 'Match')
    print(f'DONE: {len(res)} addresses; geocoded {mt}; pages read OK {ok}', flush=True)
    json.dump(res, open(dst, 'w', encoding='utf-8'), ensure_ascii=False)


if __name__ == '__main__':
    main()
