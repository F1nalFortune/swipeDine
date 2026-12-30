"""The three spreadsheets you review, and the checks the QA notebook runs.

data/open_check.csv      Is it still open?
data/why_people_go.csv   Why people go, and the picture that shows it
data/qa_covers.csv       Which covers pass, and which to draw again

Edit them in Excel, Numbers or VS Code, or with set_open, set_why and set_cover. Running anything again keeps your answers.
"""
import csv, datetime, hashlib, html, io, os, random, shutil, secrets, signal, subprocess, sys, threading, webbrowser
from collections import defaultdict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, quote_plus, urlsplit

from restaurant_tools import *

COVERS, QA_COVERS, QA_LOG = ROOT / "assets" / "covers", DATA / "qa_covers.csv", DATA / "qa_log.csv"
OPEN_COLS = ["open", "name", "address", "cuisine", "in_app", "guess", "note", "source", "look_it_up", "source_id"]
WHY_COLS = ["name", "address", "cuisine", "why", "known_for", "status", "fact", "source", "source_type", "picture", "colors", "picture_from", "all_locations", "their_words", "id"]
COVER_COLS = ["name", "verdict", "note", "by", "image", "id"]
MALLS = {"230 tresser boulevard", "100 greyrock place", "1980 west main"}  # many places really do share these


def read(path):
    if not path.exists(): return []
    with path.open(encoding="utf-8-sig", newline="") as f: return [{k: (v or "").strip() for k, v in r.items() if k} for r in csv.DictReader(f)]


def write(path, rows, cols):
    with path.open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, cols, extrasaction="ignore", restval="")
        w.writeheader()
        w.writerows(rows)


def app():
    """The restaurants in the app right now."""
    return json.loads(need(APP_FILES[0], "05_publish_restaurants_to_app.ipynb").read_text(encoding="utf-8"))["restaurants"]


def number(source_id):
    return 100_000 + int(hashlib.sha256(source_id.encode()).hexdigest()[:12], 16) % 2_000_000_000  # the same place always gets the same number


def street(address):
    k = address_key(address, "x")
    return k[0] if k else None


def pick(rows, name):
    """The rows whose name or ID matches. Stops if nothing does."""
    hits = [r for r in rows if name == r.get("id") or plain(name) == plain(r["name"])] or [r for r in rows if plain(name) in plain(r["name"])]
    if not hits: raise ValueError(f"Nothing matches {name!r}. Check the spelling.")
    return hits


# ---- Is it still open? ----

def city_list():
    """Stamford's own inspection records, if you have them: [{name, address, date}], newest visit per place.

    Save the file the city sends you as data/raw/stamford_inspections.csv. It needs columns for the name, address and date.
    """
    if not CITY_LIST.exists(): return []
    raw = CITY_LIST.read_bytes()
    text = raw.decode("utf-16" if raw[:2] in (b"\xff\xfe", b"\xfe\xff") else "utf-8-sig", errors="replace")
    rows = list(csv.DictReader(io.StringIO(text), delimiter="\t" if "\t" in text.split("\n")[0] else ","))
    col = lambda *words: next((c for w in words for c in (rows[0] if rows else {}) if c and w in c.lower()), None)
    name, address, date, kind = col("establishment name", "name"), col("address"), col("inspection date", "date"), col("type")
    if not (name and address and date): raise SystemExit("stamford_inspections.csv needs columns for the name, address and inspection date.")
    newest = {}
    for r in rows:
        if kind and re.search("cosmet|barber|salon", r[kind] or "", re.I): continue
        try: day = pd_date(r[date])
        except ValueError: continue
        where = (r[address] or "").split(",")[0]
        k = plain(r[name]), street(where)
        if k not in newest or day > newest[k]["date"]: newest[k] = {"name": r[name].strip(), "address": where, "date": day}
    return list(newest.values())


def pd_date(s):
    for f in ("%m/%d/%Y", "%Y-%m-%d", "%m/%d/%y"):
        try: return datetime.datetime.strptime(str(s).strip().split(" ")[0], f).date()
        except ValueError: pass
    raise ValueError(s)


