# XR Toolsmith website

The home of every XR Toolsmith app: Quadsmith 3D, CastXR Viewer and the ones to come. Hosted free
on Cloudflare Pages at `https://xrtoolsmith.pages.dev`.

| Path | What it is |
|---|---|
| `studio.json` | Studio and maker details (name, email, links) |
| `apps.json` | One entry per app: card text, pictures, prices, buttons, and where its own site lives |
| `src/` | Page templates (`layout.html`, `home.html`, `about.html`, `banner.html`, `app.html`, `404.html`) and `assets/` (style, `site.js`, logo) |
| `src/skins/` | Extra styles added only to the studio-site copy of an app's own website (`"skin"` in `apps.json`) |
| `media/` | Videos and their poster images, served from `/assets/media/`. Keep each file small (the trailer is 1.8 MB). |
| `build.py` | Builds everything into `public/` |
| `public/` | **The finished site.** This is the folder Cloudflare serves. Do not edit by hand. |

## Update the site

```powershell
..\.venv\Scripts\python.exe build.py
```

Then commit and push. Cloudflare publishes the new version within a minute.

- **Change an app's text, price note or buttons:** edit `apps.json`.
- **Quadsmith 3D pages:** edit `../website_src`, run `../website_src/build_site.py`, then `build.py` here.
- **CastXR Viewer pages:** edit `F:\Claude Projects\Claude Meta Steaming System\Website`, then `build.py` here.
- **Career, skills and the About banner:** `src/about.html` (the full page) and `src/banner.html` (shared by
  the home page and `/about/`).
- **Reviews:** once real ones come in, add `"reviews": [{"quote": "...", "who": "..."}]` to an app in `apps.json`.
- **Add a new app:** add an entry to `apps.json`. With its own website, give it a `site` block
  (folder, files, old address) like the other two. Without one, `build.py` makes a simple page
  from the card fields.

Payments are not on this site: every Buy / Pricing button goes to the app's Dodo Payments checkout.

## First-time setup on Cloudflare Pages (about 10 minutes)

1. Create a GitHub repository (for example `xrtoolsmith-site`) and push this folder to it.
2. Sign in at [dash.cloudflare.com](https://dash.cloudflare.com) (a free account is enough).
3. **Workers & Pages > Create > Pages > Connect to Git**, then pick the repository.
4. Build settings:
   - Framework preset: **None**
   - Build command: *(leave empty)*
   - Build output directory: **public**
5. Project name: **xrtoolsmith**, which gives `https://xrtoolsmith.pages.dev`. If that name is
   taken, pick another and change `site_url` in `studio.json` and `studio_url` in
   `../website_src/site.json` to match, then rebuild both.
6. **Save and Deploy.**

### Later: your own domain

Buy the domain (Cloudflare Registrar sells at cost), then in the Pages project open
**Custom domains > Set up a domain**. Change `site_url` / `studio_url` as in step 5 and rebuild.

### Moving people from the old github.io addresses

The apps and old links still point to `gowthamvrxr.github.io/Quadsmith-3D` and
`gowthamvrxr.github.io/Questviewer`. Once the new site is live, replace those GitHub Pages sites
with redirect pages to `/quadsmith-3d/` and `/castxr-viewer/`, and update the links in the apps
at their next release.
