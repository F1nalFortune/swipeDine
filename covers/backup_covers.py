"""Decides which illustration each restaurant gets, and writes the prompt for it.

A cover is a combination: food + setting + time of day. Most come from the cuisine. Restaurants with a clue in their
name get something closer: Aji Ramen gets ramen, a harbor cafe gets a waterfront window. The clues only use facts we
have. Prices aren't used, because most of ours are still samples, and wine or beer only appears with a liquor permit.
"""
import hashlib, re

STYLE = """Flat editorial illustration in a refined contemporary travel-poster spirit, made of bold simplified shapes with clean edges, soft grain shading and no outlines. Limited palette: burnt orange, terracotta, deep forest green, dark teal and warm cream, with one small accent of deep wine red. {light}

Composition: square. Large appetizing food in the foreground on a wooden surface, diners in the middle ground, the setting behind them, clear depth. One clear focal point, uncluttered, important things kept away from the edges."""

RULES = """The people are fictional adults of varied ages and backgrounds in everyday modern clothes, relaxed and enjoying each other's company, faces simple and natural. Hands, cutlery and dishes look physically correct: nothing floats, and every utensil rests on a plate or is held in a hand.

This is an invented scene, clearly a drawing and never a photograph. No text, letters, numbers, signs, labels, logos, flags, watermarks or brand packaging. No famous buildings, real restaurants or known characters."""

LIGHT = {
    "morning": "Fresh morning light through the windows, pale sky.",
    "day": "Bright, easy daytime light with long soft shadows.",
    "evening": "Golden evening light, glowing pendant lamps, deep teal dusk outside the windows.",
}

