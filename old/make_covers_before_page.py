#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow>=11", "requests>=2.32"]
# ///
"""Makes SwipeDine's illustrated covers. Run it from the SwipeDine folder:

One cover per restaurant, from data/why_people_go.csv:
    uv run covers/make_covers.py --unique          make the ones you don't have yet, free, on this Mac
    uv run covers/make_covers.py --unique --openai the same with OpenAI's image model, which costs money
    uv run covers/make_covers.py --redo "Lucky"    make one again, a little different
    uv run covers/make_covers.py --review          a page with every prompt
    uv run covers/make_covers.py --words           look for made-up words in the finished covers

Shared covers, for restaurants without a brief: use --all, or --try for 4 tests.
Made one in ChatGPT? Run --prompts, save the image in covers/inbox under its key, then run this with no options.

It never makes the same cover twice, so you can stop it with Ctrl+C and carry on later.
"""
import argparse, base64, csv, datetime, hashlib, html, importlib.util, io, json, os, platform, re, shutil, subprocess, sys, time
from pathlib import Path

import requests
from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
import cover_prompts
from backup_covers import plan, prompt_for

OUT, ORIGINALS, INBOX = ROOT / "assets" / "covers", HERE / "originals", HERE / "inbox"
LOG, REVIEW, PROMPTS, APP_LIST = HERE / "made.csv", HERE / "review.html", HERE / "prompts.csv", ROOT / "src" / "data" / "covers.ts"
FAST_SIZE = 768  # pixels across with --fast, instead of 1024
WORDS = HERE / "words_found.json"  # the covers that --words found made-up words in
MFLUX = "mflux>=0.25,<0.26"
VISION = "pyobjc-framework-Vision>=11; sys_platform == 'darwin'"  # the Mac's own text recognition
OPENAI_MODEL = "gpt-image-2.5-sunburst"
ROUGH_COST = {"low": 0.006, "medium": 0.013, "high": 0.053}  # dollars an image in December 2026. Check openai.com/api/pricing
LOG_FIELDS = ["file", "made", "how", "license_or_terms", "seed", "closest_cover", "likeness", "prompt"]
TRIES = 3  # how many times to try for a cover that doesn't look like another one


def stop(message):
    raise SystemExit(f"\n{message}")


def left(seconds):
    return f"{seconds / 3600:.1f} hours" if seconds > 5400 else f"{seconds / 60:.0f} minutes"


def needed():
    file = ROOT / "src" / "data" / "restaurants.json"
    data = json.loads(file.read_text(encoding="utf-8"))
    return plan([r for r in data["restaurants"] if not r.get("photos")])


def log():
    if not LOG.exists(): return []
    with LOG.open(encoding="utf-8", newline="") as f: return list(csv.DictReader(f))


