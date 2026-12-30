"""Shared by the notebooks: where files live, and how names, addresses and cuisines are compared."""
import difflib, html, json, re
from collections import Counter, defaultdict
from pathlib import Path

ROOT = next((p for p in [Path.cwd(), *Path.cwd().parents] if (p / "package.json").exists() and (p / "src").exists()), None)
if ROOT is None:
    raise SystemExit("Keep the pipeline folder inside SwipeDine, then try again.")

# Only these towns go in the app, so you can check the listings by hand. Add towns as you grow, or use [] for all of Connecticut.
LAUNCH_TOWNS = ["Stamford"]

DATA = ROOT / "data"
RAW_PLACES = DATA / "raw" / "overture_places.json"
RAW_PERMITS = DATA / "raw" / "liquor_permits.json"
CLEAN = DATA / "clean" / "restaurants.csv"
MY_PICKS = DATA / "my_picks.csv"
READY = DATA / "ready" / "restaurants.csv"
WEBSITES = DATA / "raw" / "websites.json"
OPEN_PHOTOS = DATA / "sources" / "open_photos.csv"
LOGOS = DATA / "sources" / "logos.csv"
CHAIN_MENUS = DATA / "sources" / "chain_menus.csv"
ASK_OWNERS = DATA / "ask_owners.csv"
OPEN_CHECK = DATA / "open_check.csv"
CITY_LIST = DATA / "raw" / "stamford_inspections.csv"
WHY = DATA / "why_people_go.csv"
APP_FILES = (ROOT / "src" / "data" / "restaurants.json", ROOT / "server" / "data" / "restaurants.json")
for f in (RAW_PLACES, CLEAN, READY):
    f.parent.mkdir(parents=True, exist_ok=True)


def need(path, notebook):
    """Stops with a clear message if an earlier notebook hasn't been run."""
    if not path.exists():
        raise SystemExit(f"Run {notebook} first. It makes {path.relative_to(ROOT)}.")
    return path


def save_json(path, value, quiet=False):
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    if not quiet: print(f"Saved {path.relative_to(ROOT)} ({path.stat().st_size / 1_000_000:.1f} MB)")


def plain(s):
    """'Luna’s Pizza & Bar' -> 'lunas pizza and bar', so spelling differences don't matter."""
    s = re.sub(r"[\u2019']", "", str(s or "").lower().replace("&", " and "))
    return " ".join(re.sub(r"[^a-z0-9]+", " ", s).split())


STREET = {"st": "street", "ave": "avenue", "av": "avenue", "rd": "road", "tpke": "turnpike", "tnpk": "turnpike", "blvd": "boulevard",
          "dr": "drive", "ln": "lane", "hwy": "highway", "pl": "place", "sq": "square", "ct": "court", "pkwy": "parkway",
          "n": "north", "s": "south", "e": "east", "w": "west", "rte": "route", "rt": "route"}


def address_key(address, zip5):
    """'99 State St', '06510' -> ('99 state street', '06510'), so two lists can be matched by address."""
    words = plain(address).split()
    if len(words) < 2 or not words[0].isdigit() or not zip5:
        return None
    return " ".join(STREET.get(w, w) for w in words[:3]), zip5


# Overture's label -> the type shown in the app. The most specific label wins.
CUISINE = {label: name for name, labels in {
    "Pizza": "pizza_restaurant",
    "Italian": "italian_restaurant",
    "Mediterranean": "mediterranean_restaurant greek_restaurant middle_eastern_restaurant",
    "Japanese": "japanese_restaurant ramen_restaurant",
    "Chinese": "chinese_restaurant dumpling_restaurant taiwanese_restaurant",
    "Korean": "korean_restaurant",
    "Thai": "thai_restaurant",
    "Indian": "south_asian_restaurant",
    "Asian": "asian_restaurant asian_fusion_restaurant pan_asian_restaurant",
    "Mexican": "mexican_restaurant taco_restaurant texmex_restaurant",
    "Latin": "latin_american_restaurant",
    "French": "french_restaurant",
    "Spanish": "iberian_restaurant tapas_bar",
    "Seafood": "seafood_restaurant",
    "Steakhouse": "steakhouse",
    "American": "north_american_restaurant american_restaurant meat_restaurant bar_and_grill_restaurant breakfast_and_brunch_restaurant comfort_food_restaurant soul_food diner gastropub delicatessen",
    "Fast food": "fast_food_restaurant sandwich_shop donut_shop hot_dog_restaurant chicken_wings_restaurant bagel_shop",
    "Dessert": "dessert_shop chocolatier",
    "Cafe": "cafe coffee_shop tea_room bakery",
    "Wine bar": "wine_bar winery champagne_bar",
    "Bar": "bar brewery beer_garden lounge cidery distillery",
    "Other": "restaurant bistro fondue_restaurant",
}.items() for label in labels.split()}