# cuisine: (foods, settings, times). Written so any of them could be served at a place of that type.
D = {
    "American": ({"burger": "a tall burger with melted cheese and a bowl of golden fries", "roastchicken": "a roast half chicken with potatoes and green beans", "sandwich": "a stacked toasted sandwich cut in half with pickles", "salad": "a big colorful chopped salad and warm bread"}, ["booth", "counter", "diningroom"], ["day", "evening"]),
    "Cafe": ({"coffee": "two cups of coffee with simple latte art and a flaky croissant", "pastries": "a cake stand of fruit tarts and glazed buns beside a teapot", "avotoast": "toast topped with avocado and egg beside a tall coffee"}, ["windowseat", "sidewalk", "counter"], ["morning", "day"]),
    "Latin": ({"ropavieja": "shredded beef with rice, black beans and fried sweet plantains", "arepas": "golden filled corn cakes with a small bowl of green sauce", "grilledmeat": "sliced grilled steak with chimichurri, rice and avocado", "ceviche": "a wide bowl of citrus-cured fish with red onion and sweet potato"}, ["diningroom", "patio", "counter"], ["day", "evening"]),
    "Bar": ({"wings": "a basket of glazed chicken wings with celery", "sliders": "three small burgers on a wooden board with fries", "nachos": "a pile of nachos with melted cheese and peppers"}, ["woodbar", "booth", "patio"], ["evening"]),
    "Pizza": ({"margherita": "a blistered round pizza with tomato, mozzarella and basil, one slice being lifted by a diner's hand", "pepperoni": "a thin-crust pizza with small curled pepperoni on a metal tray", "whitepizza": "a white pizza with greens and mushrooms on a wooden board"}, ["ovenkitchen", "booth", "sidewalk"], ["day", "evening"]),
    "Italian": ({"spaghetti": "a wide bowl of spaghetti with tomato sauce and basil", "ravioli": "a plate of plump ravioli with sage and shaved cheese", "lasagna": "a generous square of layered lasagna beside a green salad", "antipasto": "a board of cured meats, cheeses, olives and bread"}, ["diningroom", "openkitchen", "patio"], ["evening", "day"]),
    "Mexican": ({"tacos": "three soft corn tacos with cilantro, onion and lime wedges", "guacamole": "a stone bowl of guacamole with tortilla chips", "enchiladas": "baked enchiladas in red sauce with crumbled cheese and rice"}, ["patio", "counter", "diningroom"], ["day", "evening"]),
    "Fast food": ({"friedchicken": "a basket of crispy fried chicken with fries and slaw", "hoagie": "a long sandwich packed with fillings, cut in half", "burger": "a tall burger with melted cheese and a bowl of golden fries"}, ["booth", "counter"], ["day"]),
    "Dessert": ({"sundae": "a tall glass ice cream sundae with two spoons", "cones": "three ice cream cones in a wooden stand", "cake": "a slice of layered cake with berries and two forks"}, ["counter", "sidewalk"], ["day", "evening"]),
    "Japanese": ({"nigiri": "a green ceramic plate of salmon and tuna nigiri with soy sauce and chopsticks on a rest", "ramen": "a steaming bowl of ramen with a soft egg and scallions", "rolls": "a long plate of sushi rolls with ginger"}, ["sushicounter", "windowseat"], ["evening", "day"]),
    "Chinese": ({"dumplings": "a bamboo steamer of dumplings with dipping sauce", "noodles": "a platter of stir-fried noodles with vegetables", "roundtable": "shared dishes of glazed chicken, greens and rice"}, ["roundtable", "diningroom"], ["evening", "day"]),
    "Mediterranean": ({"mezze": "small bowls of hummus, olives and salad around warm flatbread", "kebabs": "grilled skewers on rice with charred tomatoes", "grilledfish": "a whole grilled fish with lemon and herbs"}, ["patio", "diningroom"], ["day", "evening"]),
    "Indian": ({"curry": "a copper bowl of rich orange curry with rice and blistered flatbread", "thali": "a round metal platter of many small colorful dishes", "biryani": "a mound of spiced rice with herbs in a clay pot"}, ["diningroom", "windowseat"], ["evening"]),
    "Asian": ({"noodlebowl": "a wide noodle soup bowl with herbs, lime and greens", "friedrice": "a plate of fried rice with vegetables and a fried egg"}, ["windowseat", "openkitchen"], ["evening", "day"]),
    "Seafood": ({"oysters": "a tray of oysters on ice with lemon", "lobsterroll": "a toasted lobster roll with fries", "clams": "a pot of steamed clams with herbs and bread"}, ["waterfront", "diningroom"], ["day", "evening"]),
    "Thai": ({"padthai": "a plate of rice noodles with shrimp, peanuts and lime", "greencurry": "a bowl of green curry beside jasmine rice"}, ["windowseat", "diningroom"], ["evening", "day"]),
    "Steakhouse": ({"steak": "a thick sliced steak with roasted potatoes and asparagus", "ribeye": "a bone-in rib steak on a board with a small pan of mushrooms"}, ["booth", "diningroom"], ["evening"]),
    "French": ({"steakfrites": "steak with a cone of thin fries and salad", "mussels": "a black pot of mussels with bread"}, ["sidewalk", "diningroom"], ["evening"]),
    "Spanish": ({"tapas": "several small plates of shrimp, potatoes and olives", "paella": "a wide pan of saffron rice with shellfish"}, ["woodbar", "patio"], ["evening"]),
    "Korean": ({"kbbq": "thin sliced meat on a tabletop grill surrounded by many small side dishes", "bibimbap": "a stone bowl of rice with colorful vegetables and an egg"}, ["boothgrill", "windowseat"], ["evening"]),
    "Wine bar": ({"cheeseboard": "a board of cheeses, grapes and nuts"}, ["woodbar"], ["evening"]),
    "Other": ({"grazing": "a generous shared table of bread, salad, roasted vegetables and a warm main dish", "soupbread": "a bowl of soup with crusty bread and a side salad", "seasonalplate": "a colorful seasonal plate with grains and roasted vegetables"}, ["diningroom", "windowseat", "openkitchen"], ["day", "evening"]),
}
SETTING = {
    "booth": "a cozy restaurant with deep upholstered booths and a big window onto a leafy street",
    "counter": "a friendly spot with stools along a counter and a cook working behind it",
    "diningroom": "a warm dining room with wooden tables, tall arched windows and potted plants",
    "windowseat": "a snug table for two beside a wide window overlooking trees and rooftops",
    "sidewalk": "small tables on a calm tree-lined sidewalk under a plain awning",
    "patio": "a garden patio with climbing plants and strings of small warm lights",
    "woodbar": "a long polished wooden bar with stools and shelves of plain glasses",
    "ovenkitchen": "a lively room with a glowing brick oven and a cook sliding food inside",
    "openkitchen": "a relaxed room facing an open kitchen with hanging copper pans and a cook at the stove",
    "sushicounter": "a pale wooden counter with a chef carefully preparing food and one round paper lamp above",
    "roundtable": "a big round table shared by a group of friends, with round lamps overhead",
    "boothgrill": "a lively room of wooden booths with small grills set into the tables",
    "waterfront": "a breezy room with wide windows onto a calm harbor with a few small sailboats",
    "truck": "a plain food truck with an open serving window, parked by a leafy park with picnic tables",
    "lounge": "a stylish low-lit lounge with rounded sofas and small tables",
}
BIG = {"American", "Latin", "Cafe", "Pizza", "Italian", "Bar"}
COFFEE = {"coffee", "pastries", "avotoast", "bagel", "donuts", "cake", "sundae", "cones"}

