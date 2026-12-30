"""Builds covers/review.html, the page for looking over the finished covers."""
import csv, datetime, hashlib, html
from pathlib import Path

import cover_prompts

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
COVERS = ROOT / "assets" / "covers"


def rows(path):
    if not path.exists(): return []
    with path.open(encoding="utf-8-sig", newline="") as f: return list(csv.DictReader(f))


def build_page():
    """covers/review.html: the finished copy of every cover, newest first. Updated after each one is drawn."""
    e, info, near = html.escape, cover_prompts.ready(), {r["file"]: r for r in rows(HERE / "made.csv")}
    said = {r["id"]: r for r in rows(ROOT / "data" / "qa_covers.csv")}
    files = sorted((p for p in COVERS.glob("*.webp") if p.stem.isdigit()), key=lambda p: -p.stat().st_mtime)
    names = [info.get(p.stem, {}).get("name") or said.get(p.stem, {}).get("name") or p.stem for p in files]
    cards = []
    for p, name in zip(files, names):
        b, was, made = info.get(p.stem, {}), said.get(p.stem, {}), datetime.datetime.fromtimestamp(p.stat().st_mtime)
        verdict = was.get("verdict", "") if was.get("image") == hashlib.md5(p.read_bytes()).hexdigest()[:10] else ""
        alike = float(near.get(p.stem, {}).get("likeness") or 0) >= cover_prompts.LIMIT
        state = "pass" if verdict == "pass" else "redo" if verdict == "redo" else "new"
        what = b.get("why") or ("A typical dish for this kind of place" if b else "")
        cards.append(f'<figure{" class=bad" if state == "redo" else ""} tabindex="0" data-state="{state}" data-alike="{int(alike)}" data-id="{p.stem}" data-made="{int(p.stat().st_mtime)}" data-find="{e((name + " " + b.get("cuisine", "")).lower())}"><img loading="lazy" alt="" src="../assets/covers/{p.name}?v={int(p.stat().st_mtime)}">'
                     f'<figcaption><b>{e(name)}</b>{e(what)}<small>{made:%b} {made.day}, {made:%I:%M %p}{" · Passed" if state == "pass" else " · Draw again" + (": " + e(was["note"]) if was.get("note") else "") if state == "redo" else ""}{" · Looks a lot like another one" if alike else ""}</small></figcaption></figure>')
    (HERE / "review.html").write_text("""<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>SwipeDine covers</title><style>
body{font:15px/1.45 system-ui,sans-serif;margin:0;padding:28px 28px 120px;color:#1a1216}h1{font:500 34px/1.1 Georgia,serif;margin:0 0 6px}p{margin:0 0 18px;color:#6d5d63}
nav{position:sticky;top:0;background:#fff;padding:12px 0;display:flex;gap:8px;flex-wrap:wrap;z-index:1}button,input{font:inherit;padding:8px 14px;border:1px solid #dccfd3;border-radius:20px;background:#fff;color:inherit}button{cursor:pointer}button[aria-pressed=true]{background:#7a1737;border-color:#7a1737;color:#fff}input{min-width:220px}
main{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:24px;margin-top:8px}figure{margin:0;cursor:pointer}figure[hidden]{display:none}img{width:100%;aspect-ratio:1;border-radius:14px;display:block;background:#f3eef0}figcaption{padding-top:8px;color:#4d4046}b{display:block;color:#1a1216;font-size:16px}small{display:block;color:#7c6b71;font-size:13px}
figure.bad img{outline:5px solid #c4203f;outline-offset:-5px;opacity:.75}figure:focus-visible{outline:3px solid #7a1737;outline-offset:4px;border-radius:14px}
footer{position:fixed;left:0;right:0;bottom:0;background:#1a0810;color:#fff;padding:14px 28px;display:flex;gap:16px;align-items:center}footer span{flex:1}footer button{background:#fff;color:#1a0810;white-space:nowrap}</style>
"""+f"""<h1>{len(files)} covers, newest first</h1><p>Click any that look wrong, and click again to undo. Then press Save. The rest are passed.</p>
<nav><button data-show="all" aria-pressed="true">All</button><button data-show="new" aria-pressed="false">Not reviewed</button><button data-show="redo" aria-pressed="false">To draw again</button><button data-show="alike" aria-pressed="false">Look-alikes</button><input type="search" placeholder="Search name or cuisine" aria-label="Search name or cuisine"></nav>
<main>{"".join(cards)}</main>"""+"""<footer><span></span><button>Save</button></footer><script>
const all=[...document.querySelectorAll('figure')],tabs=[...document.querySelectorAll('nav button')],find=document.querySelector('input'),bar=document.querySelector('footer'),line=bar.querySelector('span'),save=bar.querySelector('button'),live=location.protocol==='http:';let show='all';
const list=()=>{const q=find.value.trim().toLowerCase();for(const f of all)f.hidden=!((show==='all'||(show==='alike'?f.dataset.alike==='1':f.dataset.state===show))&&f.dataset.find.includes(q))};
const bad=()=>all.filter(f=>f.classList.contains('bad'));
const count=()=>{const n=bad().length;line.textContent=live?`${n} to draw again, ${all.length-n} good`:'To save your picks, open this page from notebook 07 with open_review().';save.hidden=!live;save.textContent='Save'};
const flip=f=>{f.classList.toggle('bad');count()};count();
for(const t of tabs)t.onclick=()=>{show=t.dataset.show;tabs.forEach(x=>x.setAttribute('aria-pressed',x===t));list()};find.oninput=list;
for(const f of all){f.onclick=()=>flip(f);f.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();flip(f)}}}
save.onclick=async()=>{save.textContent='Saving';try{const r=await fetch('save'+location.search,{method:'POST',body:JSON.stringify(all.map(f=>({id:f.dataset.id,made:f.dataset.made,bad:f.classList.contains('bad')})))});if(!r.ok)throw 0;line.textContent=await r.text();save.textContent='Saved'}catch{line.textContent='That didn\\'t save. Run open_review() in the notebook again, then try once more.';save.textContent='Try again'}};
</script></html>""", encoding="utf-8")
