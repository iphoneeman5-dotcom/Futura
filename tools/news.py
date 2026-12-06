"""Futura news: pulls finance and trading headlines plus this week's economic calendar into news.json.
Runs on GitHub every 20 minutes (free). Only uses the Python standard library."""
import email.utils
import html
import json
import re
import time
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

UA = {"User-Agent": "Mozilla/5.0 (Futura news; +https://iphoneeman5-dotcom.github.io/Futura/)"}
G = "https://news.google.com/rss/search?hl=en-US&gl=US&ceid=US:en&q="
FEEDS = [
    # (category, source label or None to read it from the item, url)
    ("markets", "CNBC", "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=20910258"),
    ("markets", "CNBC", "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=100003114"),
    ("markets", "MarketWatch", "https://feeds.content.dowjones.io/public/rss/mw_marketpulse"),
    ("markets", "MarketWatch", "https://feeds.content.dowjones.io/public/rss/mw_topstories"),
    ("markets", "Yahoo Finance", "https://feeds.finance.yahoo.com/rss/2.0/headline?s=%5EIXIC,NQ%3DF,%5EGSPC&region=US&lang=en-US"),
    ("markets", None, G + "%22Nasdaq+futures%22+OR+%22stock+futures%22+when:1d"),
    ("markets", None, G + "%22Federal+Reserve%22+OR+Powell+OR+CPI+OR+%22jobs+report%22+when:2d"),
    ("tech", "CNBC", "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=19854910"),
    ("tech", None, G + "Nvidia+OR+%22Jensen+Huang%22+when:1d"),
    ("tech", None, G + "Apple+OR+Tesla+OR+%22Elon+Musk%22+OR+Microsoft+OR+Meta+OR+OpenAI+OR+Anthropic+stock+when:1d"),
    ("trading", None, G + "%22prop+firm%22+futures+OR+%22Lucid+Trading%22+OR+Topstep+OR+Tradovate+when:7d"),
    ("trading", None, G + "%22day+traders%22+OR+%22futures+traders%22+OR+%22E-mini%22+OR+%22Nasdaq+100%22+when:2d"),
]
CAL = ["https://nfs.faireconomy.media/ff_calendar_thisweek.json"]
CAL_KEEP = {"USD"}
SKIP_SRC = {"variety", "rolling stone", "latenighter", "deadline", "tmz", "people", "e! news", "us weekly", "page six", "the wrap", "vulture", "hollywood reporter"}


def get(url, timeout=20):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def clean(s):
    s = html.unescape(re.sub(r"<[^>]+>", " ", s or ""))
    return re.sub(r"\s+", " ", s).strip()


def parse_rss(cat, src, raw):
    out = []
    root = ET.fromstring(raw)
    for it in root.iter("item"):
        title = clean(it.findtext("title"))
        link = (it.findtext("link") or "").strip()
        when = it.findtext("pubDate")
        source = src
        s_el = it.find("source")
        if s_el is not None and s_el.text:
            source = source or s_el.text.strip()
        if not source and " - " in title:            # Google News puts the outlet at the end of the title
            title, source = title.rsplit(" - ", 1)
        if source and title.endswith(" - " + source):
            title = title[: -len(source) - 3]
        try:
            ts = email.utils.parsedate_to_datetime(when).timestamp() if when else time.time()
        except Exception:
            ts = time.time()
        ascii_share = min(sum(c.isascii() for c in t) / max(1, len(t)) for t in (title, source or 'x'))
        if ascii_share < .9 or (source or "").lower() in SKIP_SRC:   # English, money news only
            continue
        if title and link:
            out.append({"t": title, "src": source or "News", "url": link, "ts": int(ts), "cat": cat})
    return out


def key(t):
    w = re.sub(r"[^a-z0-9 ]", "", t.lower()).split()
    return " ".join(w[:8])


def main():
    items, seen, errors = [], set(), []
    for cat, src, url in FEEDS:
        if url.startswith(G):
            time.sleep(4)   # Google News limits fast repeat requests
        try:
            for x in parse_rss(cat, src, get(url)):
                k = key(x["t"])
                if k in seen:
                    continue
                seen.add(k); items.append(x)
        except Exception as e:
            errors.append(f"{url[:90]}: {e}")
    now = time.time()
    items = [x for x in items if now - x["ts"] < 4 * 86400]
    items.sort(key=lambda x: x["ts"], reverse=True)
    per = {"markets": 30, "tech": 25, "trading": 20}
    keep, n = [], {}
    for x in items:
        n[x["cat"]] = n.get(x["cat"], 0) + 1
        if n[x["cat"]] <= per.get(x["cat"], 20):
            keep.append(x)
    cal = []
    for url in CAL:
        try:
            for e in json.loads(get(url)):
                if e.get("country") not in CAL_KEEP or e.get("impact") not in ("High", "Medium"):
                    continue
                ts = int(datetime.fromisoformat(e["date"]).timestamp())
                cal.append({"t": e.get("title", ""), "impact": e["impact"], "ts": ts, "forecast": e.get("forecast") or "",
                            "previous": e.get("previous") or "", "actual": e.get("actual") or ""})
        except Exception as e:
            errors.append(f"calendar: {e}")
    cal.sort(key=lambda x: x["ts"])
    out = {"updated": int(now), "items": keep, "calendar": cal, "errors": errors[:6]}
    old = None
    try:
        old = json.load(open("news.json"))
    except Exception:
        pass
    if not keep and old:          # every feed failed: keep the last good news instead of wiping it
        out["items"] = old.get("items", [])
    if not cal and old:
        out["calendar"] = old.get("calendar", [])
    json.dump(out, open("news.json", "w"), separators=(",", ":"))
    print(f"{len(out['items'])} headlines, {len(out['calendar'])} calendar events, {len(errors)} feed errors")
    for e in errors:
        print("  ", e)


if __name__ == "__main__":
    main()
