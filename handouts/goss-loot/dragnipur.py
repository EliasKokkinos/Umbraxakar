"""Builds the Dragnipur page (same rulebook styling as the loot page) and prints it to PDF.

Run:  python dragnipur.py
Text is taken from the Aurora element ID_BOTF_MAGIC_ITEM_DRAGNIPUR in core/weapons.xml.
"""
from pathlib import Path
import shutil
import subprocess
import time

import build  # CSS only

HERE = Path(__file__).parent
HTML = HERE.parent / "dragnipur.html"
PDF = Path(r"C:\Users\Myrmidon\Nextcloud\Dungeons & Dragons\Book of the Fallen Flight of Dragons\Session 72\Dragnipur.pdf")
EDGE = [r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe"]

STATS = [
    ("Base weapon", "Any sword that deals slashing damage"),
    ("Damage", "3d8 slashing, +3"),
    ("To hit", "+3"),
    ("Extra on every hit", "1d10 Omtose Phellack"),
    ("Armour Class", "+1 while wielded (Rime Mail)"),
]

STORY = [
    "The black blade of this sword is crafted from a mysterious arcane alloy which seems to only reflect moonlight. "
    "Its blade is wider than a typical sword of its type, with a pronounced medial ridge. Its lightness is unparalleled. "
    "Sideswept golden quillons protect the hand, while an ornate vine-shaped forward basket surrounds a dull part of the blade.",
    "Since Draconus sealed the Verdith'anath shard of Omtose Phellack within it, a cold breathes from the blade. "
    "Frost gathers along the ridge and creeps onto whatever the wielder wears.",
]

RULES = [
    "You gain the following benefits when attuned to Dragnipur.",
    "<b>Edge of Darkness.</b> You gain a +3 bonus to attack and damage rolls made with this magic weapon. "
    "In addition, the weapon ignores resistance to slashing damage.",
    "<b>Breath of Omtose Phellack.</b> When you hit a creature with an attack using this weapon, the target takes an extra "
    "1d10 Omtose Phellack damage. Resistance and immunity to cold damage apply to it.",
    "<b>Beheading.</b> When you attack a creature that has at least one head with this weapon and roll a 20 on the attack roll, "
    "you cut off one of the creature's heads. The creature dies if it can't survive without the lost head. A creature is immune "
    "to this effect if it is immune to slashing damage, doesn't have or need a head, has legendary actions, or the GM decides "
    "that the creature is too big for its head to be cut off with this weapon. Such a creature instead takes an extra 8d10 "
    "slashing damage from the hit.",
    "<b>Disheartening Strike.</b> When you hit a creature with an attack using this weapon, you can fill the target with "
    "unsettling dread: the target has disadvantage on the next saving throw it makes before the end of your next turn. "
    "The creature ignores this effect if it's immune to the frightened condition. Once you use this property, you can't do so "
    "again until the next dusk.",
    "<b>Rime Mail.</b> While you wield Dragnipur, a thin sheet of ice covers the armour you wear. It is as strong as steel "
    "and far lighter. You gain a +1 bonus to AC.",
    "<b>Sight in the Dark.</b> You can see in magical darkness.",
    "<b>Fearless.</b> You are immune to being frightened.",
    "<b>Gift of Draconus.</b> Any creature slain by the sword can have their soul pulled into it. This is a punishment "
    "reserved for the most wretched creatures.",
]

TABLE = [
    ("Every hit", "3d8 + 3 slashing, ignoring slashing resistance, plus 1d10 Omtose Phellack (cold resistance and immunity apply)."),
    ("Natural 20", "Beheads. If the target cannot be beheaded, +8d10 slashing instead."),
    ("Once per dusk", "Disheartening Strike: disadvantage on the target's next saving throw before the end of your next turn."),
    ("Always on", "+1 AC while wielded; sight in magical darkness; immune to being frightened."),
    ("On a kill", "Gift of Draconus: the soul can be pulled into the sword."),
    ("During the Blade Dance", "Dragnipur deals a further +2d8 (from the bladesinger's own feature, not from the sword)."),
]

NOTE = ("Four of the bold lead-ins above (Edge of Darkness, Beheading, Sight in the Dark, Fearless) are labels added "
        "for this page; those properties have no name in the Aurora entry. The rules text itself is unchanged.")


def render():
    E = build.E
    o = [f"<!doctype html><html lang='en'><head><meta charset='utf-8'>"
         f"<meta name='viewport' content='width=device-width, initial-scale=1'>"
         f"<title>Dragnipur</title><style>{build.CSS}"
         f"@media print{{article{{break-inside:auto}}}}.glance td:first-child{{white-space:nowrap;font-weight:600}}</style></head><body><main id='top'>"]
    o.append("<header><p class='kicker'>Book of the Fallen · 22 November 2026</p><h1>Dragnipur</h1>"
             "<p class='lede'>Weapon (any sword that deals slashing damage), legendary (requires attunement)</p></header>")
    o.append("<section><article><div class='taper'></div><dl class='stats'>"
             + "".join(f"<div><dt>{E(k)}</dt> <dd>{E(v)}</dd></div>" for k, v in STATS) + "</dl>")
    o.append("".join(f"<p class='story'>{p}</p>" for p in STORY))
    o.append("".join(f"<p class='rule'>{r}</p>" for r in RULES) + "</article></section>")
    o.append("<section><h2>At the table</h2><div class='table-wrap'><table class='glance'><thead><tr><th>When</th><th>What happens</th></tr></thead><tbody>"
             + "".join(f"<tr><td>{E(k)}</td><td>{E(v)}</td></tr>" for k, v in TABLE) + "</tbody></table></div></section>")
    o.append(f"<aside class='sidebar open'><h4>About this page</h4><p>{NOTE}</p></aside>")
    o.append("</main></body></html>")
    return "\n".join(o)


if __name__ == "__main__":
    HTML.write_text(render(), encoding="utf-8")
    edge = next(p for p in EDGE if Path(p).exists())
    tmp = HERE.parent / "dragnipur.pdf"
    tmp.unlink(missing_ok=True)
    subprocess.run([edge, "--headless", "--disable-gpu", "--no-pdf-header-footer",
                    f"--print-to-pdf={tmp}", HTML.as_uri()], check=True, timeout=120)
    for _ in range(40):  # Edge can return before the file lands
        if tmp.exists() and tmp.stat().st_size:
            break
        time.sleep(0.5)
    shutil.copyfile(tmp, PDF)
    print("written", HTML, "and", PDF, PDF.stat().st_size, "bytes")
