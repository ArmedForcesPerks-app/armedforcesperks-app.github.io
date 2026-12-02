#!/usr/bin/env python3
"""
TEMPORARY research job, part 4: reads each new San Diego gym's offer page the way the monthly check
(tools/local-shops/recheck.py) does, and says whether its quote is found. Prints to the job log only.
"""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'tools', 'local-shops'))
import recheck  # noqa: E402

shops = [s for s in json.load(open(recheck.SHOPS, encoding='utf-8'))['shops'] if s['checked'] == '2026-12-01']
urls = sorted({s['source'] for s in shops})
texts = {u: recheck.page_text(u) for u in urls}
bad = 0
for s in shops:
    t = texts[s['source']]
    ok = t is not None and recheck.norm(s['quote']) in t
    bad += not ok
    print(f"{'FOUND    ' if ok else ('UNREADABLE' if t is None else 'NOT FOUND')} | {recheck.shop_key(s)} | {s['name']} | {s['source']}")
print(f'{len(shops) - bad} of {len(shops)} new shops: quote found on their page ({len(urls)} pages read)')