def on_city_list(name, address, visits):
    """The city's newest visit to this place, or None. The street has to match, and so does the name, allowing for spelling."""
    spot = street(address)
    hits = [v for v in visits if spot and street(v["address"]) == spot and same_place(name, v["name"], set())]
    return max(hits, key=lambda v: v["date"]) if hits else None


def missing_from_app():
    """Places the city has inspected in the last two years that aren't in the app."""
    rs, since = app(), datetime.date.today() - datetime.timedelta(days=730)
    skip = re.compile(r"school|hospital|church|daycare|day care|child|nursing|senior|ymca|academy|stop & shop|cvs|walgreens|gas|market|flik|camp\b", re.I)
    return [v for v in sorted(city_list(), key=lambda v: v["date"], reverse=True) if v["date"] >= since and not skip.search(v["name"])
            and not any(street(r["address"]) == street(v["address"]) and same_place(r["name"], v["name"], set()) for r in rs)]


def answers():
    """Your yes and no answers, for notebook 02: by listing, and closed places by name and address so a second copy can't sneak back in."""
    rows = [r for r in read(OPEN_CHECK) if r["open"].lower() in ("yes", "no")]
    return {r["source_id"]: {**r, "open": r["open"].lower()} for r in rows}, {(plain(r["name"]), street(r["address"])) for r in rows if r["open"].lower() == "no"}


def build_open_list():
    """Lists every place that needs a yes or no: ones Overture can't confirm, and ones in the app that share an address."""
    old = {r["source_id"]: r for r in read(OPEN_CHECK)}
    here, names, towns = defaultdict(list), set(), {plain(t) for t in LAUNCH_TOWNS}
    current = {r["id"]: r for r in app()}
    for r in current.values():
        here[street(r["address"])].append(r["name"])
        names.add(plain(r["name"]))
    permits = {street(p.get("address")) for p in json.loads(RAW_PERMITS.read_text(encoding="utf-8"))} if RAW_PERMITS.exists() else set()
    visits, rows = city_list(), []
    for r in json.loads(need(RAW_PLACES, "01_ingest_restaurant_listings.ipynb").read_text(encoding="utf-8")):
        a = (r.get("addresses") or [{}])[0] or {}
        if towns and plain(a.get("locality")) not in towns and r["id"] not in old: continue
        raw_name, tax = ((r.get("names") or {}).get("primary") or "").strip(), r.get("taxonomy") or {}
        name, spot = tidy_name(raw_name), street(a.get("freeform"))
        used = current.get(number(r["id"]))
        sources = sorted({s["dataset"] for s in r.get("sources") or [] if s.get("dataset")})
        kind = cuisine_of(name, tax)
        others = [n for n in here.get(spot, []) if spot and plain(n) != plain(name)]
        if used:
            if not others or spot in MALLS:
                if r["id"] not in old: continue
            guess = "Shares an address with " + ", ".join(others[:3]) if others else ""
        elif r.get("operating_status") is None and (r.get("confidence") or 0) >= 0.7:
            wrong = "INACTIVE" in raw_name or kind is None or tax.get("primary") in NOT_FOR_DATES or not_a_restaurant(raw_name, name, kind, sources)
            if plain(name) in names and (spot is None or any(plain(n) == plain(name) for n in here.get(spot, []))): guess = "Already in the app"
            elif wrong: guess = "Not a restaurant for dates"
            elif others and spot not in MALLS: guess = "Probably replaced by " + ", ".join(others[:3])
            elif "meta" in sources or spot in permits - MALLS: guess = "Worth checking first"
            else: guess = "No sign either way"
        elif r["id"] in old: guess = old[r["id"]]["guess"]
        else: continue
        if visits:
            seen = on_city_list(name, a.get("freeform"), visits)
            if used and seen and seen["date"] >= datetime.date.today() - datetime.timedelta(days=365) and r["id"] not in old: continue  # inspected this past year, so it's there
            guess = f"City inspected it {seen['date']:%b %Y}. {guess}" if seen else f"Not in the city's inspections. {guess}"
        row = {"name": used["name"] if used else name, "address": a.get("freeform") or "", "cuisine": (used["cuisine"] if used else kind) or "", "in_app": "yes" if used else "", "guess": guess, "source_id": r["id"],
               "look_it_up": "https://www.google.com/search?q=" + quote_plus(f"{name} {a.get('freeform') or ''} {a.get('locality') or ''} CT")}
        was = old.get(r["id"], {})
        row.update({k: was.get(k, "") for k in ("open", "note", "source")})
        if was.get("open"): row.update({k: was[k] or row[k] for k in ("name", "cuisine")})  # keep names and types you corrected
        rows.append(row)
    order = ["Shares", "Worth", "No sign", "Probably", "Already", "Not a"]
    rows.sort(key=lambda r: (bool(r["open"]), next((i for i, g in enumerate(order) if g in r["guess"]), 9), street(r["address"]) or "", r["name"]))
    write(OPEN_CHECK, rows, OPEN_COLS)
    return rows


