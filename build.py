"""Builds the XR Toolsmith website into public/ (the folder Cloudflare Pages serves).

    python build.py

- studio.json: studio and maker details; apps.json: one entry per app (home page cards, app pages).
- src/layout.html wraps every page; src/home.html, src/app.html and src/404.html are the bodies.
  {{key}} is replaced with values from studio.json and the generated parts below.
- Apps with their own website (a "site" block in apps.json: Quadsmith 3D, CastXR Viewer) are
  copied in to public/<slug>/, with their old github.io address switched to this site's.
- Text still in [square brackets] is treated as not filled in yet: it is left off the site and
  listed at the end, so nothing unfinished is published by accident.
"""
import datetime
import glob
import html
import json
import os
import re
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "src")
OUT = os.path.join(HERE, "public")
todo = []


def load(name):
    data = json.load(open(os.path.join(HERE, name), encoding="utf-8"))
    return {k: v for k, v in data.items() if not k.startswith("_")}


def filled(app, key):
    """The field's value, or "" while it is still a [placeholder] (noted for the end report)."""
    v = app.get(key, "")
    if isinstance(v, str) and v.startswith("["):
        todo.append(f"{app['name']}: {key}")
        return ""
    return v


def esc(s):
    return html.escape(s, quote=True)


# --------------------------------------------------------------------------- page parts
def dims(rel):
    """ width="w" height="h" for an image under public/, so the page doesn't jump while it loads."""
    from PySide6 import QtGui
    size = QtGui.QImageReader(os.path.join(OUT, rel)).size()
    return f' width="{size.width()}" height="{size.height()}"' if size.width() > 0 else ""


def glyph(app, root):
    if app.get("icon"):
        return f'<img src="{root}{app["icon"]}" alt="" width="52" height="52">'
    initials = "".join(w[0] for w in re.findall(r"[A-Za-z]+", app["name"])[:2]).upper()
    return f'<span class="glyph" aria-hidden="true">{initials}</span>'


def app_href(app):
    return app["slug"] + "/"


def card(app):
    tag = filled(app, "tagline")
    summary = filled(app, "summary")
    soon = app["status"] != "available"
    status = ('<span class="status soon">Coming soon</span>' if soon
              else '<span class="status available">Available</span>')
    media = (f'<img src="{app["image"]}" alt="{esc(app.get("image_alt", ""))}"{dims(app["image"])} loading="lazy">' if app.get("image")
             else f'<div class="placeholder">{esc(app["name"])}</div>')
    chips = "".join(f'<span class="chip">{esc(t)}</span>' for t in app.get("tags", []))
    meta = " · ".join(x for x in (app.get("platform", ""), app.get("price_note", "")) if x)
    buttons = app.get("buttons") or []
    if not buttons:
        buttons = [{"label": "Ask about it" if soon else f"More about {app['name']}",
                    "href": "#contact" if soon and not (tag or summary) else app_href(app), "ghost": soon}]
    btns = "".join(f'<a class="btn{" ghost" if b.get("ghost") else ""}" href="{esc(b["href"])}">{esc(b["label"])}</a>'
                   for b in buttons)
    body = [f'<p class="tag">{esc(tag)}</p>' if tag else
            ('<p class="tag">Details coming soon.</p>' if soon else "")]
    if summary:
        body.append(f"<p>{esc(summary)}</p>")
    if chips:
        body.append(f'<div class="chips">{chips}</div>')
    for r in app.get("reviews", []):   # add {"quote": "...", "who": "..."} to apps.json once real reviews come in
        body.append(f'<blockquote class="review"><p>{esc(r["quote"])}</p><cite>{esc(r["who"])}</cite></blockquote>')
    play = ""
    if app.get("video"):
        play = (f'<button class="play" type="button" data-video="{app["video"]}" data-poster="{app.get("video_poster", "")}" '
                f'data-title="{esc(app["name"])}">'
                f'<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>'
                f'Watch it work <span>{esc(app.get("video_length", ""))}</span></button>')
    return f"""      <article class="app" style="--app: {app['accent']}">
        {status}
        <div class="app-media"><a href="{app_href(app)}" tabindex="-1" aria-hidden="true">{media}</a>{play}</div>
        <div class="app-body">
          <div class="app-title">{glyph(app, "")}<div><h3><a href="{app_href(app)}">{esc(app['name'])}</a></h3><span class="cat">{esc(app.get('category', ''))}</span></div></div>
          {''.join(body)}
          <div class="app-foot">{f'<div class="meta">{esc(meta)}</div>' if meta else ''}<div class="btns">{btns}</div></div>
        </div>
      </article>"""


