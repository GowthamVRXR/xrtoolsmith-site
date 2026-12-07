/* XR Toolsmith: wireframe terrain, outline cube, card spotlight, reveal.
   No libraries. Respects prefers-reduced-motion (draws one still frame). */
(function () {
  "use strict";
  document.documentElement.classList.add("js");
  var still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* mobile menu */
  var menu = document.querySelector(".menu"), nav = document.getElementById("nav");
  if (menu && nav) {
    menu.addEventListener("click", function () {
      var open = nav.classList.toggle("open");
      menu.setAttribute("aria-expanded", open ? "true" : "false");
    });
    nav.addEventListener("click", function (e) {
      if (e.target.tagName === "A") { nav.classList.remove("open"); menu.setAttribute("aria-expanded", "false"); }
    });
  }

  /* ---------- terrain ---------- */
  function Terrain(canvas) {
    var host = canvas.parentElement;
    var ctx = canvas.getContext("2d");
    var opt = {
      horizon: parseFloat(canvas.dataset.horizon || "0.18"),  // horizon height as a fraction of the canvas
      cube: canvas.dataset.cube || "",                         // "x,y,size" as fractions, or empty
      amp: parseFloat(canvas.dataset.amp || "1")
    };
    var W = 0, H = 0, dpr = 1, t = Math.random() * 100, raf = 0, visible = false;
    var mouse = { x: 0, z: 0, k: 0, tk: 0 };                  // world-space pointer, eased strength
    var COLS = 46, ROWS = 30, X0 = -26, X1 = 26, Z0 = 2.2, Z1 = 42, CAM = 3.2;
    var nodes = [];
    var HUES = [["103,232,249", "200,248,255"], ["103,232,249", "200,248,255"], ["244,114,182", "253,214,234"], ["251,191,36", "254,240,199"]];
    for (var i = 0; i < 70; i++) nodes.push([Math.floor(Math.random() * COLS), Math.floor(Math.random() * ROWS), Math.random() * 6.28, HUES[i % HUES.length]]);
    // grid colour by depth: blue (near) -> violet -> pink (far)
    function depthRGB(d) {
      var a = d < .5 ? [96, 165, 250] : [167, 139, 250], b = d < .5 ? [167, 139, 250] : [236, 120, 200], k = d < .5 ? d * 2 : (d - .5) * 2;
      return Math.round(a[0] + (b[0] - a[0]) * k) + "," + Math.round(a[1] + (b[1] - a[1]) * k) + "," + Math.round(a[2] + (b[2] - a[2]) * k);
    }

    function size() {
      var r = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = r.width; H = r.height;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    function focal() { return Math.max(W, 700) * 0.55; }
    function hy() { return H * opt.horizon; }

    function height(x, z) {
      var y = Math.sin(x * 0.32 + t * 0.7) * 0.55 + Math.sin(z * 0.26 - t * 0.9) * 0.6
            + Math.sin((x + z) * 0.17 + t * 0.4) * 0.45;
      y *= opt.amp * Math.min(1, (z - Z0) / 6 + 0.25);
      if (mouse.k > 0.01) {
        var dx = x - mouse.x, dz = z - mouse.z;
        y += 1.9 * mouse.k * Math.exp(-(dx * dx + dz * dz) / 9);
      }
      return y;
    }
    function project(x, y, z, out) {
      var f = focal();
      out[0] = W * 0.5 + (x * f) / z;
      out[1] = hy() + ((CAM - y) * f) / z;
    }

    var P = [], tmp = [0, 0];
    function frame() {
      ctx.clearRect(0, 0, W, H);
      mouse.k += (mouse.tk - mouse.k) * 0.06;
      // build projected grid
      for (var r = 0; r < ROWS; r++) {
        var z = Z0 + (Z1 - Z0) * Math.pow(r / (ROWS - 1), 1.35);
        var row = P[r] || (P[r] = []);
        for (var c = 0; c < COLS; c++) {
          var x = X0 + (X1 - X0) * (c / (COLS - 1));
          project(x, height(x, z), z, tmp);
          row[c] = [tmp[0], tmp[1], z];
        }
      }
      ctx.lineWidth = 1;
      // rows (constant depth): colour shifts blue (near) to violet (far), fades with distance
      for (r = 0; r < ROWS; r++) {
        var d = r / (ROWS - 1), a = (1 - d) * 0.55 + 0.05;
        ctx.strokeStyle = "rgba(" + depthRGB(d) + "," + a.toFixed(3) + ")";
        ctx.beginPath();
        for (c = 0; c < COLS; c++) { var p = P[r][c]; c ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); }
        ctx.stroke();
      }
      // columns, segment by segment so they fade too
      for (c = 0; c < COLS; c++) {
        for (r = 0; r < ROWS - 1; r++) {
          var d2 = r / (ROWS - 1);
          ctx.strokeStyle = "rgba(" + depthRGB(d2) + "," + ((1 - d2) * 0.36 + 0.04).toFixed(3) + ")";
          ctx.beginPath(); ctx.moveTo(P[r][c][0], P[r][c][1]); ctx.lineTo(P[r + 1][c][0], P[r + 1][c][1]); ctx.stroke();
        }
      }
      // glowing vertex nodes
      for (i = 0; i < nodes.length; i++) {
        var n = nodes[i], q = P[n[1]][n[0]];
        if (q[0] < -10 || q[0] > W + 10 || q[1] < 0 || q[1] > H + 10) continue;
        var near = 1 - n[1] / ROWS, pulse = 0.55 + 0.45 * Math.sin(t * 1.6 + n[2]);
        var rad = 1 + near * 2.2;
        ctx.fillStyle = "rgba(" + n[3][0] + "," + (0.14 * pulse * near).toFixed(3) + ")";
        ctx.beginPath(); ctx.arc(q[0], q[1], rad * 4.5, 0, 6.283); ctx.fill();
        ctx.fillStyle = "rgba(" + n[3][1] + "," + (0.35 + 0.6 * pulse * near).toFixed(3) + ")";
        ctx.beginPath(); ctx.arc(q[0], q[1], rad, 0, 6.283); ctx.fill();
      }
      if (opt.cube) cube();
    }

    // outline cube floating above the grid, slowly turning
    var V = [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]];
    var E = [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]];
    function cube() {
      var s = opt.cube.split(","), cx = W * parseFloat(s[0]), cy = H * parseFloat(s[1]), sz = Math.min(W, H) * parseFloat(s[2]);
      if (W < 700) { cx = W * 0.74; cy = H * 0.2 + 40; sz = Math.min(W, H) * 0.13; }
      cy += Math.sin(t * 0.9) * sz * 0.08;
      var ay = t * 0.35 + mouse.x * 0.02, ax = -0.55 + Math.sin(t * 0.3) * 0.08;
      var cs = Math.cos(ay), sn = Math.sin(ay), cx2 = Math.cos(ax), sx2 = Math.sin(ax), pts = [];
      for (var k = 0; k < 8; k++) {
        var x = V[k][0], y = V[k][1], z = V[k][2];
        var x1 = x * cs - z * sn, z1 = x * sn + z * cs;
        var y1 = y * cx2 - z1 * sx2, z2 = y * sx2 + z1 * cx2;
        var per = 4 / (4 + z2);
        pts.push([cx + x1 * sz * per, cy + y1 * sz * per]);
      }
      var g = ctx.createLinearGradient(cx - sz, cy - sz, cx + sz, cy + sz);
      g.addColorStop(0, "rgba(96,165,250,.9)"); g.addColorStop(.55, "rgba(167,139,250,.9)"); g.addColorStop(1, "rgba(232,121,249,.9)");
      ctx.save();
      ctx.strokeStyle = g; ctx.lineWidth = 1.4; ctx.shadowColor = "rgba(167,139,250,.8)"; ctx.shadowBlur = 12;
      ctx.beginPath();
      for (k = 0; k < E.length; k++) { ctx.moveTo(pts[E[k][0]][0], pts[E[k][0]][1]); ctx.lineTo(pts[E[k][1]][0], pts[E[k][1]][1]); }
      ctx.stroke();
      ctx.shadowBlur = 0; ctx.fillStyle = "#baf5ff";
      for (k = 0; k < 8; k++) { ctx.beginPath(); ctx.arc(pts[k][0], pts[k][1], 2, 0, 6.283); ctx.fill(); }
      ctx.restore();
    }

    function loop() {
      if (!visible) { raf = 0; return; }
      t += 0.012; frame(); raf = requestAnimationFrame(loop);
    }
    function start() { if (!raf && !still) raf = requestAnimationFrame(loop); }

    host.addEventListener("pointermove", function (e) {
      var r = canvas.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top, f = focal();
      var dy = sy - hy();
      if (dy < 8) { mouse.tk = 0; return; }
      var z = (CAM * f) / dy;
      mouse.x = ((sx - W * 0.5) * z) / f; mouse.z = Math.min(Math.max(z, Z0), Z1); mouse.tk = 1;
    });
    host.addEventListener("pointerleave", function () { mouse.tk = 0; });

    size(); frame();
    window.addEventListener("resize", function () { size(); frame(); });
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (es) { visible = es[0].isIntersecting; if (visible) start(); }).observe(canvas);
    } else { visible = true; start(); }
  }
  var cs = document.querySelectorAll("canvas.terrain");
  for (var i = 0; i < cs.length; i++) if (cs[i].getContext) Terrain(cs[i]);

  /* ---------- app cards: spotlight + slight tilt ---------- */
  var cards = document.querySelectorAll(".app:not(.more)");
  for (i = 0; i < cards.length; i++) (function (el) {
    el.addEventListener("pointermove", function (e) {
      var r = el.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      el.style.setProperty("--mx", x + "px"); el.style.setProperty("--my", y + "px");
      if (!still) el.style.transform = "perspective(1200px) rotateX(" + ((0.5 - y / r.height) * 2.4).toFixed(2) + "deg) rotateY(" + ((x / r.width - 0.5) * 2.4).toFixed(2) + "deg) translateY(-2px)";
    });
    el.addEventListener("pointerleave", function () { el.style.transform = ""; });
  })(cards[i]);

  /* ---------- reveal ---------- */
  var rise = document.querySelectorAll(".rise");
  if ("IntersectionObserver" in window && !still) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
    }, { rootMargin: "0px 0px -8% 0px" });
    for (i = 0; i < rise.length; i++) io.observe(rise[i]);
  } else for (i = 0; i < rise.length; i++) rise[i].classList.add("in");
  /* ---------- video player: loads the video only when asked ---------- */
  var dlg = document.getElementById("player");
  if (dlg && dlg.showModal) {
    var vid = dlg.querySelector("video"), opener = null;
    document.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest("[data-video]");
      if (!b) return;
      opener = b;
      vid.poster = b.getAttribute("data-poster") || "";
      if (vid.getAttribute("src") !== b.getAttribute("data-video")) vid.setAttribute("src", b.getAttribute("data-video"));
      dlg.setAttribute("aria-label", (b.getAttribute("data-title") || "") + " video");
      dlg.showModal();
      var pr = vid.play(); if (pr && pr.catch) pr.catch(function () {});
    });
    function shut() { vid.pause(); if (dlg.open) dlg.close(); }
    dlg.querySelector(".player-x").addEventListener("click", shut);
    dlg.addEventListener("click", function (e) { if (e.target === dlg) shut(); });
    dlg.addEventListener("cancel", function () { vid.pause(); });
    dlg.addEventListener("close", function () { vid.pause(); if (opener) opener.focus(); });
    // belt and braces: some browsers close a dialog on Escape without a close event
    new MutationObserver(function () { if (!dlg.open) vid.pause(); }).observe(dlg, { attributes: true, attributeFilter: ["open"] });
  } else if (dlg) {
    document.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest("[data-video]");
      if (b) window.location.href = b.getAttribute("data-video");
    });
  }
})();