# Clues in a restaurant's name -> food, as (key, description).
FOOD_CLUES = [(re.compile(rf"\b({w})\b", re.I), k, d) for w, k, d in [
    ("korean (?:bbq|barbecue)", "kbbq", D["Korean"][0]["kbbq"]), ("ramen", "ramen", D["Japanese"][0]["ramen"]), ("sushi", "nigiri", D["Japanese"][0]["nigiri"]), ("hibachi|teriyaki", "teriyaki", "glazed grilled chicken with rice and vegetables on an iron plate"),
    ("pho", "pho", D["Asian"][0]["noodlebowl"]), ("noodles?", "noodles", D["Chinese"][0]["noodles"]), ("dumplings?", "dumplings", D["Chinese"][0]["dumplings"]),
    ("falafel", "falafel", "crisp falafel in warm flatbread with salad and tahini"), ("kebab|kabob|halal", "kebabs", D["Mediterranean"][0]["kebabs"]),
    ("tacos?|taqueria", "tacos", D["Mexican"][0]["tacos"]), ("burritos?", "burrito", "a large burrito cut in half, showing rice, beans and vegetables"),
    ("empanadas?", "empanadas", "golden half-moon pastries with crimped edges and a bowl of green sauce"), ("pupuseria|pupusas?", "pupusas", "thick griddled corn cakes with cabbage slaw and tomato sauce"),
    ("bbq|bar-b-q|barbecue|smokehouse", "bbq", "smoked ribs and brisket on a tray with cornbread and slaw"), ("wings?", "wings", D["Bar"][0]["wings"]),
    ("burgers?", "burger", D["American"][0]["burger"]), ("hot dogs?|wienery", "hotdogs", "two grilled hot dogs in toasted buns with mustard and fries"),
    ("fish and chips", "fishchips", "crisp battered fish with thick chips and lemon"), ("lobster|crab|oysters?|clams?", "oysters", D["Seafood"][0]["oysters"]),
    ("bagels?", "bagel", "a toasted seeded bagel with cream cheese and smoked salmon beside a coffee"), ("doughnuts?|donuts?", "donuts", "a tray of glazed donuts beside two cups of coffee"),
    ("ice cream|gelato|frozen yogurt|creamery", "cones", D["Dessert"][0]["cones"]), ("cakes?|bake ?shop|cookies?", "cake", D["Dessert"][0]["cake"]),
    ("bakery|bread|pastry|patisserie|panaderia", "pastries", D["Cafe"][0]["pastries"]), ("coffee|coffeehouse|espresso|roasters", "coffee", D["Cafe"][0]["coffee"]),
    ("deli|delicatessen|sandwich|subs", "sandwich", D["American"][0]["sandwich"]), ("salads?|creative salad", "salad", D["American"][0]["salad"]), ("soup", "soupbread", D["Other"][0]["soupbread"]),
    ("steakhouse|steaks?", "steak", D["Steakhouse"][0]["steak"]), ("diner|pancake|breakfast", "pancakes", "a stack of pancakes with butter and berries beside eggs and coffee"), ("pizza|pizzeria|apizza", None, None),
]]
SETTING_CLUES = [(re.compile(rf"\b({w})\b", re.I), k) for w, k in [
    ("food truck|truck|curbside", "truck"), ("harbor|cove|beach|boatyard|seaside|dock|marina|landing|yacht|soundview|shore|saltwater|ocean", "waterfront"),
    ("beer garden|patio|terrace|backyard", "patio"), ("diner|luncheonette", "counter"), ("lounge|nightclub", "lounge"), ("tavern|pub|saloon|taproom|brewery|brewing|sports bar", "woodbar"),
    ("trattoria|osteria|ristorante", "diningroom"), ("brick oven|wood-fired|coalhouse", "ovenkitchen"),
]]


