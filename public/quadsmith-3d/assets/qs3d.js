// Quadsmith 3D interactive page: real optimization results in live 3D viewers.
// three.js is loaded from jsDelivr (see the import map in the page). No tracking.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
const BASE = "assets/3d/";
const EMBER = 0xff7a1a;

// ------------------------------------------------------------------ shared assets
const loader = new GLTFLoader();
const cache = {};
let frame = null;                      // common transform so every model lines up

function loadModel(name) {
  if (!cache[name]) {
    cache[name] = loader.loadAsync(BASE + name + ".glb").then((gltf) => {
      const out = { name, extras: gltf.asset.extras || {} };
      gltf.scene.traverse((o) => {
        if (o.isMesh) out.surface = o;
        if (o.isLineSegments || o.isLine) out.edges = o;
      });
      if (!frame && name !== "scan") {
        const box = new THREE.Box3().setFromObject(out.surface);
        const size = box.getSize(new THREE.Vector3());
        const centre = box.getCenter(new THREE.Vector3());
        const s = 2.0 / Math.max(size.x, size.y, size.z);
        frame = { s, cx: centre.x, cy: centre.y, cz: centre.z, h: size.y * s };
      }
      const m = out.surface.material;
      out.maps = { base: m.map, normal: m.normalMap, orm: m.metalnessMap || m.roughnessMap };
      return out;
    });
  }
  return cache[name];
}

function placeIn(group) {
  const f = frame || { s: 1, cx: 0, cy: 0, cz: 0 };
  group.scale.setScalar(f.s);
  group.position.set(-f.cx * f.s, -f.cy * f.s, -f.cz * f.s);
}

const channelShader = (tex, channel) => new THREE.ShaderMaterial({
  uniforms: { map: { value: tex }, ch: { value: channel } },
  vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
  fragmentShader: "uniform sampler2D map; uniform int ch; varying vec2 vUv; void main(){ vec4 c = texture2D(map, vUv); float v = ch==0 ? c.r : (ch==1 ? c.g : c.b); gl_FragColor = vec4(vec3(v),1.0); }",
});