NOT_FOR_DATES = {"food_court", "cafeteria", "canteen", "food_truck_stand", "airport_lounge", "hookah_bar", "cigar_bar", "internet_cafe", "drive_thru_bar", "pretzel_shop"}

# Overture sometimes files big chains under plain "restaurant", so these are caught by name.
FAST_FOOD_NAMES = re.compile(r"^(mcdonald|burger king|wendys|subway\b|taco bell|kfc\b|popeyes|domino|pizza hut|papa john|little caesar|dunkin|arbys|sonic drive|"
                             r"five guys|chick fil a|chipotle|jersey mike|jimmy john|panda express|dairy queen|wingstop|sbarro|white castle|panera)")


# Only used when Overture has no type beyond "restaurant". The first match wins.
NAME_SAYS = [(c, re.compile(rf"\b({w})\b")) for c, w in [
    ("Pizza", "pizza|pizzeria|apizza"), ("Japanese", "sushi|ramen|hibachi|japanese|izakaya"), ("Thai", "thai"), ("Korean", "korean"),
    ("Chinese", "chinese|china|szechuan|sichuan|dim sum|dumplings?"), ("Indian", "indian|tandoori|tandoor|masala|curry"),
    ("Mexican", "mexican|taqueria|tacos?|burritos?|cantina"), ("Latin", "peruvian|peruana|colombian|colombiano|dominican|latin|latino|latina|cuban|brazilian|jamaican|caribbean|pupuseria"),
    ("Mediterranean", "mediterranean|greek|gyros?|falafel|kebab|kabob|lebanese|turkish"), ("Asian", "asian|vietnamese|pho"), ("Spanish", "tapas"),
    ("Italian", "italian|trattoria|ristorante|osteria"), ("Steakhouse", "steakhouse|steak house|steaks|chophouse"), ("Seafood", "seafood|oyster|lobster|clam"),
    ("American", "grill|grille|diner|bbq|barbecue|burgers?|deli|delicatessen|luncheonette|wings"), ("Cafe", "cafe|coffee|bakery|espresso"), ("Bar", "bar|pub|tavern|brewery|brewing|taproom"),
]]


def cuisine_of(name, taxonomy):
    """The app's type for a place, or None if it isn't somewhere to eat or drink on a date."""
    if FAST_FOOD_NAMES.match(plain(name)):
        return "Fast food"
    path = [taxonomy.get("primary"), *reversed(taxonomy.get("hierarchy") or [])]
    found = next((CUISINE[c] for c in path if c in CUISINE), None)
    if found in (None, "Other"):
        found = next((CUISINE[c] for c in taxonomy.get("alternates") or [] if CUISINE.get(c, "Other") != "Other"), found)
    if found == "Other":  # nothing better on file, so go by the name: "Kit's Thai Kitchen" is Thai
        found = next((c for c, words in NAME_SAYS if words.search(plain(name))), found)
    return found


def launching(df):
    """Only the towns you're launching in."""
    towns = {plain(t) for t in LAUNCH_TOWNS}
    out = df[df.town.map(plain).isin(towns)] if towns else df
    if out.empty: raise SystemExit("No restaurants in LAUNCH_TOWNS. Check the spelling in pipeline.py.")
    return out


# ---- Names, duplicates, towns and contacts ----

COMPANY = re.compile(r"[\s,]+(l\.?l\.?c|inc|corp|corporation|ltd|l\.?l\.?p)\b\.?", re.I)
FOOD_WORDS = re.compile(r"(restaurant|kitchen|cafe|coffee|bakery|pizz|grill|diner|deli|bar\b|pub\b|tavern|bistro|eatery|food|burger|taco|taqueria|sushi|ramen|noodle|wok|bbq|"
                        r"barbecue|steak|seafood|chicken|wings|ice cream|donut|bagel|sandwich|trattoria|ristorante|brew|wine|cuisine|spice|curry|thai|china|chinese|indian|mexican|gourmet)")