def save(name, image, how, terms, seed, prompt, near=("", "")):
    """Keeps the full-size original, a smaller copy for the app, and a record of where it came from."""
    image = image.convert("RGB")
    w, h = image.size
    if min(w, h) < 700: raise ValueError(f"only {w} x {h} pixels. Use the full-size image, at least 700 across")
    side = min(w, h)
    image = image.crop(((w - side) // 2, (h - side) // 2, (w + side) // 2, (h + side) // 2))
    ORIGINALS.mkdir(exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    image.save(ORIGINALS / f"{name}.png")
    small = min(900, side)
    image.resize((small, small), Image.LANCZOS).save(OUT / f"{name}.webp", quality=84, method=6)
    rows = [r for r in log() if r["file"] != name] + [{"file": name, "made": f"{datetime.date.today()}", "how": how, "license_or_terms": terms, "seed": seed, "closest_cover": near[0], "likeness": near[1], "prompt": prompt}]
    with LOG.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, LOG_FIELDS)
        w.writeheader()
        w.writerows(rows)


def words_in(image):
    """Made-up words the AI drew by mistake, read with the Mac's built-in text recognition. None if that isn't available."""
    try:
        import Vision
        from Foundation import NSData
    except ImportError: return None
    out = io.BytesIO()
    image.convert("RGB").save(out, "PNG")
    data = out.getvalue()
    request = Vision.VNRecognizeTextRequest.alloc().init()
    request.setRecognitionLanguages_(["en-US", "zh-Hans", "ja-JP"])
    request.setUsesLanguageCorrection_(False)
    Vision.VNImageRequestHandler.alloc().initWithData_options_(NSData.dataWithBytes_length_(data, len(data)), None).performRequests_error_([request], None)
    found = [line.topCandidates_(1)[0] for line in request.results() or []]
    real = lambda s: len(re.findall(r"[A-Za-z]", s)) >= 3 or len(re.findall(r"[\u3040-\u30ff\u4e00-\u9fff]", s)) >= 2
    return [str(t.string()) for t in found if t.confidence() >= 0.3 and real(str(t.string()))]


def look_for_words():
    """Checks every finished cover for made-up words."""
    files, names = sorted(OUT.glob("*.webp")), {k: b["name"] for k, b in cover_prompts.ready().items()}
    bad = {}
    for f in files:
        found = words_in(Image.open(f))
        if found is None: stop("This check uses text recognition that's built into macOS, so it only works on a Mac.")
        if found:
            bad[f.stem] = found
            print(f"Words in {names.get(f.stem, f.stem)}: {', '.join(found[:4])}")
    WORDS.write_text(json.dumps(bad, ensure_ascii=False), encoding="utf-8")
    print(f"Checked {len(files)} covers. {len(bad)} have words in them.")


class OnThisMac:
    """Z-Image Turbo: free, and its Apache 2.0 license allows commercial use."""
    how, terms = "Z-Image Turbo on this computer", "Apache 2.0"

    def __init__(self, bits, size=1024):
        self.size = size
        import mlx.core as mx
        from mflux.models.z_image import ZImageTurbo
        print("Loading the image model. The first time, it downloads about 6 GB.")
        self.model = ZImageTurbo(quantize=bits)
        mx.set_cache_limit(1000**3)
        self.clear = mx.clear_cache

    def make(self, prompt, seed):
        made = self.model.generate_image(prompt=prompt, seed=seed, num_inference_steps=9, width=self.size, height=self.size)
        self.clear()
        if hasattr(self.model, "prompt_cache"): self.model.prompt_cache.clear()
        return made.image


class OpenAI:
    """OpenAI's image model. Costs money, and needs OPENAI_API_KEY in covers/.env."""
    terms = "OpenAI terms of use"

    def __init__(self, quality):
        self.quality, self.how = quality, f"OpenAI {OPENAI_MODEL}, {quality}"
        env = HERE / ".env"
        lines = env.read_text(encoding="utf-8").splitlines() if env.exists() else []
        saved = next((x.split("=", 1)[1].strip().strip("\"'") for x in lines if x.strip().startswith("OPENAI_API_KEY=")), "")
        self.key = os.environ.get("OPENAI_API_KEY") or saved
        if not self.key: stop("Add your OpenAI key first: make a file named .env in the covers folder with one line, OPENAI_API_KEY=your key.\nNever put it in the app or in a chat.")

    def make(self, prompt, seed):
        for wait in (5, 20, 60, None):
            r = requests.post("https://api.openai.com/v1/images/generations", timeout=300, headers={"Authorization": f"Bearer {self.key}"},
                              json={"model": OPENAI_MODEL, "prompt": prompt, "size": "1024x1024", "quality": self.quality, "output_format": "png"})
            if r.ok: return Image.open(io.BytesIO(base64.b64decode(r.json()["data"][0]["b64_json"])))
            if r.status_code not in (429, 500, 502, 503) or wait is None:
                try: why = r.json()["error"]["message"]
                except Exception: why = r.text[:200]
                stop(f"OpenAI said no ({r.status_code}): {why}")
            time.sleep(wait)


def check_mac():
    if platform.system() != "Darwin" or platform.machine() != "arm64":
        stop("The free option needs a Mac with an Apple chip. Use --openai, or --prompts to make them in ChatGPT.")
    memory = int(subprocess.run(["sysctl", "-n", "hw.memsize"], capture_output=True, text=True).stdout or 0) / 1024**3
    free = shutil.disk_usage(Path.home()).free / 1000**3
    if free < 15: stop(f"The model and its tools need about 15 GB of free space, and this Mac has {free:.0f} GB. Free some up, or use --openai.")
    print(f"This Mac has {memory:.0f} GB of memory.")
    if memory < 12: print("That's tight. Close other apps. If it crashes or crawls, use --openai or --prompts instead.")


def run_with_tools(*tools):
    """Starts this script again with the tools it needs installed, which uv keeps out of your other projects."""
    loads_as = lambda t: "Vision" if t == VISION else re.split(r"[<>=]", t)[0]  # some tools load under a different name
    missing = [t for t in tools if not importlib.util.find_spec(loads_as(t))]
    if not missing: return
    if os.environ.get("SWIPEDINE_COVERS"):
        if missing == [VISION] and len(tools) > 1:
            print("Text recognition isn't available, so new covers won't be checked for made-up words. Carrying on.", flush=True)
            return
        stop(f"These didn't install: {', '.join(map(loads_as, missing))}. Send this message to Claude.")
    print("Getting the image tools ready. The first time can take a few minutes.", flush=True)
    raise SystemExit(subprocess.run(["uv", "run", *[x for t in tools for x in ("--with", t)], "--script", str(Path(__file__).resolve()), *sys.argv[1:]], env={**os.environ, "SWIPEDINE_COVERS": "1"}).returncode)


def take_in(covers):
    """Images you made elsewhere: save each as covers/inbox/<key>.png."""
    INBOX.mkdir(exist_ok=True)
    known = {**{c["key"]: prompt_for(c) for c in covers}, **{k: cover_prompts.prompt_for(b) for k, b in cover_prompts.ready().items()}}
    done = INBOX / "done"
    for f in sorted(INBOX.iterdir()):
        if f.suffix.lower() not in (".png", ".jpg", ".jpeg", ".webp"): continue
        key = f.stem.rsplit("--", 1)[0]
        if key not in known:
            print(f"Skipped {f.name}: the name has to match a key in covers/prompts.csv.")
            continue
        try: save(f.stem, Image.open(f), "Added by hand", "Check the tool you used", "", known[key])
        except Exception as e:
            print(f"Skipped {f.name}: {e}.")
            continue
        done.mkdir(exist_ok=True)
        f.replace(done / f.name)
        print(f"Added {f.name}")


def refresh(covers):
    """Tells the app which covers exist, and builds the review page."""
    files = sorted(p.stem for p in OUT.glob("*.webp")) if OUT.exists() else []
    sets = {}
    for name in files: sets.setdefault(name.rsplit("--", 1)[0], []).append(name)
    # One cover can serve every branch of the same place.
    places = json.loads((ROOT / "src" / "data" / "restaurants.json").read_text(encoding="utf-8"))["restaurants"]
    for k, b in cover_prompts.ready().items():
        if b.get("all_locations") and k in sets:
            for p in places:
                if p["name"] == b["name"]: sets.setdefault(str(p["id"]), sets[k])
    link = lambda n: f"require('../../assets/covers/{n}.webp')"
    lines = [f"  '{k}': [{', '.join(map(link, v))}]," for k, v in sets.items()]
    APP_LIST.write_text("// Made by covers/make_covers.py. Don't edit it by hand.\nexport const COVERS: Record<string, number[]> = {\n" + "".join(x + "\n" for x in lines) + "};\n", encoding="utf-8")
    by_key = {**{c["key"]: c for c in covers}, **{k: {"for": [b["name"]]} for k, b in cover_prompts.briefs().items()}}
    near = {r["file"]: r for r in log()}
    def like(n):
        r = near.get(n, {})
        if not r.get("likeness"): return ""
        close = by_key.get(r["closest_cover"].rsplit("--", 1)[0], {"for": [r["closest_cover"]]})["for"]
        alert = " Too alike, so take a look." if float(r["likeness"]) >= cover_prompts.LIMIT else ""
        return f"<br>Closest: {html.escape(close[0])}, {float(r['likeness']):.0%} alike.{alert}"
    cards = "".join(f'<figure><img loading="lazy" src="../assets/covers/{n}.webp"><figcaption><b>{html.escape(n)}</b>{html.escape(", ".join(by_key.get(n.rsplit("--", 1)[0], {"for": ["Not used now"]})["for"]))}{like(n)}</figcaption></figure>' for n in files)
    REVIEW.write_text(f"""<!doctype html><meta charset="utf-8"><title>SwipeDine covers</title><style>body{{font:15px system-ui;margin:28px;color:#1a1216}}main{{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:22px}}
figure{{margin:0}}img{{width:100%;border-radius:12px;display:block}}figcaption{{padding-top:8px;color:#6d5d63;line-height:1.4}}b{{display:block;color:#7a1737;user-select:all}}</style>
<h1>{len(files)} covers to check</h1><p>Look for extra fingers, floating forks, stray letters, anything like a logo or a famous artwork, and food that doesn\'t suit the restaurants listed.<br>To replace one: <code>uv run covers/make_covers.py --redo KEY</code></p><main>{cards}</main>""", encoding="utf-8")
    mine = [k for k in sets if k.isdigit()]
    shared = [k for k in sets if not k.isdigit()]
    have = sum(len(c["for"]) for c in covers if c["key"] in sets)
    total = sum(len(c["for"]) for c in covers)
    print(f"\n{len(mine)} restaurants have their own cover. {len(shared)} shared covers fill in for others.\nCheck them: open covers/review.html\nThen restart the app with: npx expo start --clear")


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--review", action="store_true", help="write a page with every prompt, and make nothing")
    a.add_argument("--unique", action="store_true", help="make one cover per restaurant")
    a.add_argument("--try", dest="sample", action="store_true", help="make 4 test covers")
    a.add_argument("--all", action="store_true", help="make every cover you still need")
    a.add_argument("--count", type=int, help="make this many, most useful first")
    a.add_argument("--only", nargs="+", metavar="KEY", help="make just these")
    a.add_argument("--redo", nargs="+", metavar="KEY", help="make these again")
    a.add_argument("--variants", type=int, default=1, help="how many versions of each cover (default 1)")
    a.add_argument("--openai", action="store_true", help="use OpenAI's image model, which costs money")
    a.add_argument("--quality", choices=list(ROUGH_COST), default="medium", help="OpenAI quality (default medium)")
    a.add_argument("--bits", type=int, choices=[4, 8], default=4, help="8 is a little sharper and needs about 24 GB of memory (default 4)")
    a.add_argument("--fast", action="store_true", help=f"draw at {FAST_SIZE} pixels, which has about half as much to draw")
    a.add_argument("--compare", metavar="NAME", help="draw one restaurant both ways into covers/speed_test, to compare")
    a.add_argument("--words", action="store_true", help="look for made-up words in the finished covers")
    a.add_argument("--prompts", action="store_true", help="save the prompts as a file")
    o = a.parse_args()
    if o.words:
        run_with_tools(VISION)
        return look_for_words()
    covers = needed()
    briefs = cover_prompts.ready()
    places = json.loads((ROOT / "src" / "data" / "restaurants.json").read_text(encoding="utf-8"))["restaurants"]
    wants = {str(r["id"]) for r in places if not r.get("photos")}  # in the app, with no real photo
    wrong = cover_prompts.problems()
    if wrong: stop("Fix these in data/why_people_go.csv first:\n  " + "\n  ".join(wrong))
    cover_prompts.page()
    if o.review:
        print("Read them: open covers/prompts.html")
        return
    keys = {c["key"]: c for c in covers}
    if o.prompts:
        with PROMPTS.open("w", encoding="utf-8-sig", newline="") as f:
            w = csv.writer(f)
            w.writerow(["key", "restaurants", "prompt"])
            w.writerows([k, b["name"], cover_prompts.prompt_for(b)] for k, b in cover_prompts.ready().items() if k in wants and not (OUT / f"{k}.webp").exists())
            w.writerows([c["key"], len(c["for"]), prompt_for(c)] for c in covers)
        print(f"Saved {len(covers)} prompts to covers/prompts.csv. Save each finished image in covers/inbox, named with its key, such as {covers[0]['key']}.png. Then run this again with no options.")
        return

    if o.compare:
        found = cover_prompts.find([o.compare])[0]
        if not found: stop(f"No restaurant with a picture idea matches {o.compare}.")
        check_mac()
        run_with_tools(MFLUX)
        artist, folder, took = OnThisMac(o.bits), HERE / "speed_test", {}
        folder.mkdir(exist_ok=True)
        artist.size = 256
        artist.make("warm up", 1)  # so loading time doesn't count against the first one
        for label, size in (("full", 1024), ("fast", FAST_SIZE)):
            artist.size, start = size, time.time()
            image = artist.make(cover_prompts.prompt_for(cover_prompts.ready()[found[0]]), 7).convert("RGB")
            took[label] = round(time.time() - start)
            side = min(900, size)
            image.resize((side, side), Image.LANCZOS).save(folder / f"{label}.webp", quality=84, method=6)
            print(f"Drew it {label}: {took[label]} seconds", flush=True)
        (folder / "times.json").write_text(json.dumps(took), encoding="utf-8")
        return

    take_in(covers)
    names = lambda c: [c["key"] if i == 1 else f"{c['key']}--{i}" for i in range(1, max(1, o.variants) + 1)]
    old = {r["file"]: r for r in log()}
    if o.unique:
        todo = [(k, {"for": [b["name"]], "brief": b}) for k, b in briefs.items() if k in wants and not (OUT / f"{k}.webp").exists()]
        if o.count: todo = todo[: o.count]
    elif o.redo or o.only:
        want = [x for w in (o.redo or o.only) for x in ([w] if w.rsplit("--", 1)[0] in keys else cover_prompts.find([w])[0] or [w])]
        mine = {k: {"for": [b["name"]], "brief": b} for k, b in briefs.items()}
        keys = {**keys, **mine}
        bad = [k for k in want if k.rsplit("--", 1)[0] not in keys]
        if bad: stop(f"No cover matches {', '.join(bad)}. Use the restaurant's name, or a name from covers/review.html.")
        todo = [(k, keys[k.rsplit("--", 1)[0]]) for k in want]
    elif o.sample: todo = [next((c["key"], c) for c in covers if c["cuisine"] == k) for k in ("Italian", "Japanese", "American", "Cafe") if any(c["cuisine"] == k for c in covers)]
    elif o.all or o.count: todo = [(n, c) for i in range(max(1, o.variants)) for c in covers for n in [names(c)[i]]]
    else: todo = []
    if not (o.redo or o.unique): todo = [t for t in todo if not (OUT / f"{t[0]}.webp").exists()]
    if o.count: todo = todo[: o.count]
    if not todo:
        if o.sample or o.all or o.count or o.only or o.unique: print("Those are already made.")
        return refresh(covers)

    one_each = any("brief" in c for _, c in todo)
    if o.openai:
        if one_each: run_with_tools("torch", "transformers", "numpy")
        artist = OpenAI(o.quality)
        cost = len(todo) * ROUGH_COST[o.quality]
        most = f", or up to ${cost * TRIES:.2f} if every one needs all {TRIES} tries" if one_each else ""
        print(f"{len(todo)} images at {o.quality} quality, roughly ${cost:.2f}{most}. Check OpenAI's current prices.")
        if input("Type yes to spend it: ").strip().lower() != "yes": stop("Nothing was made or charged.")
    else:
        check_mac()
        run_with_tools(MFLUX, VISION)
        artist = OnThisMac(o.bits, FAST_SIZE if o.fast else 1024)
    eye = None
    if one_each:
        eye = cover_prompts.Likeness(ORIGINALS)
        eye.catch_up()
    if platform.system() == "Darwin" and not o.openai:  # keeps the Mac awake while it draws
        subprocess.Popen(["caffeinate", "-i", "-w", str(os.getpid())])
    start, failed = time.time(), 0
    try:
        for n, (name, c) in enumerate(todo, 1):
            try:
                before = old.get(name, {}).get("seed")
                seed = int(before) + 1 if o.redo and str(before).isdigit() else int(hashlib.sha256(name.encode()).hexdigest()[:6], 16)
                if "brief" in c:
                    best = None
                    for t in range(TRIES):
                        prompt = cover_prompts.prompt_for(c["brief"])
                        image = artist.make(prompt, seed + t * 1000)
                        near = eye.closest(image, name)
                        try: words = words_in(image) or []
                        except Exception as e:  # never lose a cover over this
                            words = []
                            print(f"  Text recognition had a problem ({type(e).__name__}: {e}), so {c['for'][0]} wasn't checked for words.", flush=True)
                        if best is None or (len(words), near[1]) < best[4]: best = (image, seed + t * 1000, prompt, near, (len(words), near[1]))
                        if near[1] < cover_prompts.LIMIT and not words: break
                        if words:
                            print(f"  {c['for'][0]} came out with made-up words. " + ("Trying again." if t + 1 < TRIES else "Keeping the best one. Check it."))
                            continue
                        print(f"  {c['for'][0]} came out {near[1]:.0%} like {cover_prompts.briefs().get(near[0], {}).get('name', near[0])}. " + ("Trying again." if t + 1 < TRIES else "Keeping the most different one. Check it."))
                    image, seed, prompt, near, _ = best
                    save(name, image, artist.how, artist.terms, seed, prompt, near)
                    eye.catch_up()
                else:
                    prompt = prompt_for(c)
                    save(name, artist.make(prompt, seed), artist.how, artist.terms, seed, prompt)
            except Exception as e:  # one bad cover shouldn't stop the rest, but three in a row means something is wrong
                failed += 1
                print(f"  {c['for'][0]} didn't work ({type(e).__name__}: {e}), so I skipped it.", flush=True)
                if failed == 3: raise
                continue
            failed = 0
            each = (time.time() - start) / n
            print(f"{n} of {len(todo)}: {c['for'][0] if 'brief' in c else name}. About {left(each * (len(todo) - n))} left", flush=True)
    except KeyboardInterrupt:
        print("\nStopped. Run the same command to carry on.")
    finally:
        refresh(covers)


if __name__ == "__main__":
    main()
