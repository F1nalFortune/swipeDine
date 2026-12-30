"""Reads each restaurant's own website for a real picture, menu items, hours and a phone number.

Nothing here is guessed. A website only counts once it shows it belongs to the restaurant, because old addresses get
taken over: crabshell.com now leads to a gambling site. Pictures belong to the restaurant, so only their links are saved, and none reach the app until the owner says yes.
"""
import html, io, json, re, threading, time, warnings
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urljoin, urlsplit
from urllib.robotparser import RobotFileParser

import requests
from bs4 import BeautifulSoup
from PIL import Image

from restaurant_tools import NOT_THEIR_SITE, SOCIAL, plain

warnings.filterwarnings("ignore")
AGENT = "SwipeDineBot/0.1 (restaurant listings; reads public pages once)"
WAIT = (6, 12)  # seconds to connect, seconds to answer
TAKEN_OVER = re.compile(r"casino|slot gacor|\bslots?\b|togel|\bjudi\b|sportsbook|baccarat|jackpot|\bbetting\b|viagra|cialis|escort|หวย|บาคาร่า|สล็อต|แทง|博彩|娱乐城", re.I)
PARKED = re.compile(r"domain (name )?(is |may be )?for sale|buy this domain|this domain has expired|parked free|account (has been )?suspended|website (is )?coming soon|future home of", re.I)
SKIP_IMAGE = re.compile(r"sprite|favicon|\bicon|icons?[/_-]|badge|pixel|spacer|loading|placeholder|avatar|award|tripadvisor|yelp|grubhub|doordash|ubereats|uber-eats|opentable|app-?store|google-?play|"
                        r"facebook|instagram|gift-?card|payment|visa|map[._-]|staticmap|arrow|button|coming-?soon|default[._-]", re.I)
MENU_LINK = re.compile(r"menu|dinner|lunch|brunch|food|pizza|entree|appetizer", re.I)
NOT_A_DISH = re.compile(r"gift|delivery|minimum|catering|deposit|shipping|subtotal|total|\btax\b|\btip\b|coupon|\boff\b|save|special offer|per person|parking|cover charge|reserv|membership|"
                        r"add to|order now|cart|copyright|hours|phone|^(small|medium|large|half|full|whole|cup|bowl|glass|bottle|pint|quart|side|add|extra|with|each|lunch|dinner|sm|md|lg|\d+.*(inch|\"|oz|pc|pcs|pieces?))$", re.I)
MONEY = re.compile(r"^\s*(?:\$\s?(\d{1,3}(?:\.\d{2})?)|(\d{1,3}\.\d{2}))\s*\+?\s*$")
STREET_TYPES = {"street", "st", "avenue", "ave", "road", "rd", "north", "south", "east", "west", "n", "s", "e", "w"}
FOOD_TYPES = {"Restaurant", "FoodEstablishment", "CafeOrCoffeeShop", "BarOrPub", "Bakery", "FastFoodRestaurant", "IceCreamShop", "Brewery", "Winery", "LocalBusiness", "NightClub", "Store"}

_robots, _lock = {}, threading.Lock()


def get(url, limit=3_000_000, **headers):
    """Downloads a page or picture, stopping at a size limit."""
    with requests.get(url, timeout=WAIT, stream=True, headers={"User-Agent": AGENT, "Accept-Language": "en-US,en", **headers}) as r:
        r.raise_for_status()
        body, start = b"", time.time()
        for part in r.iter_content(65_536):
            body += part
            if len(body) > limit or time.time() - start > 25:
                break
        return r.url, r.headers.get("Content-Type", ""), body, r.encoding


def allowed(url):
    """Follows the site's robots.txt, the file where owners say what may be read automatically."""
    p = urlsplit(url)
    root = f"{p.scheme}://{p.netloc}"
    with _lock:
        rules = _robots.get(root)
    if rules is None:
        rules = RobotFileParser()
        try:
            r = requests.get(root + "/robots.txt", timeout=WAIT, headers={"User-Agent": AGENT})
            rules.parse(r.text.splitlines() if r.ok and "html" not in r.headers.get("Content-Type", "") else [])
        except requests.RequestException:
            rules.parse([])
        with _lock:
            _robots[root] = rules
    return rules.can_fetch("SwipeDineBot", url)


def page(url):
    if not allowed(url):
        raise PermissionError("the site asks not to be read automatically")
    where, kind, body, enc = get(url)
    if "html" not in kind:
        raise ValueError("not a web page")
    return where, BeautifulSoup(body, "html.parser", from_encoding=None if not enc or enc.lower() == "iso-8859-1" else enc)


