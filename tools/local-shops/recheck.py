#!/usr/bin/env python3
"""
Re-reads each local shop's offer page (tools/local-shops/shops.json) and records whether the offer
sentence is still there, so the map stops showing an offer the business no longer advertises.
Polite: honors robots.txt, reads each page once, one request at a time per website, with a pause.

Writes data/local-shops-status.json:
  {"checked": "YYYY-MM-DD", "shops": {"<key>": {"seen": "YYYY-MM-DD" or null, "misses": N}}}
where <key> is the shop's OpenStreetMap ID ("osm"), or its own "id" (addr:...) if it isn't on OpenStreetMap.
Shops listed in removed.json (taken off the map on purpose) are skipped: not read, not recorded.
"misses" counts monthly checks in a row that didn't find the sentence (or couldn't read the page);
the store-list build leaves a shop off the map at 2.

A check less than 20 days after the last one is skipped (so a second run in the same month can't
count a miss twice), unless --force. If most pages can't be read at all (a network problem on our
side, not the shops'), nothing is recorded and the next run tries again.

Usage: python3 tools/local-shops/recheck.py [--force]
"""
import concurrent.futures as cf, datetime, html, json, os, re, socket, sys, threading, time, unicodedata, zlib
import urllib.error, urllib.parse, urllib.request, urllib.robotparser
from html.parser import HTMLParser

HERE = os.path.dirname(os.path.abspath(__file__))
SHOPS = os.path.join(HERE, 'shops.json')
REMOVED = os.path.join(HERE, 'removed.json')
STATUS = os.path.join(HERE, '..', '..', 'data', 'local-shops-status.json')
UA = 'ArmedForcesPerks-discount-check/1.0 (+https://armedforcesperks.com/contact.html)'
TIMEOUT = 20
PAUSE = 1.5
# A site that rate-limits us gets a slower pace and its pages are read on a thread of their own, so the long wait
# doesn't hold up the other sites. After its first 403 or 429 in a run its remaining pages are left unread (they
# count as unreadable, like any page that can't be read) instead of asking again. Booksy refused 340 pages read
# 1.5 seconds apart on 12 threads (Dec 27, 2026). Read 8 seconds apart on one thread it answered all 363 pages in
# one run, then refused the first page of a later run. About 340 Booksy pages at 8 seconds take 45 to 50 minutes.
SLOW_PAUSE = {'booksy.com': 8.0}
MAX_BYTES = 3_000_000
MIN_DAYS = 20
socket.setdefaulttimeout(TIMEOUT)


