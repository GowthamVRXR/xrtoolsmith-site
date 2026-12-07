/* XR Toolsmith intro, v3: "from noise to form".
 *
 *  1. Capture:    in the dark, thousands of points drift in and lock onto a surface, like a raw 3D scan.
 *  2. Raw mesh:   they join into a noisy, warm, triangulated mesh (what scans and AI models look like).
 *  3. Retopology: a cyan scan line climbs the mesh and rebuilds it, row by row, into a clean quad grid.
 *  4. Form:       the mesh turns solid and folds from a sphere into the cube mark, settling on the
 *                 logo angle; its edges ignite at the moment it locks.
 *  5. Title:      the cube rises and XR TOOLSMITH resolves letter by letter beneath it.
 *
 * Raw WebGL2 (MSAA + HDR bloom), no images, no libraries. Sound is synthesised and off by default.
 *   CinemaIntro.play({ force, capture, freezeAt, start, speed, debug }) -> Promise
 */
(() => {
  "use strict";

  const WORD = "XR TOOLSMITH";
  const TAG = "Tools that build XR worlds";
  const N = 24;                                  // grid cells per cube face
  const N_VERTS = 6 * N * N + 2, N_TRIS = 12 * N * N, N_QUADS = 6 * N * N;

  // timeline, seconds
  const PTS_IN = [0.1, 0.9], ASM = [0.25, 2.35], WIRE = [1.7, 2.6], SWEEP = [2.75, 4.35];
  const SOLID = [4.2, 5.2], MORPH = [4.85, 6.2], IMPACT = 6.2, SHRINK = [6.35, 7.3];
  const TITLE = 6.85, FADE = [9.0, 9.7], END = 9.7;

  const FOV = 30 * Math.PI / 180, TAN = Math.tan(FOV / 2);
  const CUBE_S = 0.62, FINAL_S = 0.4, RX_LOGO = Math.atan(1 / Math.SQRT2);

  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const ease = (r, x) => smooth(r[0], r[1], x);
  const inOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const hash1 = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const fmt = (n) => Math.round(n).toLocaleString("en-US");

  /* ---------------- matrices (column-major) ---------------- */
  const M4 = {
    mul(a, b) {
      const o = new Array(16);
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      }
      return o;
    },
    persp(fovy, asp, n, f) {
      const t = 1 / Math.tan(fovy / 2);
      return [t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0];
    },
    tr: (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1],
    sc: (s) => [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1],
    rx(a) { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; },
    ry(a) { const c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; },
    apply(m, p) {
      const [x, y, z] = p;
      return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13],
        m[2] * x + m[6] * y + m[10] * z + m[14], m[3] * x + m[7] * y + m[11] * z + m[15]];
    },
  };

  /* ---------------- shaders ---------------- */
  const HEAD = `#version 300 es
  precision highp float;`;
  const SPECTRUM = `
  vec3 spectrum(float x){ x = fract(x);
    vec3 a = vec3(.376,.647,.98), b = vec3(.655,.545,.98), c = vec3(.91,.475,.976);
    return x < .33 ? mix(a, b, x*3.0) : x < .66 ? mix(b, c, x*3.0-1.0) : mix(c, a, x*3.0-2.0); }`;

  // one vertex shader for faces, lines and points of the cube-sphere
  const VS_MESH = `#version 300 es
  in vec3 aCube; in vec3 aN; in vec4 aR;
  uniform mat4 uP, uMV;
  uniform float uTime, uAsm, uSweep, uMorph, uPt, uMode;
  out vec3 vN, vV; out float vClean, vBand, vA, vHue;
  vec3 sph(vec3 p){ vec3 q = p * p;
    return p * sqrt(max(vec3(1.0 - q.y*.5 - q.z*.5 + q.y*q.z/3.0, 1.0 - q.z*.5 - q.x*.5 + q.z*q.x/3.0, 1.0 - q.x*.5 - q.y*.5 + q.x*q.y/3.0), 0.0)); }
  float bump(vec3 p){
    float t = uTime * .25;
    return sin(p.x*3.1 + t + sin(p.y*2.3)) * sin(p.y*2.7 + 1.3 + sin(p.z*3.7 - t)) * sin(p.z*2.9 + .7 + sin(p.x*1.9))
         + .45 * sin(p.x*7.3 + p.y*5.1 + t) * sin(p.z*6.7 - p.y*4.3); }
  void main(){
    vec3 s = sph(aCube);
    float h = s.y;
    float clean = smoothstep(uSweep + .03, uSweep - .16, h);
    vBand = exp(-pow((h - uSweep) / .04, 2.0));
    float dirty = 1.0 - clean;
    vec3 surf = s * (1.0 + .10 * bump(s) * dirty) + (aR.xyz - .5) * .075 * dirty;
    vec3 pos = mix(surf, aCube * ${CUBE_S.toFixed(3)}, uMorph);
    // scattered start: a slow cloud that falls inward
    float a = clamp((uAsm - aR.w * .62) / .38, 0.0, 1.0);
    a = 1.0 - pow(1.0 - a, 3.0);
    vec3 dir = normalize(aR.xyz - .5 + vec3(1e-3));
    float ang = (1.0 - a) * (1.6 + aR.y) + uTime * .05;
    vec3 sc = dir * (1.9 + aR.w * 2.4);
    sc.xz = mat2(cos(ang), sin(ang), -sin(ang), cos(ang)) * sc.xz;
    pos = mix(sc, pos, a);
    vA = a;
    vec3 nrm = normalize(mix(normalize(s), aN, uMorph));
    vec4 mv = uMV * vec4(pos, 1.0);
    if (uMode > .5) mv.xyz *= .9975;                       // lines and points sit just above the faces
    vN = mat3(uMV) * nrm; vV = mv.xyz;
    vClean = clean;
    vHue = dot(aCube, vec3(.16, .3, .1)) + .45;
    gl_Position = uP * mv;
    gl_PointSize = clamp(uPt * (.55 + aR.y * .9) * (6.2 / max(-mv.z, .5)), 1.0, uPt * 3.0);
  }`;

  const FS_MESH = HEAD + `
  in vec3 vN, vV; in float vClean, vBand, vA, vHue; out vec4 o;
  uniform float uMode, uWire, uSolid, uPts, uEdge, uGrid, uTime;` + SPECTRUM + `
  const vec3 RAW = vec3(1.0, .42, .22);
  const vec3 CLEAN = vec3(.74, .84, 1.0);
  const vec3 SCAN = vec3(.25, .95, 1.6);
  void main(){
    vec3 N = normalize(vN), V = normalize(-vV);
    float facing = dot(N, V);
    if (uMode < .5) {                                         // solid faces: graphite
      vec3 L = normalize(vec3(-.45, .8, .55));
      float d = max(dot(N, L), 0.0);
      float sp = pow(max(dot(N, normalize(L + V)), 0.0), 70.0);
      float fr = pow(1.0 - max(facing, 0.0), 3.0);
      vec3 c = vec3(.030, .034, .043) * (.45 + 1.1 * d);
      c += vec3(.05, .06, .08) * smoothstep(-.3, 1.0, N.y);
      c += sp * vec3(.55, .6, .7) * .5 + fr * vec3(.22, .3, .45) * .55;
      o = vec4(c, uSolid); return;
    }
    float front = mix(.2 * (1.0 - uSolid), 1.0, smoothstep(-.08, .18, facing));
    if (uMode > 3.5) {                                        // points
      float r = length(gl_PointCoord - .5);
      float k = smoothstep(.5, .12, r);
      vec3 c = mix(vec3(1.0, .82, .7), CLEAN, vClean) * (.55 + .45 * vA) + SCAN * vBand * 2.0;
      o = vec4(c * k * uPts * front, 1.0); return;
    }
    vec3 c = mix(RAW * .5, CLEAN * .42 * uGrid, vClean);
    if (uMode > 1.5 && uMode < 2.5) c = RAW * .34 * (1.0 - vClean);          // triangle diagonals
    float a = pow(vA, 4.0) * uWire;
    c += SCAN * vBand * 1.6;
    if (uMode > 2.5) c += spectrum(vHue + uTime * .04) * uEdge * 2.4;        // the cube's edges
    o = vec4(c * a * front, 1.0);
  }`;

  const VS_FULL = `#version 300 es
  in vec2 aPos; out vec2 vUv;
  void main(){ vUv = aPos; gl_Position = vec4(aPos * 2.0 - 1.0, 0.0, 1.0); }`;

  const FS_BG = HEAD + `
  in vec2 vUv; out vec4 o; uniform vec2 uRes, uGlowPos; uniform float uGlow, uScan;
  void main(){
    vec2 asp = vec2(uRes.x / uRes.y, 1.0);
    vec2 p = (vUv - .5) * asp;
    vec3 c = mix(vec3(.004, .005, .008), vec3(.020, .024, .032), smoothstep(1.3, 0.0, length(p * vec2(.8, 1.0))));
    c += vec3(.04, .09, .14) * uScan * smoothstep(.9, .0, length(p));
    vec2 g = (vUv - uGlowPos) * asp;
    c += vec3(.10, .12, .22) * exp(-dot(g, g) * 9.0) * uGlow;
    o = vec4(c, 1.0); }`;

  const FS_BRIGHT = HEAD + `
  in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform float uThr;
  void main(){ vec3 c = texture(uTex, vUv).rgb; float l = max(c.r, max(c.g, c.b));
    o = vec4(c * max(l - uThr, 0.0) / max(l, 1e-3), 1.0); }`;
  const FS_BLUR = HEAD + `
  in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec2 uStep;
  void main(){
    vec3 c = texture(uTex, vUv).rgb * .227;
    c += (texture(uTex, vUv + uStep * 1.385).rgb + texture(uTex, vUv - uStep * 1.385).rgb) * .316;
    c += (texture(uTex, vUv + uStep * 3.231).rgb + texture(uTex, vUv - uStep * 3.231).rgb) * .070;
    o = vec4(c, 1.0); }`;
  const FS_COPY = HEAD + `
  in vec2 vUv; out vec4 o; uniform sampler2D uTex;
  void main(){ o = vec4(texture(uTex, vUv).rgb, 1.0); }`;

  const FS_FINAL = HEAD + `
  in vec2 vUv; out vec4 o;
  uniform sampler2D uScene, uB1, uB2; uniform vec2 uRes, uFlarePos;
  uniform float uTime, uFlash, uFade, uFlare, uBloom;
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  vec3 aces(vec3 x){ return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0.0, 1.0); }
  void main(){
    vec2 uv = vUv;
    vec3 c = texture(uScene, uv).rgb;
    c += (texture(uB1, uv).rgb * .7 + texture(uB2, uv).rgb * 1.0) * uBloom;
    vec2 asp = vec2(uRes.x / uRes.y, 1.0);
    vec2 d = (uv - uFlarePos) * asp;
    c += (vec3(.45, .7, 1.3) * exp(-abs(d.y) * 160.0) * exp(-abs(d.x) * 1.6) * 1.4
        + vec3(.9, .95, 1.2) * exp(-length(d) * 14.0) * .6) * uFlare;
    c += uFlash * vec3(.8, .9, 1.0);
    c = aces(c * 1.05);
    float v = smoothstep(1.4, .4, length((uv - .5) * asp * vec2(.8, 1.0)));
    c *= mix(.7, 1.0, v);
    c += (hash(uv * uRes + fract(uTime) * 17.0) - .5) / 255.0;   // dither against banding
    o = vec4(c * uFade, 1.0); }`;

  /* ---------------- WebGL helpers ---------------- */
  function program(gl, vs, fs, attrs) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + "\n" + src.slice(0, 200));
      gl.attachShader(p, s);
    }
    (attrs || ["aPos"]).forEach((a, i) => gl.bindAttribLocation(p, i, a));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name; u[name] = gl.getUniformLocation(p, name); }
    return { p, u };
  }

  function target(gl, w, h, hdr, depth, old) {
    if (old) { gl.deleteTexture(old.tex); gl.deleteFramebuffer(old.fb); if (old.rb) gl.deleteRenderbuffer(old.rb); }
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, hdr ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    let rb = null;
    if (depth) {
      rb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    }
    return { tex, fb, rb, w, h };
  }

  // multisampled colour + depth, resolved into a texture target each frame
  function msTarget(gl, w, h, hdr, old) {
    if (old) { gl.deleteFramebuffer(old.fb); gl.deleteRenderbuffer(old.c); gl.deleteRenderbuffer(old.d); }
    const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) || 0);
    if (samples < 2) return null;
    const fb = gl.createFramebuffer(), c = gl.createRenderbuffer(), d = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, c);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, hdr ? gl.RGBA16F : gl.RGBA8, w, h);
    gl.bindRenderbuffer(gl.RENDERBUFFER, d);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      gl.deleteFramebuffer(fb); gl.deleteRenderbuffer(c); gl.deleteRenderbuffer(d); return null;
    }
    return { fb, c, d, w, h };
  }

  /* ---------------- the cube-sphere mesh ---------------- */
  function buildMesh() {
    const FACES = [
      [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
      [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
      [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
    ];
    const R = N + 1, verts = new Float32Array(6 * R * R * 10);
    const grid = [], diag = [], border = [], tris = [];
    let v = 0;
    FACES.forEach(([n, u, w], f) => {
      const base = f * R * R;
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
        const a = (2 * i) / N - 1, b = (2 * j) / N - 1;
        const p = [n[0] + u[0] * a + w[0] * b, n[1] + u[1] * a + w[1] * b, n[2] + u[2] * a + w[2] * b];
        // randomness keyed on the position, so vertices shared by two faces move together (no cracks)
        const key = Math.round(p[0] * N) * 7.13 + Math.round(p[1] * N) * 31.7 + Math.round(p[2] * N) * 113.1;
        verts.set([p[0], p[1], p[2], n[0], n[1], n[2], hash1(key), hash1(key + 9.1), hash1(key + 17.3), hash1(key + 29.9)], v * 10);
        v++;
      }
      const id = (i, j) => base + j * R + i;
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
        if (i < N) ((j === 0 || j === N) ? border : grid).push(id(i, j), id(i + 1, j));
        if (j < N) ((i === 0 || i === N) ? border : grid).push(id(i, j), id(i, j + 1));
        if (i < N && j < N) {
          tris.push(id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j), id(i + 1, j + 1), id(i, j + 1));
          if (hash1(f * 977 + j * 31 + i * 7.7) > 0.5) diag.push(id(i, j), id(i + 1, j + 1));
          else diag.push(id(i + 1, j), id(i, j + 1));
        }
      }
    });
    return { verts, count: v, grid: new Uint16Array(grid), diag: new Uint16Array(diag), border: new Uint16Array(border), tris: new Uint16Array(tris) };
  }

  /* ---------------- sound (synthesised; off by default) ---------------- */
  class Sound {
    constructor() {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      const c = this.ctx;
      this.master = c.createGain(); this.master.gain.value = 0.9;
      const comp = c.createDynamicsCompressor();
      this.master.connect(comp); comp.connect(c.destination);
      this.verb = c.createConvolver();
      const len = c.sampleRate * 3.2, ir = c.createBuffer(2, len, c.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.4); }
      this.verb.buffer = ir;
      const wet = c.createGain(); wet.gain.value = 0.32; this.verb.connect(wet); wet.connect(this.master);
      this.noiseBuf = c.createBuffer(1, c.sampleRate * 3, c.sampleRate);
      const nd = this.noiseBuf.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
      this.nodes = [];
    }
    out(node, verb) { node.connect(this.master); if (verb) node.connect(this.verb); }
    env(g, at, peak, attack, dur, curve = "exp") {
      g.gain.setValueAtTime(0.0001, at);
      g.gain.linearRampToValueAtTime(peak, at + attack);
      if (curve === "exp") g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      else g.gain.linearRampToValueAtTime(0.0001, at + dur);
    }
    pan(node, at, dur, from, to) {
      const c = this.ctx;
      if (!c.createStereoPanner || (!from && !to)) return node;
      const p = c.createStereoPanner(); p.pan.setValueAtTime(from, at); p.pan.linearRampToValueAtTime(to, at + dur);
      node.connect(p); return p;
    }
    noise(at, dur, { type = "bandpass", f0 = 1000, f1 = f0, q = 1, peak = 0.3, attack = 0.005, verb = true, curve, pan = 0, pan1 = pan } = {}) {
      const c = this.ctx, src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      src.buffer = this.noiseBuf; f.type = type; f.Q.value = q;
      f.frequency.setValueAtTime(f0, at); f.frequency.exponentialRampToValueAtTime(f1, at + dur);
      this.env(g, at, peak, attack, dur, curve);
      src.connect(f); f.connect(g);
      this.out(this.pan(g, at, dur, pan, pan1), verb);
      src.start(at, Math.random()); src.stop(at + dur + 0.05); this.nodes.push(src);
    }
    tone(at, dur, { type = "sine", f0 = 220, f1 = f0, peak = 0.2, attack = 0.01, verb = true, curve, lp, pan = 0, pan1 = pan } = {}) {
      const c = this.ctx, o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(f0, at); o.frequency.exponentialRampToValueAtTime(f1, at + dur);
      this.env(g, at, peak, attack, dur, curve);
      let last = o;
      if (lp) { const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = lp; o.connect(f); last = f; }
      last.connect(g); this.out(this.pan(g, at, dur, pan, pan1), verb);
      o.start(at); o.stop(at + dur + 0.05); this.nodes.push(o);
    }
    score(elapsed) {
      const now = this.ctx.currentTime + 0.03, at = (t) => now + (t - elapsed), later = (t) => t >= elapsed;
      if (later(0.15)) {                               // room tone: a low drone and air
        this.tone(at(0.15), FADE[1] - 0.2, { f0: 55, f1: 55.4, peak: 0.16, attack: 1.8, curve: "lin" });
        this.tone(at(0.15), FADE[1] - 0.2, { f0: 82.4, f1: 82.6, peak: 0.05, attack: 2.5, curve: "lin" });
        this.noise(at(0.15), FADE[1] - 0.2, { type: "lowpass", f0: 380, f1: 900, peak: 0.05, attack: 2.0, curve: "lin", verb: false });
      }
      for (let k = 0; k < 46; k++) {                   // capture: digital ticks as points lock in
        const tt = ASM[0] + 0.15 + (ASM[1] - ASM[0]) * Math.pow(hash1(k * 3.7), 0.8);
        if (!later(tt)) continue;
        const f = 2400 + 2200 * hash1(k * 1.3);
        this.tone(at(tt), 0.035, { type: "triangle", f0: f, f1: f * 0.98, peak: 0.016 + 0.012 * hash1(k), verb: true, pan: hash1(k * 9.1) * 1.6 - 0.8 });
      }
      if (later(WIRE[0])) {                            // the wire appears
        this.noise(at(WIRE[0]), 0.7, { f0: 1800, f1: 6500, q: 9, peak: 0.05, attack: 0.25 });
        this.tone(at(WIRE[0]), 0.7, { f0: 660, f1: 1320, peak: 0.025, attack: 0.2 });
      }
      if (later(SWEEP[0])) {                           // the retopology scanner
        const d = SWEEP[1] - SWEEP[0];
        this.tone(at(SWEEP[0]), d, { f0: 220, f1: 880, peak: 0.05, attack: 0.3, curve: "lin", pan: -0.6, pan1: 0.6 });
        this.tone(at(SWEEP[0]), d, { type: "sawtooth", f0: 110, f1: 440, peak: 0.018, attack: 0.3, curve: "lin", lp: 1400 });
        this.noise(at(SWEEP[0]), d, { f0: 700, f1: 5200, q: 14, peak: 0.07, attack: 0.3, curve: "lin", pan: -0.6, pan1: 0.6 });
      }
      if (later(SOLID[0])) {                           // a warm pad under the form
        for (const [f, p] of [[110, .045], [164.81, .035], [220, .03], [277.18, .02], [329.63, .016]]) {
          this.tone(at(SOLID[0]), FADE[1] - SOLID[0], { type: "sawtooth", f0: f, f1: f * 1.003, peak: p, attack: 1.6, lp: 900, curve: "lin" });
        }
      }
      if (later(MORPH[0])) this.noise(at(MORPH[0]), IMPACT - MORPH[0] + 0.05, { f0: 180, f1: 2600, q: 1.4, peak: 0.12, attack: IMPACT - MORPH[0] - 0.05, curve: "lin" });
      if (later(IMPACT)) {                             // lock: a deep soft hit and a clean ping
        this.tone(at(IMPACT), 2.8, { f0: 60, f1: 31, peak: 0.85, attack: 0.006 });
        this.noise(at(IMPACT), 1.3, { type: "lowpass", f0: 1600, f1: 70, peak: 0.3 });
        for (const f of [1760, 2637, 3520]) this.tone(at(IMPACT), 2.6, { f0: f, f1: f * 0.998, peak: 0.022 });
      }
      if (later(SHRINK[0])) this.noise(at(SHRINK[0]), SHRINK[1] - SHRINK[0], { f0: 2400, f1: 500, q: 2, peak: 0.05, attack: 0.3 });
      for (let i = 0; i < WORD.length; i++) {          // a soft tick per letter
        const tt = TITLE + 0.15 + i * 0.055;
        if (WORD[i] === " " || !later(tt)) continue;
        this.tone(at(tt), 0.05, { type: "triangle", f0: 3100 + i * 60, f1: 3000 + i * 60, peak: 0.012, pan: (i / 11 - 0.5) * 1.2 });
      }
    }
    stop() {
      const c = this.ctx;
      this.master.gain.cancelScheduledValues(c.currentTime);
      this.master.gain.setTargetAtTime(0, c.currentTime, 0.08);
      setTimeout(() => { this.nodes.forEach((n) => { try { n.stop(); } catch (e) { /* already stopped */ } }); c.close(); }, 400);
    }
  }

  /* ---------------- overlay DOM + CSS ---------------- */
  const CSS = `
  .ci{position:fixed;inset:0;z-index:9999;background:#010103;cursor:pointer;opacity:1;transition:opacity .55s ease}
  .ci.ci-out{opacity:0;pointer-events:none}
  .ci canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
  .ci-title{position:absolute;left:0;right:0;top:var(--wt,62%);z-index:3;text-align:center;pointer-events:none}
  .ci-word{display:inline-block;white-space:nowrap;padding-left:.36em;color:#f3f5fa;
    font:600 clamp(19px,5.6vw,62px)/1 "Segoe UI Variable Display","Segoe UI",system-ui,-apple-system,"Helvetica Neue",Arial,sans-serif;letter-spacing:.36em}
  .ci-word span{display:inline-block;opacity:0;filter:blur(12px);transform:translateY(.35em) scale(1.08);
    transition:opacity .7s ease,filter .9s ease,transform 1.1s cubic-bezier(.16,.8,.2,1)}
  .ci-word span.sp{width:.32em}
  .ci.ci-land .ci-word span{opacity:1;filter:none;transform:none}
  .ci-tag{margin-top:clamp(14px,2.4vh,26px);white-space:nowrap;padding-left:.5em;
    font:500 clamp(9px,1.35vh,13px)/1 ui-monospace,"Cascadia Mono",Consolas,monospace;letter-spacing:.5em;text-transform:uppercase;color:#9aa4b8;
    opacity:0;transition:opacity 1.1s ease .75s,letter-spacing 2.4s cubic-bezier(.2,.7,.1,1) .6s}
  .ci-tag::before{content:"";display:block;height:1px;margin:0 auto clamp(14px,2.4vh,26px);width:0;
    background:linear-gradient(90deg,transparent,#60a5fa,#a78bfa,#e879f9,transparent);transition:width 1.6s cubic-bezier(.2,.7,.1,1) .55s}
  .ci.ci-land .ci-tag{opacity:1;letter-spacing:.62em} .ci.ci-land .ci-tag::before{width:min(420px,62vw)}
  .ci-hud{position:absolute;left:50%;bottom:clamp(64px,10vh,110px);transform:translateX(-50%);z-index:3;text-align:center;pointer-events:none;
    font:500 11px/1.5 ui-monospace,"Cascadia Mono",Consolas,monospace;letter-spacing:.28em;text-transform:uppercase;color:#6f7a8f;
    opacity:0;transition:opacity .5s ease}
  .ci-hud.on{opacity:1}
  .ci-hud b{display:block;font-weight:500;color:#e8edf6;letter-spacing:.14em;font-size:13px;margin-top:4px}
  .ci-hud i{display:block;width:140px;height:1px;margin:10px auto 0;background:rgba(255,255,255,.12);position:relative;overflow:hidden}
  .ci-hud i::after{content:"";position:absolute;inset:0;width:var(--p,0%);background:#5ee7ff;box-shadow:0 0 8px #5ee7ff}
  .ci.ci-land .ci-hud{opacity:0}
  .ci-ui{position:absolute;z-index:4;bottom:22px;border:1px solid rgba(220,226,240,.2);background:rgba(10,12,18,.55);color:#e6e9f2;
    font:600 12px/1 "Segoe UI",system-ui,sans-serif;letter-spacing:.04em;padding:9px 14px;border-radius:999px;cursor:pointer;backdrop-filter:blur(8px)}
  .ci-ui:hover,.ci-ui:focus-visible{border-color:#9fb4ff;outline:none;background:rgba(30,36,60,.6)}
  .ci-skip{right:22px} .ci-sound{left:22px}
  .ci-skip kbd{font:inherit;font-size:10px;border:1px solid rgba(220,226,240,.3);border-radius:4px;padding:2px 5px;margin-left:6px;opacity:.8}
  @media (max-width:600px){.ci-ui{bottom:16px;padding:8px 12px}.ci-skip{right:14px}.ci-sound{left:14px}
    .ci-word{letter-spacing:.24em;padding-left:.24em}.ci-tag{letter-spacing:.24em}.ci.ci-land .ci-tag{letter-spacing:.3em}
    .ci-hud{font-size:10px;bottom:72px}.ci-hud b{font-size:12px}}`;

  function play(opts = {}) {
    return new Promise((resolve) => {
      if (!opts.force && window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) return resolve("reduced-motion");
      const canvas = document.createElement("canvas");
      const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, depth: false, preserveDrawingBuffer: !!opts.capture });
      if (!gl) return resolve("no-webgl");
      const hdr = !!gl.getExtension("EXT_color_buffer_float");

      if (!document.getElementById("ci-style")) {
        const st = document.createElement("style"); st.id = "ci-style"; st.textContent = CSS; document.head.appendChild(st);
      }
      const root = document.createElement("div");
      root.className = "ci"; root.setAttribute("role", "dialog"); root.setAttribute("aria-label", "XR Toolsmith intro");
      const letters = Array.from(WORD).map((ch, i) => ch === " "
        ? `<span class="sp"> </span>`
        : `<span style="transition-delay:${(i * 0.055).toFixed(3)}s">${ch}</span>`).join("");
      root.innerHTML = `<div class="ci-title"><div class="ci-word" aria-label="${WORD}">${letters}</div><div class="ci-tag">${TAG}</div></div>
        <div class="ci-hud" aria-hidden="true"><span class="ci-hud-l"></span><b class="ci-hud-v"></b><i></i></div>
        <button class="ci-ui ci-sound" type="button" aria-pressed="false">Sound: off</button>
        <button class="ci-ui ci-skip" type="button">Skip intro<kbd>Esc</kbd></button>`;
      root.prepend(canvas);
      document.body.appendChild(root);
      const prevOverflow = document.documentElement.style.overflow;
      document.documentElement.style.overflow = "hidden";
      root.querySelector(".ci-skip").focus({ preventScroll: true });

      let done = false, raf = 0, sound = null, t0 = 0, started = false;
      const finish = (why) => {
        if (done) return; done = true;
        cancelAnimationFrame(raf);
        if (sound) sound.stop();
        removeEventListener("keydown", onKey); removeEventListener("resize", resize);
        root.classList.add("ci-out");
        document.documentElement.style.overflow = prevOverflow;
        setTimeout(() => { root.remove(); const lose = gl.getExtension("WEBGL_lose_context"); if (lose) lose.loseContext(); }, 600);
        resolve(why);
      };
      const onKey = (e) => { if (e.key === "Escape") finish("skipped"); };
      addEventListener("keydown", onKey);
      root.querySelector(".ci-skip").addEventListener("click", (e) => { e.stopPropagation(); finish("skipped"); });
      const sBtn = root.querySelector(".ci-sound");
      sBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (sound) { sound.stop(); sound = null; } else {
          try { sound = new Sound(); if (started) sound.score(elapsed()); } catch (err) { sound = null; }
        }
        sBtn.setAttribute("aria-pressed", String(!!sound));
        sBtn.textContent = sound ? "Sound: on" : "Sound: off";
      });
      root.addEventListener("click", () => finish("skipped"));

      /* --- programs + geometry --- */
      let P;
      try {
        P = {
          mesh: program(gl, VS_MESH, FS_MESH, ["aCube", "aN", "aR"]),
          bg: program(gl, VS_FULL, FS_BG), bright: program(gl, VS_FULL, FS_BRIGHT), blur: program(gl, VS_FULL, FS_BLUR),
          copy: program(gl, VS_FULL, FS_COPY), fin: program(gl, VS_FULL, FS_FINAL),
        };
      } catch (err) { console.warn("intro: shader error", err); return finish("error"); }

      const quadVAO = gl.createVertexArray();
      gl.bindVertexArray(quadVAO);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      const quad = () => gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      const mesh = buildMesh();
      const meshVAO = gl.createVertexArray();
      gl.bindVertexArray(meshVAO);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, mesh.verts, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 40, 12);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 40, 24);
      const ibo = {};
      for (const k of ["grid", "diag", "border", "tris"]) {
        ibo[k] = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo[k]);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh[k], gl.STATIC_DRAW);
      }
      gl.bindVertexArray(quadVAO);

      /* --- render targets --- */
      let W = 0, H = 0, RT = {}, MS = null, dpr = 1;
      const dprCap = matchMedia("(max-width: 700px)").matches ? 2 : 1.75;
      const camDist = (A) => Math.max(6.2, 1.42 / (TAN * A));
      const finalY = (dist) => 0.27 * dist * TAN;     // cube centre sits ~37% down the screen
      function resize() {
        dpr = Math.min(devicePixelRatio || 1, dprCap);
        W = Math.max(4, Math.round(innerWidth * dpr)); H = Math.max(4, Math.round(innerHeight * dpr));
        canvas.width = W; canvas.height = H;
        RT.scene = target(gl, W, H, hdr, true, RT.scene);
        MS = msTarget(gl, W, H, hdr, MS);
        RT.bright = target(gl, W >> 1, H >> 1, hdr, false, RT.bright);
        RT.b1a = target(gl, W >> 2, H >> 2, hdr, false, RT.b1a); RT.b1b = target(gl, W >> 2, H >> 2, hdr, false, RT.b1b);
        RT.b2a = target(gl, W >> 3, H >> 3, hdr, false, RT.b2a); RT.b2b = target(gl, W >> 3, H >> 3, hdr, false, RT.b2b);
        // place the title just under where the finished cube will sit
        const A = W / H, dist = camDist(A), Pm = M4.persp(FOV, A, 0.1, 60);
        const MVP = M4.mul(Pm, M4.mul(M4.tr(0, finalY(dist), -dist), M4.mul(M4.rx(RX_LOGO), M4.mul(M4.ry(Math.PI / 4), M4.sc(FINAL_S * CUBE_S)))));
        let low = 1;
        for (let k = 0; k < 8; k++) {
          const c = M4.apply(MVP, [k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1]);
          low = Math.min(low, c[1] / c[3]);
        }
        root.style.setProperty("--wt", ((1 - (low * 0.5 + 0.5)) * innerHeight + Math.max(26, innerHeight * 0.055)).toFixed(1) + "px");
      }
      resize();
      if (opts.debug) window.__ci = { gl, RT, hdr, get MS() { return MS; } };
      addEventListener("resize", resize);

      const speed = opts.speed || 1;
      const elapsed = () => ((performance.now() - t0) / 1000) * speed + (opts.start || 0);
      requestAnimationFrame(() => {
        if (done) return;
        started = true; root.classList.add("ci-run");
        t0 = performance.now();
        if (sound) sound.score(opts.start || 0);
        raf = requestAnimationFrame(loop);
      });

      /* --- motion --- */
      const W0 = 0.34, RY0 = -0.55, T_SET = [MORPH[0], IMPACT + 0.05];
      const ryFree = (t) => RY0 + W0 * t;
      const ryEnd = (() => {               // the next logo angle (pi/4 + k*pi/2) comfortably ahead
        const r0 = ryFree(T_SET[0]) + W0 * (T_SET[1] - T_SET[0]) * 0.6;
        return Math.PI / 4 + Math.ceil((r0 - Math.PI / 4) / (Math.PI / 2)) * (Math.PI / 2);
      })();
      function rotY(t) {
        if (t <= T_SET[0]) return ryFree(t);
        if (t >= T_SET[1]) return ryEnd;
        const T = T_SET[1] - T_SET[0], u = (t - T_SET[0]) / T, u2 = u * u, u3 = u2 * u;
        return (2 * u3 - 3 * u2 + 1) * ryFree(T_SET[0]) + (u3 - 2 * u2 + u) * T * W0 + (-2 * u3 + 3 * u2) * ryEnd;
      }
      const rotX = (t) => 0.3 + 0.06 * Math.sin(t * 0.7) * (1 - ease(T_SET, t)) + (RX_LOGO - 0.3) * inOut(ease(T_SET, t));

      const hud = root.querySelector(".ci-hud"), hudL = root.querySelector(".ci-hud-l"), hudV = root.querySelector(".ci-hud-v");
      let hudKey = "", landed = false;
      function setHud(on, label, value, p) {
        const key = on + label + value + p;
        if (key === hudKey) return; hudKey = key;
        hud.classList.toggle("on", on);
        hudL.textContent = label; hudV.textContent = value; hud.style.setProperty("--p", (p * 100).toFixed(1) + "%");
      }
      function updateHud(t) {
        const asm = ease(ASM, t), sw = clamp((t - SWEEP[0]) / (SWEEP[1] - SWEEP[0]));
        if (t < 0.35) setHud(false, "", "", 0);
        else if (t < WIRE[1]) setHud(true, "Capture", fmt(Math.round(N_VERTS * asm / 10) * 10) + " points", asm);
        else if (t < SWEEP[0]) setHud(true, "Raw mesh", fmt(N_TRIS) + " triangles · noisy", 1);
        else if (t < SWEEP[1] + 0.1) setHud(true, "Retopology", Math.round(sw * 100) + "% · quads", sw);
        else if (t < IMPACT - 0.15) setHud(true, "Clean mesh", fmt(N_QUADS) + " quads · 0 errors", 1);
        else setHud(false, "Clean mesh", fmt(N_QUADS) + " quads · 0 errors", 1);
      }

      const fsq = (pr) => { gl.useProgram(pr.p); return pr.u; };

      function render(t) {
        const A = W / H, dist = camDist(A) * (1.04 - 0.04 * smooth(0, IMPACT, t));
        const Pm = M4.persp(FOV, A, 0.1, 60);
        const shrink = inOut(ease(SHRINK, t));
        const scale = 1 + (FINAL_S - 1) * shrink, yOff = finalY(camDist(A)) * shrink;
        const M = M4.mul(M4.tr(0, yOff, 0), M4.mul(M4.rx(rotX(t)), M4.mul(M4.ry(rotY(t)), M4.sc(scale))));
        const MV = M4.mul(M4.tr(0, 0, -dist), M);
        const center = M4.apply(M4.mul(Pm, MV), [0, 0, 0]);
        const cScr = [center[0] / center[3] * 0.5 + 0.5, center[1] / center[3] * 0.5 + 0.5];

        const scan = t > SWEEP[0] - 0.2 && t < SWEEP[1] + 0.4 ? Math.sin(Math.PI * clamp((t - SWEEP[0] + 0.2) / (SWEEP[1] - SWEEP[0] + 0.6))) : 0;
        const edge = 0.18 * ease([MORPH[0], IMPACT - 0.1], t) + (t >= IMPACT - 0.06 ? smooth(IMPACT - 0.06, IMPACT, t) * (0.82 + 1.7 * Math.exp(-Math.max(0, t - IMPACT) * 3.2)) : 0);

        const drawFb = MS ? MS.fb : RT.scene.fb;
        gl.bindFramebuffer(gl.FRAMEBUFFER, drawFb);
        gl.viewport(0, 0, W, H);
        gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.depthMask(true);
        gl.clearColor(0, 0, 0, 1); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

        gl.bindVertexArray(quadVAO);
        let u = fsq(P.bg);
        gl.uniform2f(u.uRes, W, H); gl.uniform2f(u.uGlowPos, cScr[0], cScr[1]);
        gl.uniform1f(u.uGlow, smooth(IMPACT - 0.1, IMPACT + 0.6, t) * (1 - 0.35 * shrink));
        gl.uniform1f(u.uScan, scan);
        quad();

        /* --- the mesh --- */
        const solid = ease(SOLID, t);
        gl.bindVertexArray(meshVAO);
        u = fsq(P.mesh);
        gl.uniformMatrix4fv(u.uP, false, new Float32Array(Pm));
        gl.uniformMatrix4fv(u.uMV, false, new Float32Array(MV));
        gl.uniform1f(u.uTime, t); gl.uniform1f(u.uAsm, ease(ASM, t));
        const sw = clamp((t - SWEEP[0]) / (SWEEP[1] - SWEEP[0]));
        gl.uniform1f(u.uSweep, -1.25 + 2.45 * (0.5 * sw + 0.5 * sw * sw * (3 - 2 * sw)));
        gl.uniform1f(u.uMorph, inOut(ease(MORPH, t)));
        gl.uniform1f(u.uPt, 2.0 * dpr);
        gl.uniform1f(u.uWire, ease(WIRE, t));
        gl.uniform1f(u.uSolid, solid);
        gl.uniform1f(u.uPts, ease(PTS_IN, t) * (1 - 0.8 * ease(WIRE, t)) * (1 - ease([SOLID[0], SOLID[1]], t) * 0.9));
        gl.uniform1f(u.uEdge, edge);
        gl.uniform1f(u.uGrid, 1 - 0.55 * smooth(IMPACT, IMPACT + 0.8, t) - 0.33 * shrink);
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);

        if (solid > 0.002) {                          // graphite faces, in front of the wire behind
          gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
          gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
          gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
          gl.depthMask(solid > 0.95);
          gl.uniform1f(u.uMode, 0);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo.tris);
          gl.drawElements(gl.TRIANGLES, mesh.tris.length, gl.UNSIGNED_SHORT, 0);
          gl.disable(gl.POLYGON_OFFSET_FILL); gl.disable(gl.CULL_FACE);
        }
        gl.depthMask(false);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
        if (t > WIRE[0] - 0.05) {
          gl.uniform1f(u.uMode, 1);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo.grid);
          gl.drawElements(gl.LINES, mesh.grid.length, gl.UNSIGNED_SHORT, 0);
          if (t < SWEEP[1] + 0.3) {
            gl.uniform1f(u.uMode, 2);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo.diag);
            gl.drawElements(gl.LINES, mesh.diag.length, gl.UNSIGNED_SHORT, 0);
          }
          gl.uniform1f(u.uMode, 3);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo.border);
          gl.drawElements(gl.LINES, mesh.border.length, gl.UNSIGNED_SHORT, 0);
        }
        if (t < SOLID[1] + 0.2) {
          gl.uniform1f(u.uMode, 4);
          gl.drawArrays(gl.POINTS, 0, mesh.count);
        }
        gl.depthMask(true); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
        gl.bindVertexArray(quadVAO);

        if (MS) {                                     // resolve the multisampled frame
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, MS.fb);
          gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, RT.scene.fb);
          gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
        }

        /* --- bloom chain --- */
        const pass = (pr, dst, src, setup) => {
          gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.fb : null);
          gl.viewport(0, 0, dst ? dst.w : W, dst ? dst.h : H);
          const uu = fsq(pr);
          gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.tex);
          gl.uniform1i(uu.uTex, 0);
          if (setup) setup(uu);
          quad();
        };
        pass(P.bright, RT.bright, RT.scene, (uu) => gl.uniform1f(uu.uThr, hdr ? 0.75 : 0.6));
        pass(P.copy, RT.b1a, RT.bright);
        pass(P.blur, RT.b1b, RT.b1a, (uu) => gl.uniform2f(uu.uStep, 1 / RT.b1a.w, 0));
        pass(P.blur, RT.b1a, RT.b1b, (uu) => gl.uniform2f(uu.uStep, 0, 1 / RT.b1a.h));
        pass(P.copy, RT.b2a, RT.b1a);
        pass(P.blur, RT.b2b, RT.b2a, (uu) => gl.uniform2f(uu.uStep, 1.5 / RT.b2a.w, 0));
        pass(P.blur, RT.b2a, RT.b2b, (uu) => gl.uniform2f(uu.uStep, 0, 1.5 / RT.b2a.h));

        /* --- final composite --- */
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, W, H);
        u = fsq(P.fin);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, RT.scene.tex); gl.uniform1i(u.uScene, 0);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, RT.b1a.tex); gl.uniform1i(u.uB1, 1);
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, RT.b2a.tex); gl.uniform1i(u.uB2, 2);
        gl.activeTexture(gl.TEXTURE0);
        gl.uniform2f(u.uRes, W, H); gl.uniform1f(u.uTime, t);
        const after = Math.max(0, t - IMPACT);
        gl.uniform1f(u.uFlash, t >= IMPACT ? 0.22 * Math.exp(-after * 9) : 0);
        gl.uniform1f(u.uFlare, t >= IMPACT - 0.08 ? smooth(IMPACT - 0.08, IMPACT, t) * Math.exp(-after * 2.4) : 0);
        gl.uniform2f(u.uFlarePos, cScr[0], cScr[1]);
        gl.uniform1f(u.uFade, smooth(0, 0.5, t) * (1 - ease(FADE, t)));
        gl.uniform1f(u.uBloom, 1.0);
        quad();

        updateHud(t);
        if (!landed && t >= TITLE) { landed = true; root.classList.add("ci-land"); }
      }

      function loop() {
        if (done) return;
        const t = elapsed();
        if (opts.freezeAt != null && t >= opts.freezeAt) { render(opts.freezeAt); return; }
        render(t);
        if (t >= END) return finish("ended");
        raf = requestAnimationFrame(loop);
      }
    });
  }

  window.CinemaIntro = { play, duration: END };
})();