def site(url):
    """'https://www.order.example.com/x' -> 'example.com'"""
    parts = (urlsplit(url).hostname or "").lower().split(".")
    return ".".join(parts[-2:])


def facts(soup):
    """Every item in the page's schema.org data, the machine-readable part sites publish for search engines."""
    found = []

    def walk(x):
        if isinstance(x, list):
            for y in x: walk(y)
        elif isinstance(x, dict):
            if x.get("@type"): found.append(x)
            for y in x.values(): walk(y)
    for tag in soup.find_all("script", type=re.compile("ld\\+json", re.I)):
        try:
            walk(json.loads(tag.string or tag.get_text(), strict=False))
        except (ValueError, TypeError, RecursionError):
            pass
    return found


types = lambda x: set(x["@type"] if isinstance(x.get("@type"), list) else [x.get("@type")])


def words_on(soup):
    copy = BeautifulSoup(str(soup), "html.parser")
    for t in copy(["style", "noscript", "template"]): t.decompose()
    for t in copy("script"):
        if "ld+json" not in str(t.get("type")): t.decompose()
    return copy.get_text(" ", strip=True)


def is_theirs(place, start, end, soup):
    """(True, why) if this page belongs to the restaurant, or (False, why not)."""
    title = soup.title.get_text(" ", strip=True) if soup.title else ""
    meta = " ".join(m.get("content") or "" for m in soup.find_all("meta"))
    text = f"{title} {meta} {words_on(soup)}"
    if len(TAKEN_OVER.findall(text)) >= 3:
        return False, "taken over by another site"
    if PARKED.search(text[:3000]) and len(text) < 6000:
        return False, "parked or suspended"
    flat, name = f" {plain(text)} ", plain(place["name"])
    host = re.sub(r"[^a-z0-9]", "", site(end).rsplit(".", 1)[0])
    generic = {"the", "restaurant", "and", "of", "bar", "grill", "cafe", "pizza", "deli", "stamford", "ct", "kitchen", "a", "at", "in", "pizzeria", "diner"}
    key = [w for w in name.split() if w not in generic] or name.split()
    named = f" {name} " in flat or all(f" {w} " in flat for w in key) or "".join(key) in host
    if not named:
        return False, "doesn't mention the restaurant"
    if place.get("chain") and "".join(key)[:7] in host:
        return True, "the chain's own site"
    street = [w for w in plain(place.get("address")).split() if w not in STREET_TYPES]
    if len(street) >= 2 and re.search(rf" {street[0]} (?:\w+ ){{0,2}}?{re.escape(street[1])} ", flat):
        return True, "shows the address"
    if plain(place["town"]) in flat and site(start) == site(end):
        return True, "names the restaurant and town"
    return False, "can't tell it's this restaurant"


def as_links(x):
    if isinstance(x, str): return [x]
    if isinstance(x, dict): return as_links(x.get("url") or x.get("contentUrl"))
    if isinstance(x, list): return [u for y in x for u in as_links(y)]
    return []


def pictures(soup, base, data):
    """Links to the page's likely best pictures, best first."""
    links = [u for d in data if types(d) & FOOD_TYPES for u in as_links(d.get("image"))]
    links += [m.get("content") for m in soup.find_all("meta") if (m.get("property") or m.get("name") or "").lower() in ("og:image", "og:image:secure_url", "twitter:image", "twitter:image:src")]
    for i in soup.find_all("img"):
        sized = [(int(n), u) for u, n in re.findall(r"(\S+)\s+(\d+)w", i.get("srcset") or i.get("data-srcset") or "") if int(n) <= 2000]
        src = max(sized)[1] if sized else i.get("data-src") or i.get("data-lazy-src") or i.get("src")
        try: small = int(re.sub(r"\D.*", "", i.get("width") or "999")) < 300
        except ValueError: small = False
        if not small and not re.search(r"logo", f'{i.get("alt")} {i.get("class")}', re.I): links.append(src)
    links += [html.unescape(u) for t in soup.find_all(style=re.compile("background")) for u in re.findall(r"url\(['\"]?([^'\")]+)", t["style"])]
    out = []
    for u in links:
        if not u or u.startswith("data:"): continue
        u = urljoin(base, u.strip().replace(" ", "%20"))
        u = re.sub(r"^http:", "https:", u)  # iPhones only load pictures over https
        if u.startswith("https:") and u not in out and not SKIP_IMAGE.search(urlsplit(u).path): out.append(u)
    return out[:14]


