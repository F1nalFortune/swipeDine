"""A stand-in for the Google Places API, for testing before you pay for the real one.

fake_place_details() answers in the same shape Google does, so the real answer can take its place without changing
anything else. The numbers are made up, and always the same for the same restaurant. They're only used where there's
no real value, and the app labels them "Sample". The server leaves them out when it runs in production.
"""
import random

# type: (typical price level, usual opening hours)
HABITS = {
    "Fast food": (1, "10:00 AM – 10:00 PM"), "Cafe": (1, "7:00 AM – 4:00 PM"), "Dessert": (1, "11:00 AM – 9:00 PM"),
    "Pizza": (2, "11:00 AM – 10:00 PM"), "Bar": (2, "4:00 PM – 1:00 AM"), "Wine bar": (3, "4:00 PM – 11:00 PM"),
    "Steakhouse": (4, "5:00 PM – 10:00 PM"), "Seafood": (3, "11:30 AM – 9:30 PM"), "French": (3, "5:00 PM – 10:00 PM"),
    "Italian": (2, "11:30 AM – 10:00 PM"), "Japanese": (2, "12:00 – 10:00 PM"),
}
LEVELS = ["PRICE_LEVEL_INEXPENSIVE", "PRICE_LEVEL_MODERATE", "PRICE_LEVEL_EXPENSIVE", "PRICE_LEVEL_VERY_EXPENSIVE"]
DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]


def fake_place_details(key, cuisine):
    """What Google's Place Details might say about a restaurant."""
    rng = random.Random(f"swipedine {key}")
    level, hours = HABITS.get(cuisine, (2, "11:30 AM – 9:30 PM"))
    level = min(4, max(1, level + rng.choice([-1, 0, 0, 0, 0, 1])))
    closed = rng.choice(["Monday", "Monday", "Tuesday", None, None, None])
    return {
        "rating": round(min(4.9, max(3.1, rng.gauss(4.3, 0.3))), 1),
        "userRatingCount": int(min(4000, 15 + rng.lognormvariate(5, 1))),
        "priceLevel": LEVELS[level - 1],
        "regularOpeningHours": {"weekdayDescriptions": [f"{d}: {'Closed' if d == closed else hours}" for d in DAYS]},
    }


def from_google(g):
    """Google's field names -> the app's."""
    return {
        "rating": g.get("rating"),
        "ratingCount": g.get("userRatingCount"),
        "price": LEVELS.index(g["priceLevel"]) + 1 if g.get("priceLevel") in LEVELS else None,
        "hours": (g.get("regularOpeningHours") or {}).get("weekdayDescriptions"),
    }


def fill_gaps(place, key):
    """Adds made-up values where a restaurant has none, and lists them in "sample" so the app can label them."""
    made_up = from_google(fake_place_details(key, place["cuisine"]))
    gaps = [k for k in made_up if place.get(k) is None]
    if "rating" in gaps or "ratingCount" in gaps:  # these two only make sense together
        gaps = sorted({*gaps, "rating", "ratingCount"})
    return {**place, **{k: made_up[k] for k in gaps}, "sample": gaps}
