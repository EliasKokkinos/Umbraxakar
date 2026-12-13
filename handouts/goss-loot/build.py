"""Builds the Goss loot page from items.json.

Run:  python build.py
Content lives in items.json (strings may hold inline HTML: <i>, <b>).
This file holds only the template and styling.
"""
from pathlib import Path
import html
import json
import re

HERE = Path(__file__).parent
OUT = [
    Path(r"C:\Users\Myrmidon\Nextcloud\Dungeons & Dragons\Book of the Fallen Flight of Dragons\Session 72\Session 72 Loot.html"),
    HERE.parent / "session-72-loot.html",
]
E = html.escape

CSS = """
:root{
  --ink:#1c1b19; --red:#58180d; --rule:#9c2b1b; --gold:#c9ad6a;
  --tint:#e0e5c1; --stripe:#eef1de; --muted:#5b5750;
  --serif:"Palatino Linotype","Book Antiqua",Palatino,"Iowan Old Style","URW Palladio L",P052,Georgia,serif;
  --sans:Optima,Candara,"Gill Sans","Gill Sans MT","Segoe UI","Noto Sans",sans-serif;
}
*{box-sizing:border-box}
@media (prefers-reduced-motion:no-preference){html{scroll-behavior:smooth}}
body{margin:0;background:#fff;color:var(--ink);font:18px/1.6 var(--serif);padding:40px 16px 96px;
  -webkit-text-size-adjust:100%;text-rendering:optimizeLegibility}
main{max-width:43rem;margin:0 auto}
p{margin:0 0 .8em}
a{color:var(--red);text-decoration-thickness:1px;text-underline-offset:.15em}
a:hover{color:var(--rule)}
a:focus-visible{outline:2px solid var(--rule);outline-offset:2px}
section,article{scroll-margin-top:16px}

/* Headings: red small caps, as in the 5e books */
h1,h2,h3{font-family:var(--serif);font-weight:400;font-variant:small-caps;color:var(--red);
  line-height:1.1;margin:0;letter-spacing:.01em}
h1{font-size:clamp(2.3rem,9vw,3.6rem)}
h2{font-size:1.9rem;margin-top:2.6rem;padding-bottom:.1em;border-bottom:2px solid var(--gold);margin-bottom:.7rem}
h3{font-size:1.5rem}

/* Page head */
.kicker{font-style:italic;color:var(--muted);font-size:.95rem;margin-bottom:.3rem}
.lede{font-style:italic;font-size:1.2rem;line-height:1.45;margin:.5rem 0 1.3rem}
nav{font-family:var(--sans);font-size:.95rem;border-top:1px solid var(--gold);border-bottom:1px solid var(--gold);
  padding:.45rem 0;margin-top:1.4rem;display:flex;flex-wrap:wrap;gap:.2rem 1.5rem}
nav a{text-decoration:none;font-weight:600}
nav a:hover{text-decoration:underline}

/* Sidebar boxes: DM notes, never rules text */
.sidebar{font-family:var(--sans);font-size:.94rem;line-height:1.5;background:var(--tint);
  border-top:2px solid var(--ink);border-bottom:2px solid var(--ink);padding:.75rem 1rem;margin:1.1rem 0;
  -webkit-print-color-adjust:exact;print-color-adjust:exact}
.sidebar h4{font:700 1.05rem/1.2 var(--sans);font-variant:small-caps;letter-spacing:.03em;margin:0 0 .35rem}
.sidebar ul{margin:0;padding-left:1.15rem}
.sidebar li+li{margin-top:.3rem}
p.sidebar{margin-bottom:0}

/* Chapter-opening drop cap */
#framing p:first-of-type::first-letter{float:left;font-size:3.9em;line-height:.8;padding:.08em .08em 0 0;color:var(--red)}

/* The list */
.table-wrap{overflow-x:auto;margin:1rem 0}
table{border-collapse:collapse;width:100%;min-width:34rem;font-family:var(--sans);font-size:.94rem;line-height:1.35}
th,td{text-align:left;vertical-align:top;padding:.4rem .65rem}
th{font-weight:700;vertical-align:bottom;border-bottom:1px solid var(--ink)}
tbody tr:nth-child(odd){background:var(--stripe);-webkit-print-color-adjust:exact;print-color-adjust:exact}
th:first-child,td:first-child{text-align:center;width:2.4rem}
td a{font-weight:600}

/* Item and spell entries */
article{margin-top:2.4rem}
h3 .num{font-variant:normal;font-size:.75em;color:var(--rule);margin-right:.15em}
.kind{font-style:italic;margin:.15rem 0 0}
.taper{height:5px;background:var(--rule);clip-path:polygon(0 0,100% 50%,0 100%);margin:.45rem 0 .75rem;
  -webkit-print-color-adjust:exact;print-color-adjust:exact}
.stats{margin:0 0 .8rem}
.stats dt,.stats dd{display:inline;margin:0}
.stats dt{font-weight:700}
.stats dt::after{content:":"}
.rule{margin:0}
.rule+.rule{text-indent:1.2em}
.rule>b:first-child{font-style:italic}
.foot{font-family:var(--sans);font-size:.88rem;margin:1rem 0 0;display:flex;flex-wrap:wrap;gap:.2rem 1.4rem}
section>ul{padding-left:1.3rem;margin:0 0 .8em}
section>ul li+li{margin-top:.35rem}
section>ul li::marker{color:var(--rule)}

@media (max-width:520px){
  body{font-size:17px;padding-top:24px}
  h2{font-size:1.6rem} h3{font-size:1.35rem}
}

@page{margin:18mm 16mm}
@media print{
  body{font-size:11pt;padding:0}
  main{max-width:none}
  nav,.back{display:none}
  a{color:#000;text-decoration:underline}
  h1,h2,h3{break-after:avoid}
  article,.sidebar,tr,li{break-inside:avoid}
  .kind,.taper,.stats{break-after:avoid}
  table{min-width:0}
  .ext::after{content:" (" attr(href) ")";word-break:break-all}
}
"""