def app_page(app, studio):
    """/<slug>/index.html for an app without its own site."""
    tag, summary = filled(app, "tagline"), filled(app, "summary")
    soon = app["status"] != "available"
    lead = " ".join(x for x in (tag, summary) if x) or f"{app['name']} is the next app from {studio['name']}."
    notice = ('<div class="notice">Coming soon. Full details, screenshots and pricing will be here at launch. '
              '<a href="../#contact">Get in touch</a> to hear when it is ready.</div>' if soon else "")
    buttons = []
    if app.get("store_url"):
        buttons.append(f'<a class="btn" href="{esc(app["store_url"])}">Get it from Microsoft Store</a>')
    for b in app.get("buttons") or []:
        href = b["href"] if b["href"].startswith(("http", "mailto:", "#")) else "../" + b["href"]
        buttons.append(f'<a class="btn{" ghost" if b.get("ghost") else ""}" href="{esc(href)}">{esc(b["label"])}</a>')
    buttons.append('<a class="btn ghost" href="../#apps">All apps</a>')
    media = (f'<section><div class="wrap"><img src="../{app["image"]}" alt="{esc(app.get("image_alt", ""))}" '
             f'style="border-radius:16px;border:1px solid var(--line)"></div></section>' if app.get("image") else "")
    feats = [f for f in app.get("features", []) if not f.startswith("[")]
    features = ("<section class=\"section\"><div class=\"wrap\"><h2>What it does</h2><ul class=\"features\">"
                + "".join(f"<li>{esc(f)}</li>" for f in feats) + "</ul></div></section>") if feats else ""
    body = open(os.path.join(SRC, "app.html"), encoding="utf-8").read()
    for k, v in {"app_accent": app["accent"], "app_category": esc(app.get("category", "")), "app_name": esc(app["name"]),
                 "app_glyph": glyph(app, "../"), "app_lead": esc(lead), "app_notice": notice,
                 "app_buttons": "".join(buttons), "app_media": media, "app_features": features}.items():
        body = body.replace("{{" + k + "}}", v)
    return body, (f"{app['name']} by {studio['name']}", tag or lead)


# --------------------------------------------------------------------------- assembly
def render(layout, body, cfg, root, title, description, url):
    page = layout.replace("{{body}}", body)
    page = page.replace("{{page_title}}", esc(title)).replace("{{page_description}}", esc(description))
    page = page.replace("{{page_url}}", url).replace("{{root}}", root)
    page = re.sub(r"\{\{(\w+)\}\}", lambda m: str(cfg.get(m.group(1), m.group(0))), page)
    left = re.findall(r"\{\{\w+\}\}", page)
    if left:
        raise SystemExit(f"{title}: unknown keys {sorted(set(left))}")
    return page


def write(rel, text):
    path = os.path.join(OUT, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, "w", encoding="utf-8", newline="\n").write(text)
    print("built", rel.replace(os.sep, "/"))


STUDIO_BAR = ('<div style="background:#080b1d;border-bottom:1px solid #232a52;font:500 13px/1.3 Segoe UI,system-ui,sans-serif;'
              'padding:0 16px;display:flex;flex-wrap:wrap;gap:4px 16px;align-items:center;justify-content:center;position:relative;z-index:1000">'
              '<a href="{root}" style="color:#eef0ff;text-decoration:none;font-weight:650;padding:10px 0">&#9672; XR Toolsmith</a>'
              '<span style="color:#868cb8">{name} is one of the XR Toolsmith apps.</span>'
              '<a href="{root}#apps" style="color:#8fbcff;text-decoration:none;padding:10px 0">All apps &rarr;</a></div>')


# The home page is a page of its own (src/home.html, its files in src/assets/home/), not wrapped in
# layout.html. It plays the cinematic intro (assets/intro.js) once per visit; see its head script.
# Bump HOME_V when anything in assets/home/ or assets/intro.js changes: /assets/* is cached for 7 days.
HOME_V = "6"