NOT_A_RESTAURANT = re.compile(r"\b(headquarters|catering|caterers?|vending|distributors?|distribution|mini ?mart|gas station|food service|food services|hospital|"
                              r"elementary|high school|senior center|krispy krunchy chicken|zenshi)\b")
EATS_THERE_TOO = re.compile(r"\b(restaurant|cafe|deli|grill|kitchen|bistro|pizza|pizzeria|bakery|market|diner|bar)\b")


def tidy_name(name):
    """'Sogno Speranza Llc Dba La Marea' -> 'La Marea', 'Cc Burgers Llc' -> 'Cc Burgers'."""
    name = html.unescape(re.sub(r"&amp;?", "&", str(name or "")))
    name = re.split(r"\bd\s*/?\s*b\s*/?\s*a\b", name, flags=re.I)[-1]
    return " ".join(COMPANY.sub("", name).split()).strip(" ,-")


def not_a_restaurant(raw_name, name, kind, sources):
    """Why a listing should be left out, or None. Business registrations and places you can't sit down to eat."""
    p = plain(name)
    if NOT_A_RESTAURANT.search(p) and (not EATS_THERE_TOO.search(p) or "krispy krunchy" in p) and not p.startswith("garden catering"):  # Garden Catering is a real local spot
        return "caterer, store counter or not a restaurant"
    # BrightQuery lists registered companies. Keep the ones that look like a place to eat.
    companies_only = not {"meta", "Foursquare", "Microsoft", "AllThePlaces", "Uberall", "DAC"} & set(sources)
    says_company = COMPANY.search(raw_name) or re.search(r"\b(enterprises?|holdings?|hospitality|group|trust|ventures?|construction|management|partners|properties)\b", p)
    if companies_only and says_company and kind == "Other" and not FOOD_WORDS.search(p) and not re.search(r"\bdba\b", plain(raw_name)):
        return "company registration, not a restaurant"
    return None


FILLER = set("the a an and of at on in restaurant restaurants ristorante cafe bar grill grille kitchen eatery pizza pizzeria house ct conn connecticut llc inc donuts".split())


def same_place(a, b, towns):
    """True for two spellings of one restaurant at the same address, such as 'Goodie Shoppe' and 'The Goodie Shoppe'."""
    a, b = plain(a).replace("steak house", "steakhouse"), plain(b).replace("steak house", "steakhouse")
    if a.replace(" ", "") == b.replace(" ", "") or difflib.SequenceMatcher(None, a, b).ratio() >= 0.88:
        return True
    x, y = (set(n.split()) - FILLER - towns for n in (a, b))
    return bool(x and y) and (x <= y or y <= x)


def tidy_towns(rows):
    """Fixes misspelled and one-off town names, using the usual town for the same ZIP code."""
    for r in rows:
        r["town"] = re.sub(r"^(Town|City) Of ", "", r["town"])
    size = Counter(r["town"] for r in rows)
    by_zip = defaultdict(Counter)
    for r in rows:
        by_zip[r["zip"]][r["town"]] += 1
    fixed = 0
    for r in rows:
        usual = by_zip[r["zip"]].most_common(1)[0][0] if r["zip"] else r["town"]
        if size[r["town"]] < 15 and usual != r["town"]:
            r["town"] = usual
            fixed += 1
    return fixed


NOT_THEIR_SITE = re.compile(r"(grubhub|doordash|ubereats|uber\.com|seamless|postmates|slicelife|groupon|yelp|tripadvisor|opentable|foursquare|placeweb|rlmarketing)", re.I)
SOCIAL = re.compile(r"(instagram|facebook)\.com", re.I)


def contacts_of(r):
    """Website, Instagram or Facebook page, phone and email. Phones and emails need a download made after December 28, 2026."""
    links = [str(w).strip() for w in [*(r.get("websites") or []), *(r.get("socials") or [])] if str(w).startswith("http")]
    sites = [w for w in links if not SOCIAL.search(w) and not NOT_THEIR_SITE.search(w)]
    clean = lambda u: re.sub(r"[?&]utm_[^#]*", "", u) if u else None
    phone = re.sub(r"\D", "", str((r.get("phones") or [""])[0]))[-10:]
    return {
        "website": clean(next(iter(sites), None)),
        "social": clean(next((w for w in sorted(links, key=lambda w: "instagram" not in w.lower()) if SOCIAL.search(w)), None)),
        "phone": f"({phone[:3]}) {phone[3:6]}-{phone[6:]}" if len(phone) == 10 else None,
        "email": next((e for e in r.get("emails") or [] if "@" in str(e)), None),
    }