def bullets(lines):
    return "<ul>" + "".join(f"<li>{x}</li>" for x in lines) + "</ul>"


def coin_label(line):
    """Short name for a coin line: its bold part if it has one, else the plain text."""
    bold = re.search(r"<b>(.*?)</b>", line)
    return bold.group(1) if bold else re.sub(r"<[^>]+>", "", line)


def render_item(n, it):
    """One entry. n is its number in the list, or None for a referenced spell."""
    num = f"<span class='num'>{n}.</span> " if n else ""
    o = [f"<article id='{it['id']}'><h3>{num}{E(it['name'])}</h3>"
         f"<p class='kind'>{E(it['kind'])}. {E(it['source'])}.</p><div class='taper'></div>"]
    if it.get("stats"):
        o.append("<dl class='stats'>" + "".join(f"<div><dt>{E(k)}</dt> <dd>{E(v)}</dd></div>" for k, v in it["stats"]) + "</dl>")
    if it.get("story"):
        o.append(f"<p class='story'>{it['story']}</p>")
    o.append("".join(f"<p class='rule'>{r}</p>" for r in it["rules"]))
    if it.get("open"):
        o.append("<aside class='sidebar open'><h4>Open for the DM</h4>" + bullets(it["open"]) + "</aside>")
    foot = ""
    if it.get("link"):
        foot = f"<a class='ext' href='{E(it['link']['url'])}' target='_blank' rel='noopener'>{E(it['link']['label'])}</a>"
    o.append(f"<p class='foot'>{foot}<a class='back' href='#list'>back to the list</a></p></article>")
    return "".join(o)


def render(d):
    o = [f"<!doctype html><html lang='en'><head><meta charset='utf-8'>"
         f"<meta name='viewport' content='width=device-width, initial-scale=1'>"
         f"<title>{E(d['title'])}</title><style>{CSS}</style></head><body><main id='top'>"]
    o.append(f"<header><p class='kicker'>{E(d['kicker'])}</p><h1>{E(d['title'])}</h1>"
             f"<p class='lede'>{E(d['lede'])}</p><p class='sidebar note'>{E(d['note'])}</p>")
    o.append("<nav><a href='#framing'>The framing</a><a href='#list'>The list</a>"
             "<a href='#items'>The items</a><a href='#coin'>Coin</a><a href='#after'>When posted</a></nav></header>")
    o.append("<section id='framing'><h2>The framing</h2>" + "".join(f"<p>{p}</p>" for p in d["framing"]) + "</section>")

    o.append("<section id='list'><h2>The list</h2><div class='table-wrap'><table><thead><tr><th>#</th><th>Item</th>"
             "<th>Type</th><th>Source</th><th>Attunement</th></tr></thead><tbody>")
    for n, it in enumerate(d["items"], 1):
        o.append(f"<tr><td>{n}</td><td><a href='#{it['id']}'>{E(it['name'])}</a></td><td>{E(it['kind'])}</td>"
                 f"<td>{E(it['source'])}</td><td>{'yes' if it.get('attunement') else 'no'}</td></tr>")
    for c in d["coin"]:
        o.append(f"<tr><td></td><td><a href='#coin'>{coin_label(c)}</a></td><td>Coin</td><td></td><td></td></tr>")
    o.append("</tbody></table></div></section>")

    o.append("<section id='items'><h2>The items</h2>")
    o.extend(render_item(n, it) for n, it in enumerate(d["items"], 1))
    o.append("</section>")

    if d.get("spells"):
        o.append("<section id='spells'><h2>Spells the items call on</h2>")
        o.extend(render_item(None, sp) for sp in d["spells"])
        o.append("</section>")

    o.append("<section id='coin'><h2>Coin</h2>" + bullets(d["coin"]) + "</section>")
    o.append("<section id='after'><h2>When posted</h2>" + bullets(d["after"])
             + "<p class='foot'><a class='back' href='#top'>back to the top</a></p></section>")
    o.append("</main></body></html>")
    return "\n".join(o)


if __name__ == "__main__":
    data = json.loads((HERE / "items.json").read_text(encoding="utf-8"))
    out = render(data)
    for p in OUT:
        p.write_text(out, encoding="utf-8")
    ids = set(re.findall(r"id=['\"]([^'\"]+)", out))
    refs = set(re.findall(r"href=['\"]#([^'\"]+)", out))
    print("written", len(out), "bytes;", len(data["items"]), "items; dangling anchors:", refs - ids or "none")