def look(url):
    """Opens a picture to check it's real and big enough. Returns its size, and whether it's a photo or a logo."""
    where, kind, body, _ = get(url, 8_000_000)
    img = Image.open(io.BytesIO(body))
    w, h = img.size
    if w < 480 or h < 300 or not 0.45 <= w / h <= 2.9:
        return None
    img.draft("RGB", (256, 256))
    img = img.convert("RGBA")
    small = Image.new("RGBA", img.size, "white")
    small.alpha_composite(img)
    small = small.convert("RGB").resize((64, 64))
    tones = sorted((n for n, _ in small.quantize(24).getcolors()), reverse=True)
    grays = small.convert("L").resize((9, 8))
    px = list(grays.getdata())
    mark = "".join("1" if px[r * 9 + c] > px[r * 9 + c + 1] else "0" for r in range(8) for c in range(8))
    if tones[0] > 64 * 64 * 0.97:
        return None  # one flat color
    flat = tones[0] > 64 * 64 * 0.45 or re.search(r"logo", urlsplit(url).path, re.I)
    return {"url": url, "w": w, "h": h, "kind": "logo" if flat else "photo", "mark": mark}


def tidy(s, most=70):
    s = " ".join(html.unescape(BeautifulSoup(str(s or ""), "html.parser").get_text(" ")).split()).strip(" .-–—:*•|")
    s = s.title() if s.isupper() else s
    return s if 3 <= len(s) <= most and re.search(r"[A-Za-z]{3}", s) and not NOT_A_DISH.search(s) else None


def money(x):
    m = re.search(r"\d{1,3}(?:\.\d{1,2})?", str(x or "").replace(",", ""))
    return round(float(m.group()), 2) if m and 0 < float(m.group()) < 300 else None


def published_menu(data):
    """Menu items from the site's schema.org data."""
    out = []
    for d in data:
        if "MenuItem" in types(d):
            offer = d.get("offers")
            offer = offer[0] if isinstance(offer, list) and offer else offer
            name = tidy(d.get("name"))
            if name: out.append({"name": name, "price": money(offer.get("price")) if isinstance(offer, dict) else None})
    return out


def written_menu(soup):
    """Menu items from the page itself. Keeps a price only when it sits in a box with exactly one dish."""
    out = []
    for t in soup(["script", "style", "noscript", "nav", "footer", "header", "form"]): t.decompose()
    for node in soup.find_all(string=MONEY):
        box = node.parent
        for _ in range(5):
            if box is None or box.name in ("body", "html", "main", "section"): break
            lines = [x.strip() for x in box.find_all(string=True) if x.strip()]
            if sum(bool(MONEY.match(x)) for x in lines) != 1: break
            words = [x for x in lines if not MONEY.match(x) and x not in ("$", "|", "-", "–", "...")]
            if words:
                name = tidy(words[0], 55)
                if name and len(" ".join(words)) < 450: out.append({"name": name, "price": money(node)})
                break
            box = box.parent
    return out if len(out) >= 4 else []


def no_repeats(items):
    seen, out = set(), []
    for i in items:
        k = plain(i["name"])
        if k and k not in seen:
            seen.add(k)
            out.append(i)
    return out


DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]


def clock(t):
    m = re.match(r"(\d{1,2}):(\d{2})", str(t or ""))
    if not m: return None
    h = int(m.group(1)) % 24
    return f"{h % 12 or 12}:{m.group(2)} {'AM' if h < 12 else 'PM'}"


def details(place, data):
    """Hours, phone, price level and social pages, only as the restaurant publishes them."""
    out = {}
    for d in data:
        if not types(d) & FOOD_TYPES: continue
        where = json.dumps(d.get("address") or "").lower()
        if where != '""' and place["town"].lower() not in where: continue  # another branch
        phone = re.sub(r"\D", "", str(d.get("telephone") or ""))[-10:]
        if len(phone) == 10: out.setdefault("phone", f"({phone[:3]}) {phone[3:6]}-{phone[6:]}")
        if re.fullmatch(r"\${1,4}", str(d.get("priceRange") or "").strip()): out.setdefault("price", len(d["priceRange"].strip()))
        spec, week = d.get("openingHoursSpecification"), {}
        for s in spec if isinstance(spec, list) else [spec] if spec else []:
            if not isinstance(s, dict) or s.get("validFrom"): continue
            a, b = clock(s.get("opens")), clock(s.get("closes"))
            for day in s.get("dayOfWeek") if isinstance(s.get("dayOfWeek"), list) else [s.get("dayOfWeek")]:
                day = str(day).rsplit("/", 1)[-1]
                if day in DAYS and a and b: week.setdefault(day, []).append("Open 24 hours" if a == b else f"{a} – {b}")
        if len(week) >= 4: out.setdefault("hours", [f"{x}: {', '.join(dict.fromkeys(week.get(x, ['Closed'])))}" for x in DAYS])
    return out