def clickable(rows):
    """The places to check, each with a link that searches for it."""
    from IPython.display import HTML
    cell = lambda x: f'<td style="text-align:left;padding:4px 14px 4px 0">{x}</td>'
    line = lambda r: "<tr>" + "".join(cell(html.escape(r[k])) for k in ("name", "address", "guess", "note")) + cell(f'<a href="{html.escape(r["look_it_up"])}" target="_blank">Search</a>' if r["look_it_up"] else "") + "</tr>"
    return HTML("<table>" + "".join(map(line, rows)) + "</table>") if rows else HTML("<p>Nothing left to check.</p>")


def set_open(name, answer, note="", source="", address=""):
    """set_open("Wayne Steakhouse", "no"). Add address="5 Broad" if two places share the name. Then run notebooks 02, 03 and 05."""
    if answer not in ("yes", "no", ""): raise ValueError('Use "yes", "no", or "" to clear it.')
    rows = read(OPEN_CHECK)
    hits = [r for r in pick(rows, name) if plain(address) in plain(r["address"])]
    if len(hits) != 1: raise ValueError("That matches " + (", ".join(f"{r['name']} at {r['address']}" for r in hits) or "nothing") + ". Add an address to pick one.")
    hits[0].update(open=answer, note=note or hits[0]["note"], source=source or hits[0]["source"])
    write(OPEN_CHECK, rows, OPEN_COLS)
    print(f"{hits[0]['name']}, {hits[0]['address']}: {answer or 'cleared'}")


# ---- Why people go ----

def build_why_list():
    """One row for every restaurant in the app. Fills in how each one's own website describes it, once notebook 04 has run."""
    old = {r["id"]: r for r in read(WHY)}
    web = json.loads(WEBSITES.read_text(encoding="utf-8")) if WEBSITES.exists() else {}
    words = {str(number(k)): v.get("about") for k, v in web.items() if v.get("status") == "ok" and v.get("about")}
    shared, rows, seen = {r["name"] for r in old.values() if r["why"] and r["all_locations"].lower() == "yes"}, [], set()
    for r in app():
        k = str(r["id"])
        row = {**{c: "" for c in WHY_COLS}, **old.get(k, {}), "id": k, "name": r["name"], "address": r["address"] or "", "cuisine": r["cuisine"]}
        row["their_words"] = words.get(k) or row["their_words"]
        row["status"] = ("shares one" if r["name"] in shared else "needs research") if not row["why"] else "ready" if row["source"] else "needs a source"
        rows.append(row)
        seen.add(k)
    rows += [{**r, "status": "not in the app"} for k, r in old.items() if k not in seen and r["why"]]  # never throw your research away
    # Covers are drawn in this order: real reasons first, then places nobody doubts, then ones that may have closed.
    unsure = {str(number(r["source_id"])) for r in read(OPEN_CHECK) if not r["open"]}
    rows.sort(key=lambda r: (["ready", "shares one", "needs a source", "needs research", "not in the app"].index(r["status"]), not r["picture"], r["status"] == "needs research" and r["id"] in unsure, r["name"]))
    write(WHY, rows, WHY_COLS)
    return rows