// ------------------------------------------------------------------ viewer
class Viewer {
  constructor(stage, opts = {}) {
    this.stage = stage;
    this.canvas = stage.querySelector("canvas");
    this.opts = opts;
    this.state = { model: "q15k", look: "textured", edges: false, reveal: 1 };
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    const key = new THREE.DirectionalLight(0xfff1e0, 1.6);
    key.position.set(3, 5, 4);
    this.scene.add(key, new THREE.HemisphereLight(0xbfd4ff, 0x20242c, 0.35));
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.01, 100);
    this.camera.position.set(2.6, 1.5, 3.4);
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.enablePan = false;
    this.controls.enableZoom = !!opts.zoom;
    this.controls.minDistance = 2.2;
    this.controls.maxDistance = 7;
    this.controls.autoRotate = !REDUCED;
    this.controls.autoRotateSpeed = opts.spin || 0.9;
    this.controls.addEventListener("start", () => { this.touched = true; this.controls.autoRotate = false; stage.classList.add("grabbed"); opts.onGrab && opts.onGrab(); });
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.visible = false;
    new IntersectionObserver((e) => { this.visible = e[0].isIntersecting; }, { rootMargin: "120px" }).observe(stage);
    new ResizeObserver(() => this.resize()).observe(stage);
    this.resize();
    this.clock = new THREE.Clock();
    this.renderer.setAnimationLoop(() => this.tick());
  }

  resize() {
    const r = this.stage.getBoundingClientRect();
    if (!r.width || !r.height) return;
    this.renderer.setSize(r.width, r.height, false);
    this.camera.aspect = r.width / r.height;
    this.camera.fov = this.camera.aspect < 0.9 ? 42 : 32;
    this.camera.updateProjectionMatrix();
  }

  tick() {
    if (!this.visible || document.hidden) return;
    const dt = Math.min(this.clock.getDelta(), 0.05);
    if (this.edgeAnim) {
      this.edgeAnim.t = Math.min(1, this.edgeAnim.t + dt / this.edgeAnim.dur);
      this.applyReveal(1 - Math.pow(1 - this.edgeAnim.t, 3));
      if (this.edgeAnim.t >= 1) this.edgeAnim = null;
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  applyReveal(k) {
    if (!this.lines) return;
    const n = this.lines.geometry.index ? this.lines.geometry.index.count : 0;
    this.lines.geometry.setDrawRange(0, Math.floor((n * k) / 2) * 2);
  }

  async set(next) {
    Object.assign(this.state, next);
    const s = this.state;
    const token = (this.token = {});
    const isScan = s.model === "scan";
    const m = await loadModel(s.model);
    const res = isScan ? null : m;
    const ref = isScan ? await loadModel("q15k").catch(() => null) : m;   // texture source for channel views
    if (token !== this.token) return;                                     // a newer request won
    this.group.clear();
    placeIn(this.group);

    let mat;
    if (isScan) {
      mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
    } else if (s.look === "textured") {
      mat = m.surface.material;
    } else if (s.look === "detail") {
      mat = new THREE.MeshStandardMaterial({ color: 0x8e939b, roughness: 0.62, metalness: 0, normalMap: m.maps.normal, envMapIntensity: 0.55 });
    } else if (s.look === "clay") {
      mat = new THREE.MeshStandardMaterial({ color: 0xb8bdc6, roughness: 0.55, metalness: 0 });
    } else if (s.look === "base") {
      mat = new THREE.MeshBasicMaterial({ map: m.maps.base });
    } else if (s.look === "normal") {
      mat = new THREE.MeshBasicMaterial({ map: m.maps.normal });
    } else {
      const ch = { ao: 0, rough: 1, metal: 2 }[s.look] ?? 1;
      mat = channelShader(m.maps.orm, ch);
    }
    const surface = new THREE.Mesh(m.surface.geometry, mat);
    this.group.add(surface);

    if (isScan && s.look === "scanwire") {
      const wire = new THREE.Mesh(m.surface.geometry, new THREE.MeshBasicMaterial({ color: 0x0c0e12, wireframe: true, transparent: true, opacity: 0.22 }));
      this.group.add(wire);
    }
    this.lines = null;
    if (res && s.edges && res.edges) {
      this.lines = new THREE.LineSegments(res.edges.geometry, new THREE.LineBasicMaterial({
        color: s.look === "clay" ? 0x1a1d23 : EMBER, transparent: true,
        opacity: s.look === "clay" ? 0.75 : (res.extras.faces || 0) > 8000 ? 0.32 : 0.6 }));
      this.lines.renderOrder = 2;
      this.lines.material.depthTest = true;
      surface.material.polygonOffset = true;
      surface.material.polygonOffsetFactor = 1;
      surface.material.polygonOffsetUnits = 1;
      this.group.add(this.lines);
      if (next.animateEdges && !REDUCED) { this.edgeAnim = { t: 0, dur: 1.6 }; this.applyReveal(0); }
      else this.applyReveal(1);
    }
    this.stage.classList.add("ready");
    this.opts.onChange && this.opts.onChange(s, m);
  }
}

// ------------------------------------------------------------------ helpers
const fmt = (n) => Math.round(n).toLocaleString("en-US");
function countTo(el, to, ms = 900) {
  if (!el) return;
  const from = Number(el.dataset.v || 0);
  el.dataset.v = to;
  if (REDUCED) { el.textContent = fmt(to); return; }
  const t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - t0) / ms);
    el.textContent = fmt(from + (to - from) * (1 - Math.pow(1 - k, 3)));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
function pick(group, value) {
  group.querySelectorAll("[data-v]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === value ? "true" : "false"));
}

// ------------------------------------------------------------------ page
function webglOK() {
  try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); }
  catch (e) { return false; }
}