class Text(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.skip, self.out = 0, []

    def handle_starttag(self, tag, attrs):
        if tag in ('script', 'style', 'noscript', 'template', 'svg'):
            self.skip += 1
        elif tag == 'meta':
            a = dict(attrs)
            if (a.get('name') or a.get('property') or '').lower() in ('description', 'og:description'):
                self.out.append(' ' + (a.get('content') or '') + ' ')
        else:
            self.out.append(' ')

    def handle_endtag(self, tag):
        if tag in ('script', 'style', 'noscript', 'template', 'svg'):
            self.skip = max(0, self.skip - 1)

    def handle_data(self, data):
        if not self.skip:
            self.out.append(data)


def norm(s):
    """Lowercase letters, digits, % and $ only, so quotes, dashes and accents don't matter."""
    s = unicodedata.normalize('NFKD', html.unescape(s))
    s = ''.join(ch for ch in s if not unicodedata.combining(ch)).lower()
    return re.sub(r'\s+', ' ', re.sub(r'[^a-z0-9%$]+', ' ', s)).strip()


_lock, _next, _refused = threading.Lock(), {}, set()


def slow_host(host):
    """The SLOW_PAUSE site this host belongs to, or None."""
    host = (host or '').lower()
    return next((h for h in SLOW_PAUSE if host == h or host.endswith('.' + h)), None)


def polite(host):
    key = slow_host(host) or host
    with _lock:
        now = time.time()
        wait = max(0.0, _next.get(key, 0) - now)
        _next[key] = max(now, _next.get(key, 0)) + SLOW_PAUSE.get(key, PAUSE)
    if wait:
        time.sleep(wait)


def unpack(raw, encoding=''):
    """A page a server sends compressed (gzip or deflate) even though we never ask for it is unpacked here, to at most
    MAX_BYTES, so it is read as text. Left packed, its bytes read as garbage and the offer counted as gone (the three
    One Hour Heating & Air Conditioning pages, Dec 29, 2026). Anything else is returned as it came."""
    enc = (encoding or '').strip().lower()
    try:
        if raw[:2] == b'\x1f\x8b' or enc in ('gzip', 'x-gzip'):
            return zlib.decompressobj(16 + zlib.MAX_WBITS).decompress(raw, MAX_BYTES)
        if enc == 'deflate':
            try:
                return zlib.decompressobj().decompress(raw, MAX_BYTES)
            except zlib.error:
                return zlib.decompressobj(-zlib.MAX_WBITS).decompress(raw, MAX_BYTES)
    except zlib.error:
        pass
    return raw


def get(url):
    host = urllib.parse.urlsplit(url).hostname or ''
    slow = slow_host(host)
    if slow in _refused:
        raise RuntimeError(f'{slow} refused an earlier request in this run')
    polite(host)
    if slow in _refused:  # refused while this page waited its turn
        raise RuntimeError(f'{slow} refused an earlier request in this run')
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': 'text/html,*/*;q=0.5', 'Accept-Language': 'en-US,en;q=0.8'})
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            raw = unpack(r.read(MAX_BYTES), r.headers.get('Content-Encoding'))
            return raw.decode(r.headers.get_content_charset() or 'utf-8', 'replace')
    except urllib.error.HTTPError as e:
        if slow and e.code in (403, 429):
            _refused.add(slow)
        raise


_robots = {}


def allowed(url):
    base = '{0.scheme}://{0.netloc}'.format(urllib.parse.urlsplit(url))
    with _lock:
        rp = _robots.get(base)
    if rp is None:
        rp = urllib.robotparser.RobotFileParser()
        try:
            rp.parse(get(base + '/robots.txt').splitlines())
        except Exception:
            rp.parse([])  # no robots.txt (or unreadable): allowed
        with _lock:
            _robots[base] = rp
    return rp.can_fetch(UA, url)


def page_text(url):
    """Normalized visible text of the page, or None if it can't be read."""
    try:
        if not allowed(url):
            return None
        p = Text()
        p.feed(get(url))
        return norm(' '.join(p.out))
    except Exception:
        return None


def shop_key(s):
    """The key a shop goes by: its OpenStreetMap ID, or its own addr: ID if it isn't on OpenStreetMap (same as build.mjs)."""
    return s.get('osm') or s['id']


def removed_keys():
    """Keys of the shops taken off the map on purpose (removed.json). They are never read or recorded here, so a good offer page can't put one back."""
    try:
        return {shop_key(r) for r in json.load(open(REMOVED, encoding='utf-8'))['shops']}
    except (OSError, ValueError, KeyError):
        return set()


def live_shops(shops, removed):
    """The shops still on the list, without the ones taken off the map on purpose."""
    return [s for s in shops if shop_key(s) not in removed]


def main():
    shops = live_shops(json.load(open(SHOPS, encoding='utf-8'))['shops'], removed_keys())
    try:
        saved = json.load(open(STATUS, encoding='utf-8'))
    except (OSError, ValueError):
        saved = {}
    old = saved.get('shops', {})
    today = datetime.date.today()
    try:
        last = datetime.date.fromisoformat(saved.get('checked', ''))
    except ValueError:
        last = None
    if last and (today - last).days < MIN_DAYS and '--force' not in sys.argv[1:]:
        print(f'Local shop offers were checked on {last}; the next check is due {last + datetime.timedelta(days=MIN_DAYS)}.')
        return
    today = today.isoformat()
    urls = sorted({s['source'] for s in shops})
    slow_urls = [u for u in urls if slow_host(urllib.parse.urlsplit(u).hostname)]
    other_urls = [u for u in urls if u not in set(slow_urls)]
    with cf.ThreadPoolExecutor(12) as ex, cf.ThreadPoolExecutor(1) as slow_ex:
        slow_futs = {u: slow_ex.submit(page_text, u) for u in slow_urls}
        texts = dict(zip(other_urls, ex.map(page_text, other_urls)))
        texts.update({u: f.result() for u, f in slow_futs.items()})
    unreadable = sum(1 for u in urls if texts[u] is None)
    if urls and unreadable * 2 > len(urls):
        print(f'{unreadable} of {len(urls)} offer pages could not be read at all; that looks like a network problem here, '
              'so nothing was recorded. The next run will try again.')
        return
    out, gone = {}, []
    for s in shops:
        key = shop_key(s)
        text = texts.get(s['source'])
        prev = old.get(key, {})
        if text is not None and norm(s['quote']) in text:
            out[key] = {'seen': today, 'misses': 0}
        else:
            out[key] = {'seen': prev.get('seen') or s.get('checked'), 'misses': int(prev.get('misses', 0)) + 1}
            gone.append(f"{s['name']} ({key}): {'page not readable' if text is None else 'offer sentence not found'}, {out[key]['misses']} check(s) in a row")
    os.makedirs(os.path.dirname(STATUS), exist_ok=True)
    with open(STATUS, 'w', encoding='utf-8') as f:
        json.dump({'checked': today, 'shops': dict(sorted(out.items()))}, f, indent=1, sort_keys=True)
        f.write('\n')
    print(f'{len(shops) - len(gone)} of {len(shops)} local shop offers still on their websites.')
    for g in gone:
        print(' -', g)


if __name__ == '__main__':
    main()