slug = lambda cuisine: re.sub(r"[^a-z]", "", cuisine.lower())


def pick(options, key, salt):
    """The same restaurant always gets the same choice."""
    options = list(options)
    return options[int(hashlib.sha256(f"{salt} {key}".encode()).hexdigest()[:8], 16) % len(options)]


def cover_for(r):
    """A restaurant -> its cover: a short key that names the file, and the parts the prompt is made from."""
    kind = r["cuisine"] if r["cuisine"] in D else "Other"
    foods, settings, times = D[kind]
    rid, name = str(r["id"]), r["name"]
    clue = next(((k, d) for rx, k, d in FOOD_CLUES if rx.search(name) and k), None) if kind not in ("Pizza", "Wine bar") else None
    place = next((k for rx, k in SETTING_CLUES if rx.search(name)), None)
    food = clue or (lambda k: (k, foods[k]))(pick(foods, rid, "food"))
    # Each food has one usual setting, or two for the biggest cuisines. That keeps the number of images down.
    at = list(foods).index(food[0]) if food[0] in foods else sum(map(ord, food[0]))
    usual = [settings[(at + i) % len(settings)] for i in range(2 if kind in BIG and not clue else 1)]
    setting = place or pick(usual, rid, "setting")
    time = pick(times, f"{food[0]} {setting}", "time")
    if setting in ("lounge", "woodbar"): time = "evening"
    bar = kind in ("Bar", "Wine bar")
    drinks = "wine" if bar or (r.get("servesAlcohol") and food[0] not in COFFEE and time == "evening") else "none"
    return {"key": f"{slug(kind)}-{food[0]}-{setting}" + ("-wine" if drinks == "wine" and not bar else ""), "cuisine": kind, "food": food[1], "setting": setting, "time": time, "drinks": drinks, "clue": bool(clue or place)}


def prompt_for(c):
    drink = {"wine": "Two glasses of wine or beer stand on the table.", "none": "Drinks are water, tea or coffee only, with no alcohol anywhere, and any shelves hold dishes and plants."}[c["drinks"]]
    what = "a restaurant" if c["cuisine"] == "Other" else f"a {c['cuisine'].lower()}" if c["cuisine"] in ("Bar", "Cafe", "Wine bar", "Steakhouse") else f"a {c['cuisine']} restaurant" if c["cuisine"] not in ("Fast food", "Pizza", "Dessert", "Seafood") else f"a casual {c['cuisine'].lower()} place"
    what = what.replace("a American", "an American").replace("a Italian", "an Italian").replace("a Indian", "an Indian").replace("a Asian", "an Asian")
    return "\n\n".join([f"An original illustrated scene of people sharing a meal at {what}. In the foreground: {c['food']}. The setting: {SETTING[c['setting']]}. {drink}", STYLE.format(light=LIGHT[c["time"]]), RULES])


def plan(restaurants):
    """Every cover needed, with the restaurants that use it. One per cuisine comes first, then the most used."""
    covers = {}
    for r in restaurants:
        c = cover_for(r)
        covers.setdefault(c["key"], {**c, "for": []})["for"].append(r["name"])
    ranked = sorted(covers.values(), key=lambda c: (-len(c["for"]), c["key"]))
    first, seen = [], set()
    for c in ranked:
        if c["cuisine"] not in seen:
            seen.add(c["cuisine"])
            first.append(c)
    return first + [c for c in ranked if c not in first]