def set_why(name, **changes):
    """set_why("Lucky", why="...", source="https://...", picture="...", colors="...")"""
    bad = set(changes) - set(WHY_COLS[3:-1])
    if bad: raise ValueError(f"There's no column called {', '.join(bad)}.")
    rows = read(WHY)
    hits = pick(rows, name)
    if len({r["name"] for r in hits}) > 1: raise ValueError("That matches " + ", ".join(sorted({r["name"] for r in hits})) + ". Type more of the name, or use its ID.")
    if "picture" in changes and "picture_from" not in changes: changes["picture_from"] = "their reason"
    hits[0].update(changes)
    write(WHY, rows, WHY_COLS)
    print(f"Updated {hits[0]['name']}" + (f". {len(hits)} places share that name, so only {hits[0]['address']} changed" if len(hits) > 1 else ""))


def fill_pictures():
    """Gives every restaurant with no photo and no picture idea a typical dish for its type of food, from covers/food_ideas.py."""
    sys.path.insert(0, str(ROOT / "covers"))
    from food_ideas import ideas
    rows = build_why_list()
    photos, count = {str(r["id"]) for r in app() if r["photos"]}, Counter(r["name"] for r in rows if r["status"] != "not in the app")
    todo, twins = [], set()
    for r in rows:
        if r["picture"] or r["id"] in photos or r["status"] in ("shares one", "not in the app") or r["name"] in twins: continue
        if any(o["name"] == r["name"] and o["picture"] and o["all_locations"].lower() == "yes" for o in rows): continue
        if count[r["name"]] > 1:  # one cover for every branch
            twins.add(r["name"])
            r["all_locations"] = "yes"
        todo.append(r)
    made = ideas(todo)
    for r in todo: r["picture"], r["colors"] = made[r["id"]]; r["picture_from"] = "type of food"
    write(WHY, rows, WHY_COLS)
    build_why_list()
    print(f"Wrote {len(todo)} pictures from the type of food")


def reasons():
    """ID -> why people go, only where there's a source. Places marked all_locations share theirs by name."""
    rows = [r for r in read(WHY) if r["why"] and r["source"]]
    shared = {r["name"]: r["why"] for r in rows if r["all_locations"].lower() == "yes" and r["why"]}
    return {r["id"]: r["why"] for r in rows}, shared


def send_reasons():
    """Puts the reasons in the app and server. Restart the app to see them under "Go here for"."""
    own, shared = reasons()
    picks = {(plain(r["name"]), plain(r["town"])): r["go_here_for"] for r in read(MY_PICKS) if r.get("go_here_for")}
    for f in APP_FILES:
        data = json.loads(f.read_text(encoding="utf-8"))
        for r in data["restaurants"]: r["vibe"] = picks.get((plain(r["name"]), plain(r["town"]))) or own.get(str(r["id"])) or shared.get(r["name"])
        save_json(f, data)
    print(f"{sum(bool(r['vibe']) for r in data['restaurants'])} of {len(data['restaurants'])} restaurants now say why people go")


# ---- Covers ----

def cover_file(r, rows=None):
    """This restaurant's own cover, or the one it shares with its other locations."""
    own = COVERS / f"{r['id']}.webp"
    if own.exists(): return own
    twin = next((w["id"] for w in (rows if rows is not None else read(WHY)) if w["all_locations"].lower() == "yes" and w["name"] == r["name"]), None)
    return COVERS / f"{twin}.webp" if twin and (COVERS / f"{twin}.webp").exists() else None


def mark(k):
    return hashlib.md5((COVERS / f"{k}.webp").read_bytes()).hexdigest()[:10]


def cover_reviews():
    """Every finished cover with your verdict. Drawing one again clears its verdict, so you look at the new one."""
    old, names = {r["id"]: r for r in read(QA_COVERS)}, {r["id"]: r["name"] for r in read(WHY)}
    rows = []
    for f in sorted(COVERS.glob("*.webp")):
        if not f.stem.isdigit(): continue
        was = old.get(f.stem, {})
        same = was.get("image") == mark(f.stem)
        rows.append({"id": f.stem, "name": names.get(f.stem) or was.get("name", f.stem), "image": mark(f.stem), **{k: was.get(k, "") if same else "" for k in ("verdict", "note", "by")}})
    rows.sort(key=lambda r: (["redo", "", "pass"].index(r["verdict"]) if r["verdict"] in ("redo", "", "pass") else 1, r["name"]))
    write(QA_COVERS, rows, COVER_COLS)
    return rows


