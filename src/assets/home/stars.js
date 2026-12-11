/* One star layer for the whole page: a canvas fixed behind everything, drawing stars that belong to
   the page (so they scroll with it) with the odd glint. Move the pointer over empty space (not
   words, pictures, cards or buttons) and nearby stars lean towards it, link up into a
   constellation, and the pointer leaves a short trail of sparks. Being one layer, nothing is ever
   cut off at the edge of a section.
   The app pages copied into the studio site load this file too (build.py, "fx" in apps.json), with
   data-solid (more selectors that count as content) and data-accent ("r,g,b", the app's colour for
   the pointer halo and some of the sparks) on the script tag. */
(function () {
  "use strict";
  var R = 170;                                     // reach of the pointer, px
  var BAND = 600;                                  // stars are made per 600 px of page height
  var TINTS = [[255, 255, 255], [205, 218, 255], [167, 139, 250], [96, 165, 250], [251, 191, 36]];
  var SPARK = [[103, 232, 249], [167, 139, 250], [232, 121, 249], [251, 191, 36]];
  var SOLID = "h1,h2,h3,h4,p,a,button,img,video,figure,article,li,dl,dt,dd,input,summary,kbd,header," +
              ".app,.acts,.act-row,.ab-card,.ab-skills,.ab-chips,.st-stats,.dl-card,.dl-panel,.dl-app,.btn,.cta,.ci,dialog";

  var me = document.currentScript, opt = (me && me.dataset) || {};
  if (opt.solid) SOLID += "," + opt.solid;
  var HALO = "167,139,250";
  if (opt.accent) { HALO = opt.accent; var ac = opt.accent.split(",").map(Number); SPARK = [ac, ac, SPARK[0], SPARK[3]]; }

  var cv = document.createElement("canvas");
  cv.className = "starfield"; cv.setAttribute("aria-hidden", "true");
  document.body.insertBefore(cv, document.body.firstChild);
  var ctx = cv.getContext("2d");
  if (!ctx) return;

  var W = 0, H = 0, dpr = 1, bands = [], sparks = [], last = 0, lastEmit = 0;
  var mouse = { x: -1e4, y: -1e4, on: false, k: 0 };          // viewport coordinates

  function rgba(c, a) { return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a.toFixed(3) + ")"; }
  function tint(r) { return TINTS[r < 0.62 ? 0 : r < 0.8 ? 1 : r < 0.9 ? 2 : r < 0.97 ? 3 : 4]; }

  // stars for one band of the page; seeded, so a band looks the same every time it's made
  function band(i) {
    if (bands[i]) return bands[i];
    var seed = (i + 1) * 9301 + 49297;
    var rnd = function () { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
    var n = Math.round((W * BAND) / 2600), out = [];
    for (var k = 0; k < n; k++) {
      out.push({ x: rnd() * W, y: i * BAND + rnd() * BAND, r: 0.35 + Math.pow(rnd(), 3) * 1.5,
        a: 0.22 + rnd() * 0.6, sp: 0.6 + rnd() * 2.4, ph: rnd() * 6.283, c: tint(rnd()), ox: 0, oy: 0, glint: 0 });
    }
    return (bands[i] = out);
  }

  function size() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = window.innerWidth, h = window.innerHeight;
    if (w !== W) bands = [];                       // new width: lay the stars out again
    W = w; H = h;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function frame(now) {
    var t = now / 1000, dt = Math.min(0.05, last ? t - last : 0.016);
    last = t;
    var sy = window.scrollY || window.pageYOffset || 0;
    ctx.clearRect(0, 0, W, H);
    mouse.k += ((mouse.on ? 1 : 0) - mouse.k) * Math.min(1, dt * 6);

    var first = Math.floor(sy / BAND), lastBand = Math.floor((sy + H) / BAND), vis = [];
    for (var b = Math.max(0, first); b <= lastBand; b++) vis.push(band(b));

    if (Math.random() < dt * 2.4) {                // a few glints a second
      var pool = vis[(Math.random() * vis.length) | 0];
      var g = pool && pool[(Math.random() * pool.length) | 0];
      if (g && g.r > 0.7) g.glint = 1;
    }
    if (mouse.k > 0.01) {                          // pointer halo
      var halo = ctx.createRadialGradient(mouse.x, mouse.y, 0, mouse.x, mouse.y, R);
      halo.addColorStop(0, "rgba(" + HALO + "," + (0.10 * mouse.k).toFixed(3) + ")");
      halo.addColorStop(1, "rgba(" + HALO + ",0)");
      ctx.fillStyle = halo; ctx.fillRect(mouse.x - R, mouse.y - R, R * 2, R * 2);
    }

    var near = [];
    for (var v = 0; v < vis.length; v++) {
      var list = vis[v];
      for (var i = 0; i < list.length; i++) {
        var s = list[i], sx = s.x, syy = s.y - sy;
        if (syy < -20 || syy > H + 20) continue;
        var dx = mouse.x - sx, dy = mouse.y - syy, f = 0;
        var d = (mouse.k > 0.01 && Math.abs(dx) < R && Math.abs(dy) < R) ? Math.sqrt(dx * dx + dy * dy) : 1e9;
        if (d < R) {
          f = (1 - d / R) * mouse.k;
          s.ox += (dx * f * 0.22 - s.ox) * Math.min(1, dt * 8);
          s.oy += (dy * f * 0.22 - s.oy) * Math.min(1, dt * 8);
          near.push({ s: s, d: d, f: f });
        } else if (s.ox || s.oy) {
          s.ox *= 1 - Math.min(1, dt * 4); s.oy *= 1 - Math.min(1, dt * 4);
          if (Math.abs(s.ox) + Math.abs(s.oy) < 0.01) { s.ox = 0; s.oy = 0; }
        }
        var x = sx + s.ox, y = syy + s.oy;
        var tw = 0.55 + 0.45 * Math.sin(t * s.sp + s.ph);
        var a = Math.min(1, s.a * tw + f * 0.7), r = s.r * (1 + f * 0.9);
        ctx.fillStyle = rgba(s.c, a);
        ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill();
        if (s.r > 1.1) {
          ctx.fillStyle = rgba(s.c, a * 0.12);
          ctx.beginPath(); ctx.arc(x, y, r * 3.2, 0, 6.283); ctx.fill();
        }
        if (s.glint > 0) {
          var L = (5 + s.r * 9) * Math.sin(s.glint * Math.PI);
          ctx.strokeStyle = rgba(s.c, 0.85 * Math.sin(s.glint * Math.PI));
          ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(x - L, y); ctx.lineTo(x + L, y); ctx.moveTo(x, y - L); ctx.lineTo(x, y + L); ctx.stroke();
          s.glint -= dt * 1.3;
        }
      }
    }

    if (near.length) {                             // constellation
      near.sort(function (p, q) { return p.d - q.d; });
      near = near.slice(0, 14);
      ctx.lineWidth = 1;
      for (var j = 0; j < near.length; j++) {
        var p = near[j], px = p.s.x + p.s.ox, py = p.s.y - sy + p.s.oy;
        ctx.strokeStyle = "rgba(103,232,249," + (p.f * 0.28).toFixed(3) + ")";
        ctx.beginPath(); ctx.moveTo(mouse.x, mouse.y); ctx.lineTo(px, py); ctx.stroke();
        for (var k = j + 1; k < near.length; k++) {
          var q = near[k], qx = q.s.x + q.s.ox, qy = q.s.y - sy + q.s.oy;
          var dd = Math.hypot(px - qx, py - qy);
          if (dd < 80) {
            ctx.strokeStyle = "rgba(167,139,250," + ((1 - dd / 80) * Math.min(p.f, q.f) * 0.6).toFixed(3) + ")";
            ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(qx, qy); ctx.stroke();
          }
        }
      }
    }

    for (var m = sparks.length - 1; m >= 0; m--) {  // spark trail (page coordinates)
      var sp = sparks[m];
      sp.life -= dt;
      if (sp.life <= 0) { sparks.splice(m, 1); continue; }
      sp.vx *= 1 - dt * 1.5; sp.vy = sp.vy * (1 - dt * 1.5) - dt * 14;
      sp.x += sp.vx * dt; sp.y += sp.vy * dt;
      var u = sp.life / sp.max;
      ctx.fillStyle = rgba(sp.c, u);
      ctx.beginPath(); ctx.arc(sp.x, sp.y - sy, sp.r * (0.4 + u * 0.6), 0, 6.283); ctx.fill();
    }

    requestAnimationFrame(frame);
  }

  function emit(x, y) {
    var n = 2 + ((Math.random() * 2) | 0);
    for (var i = 0; i < n; i++) {
      var ang = Math.random() * 6.283, v = 12 + Math.random() * 38, life = 0.6 + Math.random() * 0.7;
      sparks.push({ x: x, y: y, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v, life: life, max: life,
        r: 0.8 + Math.random() * 1.3, c: SPARK[(Math.random() * SPARK.length) | 0] });
    }
    if (sparks.length > 160) sparks.splice(0, sparks.length - 160);
  }

  document.addEventListener("pointermove", function (e) {
    mouse.x = e.clientX; mouse.y = e.clientY;
    mouse.on = !(e.target.closest && e.target.closest(SOLID));
    var now = performance.now();
    if (mouse.on && now - lastEmit > 28) { lastEmit = now; emit(e.clientX, e.clientY + (window.scrollY || 0)); }
  });
  document.documentElement.addEventListener("pointerleave", function () { mouse.on = false; });
  window.addEventListener("blur", function () { mouse.on = false; });
  window.addEventListener("resize", size);
  size();
  requestAnimationFrame(frame);
})();