def visit(place, want_pictures=True):
    """Everything one restaurant's site offers. Never raises: "status" says what happened."""
    start = place["website"]
    got = {"website": start, "status": "ok", "photos": [], "menu": [], "menuUrl": None}
    try:
        try: end, soup = page(start)
        except (requests.RequestException, ValueError):
            if not start.startswith("http:"): raise
            end, soup = page("https:" + start[5:])
        yes, why = is_theirs(place, start, end, soup)
        got["why"] = why
        if not yes:
            got["status"] = "not theirs"
            return got
        got["site"] = (urlsplit(end).hostname or "").replace("www.", "")
        data = facts(soup)
        about = [d.get("description") for d in data if types(d) & FOOD_TYPES] + [m.get("content") for m in soup.find_all("meta") if (m.get("name") or m.get("property") or "").lower() in ("description", "og:description")]
        got["about"] = next((" ".join(html.unescape(a).split())[:300] for a in about if isinstance(a, str) and len(a) > 40), None)  # for your research, never shown in the app
        got.update(details(place, data))
        links = [urljoin(end, a["href"]) for a in soup.find_all("a", href=True)]
        labeled = [(urljoin(end, a["href"]).split("#")[0], a.get_text(" ", strip=True)) for a in soup.find_all("a", href=True)]
        got["social"] = next((u for u in sorted(links, key=lambda u: "instagram" not in u) if SOCIAL.search(u) and not re.search(r"shar|/p/|intent|plugins", u) and len(urlsplit(u).path) > 2), None)
        menus = [u for u, t in labeled if u.startswith("http") and (re.search("menu", f"{t} {urlsplit(u).path}", re.I) or (MENU_LINK.search(t) and len(t) < 25)) and not NOT_THEIR_SITE.search(u) and not SOCIAL.search(u)]
        menus = sorted(dict.fromkeys(menus), key=lambda u: not re.search("menu", u, re.I))
        got["menuUrl"] = next(iter(menus), None)

        shots = pictures(soup, end, data)
        items = published_menu(data) or written_menu(soup)
        for u in [m for m in menus if site(m) == site(end) and not re.search(r"\.(pdf|jpe?g|png)$", urlsplit(m).path, re.I) and m.rstrip("/") != end.rstrip("/")][:4]:
            if len(items) >= 12: break
            time.sleep(0.5)  # go easy on small sites
            try: at, more = page(u)
            except (requests.RequestException, ValueError, PermissionError): continue
            data = facts(more)
            shots += [x for x in pictures(more, at, data) if x not in shots]
            fresh = published_menu(data) or written_menu(more)
            if fresh and not items: got["menuUrl"] = u
            items += fresh
        got["menu"] = no_repeats(items)[:40]

        if want_pictures:
            for u in shots[:16]:
                try: shot = look(u)
                except Exception: continue
                if shot: got["photos"].append(shot)
                if sum(p["kind"] == "photo" for p in got["photos"]) >= 3: break
            got["photos"].sort(key=lambda p: p["kind"] == "logo")
    except PermissionError as e:
        got.update(status="asked not to", why=str(e))
    except Exception as e:
        got.update(status="didn't load", why=type(e).__name__)
    return got


def drop_shared(results):
    """Removes pictures that turn up on several unrelated sites. Those are a website builder's stock photos, not the restaurant's."""
    where = {}
    for r in results.values():
        for p in r.get("photos", []): where.setdefault(p["mark"], set()).add(site(r["website"]))
    gone = 0
    for r in results.values():
        keep = [p for p in r.get("photos", []) if len(where[p["mark"]]) < 3]
        gone += len(r.get("photos", [])) - len(keep)
        r["photos"] = keep
    return gone


def visit_all(places, save, done=None, workers=12):
    """Visits every site, saving as it goes, so stopping halfway loses nothing."""
    done = dict(done or {})
    todo = [p for p in places if p["website"] and p["source_id"] not in done]
    start = time.time()
    with ThreadPoolExecutor(workers) as pool:
        for n, (p, r) in enumerate(zip(todo, pool.map(visit, todo)), 1):
            done[p["source_id"]] = r
            if n % 10 == 0 or n == len(todo):
                save(done)
                print(f"\r{time.time() - start:>4.0f} seconds: {n} of {len(todo)} websites", end="", flush=True)
    print()
    return done