def set_cover(name, verdict, note="", by="you"):
    """set_cover("Lucky", "pass") or set_cover("Ron's", "redo", "tiny people")"""
    if verdict not in ("pass", "redo", ""): raise ValueError('Use "pass", "redo", or "" to clear it.')
    rows = cover_reviews()
    hits = pick(rows, name)
    if len(hits) > 1: raise ValueError("That matches " + ", ".join(r["name"] for r in hits) + ". Type more of the name.")
    hits[0].update(verdict=verdict, note=note, by=by)
    write(QA_COVERS, rows, COVER_COLS)
    print(f"{hits[0]['name']}: {verdict or 'cleared'}")


# The review page, served only to this computer so that its Save button can write to data/qa_covers.csv.
PAGE = {}


def save_review(picks):
    """Saves the page's picks. A cover that was drawn again since the page loaded is left for another look."""
    now, rows, counts = {p["id"]: p for p in picks}, cover_reviews(), Counter()
    for r in rows:
        p = now.get(r["id"])
        if not p: continue
        if str(int((COVERS / f"{r['id']}.webp").stat().st_mtime)) != p["made"]: counts["newer"] += 1
        elif p["bad"]:
            counts["redo"] += 1
            if r["verdict"] != "redo": r.update(verdict="redo", note="", by="you")
        else:
            counts["pass"] += 1
            if r["verdict"] != "pass": r.update(verdict="pass", note="", by="you")
    write(QA_COVERS, rows, COVER_COLS)
    return f"Saved. {counts['redo']} to draw again, {counts['pass']} passed." + (f" {counts['newer']} changed since you opened this, so refresh to see them." if counts["newer"] else "")


class ReviewPage(BaseHTTPRequestHandler):
    def reply(self, code, body, kind="text/plain; charset=utf-8"):
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(body)

    def allowed(self):
        host = self.headers.get("Host", "")
        return host == f"127.0.0.1:{self.server.server_port}" and parse_qs(urlsplit(self.path).query).get("key") == [PAGE["key"]]

    def do_GET(self):
        path = urlsplit(self.path).path
        picture = re.fullmatch(r"/assets/covers/(\d+\.webp)", path)
        if picture and (COVERS / picture[1]).exists(): return self.reply(200, (COVERS / picture[1]).read_bytes(), "image/webp")
        if path != "/covers/" or not self.allowed(): return self.reply(404, b"Not found")
        sys.path.insert(0, str(ROOT / "covers"))
        from review_page import build_page
        cover_reviews()
        build_page()
        self.reply(200, (ROOT / "covers" / "review.html").read_bytes(), "text/html; charset=utf-8")

    def do_POST(self):
        if urlsplit(self.path).path != "/covers/save" or not self.allowed(): return self.reply(404, b"Not found")
        try: said = save_review(json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0)))))
        except Exception as e: return self.reply(500, str(e).encode())
        self.reply(200, said.encode())

    def log_message(self, *a): pass


def open_review(show=True):
    """Opens every finished cover in your browser. Click the bad ones and press Save."""
    if "server" not in PAGE:
        PAGE["key"] = secrets.token_urlsafe(16)
        PAGE["server"] = ThreadingHTTPServer(("127.0.0.1", 0), ReviewPage)
        threading.Thread(target=PAGE["server"].serve_forever, daemon=True).start()
    link = f"http://127.0.0.1:{PAGE['server'].server_port}/covers/?key={PAGE['key']}"
    if show: webbrowser.open(link)
    print(f"Your covers are open in your browser. If not, click: {link}")