def add_fx(text, app):
    """The home page's pointer star layer, wide layout and smooth scrolling on an app's own pages
    (its "site" block: "fx": {"solid": extra content selectors, "css": extra rules for this app})."""
    fx = app["site"]["fx"]
    accent = app.get("accent", "#a78bfa").lstrip("#")
    rgb = ",".join(str(int(accent[i:i + 2], 16)) for i in (0, 2, 4))
    head = f'<link rel="stylesheet" href="../assets/app-fx.css?v={HOME_V}">'
    if fx.get("css"):
        head += f"\n<style>{fx['css']}</style>"
    text = text.replace("</head>", head + "\n</head>", 1)
    script = (f'<script src="../assets/home/stars.js?v={HOME_V}" data-accent="{rgb}"'
              f' data-solid="{html.escape(fx.get("solid", ""))}"></script>')
    return text.replace("</body>", script + "\n</body>", 1)


def copy_site(app, studio):
    """An app's own website, copied to /<slug>/ with its old address switched to this site's."""
    site = app["site"]
    src = os.path.normpath(os.path.join(HERE, site["dir"]))
    dst = os.path.join(OUT, app["slug"])
    os.makedirs(dst, exist_ok=True)
    for d in site.get("dirs", []):
        shutil.copytree(os.path.join(src, d), os.path.join(dst, d))
    new_url = f'{studio["site_url"]}/{app["slug"]}'
    n = 0
    for pattern in site["files"]:
        matches = glob.glob(os.path.join(src, pattern))
        if not matches:
            raise SystemExit(f'{app["name"]}: no file matches {pattern} in {src}')
        for f in matches:
            out = os.path.join(dst, os.path.basename(f))
            if f.endswith((".html", ".txt")):
                text = open(f, encoding="utf-8").read().replace(site["old_url"], new_url)
                if f.endswith(".html") and site.get("studio_bar"):
                    bar = STUDIO_BAR.format(root="../", name=html.escape(app["name"]))
                    text = re.sub(r"(<body[^>]*>)", lambda m: m.group(1) + bar, text, count=1)
                if f.endswith(".html") and site.get("skin"):
                    css = open(os.path.join(SRC, site["skin"]), encoding="utf-8").read()
                    text = text.replace("</head>", f"<style>{css}</style>\n</head>", 1)
                if f.endswith(".html") and site.get("fx"):
                    text = add_fx(text, app)
                open(out, "w", encoding="utf-8", newline="\n").write(text)
            else:
                shutil.copy(f, out)
            n += 1
    print(f'copied {app["name"]} site: {n} files -> {app["slug"]}/')


def place_media(app):
    """icon / image given as {"from": path}: copied to assets/apps/ and replaced by the served path."""
    for key, suffix in (("icon", "-icon"), ("image", "")):
        v = app.get(key)
        if isinstance(v, dict):
            src = os.path.normpath(os.path.join(HERE, v["from"]))
            name = f'{app["slug"]}{suffix}{os.path.splitext(src)[1].lower()}'
            shutil.copy(src, os.path.join(OUT, "assets", "apps", name))
            app[key] = f"assets/apps/{name}"


def quadsmith_from_price(apps):
    # the prices live with the website sources (website_src/site.json), not in the published site
    cfg = json.load(open(os.path.join(HERE, os.pardir, "website_src", "site.json"), encoding="utf-8"))
    per_month = min(p["price"] / p["months"] for p in cfg["plans"])
    return f'{cfg["currency"]} {per_month:,.2f}'.replace(".00", "")


def hero_tiles(apps):
    """The two overlapping pictures in the home page hero: the first two apps with an image."""
    shown = [a for a in apps if a.get("image")][:2]
    out = []
    for cls, a in zip(("t1", "t2"), shown):
        out.append(f'<a class="tile {cls}" href="{app_href(a)}" tabindex="-1"><img src="{a["image"]}" alt=""{dims(a["image"])}>'
                   f'<span class="label">{esc(a["name"])}</span></a>')
    return "\n      ".join(out)


def hero_strip(apps):
    """Phones only: the apps as a small strip right under the headline."""
    return "".join(f'<a href="{app_href(a)}"><img src="{a["image"]}" alt=""{dims(a["image"])}><span>{esc(a["name"])}</span></a>'
                   for a in apps if a.get("image"))


