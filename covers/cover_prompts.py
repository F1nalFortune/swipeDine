"""One cover per restaurant: its signature dish, or the atmosphere people go for.

Everything comes from data/why_people_go.csv: why people go, where we learned it, the picture and its colors.
The style line below is the same for every cover, so they look like a set. Keep the picture to a sentence or two.
"""
import csv, html, json, re
from pathlib import Path

HERE = Path(__file__).resolve().parent
WHY, PAGE = HERE.parent / "data" / "why_people_go.csv", HERE / "prompts.html"

# Only name things you want to see. This model draws whatever you mention, even after "no" or "without".
STYLE = ("Richly detailed editorial illustration with bold simplified shapes, layered depth, warm glowing lamplight, deep shadows and fine paper grain, like a modern vintage travel poster. "
         "The scene fills the whole square and runs off all four edges.")
LIMIT = 0.85  # how alike two covers can be, from 0 to 1, before the newer one is made again


def ready():
    """ID -> row, for every restaurant with a picture written down."""
    if not WHY.exists(): return {}
    with WHY.open(encoding="utf-8-sig", newline="") as f: rows = [{k: (v or "").strip() for k, v in r.items() if k} for r in csv.DictReader(f)]
    return {r["id"]: {**r, "all_locations": r["all_locations"].lower() == "yes"} for r in rows if r["picture"]}


briefs = ready


def prompt_for(b):
    reason = re.sub(r",? (since|from|in) \d[\d:]*( in the morning)?", "", b["why"]).rstrip(".")  # numbers end up painted in the picture
    why = f"Why people go: {reason}. Make the viewer want exactly that.\n\n" if b["why"] and b["picture_from"] != "type of food" else ""
    return f"{why}{b['picture']}\n\nColors: {b['colors'].rstrip('.')}.\n\n{STYLE}"


def find(words):
    """Names or IDs -> location IDs. Returns (found, not found)."""
    found, missing = [], []
    for w in words:
        hits = [k for k, b in ready().items() if w == k or w.lower() in b["name"].lower()]
        found += hits
        if not hits: missing.append(w)
    return found, missing


def problems():
    out = []
    for b in ready().values():
        out += [f"{b['name']}: {p} is empty" for p in (("colors",) if b["picture_from"] == "type of food" else ("why", "colors", "source")) if not b[p]]
        if b["picture_from"] != "type of food" and b["name"].lower() in prompt_for(b).lower(): out.append(f"{b['name']}: leave its name out of the why and the picture, or the AI draws made-up signs")
    return out


def page():
    """Every prompt on one page, with where each reason came from."""
    e = html.escape
    cards = [f'<section><h2>{e(b["name"])}</h2><p class="fact">{e(b["fact"])} {" ".join(f"""<a href="{e(u)}">Source</a>""" for u in b["source"].split())}</p>' + "".join(f"<p>{e(x)}</p>" for x in prompt_for(b).split("\n\n")[:-1]) + "</section>" for b in ready().values()]
    PAGE.write_text(f"""<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>SwipeDine cover prompts</title><style>
body{{font:16px/1.55 system-ui,sans-serif;color:#1a1216;margin:0 auto;max-width:720px;padding:40px 20px 80px}}h1{{font:500 38px/1.1 Georgia,serif}}h2{{font:500 25px/1.2 Georgia,serif;margin:0}}section{{border-top:1px solid #e6dcdf;padding:24px 0}}p{{margin:8px 0}}a{{color:#7a1737}}.fact{{color:#6d5d63}}</style>
<h1>Cover prompts</h1><p>Every one ends with: {e(STYLE)}</p>{"".join(cards)}</html>""", encoding="utf-8")


class Likeness:
    """Compares images by what's in them and how they're laid out, using DINOv2, a small free vision model from Meta (Apache 2.0)."""

    def __init__(self, folder):
        import torch
        from transformers import AutoModel
        self.torch, self.folder, self.file = torch, folder, HERE / "embeddings.json"
        self.model = AutoModel.from_pretrained("facebook/dinov2-small").eval()
        self.saved = json.loads(self.file.read_text()) if self.file.exists() else {}

    def read(self, image):
        import numpy as np
        x = np.asarray(image.convert("RGB").resize((224, 224)), dtype="float32") / 255
        x = (x - np.array([0.485, 0.456, 0.406], "float32")) / np.array([0.229, 0.224, 0.225], "float32")
        with self.torch.no_grad():
            out = self.model(pixel_values=self.torch.from_numpy(x.transpose(2, 0, 1)[None])).last_hidden_state[0]
        v = self.torch.cat([out[0], out[1:].mean(0)])  # the whole picture, plus the average of its parts
        return (v / v.norm()).tolist()

    def catch_up(self):
        """Reads any finished cover it hasn't seen, and forgets deleted ones."""
        from PIL import Image
        files = {p.stem: p for p in self.folder.glob("*.png")} if self.folder.exists() else {}
        marks = {n: f"{p.stat().st_size}-{int(p.stat().st_mtime)}" for n, p in files.items()}
        self.saved = {n: s for n, s in self.saved.items() if s["mark"] == marks.get(n)}
        for n, p in files.items():
            if n not in self.saved: self.saved[n] = {"mark": marks[n], "v": self.read(Image.open(p))}
        self.file.write_text(json.dumps(self.saved))

    def closest(self, image, skip):
        """(the most similar finished cover, how similar from 0 to 1)"""
        v = self.read(image)
        near = [(sum(a * b for a, b in zip(v, s["v"])), n) for n, s in self.saved.items() if n != skip]
        score, name = max(near, default=(0.0, ""))
        return name, round(score, 3)
