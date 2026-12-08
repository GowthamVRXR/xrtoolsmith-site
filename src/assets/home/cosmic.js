/* Cosmic background: a slow, living sky painted by a WebGL shader behind the whole page (behind the
   stars from stars.js). It drifts gently and moves a little slower than the page when you scroll,
   so it feels far away. Nebula looks to pick with the switcher (bottom left) or ?bg=:
     nebula | crimson | teal | veil | none (stars only)
   Drawn at half resolution: soft gas doesn't need more, and it keeps the page light. */
(function () {
  "use strict";
  // kind: 0 = nebula gas, 1 = veil filaments; c: four colours
  var LOOKS = [
    { id: "nebula", fam: "Nebula", name: "Violet", kind: 0,
      c: [[0.10, 0.06, 0.24], [0.42, 0.22, 0.72], [0.16, 0.38, 0.85], [0.85, 0.28, 0.62]] },
    { id: "crimson", fam: "Nebula", name: "Crimson", kind: 0,
      c: [[0.14, 0.03, 0.07], [0.60, 0.13, 0.22], [0.80, 0.40, 0.16], [1.00, 0.74, 0.46]] },
    { id: "teal", fam: "Nebula", name: "Teal", kind: 0,
      c: [[0.02, 0.08, 0.13], [0.07, 0.40, 0.50], [0.20, 0.32, 0.85], [0.95, 0.80, 0.45]] },
    { id: "veil", fam: "Nebula", name: "Veil", kind: 1,
      c: [[0.05, 0.05, 0.15], [0.32, 0.52, 1.00], [0.85, 0.34, 0.76], [0.92, 0.95, 1.00]] },
    { id: "none", fam: "", name: "None", kind: -1 },
  ];
  var KEY = "xrts-cosmic";
  var find = function (id) { for (var i = 0; i < LOOKS.length; i++) if (LOOKS[i].id === id) return LOOKS[i]; return null; };
  var q = new URLSearchParams(location.search).get("bg");
  var saved = null; try { saved = localStorage.getItem(KEY); } catch (e) { /* private mode */ }
  var look = find(q) || find(saved) || LOOKS[0];

  var cv = document.createElement("canvas");
  cv.className = "cosmic"; cv.setAttribute("aria-hidden", "true");
  var stars = document.querySelector(".starfield");
  document.body.insertBefore(cv, stars || document.body.firstChild);
  var gl = cv.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false });

  var VS = "attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }";
  var FS = [
    "precision highp float;",
    "uniform vec2 uRes; uniform float uTime, uScroll, uKind; uniform vec3 uC1, uC2, uC3, uC4;",
    "float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }",
    "float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);",
    "  return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y); }",
    "float fbm(vec2 p){ float v = 0.0, a = 0.5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);",
    "  for (int i = 0; i < 5; i++){ v += a * noise(p); p = m * p; a *= 0.5; } return v; }",
    
    // soft gas with dark dust
    "vec4 nebula(vec2 p, float t){",
    "  vec2 q = vec2(fbm(p*1.3 + t*0.010), fbm(p*1.3 + vec2(5.2, 1.3) - t*0.012));",
    "  float n = fbm(p*1.7 + 2.2*q + t*0.008);",
    "  float n2 = fbm(p*3.4 - 1.5*q);",
    "  vec3 c = mix(uC1, uC2, smoothstep(0.35, 0.85, n));",
    "  c = mix(c, uC3, smoothstep(0.45, 0.9, q.x) * 0.55);",
    "  c += uC4 * pow(smoothstep(0.45, 0.95, n2 * n * 1.7), 2.0) * 0.6;",
    "  float dust = smoothstep(0.25, 0.65, fbm(p*5.0 + q*3.0));",
    "  float a = smoothstep(0.32, 0.85, n) * (0.55 + 0.45 * dust);",
    "  return vec4(c, a * 0.75); }",

    // thin glowing filaments, like a supernova remnant
    "vec4 veil(vec2 p, float t){",
    "  vec2 q = vec2(fbm(p*1.1 + t*0.008), fbm(p*1.1 + vec2(3.7, 8.1) - t*0.009));",
    "  float f = fbm(p*1.6 + 2.6*q);",
    "  float ridge = pow(1.0 - abs(f * 2.0 - 1.0), 6.0);",
    "  float fine = pow(1.0 - abs(fbm(p*4.0 + 3.0*q) * 2.0 - 1.0), 8.0);",
    "  float patchy = smoothstep(0.3, 0.7, fbm(p*0.7 - 2.0));",
    "  vec3 c = mix(uC2, uC3, smoothstep(0.3, 0.7, q.x)) * (0.6 + 0.6 * ridge) + uC4 * pow(ridge, 4.0) * 0.5;",
    "  float a = (ridge * 0.8 + fine * 0.35) * patchy;",
    "  float haze = patchy * 0.25;",
    "  return vec4(mix(uC1, c, clamp(a / max(a + haze, 1e-3), 0.0, 1.0)), clamp(a + haze, 0.0, 1.0) * 0.8); }",

    "void main(){",
    "  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;",
    "  p.y -= uScroll * 0.35;",                                       // parallax: farther than the page
    "  float t = uTime;",
    "  vec4 o = uKind < 0.5 ? nebula(p, t) : veil(p, t);",
    "  o.rgb += (hash(gl_FragCoord.xy + fract(t)) - 0.5) / 255.0;",   // dither against banding
    "  gl_FragColor = vec4(o.rgb * o.a, o.a);",
    "}",
  ].join("\n");

  var ok = false, prog, loc = {};
  if (gl) {
    try {
      prog = gl.createProgram();
      [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]].forEach(function (x) {
        var s = gl.createShader(x[0]); gl.shaderSource(s, x[1]); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        gl.attachShader(prog, s);
      });
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      var pa = gl.getAttribLocation(prog, "p");
      gl.enableVertexAttribArray(pa); gl.vertexAttribPointer(pa, 2, gl.FLOAT, false, 0, 0);
      ["uRes", "uTime", "uScroll", "uKind", "uC1", "uC2", "uC3", "uC4"].forEach(function (n) { loc[n] = gl.getUniformLocation(prog, n); });
      ok = true;
    } catch (err) { console.warn("cosmic background:", err); }
  }

  var SCALE = 0.5, W = 0, H = 0;
  function size() {
    W = Math.max(2, Math.round(innerWidth * SCALE)); H = Math.max(2, Math.round(innerHeight * SCALE));
    cv.width = W; cv.height = H;
    if (ok) gl.viewport(0, 0, W, H);
  }
  var t0 = performance.now();
  function frame(now) {
    if (ok && look.kind >= 0) {
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(loc.uRes, W, H);
      gl.uniform1f(loc.uTime, (now - t0) / 1000 + 40);
      gl.uniform1f(loc.uScroll, (window.scrollY || 0) / Math.max(1, innerHeight));
      gl.uniform1f(loc.uKind, look.kind);
      gl.uniform3fv(loc.uC1, look.c[0]); gl.uniform3fv(loc.uC2, look.c[1]);
      gl.uniform3fv(loc.uC3, look.c[2]); gl.uniform3fv(loc.uC4, look.c[3]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    requestAnimationFrame(frame);
  }
  addEventListener("resize", size);
  size();
  requestAnimationFrame(frame);

  /* --- the switcher (concept only: lets you try each look) --- */
  var box = document.createElement("div");
  box.className = "cosmic-pick"; box.setAttribute("role", "group"); box.setAttribute("aria-label", "Background");
  var html = "", fam = null;
  LOOKS.forEach(function (l) {
    if (l.fam !== fam) {
      if (fam !== null) html += "</div>";
      fam = l.fam;
      html += '<div class="cp-row">' + (fam ? "<span>" + fam + "</span>" : "");
    }
    html += '<button type="button" data-look="' + l.id + '" aria-pressed="' + (l === look) + '">' + l.name + "</button>";
  });
  box.innerHTML = html + "</div>";
  document.body.appendChild(box);
  function apply(id) {
    var next = find(id);
    if (!next || next === look) return;
    cv.style.opacity = "0";
    setTimeout(function () { look = next; cv.style.opacity = next.kind < 0 ? "0" : "1"; }, 350);
    try { localStorage.setItem(KEY, id); } catch (e) { /* private mode */ }
    box.querySelectorAll("button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-look") === id)); });
  }
  box.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("button[data-look]");
    if (b) apply(b.getAttribute("data-look"));
  });
  if (look.kind < 0 || !ok) cv.style.opacity = "0";
})();