def random_covers(how_many=12):
    """A random handful of covers you haven't reviewed yet. Run it again for a different handful."""
    todo = [r for r in cover_reviews() if not r["verdict"]]
    print(f"{len(todo)} covers left to review")
    return random.sample(todo, min(how_many, len(todo)))


def review_covers(shown, redo=()):
    """Passes every cover you were just shown, except the names in redo, which get drawn again."""
    redo = [redo] if isinstance(redo, str) else list(redo)
    again = {r["id"] for n in redo for r in pick(shown, n)}
    rows, ids = cover_reviews(), {r["id"] for r in shown}
    for r in rows:
        if r["id"] in ids: r.update(verdict="redo" if r["id"] in again else "pass", by="you")
    write(QA_COVERS, rows, COVER_COLS)
    print(f"{len(ids) - len(again)} passed, {len(again)} to draw again")


def gallery(rows, width=250):
    """Covers beside the reason they're meant to show."""
    from IPython.display import HTML
    import base64
    why, cards = {r["id"]: r for r in read(WHY)}, []
    for r in rows:
        w = why.get(r["id"], {})
        pic = base64.b64encode((COVERS / f"{r['id']}.webp").read_bytes()).decode()
        state = {"pass": "Passed", "redo": "Draw again"}.get(r["verdict"], "Not reviewed")
        cards.append(f'<figure style="margin:0;width:{width}px"><img src="data:image/webp;base64,{pic}" style="width:100%;border-radius:12px" alt=""><figcaption style="padding:8px 2px;line-height:1.4"><b>{html.escape(r["name"])}</b><br>'
                     f'{html.escape(w.get("why") or ("A typical dish, not their signature" if w.get("picture_from") == "type of food" else ""))}<br><span style="opacity:.7">{state}{": " + html.escape(r["note"]) if r["note"] else ""}</span></figcaption></figure>')
    return HTML('<div style="display:flex;flex-wrap:wrap;gap:20px">' + "".join(cards) + "</div>") if cards else HTML("<p>Nothing here.</p>")


def to_draw(maybe_closed=True):
    """Restaurants with a picture written down, no real photo, and no cover yet. The best ones to draw come first."""
    need_one = {str(r["id"]) for r in app() if not r["photos"]}
    unsure = set() if maybe_closed else {str(number(r["source_id"])) for r in read(OPEN_CHECK) if not r["open"]}
    return [r for r in read(WHY) if r["picture"] and r["id"] in need_one and not (COVERS / f"{r['id']}.webp").exists() and not (r["id"] in unsure and r["picture_from"] == "type of food")]


def draw(*options):
    """Runs covers/make_covers.py and shows its progress here. Returns "done", "stopped" or "failed"."""
    uv = shutil.which("uv") or next((p for p in (os.path.expanduser("~/.local/bin/uv"), "/opt/homebrew/bin/uv", "/usr/local/bin/uv") if os.path.exists(p)), None)
    if not uv: raise SystemExit("This needs uv. Install it from docs.astral.sh/uv, then restart VS Code.")
    env = {k: v for k, v in os.environ.items() if k not in ("VIRTUAL_ENV", "PYTHONPATH")}
    p = subprocess.Popen([uv, "run", "covers/make_covers.py", *options], cwd=ROOT, env={**env, "PYTHONUNBUFFERED": "1"}, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, text=True, start_new_session=True)
    last = []
    try:
        for line in p.stdout:
            last = [*last[-14:], line.rstrip()]
            if re.match(r"\d+ of \d+:|  .+ (came out|didn't work)|Getting|Drew it|This Mac|That's tight|Loading|\s*Text recognition|Those|Words in|Checked|Stopped|No cover|Fix", line): print(line.rstrip(), flush=True)
    except KeyboardInterrupt:
        for how in (signal.SIGINT, signal.SIGKILL):  # ask everything it started to finish up, then insist
            try:
                os.killpg(p.pid, how)
                p.wait(20)
                break
            except (subprocess.TimeoutExpired, KeyboardInterrupt): continue
            except ProcessLookupError: break
        print("Stopped. Run this again to carry on.")
        return "stopped"
    if p.wait():
        print("It stopped early. The last lines were:\n" + "\n".join(last))
        return "failed"
    return "done"