async function main() {
  const info = await fetch(BASE + "models.json").then((r) => r.json()).catch(() => ({}));
  const facesOf = (k) => (info[k] && info[k].faces) || 0;
  const SCAN_TRIS = (info.scan && info.scan.triangles) || 500000;

  // hero ------------------------------------------------------------
  const heroStage = document.getElementById("hero-stage");
  const heroModes = document.getElementById("hero-modes");
  const heroCount = document.getElementById("hero-count");
  const heroUnit = document.getElementById("hero-unit");
  const LOOKS = {
    scan: { model: "scan", look: "scanwire", edges: false, n: SCAN_TRIS, unit: "triangles" },
    quads: { model: "q15k", look: "clay", edges: true, n: facesOf("q15k"), unit: "quads", animateEdges: true },
    textured: { model: "q15k", look: "textured", edges: false, n: facesOf("q15k"), unit: "faces" },
    wire: { model: "q15k", look: "textured", edges: true, n: facesOf("q15k"), unit: "faces" },
  };
  let tour = !REDUCED;
  const hero = new Viewer(heroStage, { spin: 1.1, onGrab: () => { tour = false; } });
  const showHero = (key) => {
    const L = LOOKS[key];
    pick(heroModes, key);
    hero.set({ model: L.model, look: L.look, edges: L.edges, animateEdges: L.animateEdges });
    countTo(heroCount, L.n);
    heroUnit.textContent = L.unit;
  };
  heroModes.addEventListener("click", (e) => {
    const b = e.target.closest("[data-v]");
    if (!b) return;
    tour = false;
    showHero(b.dataset.v);
  });
  showHero("scan");
  const order = ["scan", "quads", "textured"];
  let i = 0;
  const tourTimer = setInterval(() => {
    if (!tour) return clearInterval(tourTimer);
    if (!hero.visible) return;
    i = (i + 1) % order.length;
    showHero(order[i]);
  }, 3800);

  // scroll story ----------------------------------------------------
  const storyStage = document.getElementById("story-stage");
  if (storyStage) {
    const story = new Viewer(storyStage, { spin: 0.6 });
    const label = document.getElementById("story-label");
    const count = document.getElementById("story-count");
    const bar = document.getElementById("story-bar");
    const steps = [...document.querySelectorAll(".story-step")];
    const STEP = [
      { model: "scan", look: "scanwire", edges: false, n: SCAN_TRIS, t: "triangles, straight from the scanner" },
      { model: "q15k", look: "clay", edges: true, animateEdges: true, n: facesOf("q15k"), t: "clean quads, loops follow the form" },
      { model: "q15k", look: "detail", edges: false, n: facesOf("q15k"), t: "faces, shaded with the baked normal map" },
      { model: "q15k", look: "textured", edges: false, n: facesOf("q15k"), t: "faces, full PBR material" },
      { model: "q2k", look: "textured", edges: true, n: facesOf("q2k"), t: "faces at the mobile budget" },
    ];
    let current = -1;
    const go = (k) => {
      if (k === current) return;
      current = k;
      steps.forEach((s, j) => s.classList.toggle("on", j === k));
      const S = STEP[k];
      story.set({ model: S.model, look: S.look, edges: S.edges, animateEdges: S.animateEdges });
      countTo(count, S.n);
      label.textContent = S.t;
      bar.style.setProperty("--k", (k + 1) / STEP.length);
    };
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => { if (en.isIntersecting) go(steps.indexOf(en.target)); });
    }, { rootMargin: "-45% 0px -45% 0px" });
    steps.forEach((s) => io.observe(s));
    go(0);
  }

  // playground ------------------------------------------------------
  const pg = document.getElementById("pg-stage");
  if (pg) {
    const budget = document.getElementById("pg-budget");
    const view = document.getElementById("pg-view");
    const edges = document.getElementById("pg-edges");
    const stat = { faces: document.getElementById("pg-faces"), quads: document.getElementById("pg-quads"), dev: document.getElementById("pg-dev") };
    const play = new Viewer(pg, { zoom: true, spin: 0.5 });
    const state = { model: "q5k", look: "textured", edges: true };
    const apply = () => {
      pick(budget, state.model); pick(view, state.look);
      play.set(state);
      const r = info[state.model] || {};
      countTo(stat.faces, r.faces || 0, 600);
      stat.quads.textContent = r.faces ? (100 * r.quads / r.faces).toFixed(1) + "%" : "-";
      stat.dev.textContent = r.deviation_pct != null ? r.deviation_pct.toFixed(3) + "%" : "-";
    };
    budget.addEventListener("click", (e) => { const b = e.target.closest("[data-v]"); if (b) { state.model = b.dataset.v; apply(); } });
    view.addEventListener("click", (e) => { const b = e.target.closest("[data-v]"); if (b) { state.look = b.dataset.v; apply(); } });
    edges.addEventListener("change", () => { state.edges = edges.checked; apply(); });
    apply();
    // start loading the lighter budgets in the background
    ["q5k", "q2k"].forEach((k) => loadModel(k).catch(() => {}));
  }
}

if (webglOK()) {
  main().catch((err) => { console.error(err); document.documentElement.classList.add("no-3d"); });
} else {
  document.documentElement.classList.add("no-3d");
}