def images(studio):
    """favicon-32.png, apple-touch-icon.png and social-card.png, drawn with Qt from mark.svg."""
    os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
    from PySide6 import QtCore, QtGui, QtSvg, QtWidgets

    QtWidgets.QApplication.instance() or QtWidgets.QApplication(sys.argv[:1])
    mark = QtSvg.QSvgRenderer(os.path.join(SRC, "assets", "mark.svg"))
    assets = os.path.join(OUT, "assets")

    def icon(size, pad, bg, name):
        img = QtGui.QImage(size, size, QtGui.QImage.Format_ARGB32)
        img.fill(QtGui.QColor(bg) if bg else QtCore.Qt.transparent)
        p = QtGui.QPainter(img)
        p.setRenderHint(QtGui.QPainter.Antialiasing)
        mark.render(p, QtCore.QRectF(pad, pad, size - 2 * pad, size - 2 * pad))
        p.end()
        img.save(os.path.join(assets, name))

    icon(32, 0, None, "favicon-32.png")
    icon(180, 22, "#080b1d", "apple-touch-icon.png")

    w, h = 1200, 630
    img = QtGui.QImage(w, h, QtGui.QImage.Format_RGB32)
    p = QtGui.QPainter(img)
    p.setRenderHints(QtGui.QPainter.Antialiasing | QtGui.QPainter.TextAntialiasing)
    p.fillRect(0, 0, w, h, QtGui.QColor("#080b1d"))
    for cx, cy, col in ((260, 160, QtGui.QColor(96, 165, 250, 60)), (1000, 120, QtGui.QColor(168, 85, 247, 80))):
        g = QtGui.QRadialGradient(cx, cy, 520)
        g.setColorAt(0, col)
        g.setColorAt(1, QtGui.QColor(0, 0, 0, 0))
        p.fillRect(0, 0, w, h, g)
    pen = QtGui.QPen(QtGui.QColor(255, 255, 255, 12))
    p.setPen(pen)
    for x in range(0, w, 56):
        p.drawLine(x, 0, x, h)
    for y in range(0, h, 56):
        p.drawLine(0, y, w, y)
    mark.render(p, QtCore.QRectF(110, 205, 220, 220))
    f = QtGui.QFont("Segoe UI")
    f.setPixelSize(92)
    f.setWeight(QtGui.QFont.Bold)
    p.setFont(f)
    fm = QtGui.QFontMetricsF(f)
    p.setPen(QtGui.QColor("#eef0ff"))
    p.drawText(QtCore.QPointF(380, 318), "XR ")
    g = QtGui.QLinearGradient(380, 0, 900, 0)
    g.setColorAt(0, QtGui.QColor("#60a5fa"))
    g.setColorAt(1, QtGui.QColor("#e879f9"))
    p.setPen(QtGui.QPen(QtGui.QBrush(g), 1))
    p.drawText(QtCore.QPointF(380 + fm.horizontalAdvance("XR "), 318), "Toolsmith")
    f2 = QtGui.QFont("Segoe UI")
    f2.setPixelSize(36)
    p.setFont(f2)
    p.setPen(QtGui.QColor("#a7adcf"))
    p.drawText(QtCore.QPointF(384, 380), studio["tagline"])
    p.end()
    img.save(os.path.join(assets, "social-card.png"))
    print("built assets: favicon-32.png, apple-touch-icon.png, social-card.png")