def compare_fast(name="Prime"):
    """Draws one restaurant at full size and in fast mode, and shows them side by side. Your real covers aren't touched."""
    from IPython.display import HTML
    import base64
    if draw("--compare", name) != "done": return
    folder = ROOT / "covers" / "speed_test"
    took = json.loads((folder / "times.json").read_text(encoding="utf-8"))
    pic = lambda k: base64.b64encode((folder / f"{k}.webp").read_bytes()).decode()
    return HTML('<div style="display:flex;gap:20px">' + "".join(f'<figure style="margin:0;width:420px"><img src="data:image/webp;base64,{pic(k)}" style="width:100%;border-radius:12px"><figcaption style="padding-top:8px"><b>{k.title()}</b>, {took[k]} seconds</figcaption></figure>' for k in ("full", "fast")) + "</div>")


def draw_rest(how_many="all", maybe_closed=True, fast=False):
    """Draws every cover that's still missing, best ones first. If something goes wrong it picks up where it left off."""
    total = how_many if how_many != "all" else 10_000
    todo = to_draw(maybe_closed)[:total]
    if not todo: return print("Every restaurant has its cover.")
    minutes = len(todo) * (1.4 if fast else 2.4)
    print(f"Drawing {len(todo)} covers, about {f'{minutes / 60:.0f} hours' if minutes > 90 else f'{minutes:.0f} minutes'}. Keep your Mac plugged in with the lid open.\n")
    wanted, stuck = [r["id"] for r in todo], 0
    while wanted:
        result = draw(*(["--fast"] if fast else []), "--only", *wanted)
        still = [k for k in wanted if not (COVERS / f"{k}.webp").exists()]
        if result == "stopped": break
        stuck = stuck + 1 if len(still) == len(wanted) else 0
        if stuck == 2:
            print("It isn't getting any further, so I stopped. Send me the lines above.")
            break
        wanted = still
        if wanted: print(f"\nPicking up again with {len(wanted)} to go.")
    left = len(to_draw(maybe_closed))
    print(f"\n{len(todo) - len([k for k in (r['id'] for r in todo) if not (COVERS / f'{k}.webp').exists()])} drawn, {left} still to go." if left else "\nAll done. Every restaurant has its cover.")
    return result


def find_words():
    """A list of the covers with made-up words in them, ready for draw_again()."""
    if draw("--words") != "done": raise RuntimeError("The word check didn't finish, so there's no list. Send Claude the lines above.")
    found = json.loads((ROOT / "covers" / "words_found.json").read_text(encoding="utf-8"))
    rows = cover_reviews()
    count = Counter(plain(r["name"]) for r in rows)
    return [r["name"] if count[plain(r["name"])] == 1 else r["id"] for r in rows if r["id"] in found]  # an ID when two places share a name


def draw_again(*names):
    """draw_again("JIANG", "Lakeside") or draw_again(a_list) makes those a little differently. With nothing, it redraws everything marked redo."""
    rows = cover_reviews()
    if names:
        names = [n for x in names for n in ([x] if isinstance(x, str) else x)]
        ids = list(dict.fromkeys(r["id"] for n in names for r in pick(rows, n)))
    else: ids = [r["id"] for r in rows if r["verdict"] == "redo"]
    if not ids: return print("Nothing to draw again.")
    print(f"Drawing {len(ids)} again, about {len(ids) * 2.6:.0f} minutes.\n")
    return draw("--redo", *ids)


def finish_covers(maybe_closed=False, fast=False):
    """Does all the drawing: everything marked to draw again, then every cover that's missing. Covers you mark while it runs are included."""
    tried = set()
    while True:
        marked = [r for r in cover_reviews() if r["verdict"] == "redo" and (r["id"], r["image"]) not in tried]
        if marked:
            tried |= {(r["id"], r["image"]) for r in marked}
            print(f"Drawing {len(marked)} again, about {len(marked) * (1.4 if fast else 2.4):.0f} minutes.\n")
            if draw(*(["--fast"] if fast else []), "--redo", *[r["id"] for r in marked]) == "stopped": return
        elif to_draw(maybe_closed) and "rest" not in tried:
            tried.add("rest")
            if draw_rest("all", maybe_closed, fast) == "stopped": return
        else: break
    todo = sum(not r["verdict"] for r in cover_reviews())
    print(f"\nFinished. {todo} covers to look at: run open_review()." if todo else "\nFinished, and every cover has passed.")
    later = len(to_draw(True)) - len(to_draw(False))
    if later and not maybe_closed: print(f"{later} places that may have closed still have no cover. To draw those too: finish_covers(maybe_closed=True)")


# ---- The checks ----

def checks():
    """Every check as (what, how many, out of, what to do, examples)."""
    rs, why, opened, covers = app(), {r["id"]: r for r in read(WHY)}, read(OPEN_CHECK), cover_reviews()
    ids, waiting = {str(r["id"]) for r in rs}, [r for r in opened if not r["open"]]
    own, shared = reasons()
    lists, twins = defaultdict(list), []
    for r in rs: lists[plain(r["name"])].append(r)
    for same in lists.values():
        twins += [b["name"] for i, a in enumerate(same) for b in same[i + 1:] if abs(a["lat"] - b["lat"]) < 0.002 and abs(a["lng"] - b["lng"]) < 0.002]
    names = lambda rows: [r["name"] for r in rows]
    no_reason = [r for r in rs if str(r["id"]) not in own and r["name"] not in shared]
    out = [
        ("In the app, but may have closed", names(r for r in waiting if r["in_app"]), len(rs), "Part 1 below"),
        ("Left out, but worth checking first", names(r for r in waiting if "Worth checking first" in r["guess"]), len(waiting), "Part 1 below"),
        ("You marked closed, but still in the app", names(r for r in opened if r["open"].lower() == "no" and str(number(r["source_id"])) in ids), len(rs), "Run notebooks 02, 03 and 05"),
        ("Listed twice in the same spot", twins, len(rs), "Hide one in data/my_picks.csv"),
        ("Outside Stamford on the map", names(r for r in rs if r["town"] == "Stamford" and not (40.99 < r["lat"] < 41.19 and -73.63 < r["lng"] < -73.48)), len(rs), "Hide it in data/my_picks.csv"),
        ("No street address", names(r for r in rs if not r["address"]), len(rs), "Look it up"),
        ("No website", names(r for r in rs if not r["website"]), len(rs), "Add it in data/my_picks.csv"),
        ("No menu", names(r for r in rs if not r["menu"]), len(rs), "Run notebook 04, then 05"),
        ("Hours are sample data", names(r for r in rs if "hours" in r["sample"]), len(rs), "Run notebook 04, then 05"),
        ("No reason to go yet", names(no_reason), len(rs), "Notebook 06"),
        ("A reason with no source", names(r for r in why.values() if r["why"] and not r["source"]), len(why), "Add a source in notebook 06"),
        ("Has a reason, but the picture is still a typical dish", names(r for r in why.values() if r["why"] and r["picture_from"] == "type of food"), len(why), "Write a picture in notebook 06"),
        ("No picture of its own", names(r for r in rs if not r["photos"] and not cover_file(r, list(why.values()))), len(rs), "Notebooks 06 and 07"),
        ("Covers to draw again", names(r for r in covers if r["verdict"] == "redo"), len(covers), "Notebook 07"),
        ("Covers nobody has reviewed", names(r for r in covers if not r["verdict"]), len(covers), "Part 2 below"),
    ]
    return [{"check": a, "found": len(b), "out_of": n, "fix": fix, "examples": ", ".join(b[:4])} for a, b, n, fix in out]


def log_checks(found):
    """Adds today's numbers to data/qa_log.csv, so you can see progress. Running it twice in a day replaces that day's line."""
    today = f"{datetime.date.today()}"
    rows = [r for r in read(QA_LOG) if r["date"] != today] + [{"date": today, "restaurants": len(app()), **{c["check"]: c["found"] for c in found}}]
    write(QA_LOG, rows, list(rows[-1]))
    return rows