def main():
    studio, apps = load("studio.json"), load("apps.json")["apps"]
    if os.path.isdir(OUT):
        shutil.rmtree(OUT)
    shutil.copytree(os.path.join(SRC, "assets"), os.path.join(OUT, "assets"))
    os.makedirs(os.path.join(OUT, "assets", "apps"), exist_ok=True)
    if os.path.isdir(os.path.join(HERE, "media")):
        shutil.copytree(os.path.join(HERE, "media"), os.path.join(OUT, "assets", "media"))
    for app in apps:
        place_media(app)
        if app.get("site"):
            copy_site(app, studio)
    images(studio)

    first = studio["maker"].split()[0]
    for app in apps:
        app["price_note"] = app.get("price_note", "").replace("{quadsmith_from_price}", quadsmith_from_price(apps))
    links = [("GitHub", studio.get("github_url")), ("LinkedIn", studio.get("linkedin_url")),
             ("Portfolio", studio.get("portfolio_url"))]
    cfg = dict(studio)
    cfg.update({
        "year": str(datetime.date.today().year),
        "app_count": str(len(apps)),
        "maker_first": first,
        "maker_initials": "".join(w[0] for w in studio["maker"].split()[:2]).upper(),
        "app_cards": "\n".join(card(a) for a in apps),
        "hero_tiles": hero_tiles(apps),
        "hero_strip": hero_strip(apps),
        "footer_apps": "\n".join(f'        <a href="{{{{root}}}}{app_href(a)}">{esc(a["name"])}</a>' for a in apps),
        "footer_links": "\n".join(f'        <a href="{esc(u)}">{n}</a>' for n, u in links if u)
                        + f'\n        <a href="mailto:{studio["email"]}">Email</a>',
        "maker_links": "\n".join(f'        <a class="btn small ghost" href="{esc(u)}">{n}</a>' for n, u in links if u),
        "head_extra": "",
    })
    layout = open(os.path.join(SRC, "layout.html"), encoding="utf-8").read()
    # the footer's app links carry {{root}}, so put them in before the page's root is filled in
    layout = layout.replace("{{footer_apps}}", cfg.pop("footer_apps"))
    url = studio["site_url"]
    banner = open(os.path.join(SRC, "banner.html"), encoding="utf-8").read()

    home = open(os.path.join(SRC, "home.html"), encoding="utf-8").read()
    ld = {"@context": "https://schema.org", "@type": "Organization", "name": studio["name"], "url": url + "/",
          "logo": url + "/assets/apple-touch-icon.png", "founder": {"@type": "Person", "name": studio["maker"]},
          "email": studio["email"]}
    cfg["ld_json"] = f'<script type="application/ld+json">{json.dumps(ld)}</script>'
    cfg["home_v"] = HOME_V
    write("index.html", render("{{body}}", home, cfg, "", f'{studio["name"]}: {studio["tagline"]}',
                               studio["description"], url + "/"))
    cfg["head_extra"] = ""
    about = open(os.path.join(SRC, "about.html"), encoding="utf-8").read().replace(
        "{{about_banner}}", banner.replace("{{banner_h}}", "h1"))
    write(os.path.join("about", "index.html"),
          render(layout, about, cfg, "../", f'About {studio["maker"]} | {studio["name"]}',
                 f'{studio["maker"]}: {studio["maker_role"]} and 3D technical artist, maker of the {studio["name"]} apps.',
                 url + "/about/"))
    for app in apps:
        if app.get("site"):
            continue
        body, (title, desc) = app_page(app, studio)
        write(os.path.join(app["slug"], "index.html"),
              render(layout, body, cfg, "../", title, desc, f"{url}/{app['slug']}/"))
    not_found = open(os.path.join(SRC, "404.html"), encoding="utf-8").read()
    write("404.html", render(layout, not_found, cfg, "/", f'Page not found | {studio["name"]}',
                             studio["description"], url + "/404.html"))

    # Cloudflare Pages extras
    pages = [url + "/", url + "/about/"] + [f"{url}/{a['slug']}/" for a in apps]
    for a in apps:
        if a.get("site"):
            pages += [f"{url}/{a['slug']}/{os.path.basename(f)}".replace("/index.html", "/")
                      for f in sorted(glob.glob(os.path.join(OUT, a["slug"], "*.html"))) if not f.endswith("404.html")]
    write("sitemap.xml", '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
          + "".join(f"  <url><loc>{u}</loc></url>\n" for u in dict.fromkeys(pages)) + "</urlset>\n")
    write("robots.txt", f"User-agent: *\nAllow: /\nSitemap: {url}/sitemap.xml\n")
    write("_headers", "/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n"
          "  X-Frame-Options: SAMEORIGIN\n  Permissions-Policy: camera=(), microphone=(), geolocation=()\n\n"
          "/assets/*\n  Cache-Control: public, max-age=604800\n\n/quadsmith-3d/assets/*\n  Cache-Control: public, max-age=604800\n\n/castxr-viewer/*.webp\n  Cache-Control: public, max-age=604800\n")
    write("_redirects", "/quadsmith /quadsmith-3d/ 301\n/quadsmith3d /quadsmith-3d/ 301\n/castxr /castxr-viewer/ 301\n")

    if not studio.get("linkedin_url"):
        todo.append("studio: linkedin_url (optional)")
    if not studio.get("portfolio_url"):
        todo.append("studio: portfolio_url (optional)")
    if todo:
        print("\nNot filled in yet (left off the site until you do):\n  " + "\n  ".join(dict.fromkeys(todo)))


if __name__ == "__main__":
    main()
