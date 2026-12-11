// Quadsmith 3D showcase viewer: real before/after models with a draggable split compare.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
const BASE = "assets/3d/showcase/";
const css = (name) => getComputedStyle(document.body).getPropertyValue(name).trim();
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);   // generators' originals are meshopt-compressed
const cache = {};

function load(file) {
  if (!cache[file]) {
    cache[file] = loader.loadAsync(BASE + file).then((g) => {
      const out = {};
      g.scene.traverse((o) => { if (o.isMesh) out.surface = o; if (o.isLineSegments) out.edges = o; });
      const s = out.surface;
      if (s && !s.geometry.attributes.normal) {
        // a generator's original model, stored compact (16-bit positions in a scaled node, no
        // normals): bring the positions back to model units, then compute smooth normals
        s.updateWorldMatrix(true, false);
        const p = s.geometry.attributes.position, f = new Float32Array(p.count * 3);
        for (let i = 0; i < p.count; i++) { f[3 * i] = p.getX(i); f[3 * i + 1] = p.getY(i); f[3 * i + 2] = p.getZ(i); }
        s.geometry.setAttribute("position", new THREE.BufferAttribute(f, 3));
        s.geometry.applyMatrix4(s.matrixWorld);
        s.geometry.computeVertexNormals();
        s.geometry.computeBoundingBox();
        s.geometry.computeBoundingSphere();
      }
      return out;
    });
  }
  return cache[file];
}

const fmt = (n) => (n == null ? "-" : Math.round(n).toLocaleString("en-US"));

class Showcase {
  constructor(root, data) {
    this.root = root;
    this.data = data;
    this.stage = root.querySelector(".stage");
    this.canvas = this.stage.querySelector("canvas");
    this.split = 0.5;
    this.mode = "split";
    this.edges = true;
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true }));
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = Number(css("--sc-exposure") || 1.05);
    r.setScissorTest(true);
    const env = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture;
    const mk = () => {
      const s = new THREE.Scene();
      s.environment = env;
      const key = new THREE.DirectionalLight(0xfff4e8, 1.5);
      key.position.set(3, 5, 4);
      s.add(key, new THREE.HemisphereLight(0xcfdcff, 0x202430, 0.35));
      const g = new THREE.Group();
      s.add(g);
      return { scene: s, group: g };
    };
    this.left = mk();
    this.right = mk();
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.01, 100);
    this.camera.position.set(2.7, 1.5, 3.4);
    this.controls = new OrbitControls(this.camera, this.canvas);
    Object.assign(this.controls, { enableDamping: true, enablePan: false, minDistance: 1.6, maxDistance: 8, autoRotate: !REDUCED, autoRotateSpeed: 0.7 });
    this.controls.addEventListener("start", () => { this.controls.autoRotate = false; this.stage.classList.add("grabbed"); });
    this.visible = false;
    new IntersectionObserver((e) => { this.visible = e[0].isIntersecting; }, { rootMargin: "100px" }).observe(this.stage);
    new ResizeObserver(() => this.resize()).observe(this.stage);
    this.bindUI();
    this.resize();
    r.setAnimationLoop(() => this.tick());
  }

  bindUI() {
    const root = this.root;
    const tabs = root.querySelector(".sc-tabs");
    tabs.innerHTML = "";
    this.data.forEach((m, i) => {
      const b = document.createElement("button");
      b.innerHTML = `<b>${m.title}</b><small>${m.kind}</small>`;
      b.dataset.i = i;
      b.addEventListener("click", () => this.show(i));
      tabs.appendChild(b);
    });
    root.querySelectorAll(".sc-modes [data-v]").forEach((b) => b.addEventListener("click", () => {
      this.mode = b.dataset.v;
      root.querySelectorAll(".sc-modes [data-v]").forEach((x) => x.setAttribute("aria-pressed", x === b ? "true" : "false"));
      this.stage.classList.toggle("is-split", this.mode === "split");
      this.build();
    }));
    const edges = root.querySelector(".sc-edges input");
    if (edges) edges.addEventListener("change", () => { this.edges = edges.checked; this.build(); });
    // split handle: drag anywhere on the handle; the rest of the canvas orbits
    const handle = this.stage.querySelector(".split-handle");
    let drag = false;
    const move = (e) => {
      if (!drag) return;
      const rect = this.stage.getBoundingClientRect();
      this.split = Math.min(0.95, Math.max(0.05, (e.clientX - rect.left) / rect.width));
      this.stage.style.setProperty("--split", this.split * 100 + "%");
    };
    handle.addEventListener("pointerdown", (e) => { drag = true; handle.setPointerCapture(e.pointerId); e.stopPropagation(); });
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", () => { drag = false; });
    handle.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        this.split = Math.min(0.95, Math.max(0.05, this.split + (e.key === "ArrowLeft" ? -0.05 : 0.05)));
        this.stage.style.setProperty("--split", this.split * 100 + "%");
        e.preventDefault();
      }
    });
  }

  resize() {
    const r = this.stage.getBoundingClientRect();
    if (!r.width) return;
    this.renderer.setSize(r.width, r.height, false);
    this.camera.aspect = r.width / r.height;
    this.camera.fov = this.camera.aspect < 0.9 ? 44 : 32;
    this.camera.updateProjectionMatrix();
  }

  async show(i) {
    this.index = i;
    const m = this.data[i];
    this.root.querySelectorAll(".sc-tabs button").forEach((b, j) => b.setAttribute("aria-pressed", j === i ? "true" : "false"));
    this.stage.classList.remove("ready");
    const token = (this.token = {});
    const [before, after] = await Promise.all([load(m.id + "_before.glb"), load(m.id + "_after.glb")]);
    if (token !== this.token) return;
    this.before = before;
    this.after = after;
    // frame both on the result's bounds
    const box = new THREE.Box3().setFromObject(after.surface);
    const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    this.fit = { s: 2.1 / Math.max(size.x, size.y, size.z), c };
    this.build();
    this.stats(m);
    this.stage.classList.add("ready");
  }

  build() {
    if (!this.after) return;
    const { s, c } = this.fit;
    const place = (g) => { g.clear(); g.scale.setScalar(s); g.position.set(-c.x * s, -c.y * s, -c.z * s); };
    place(this.left.group);
    place(this.right.group);
    const accent = new THREE.Color(css("--sc-edge") || "#ff7a1a");
    const clay = new THREE.MeshStandardMaterial({ color: new THREE.Color(css("--sc-clay") || "#b8bdc6"), roughness: 0.55 });
    const beforeMesh = () => {
      const g = new THREE.Group();
      // AI models: the generator's own mesh and texture; scans: colours per vertex
      const own = this.before.surface.material && this.before.surface.material.map;
      const mat = own ? this.before.surface.material : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
      g.add(new THREE.Mesh(this.before.surface.geometry, mat));
      // scans get a faint triangle wire; a generator's half-million triangles would only turn grey
      if (!own) g.add(new THREE.Mesh(this.before.surface.geometry, new THREE.MeshBasicMaterial({ color: 0x0b0d10, wireframe: true, transparent: true, opacity: 0.16 })));
      return g;
    };
    const afterMesh = (look) => {
      const g = new THREE.Group();
      const mat = look === "clay" ? clay : this.after.surface.material;
      mat.polygonOffset = true; mat.polygonOffsetFactor = 1; mat.polygonOffsetUnits = 1;
      g.add(new THREE.Mesh(this.after.surface.geometry, mat));
      if ((this.edges || look === "clay") && this.after.edges) {
        const n = this.after.edges.geometry.index ? this.after.edges.geometry.index.count / 2 : 0;
        const op = look === "clay" ? 0.7 : n > 16000 ? 0.28 : 0.5;
        g.add(new THREE.LineSegments(this.after.edges.geometry, new THREE.LineBasicMaterial({ color: look === "clay" ? 0x15181d : accent, transparent: true, opacity: op })));
      }
      return g;
    };
    if (this.mode === "split") {
      this.left.group.add(beforeMesh());
      this.right.group.add(afterMesh("final"));
    } else if (this.mode === "before") {
      this.right.group.add(beforeMesh());
    } else {
      this.right.group.add(afterMesh(this.mode));
    }
  }

  stats(m) {
    const q = (sel) => this.root.querySelector(sel);
    const set = (sel, v) => { const el = q(sel); if (el) el.textContent = v; };
    set(".st-src", fmt(m.source_triangles));
    set(".st-faces", fmt(m.faces));
    set(".st-quads", m.faces ? (100 * m.quads / m.faces).toFixed(1) + "%" : "-");
    set(".st-dev", m.deviation_pct != null ? m.deviation_pct.toFixed(3) + "%" : "-");
    set(".st-time", m.seconds_total ? Math.round(m.seconds_total) + " s" : "-");
    set(".st-cut", m.source_triangles ? Math.round(100 * (1 - (m.faces * 2) / m.source_triangles)) + "%" : "-");
    set(".sc-title", m.title);
    set(".sc-kind", m.kind);
  }

  tick() {
    if (!this.visible || document.hidden || !this.after) return;
    this.controls.update();
    const r = this.renderer, w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (this.mode === "split") {
      const x = Math.round(w * this.split);
      r.setViewport(0, 0, w, h);
      r.setScissor(0, 0, x, h); r.render(this.left.scene, this.camera);
      r.setScissor(x, 0, w - x, h); r.render(this.right.scene, this.camera);
    } else {
      r.setViewport(0, 0, w, h); r.setScissor(0, 0, w, h);
      r.render(this.right.scene, this.camera);
    }
  }
}

async function main() {
  const all = await fetch(BASE + "showcase.json").then((r) => r.json());
  document.querySelectorAll("[data-showcase]").forEach((root) => {
    const ids = root.dataset.showcase.split(",");
    const data = ids.map((id) => all[id] && { id, ...all[id] }).filter(Boolean);
    if (!data.length) return;
    const sc = new Showcase(root, data);
    sc.show(0);
  });
}

function ok() {
  try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch (e) { return false; }
}
if (ok()) main().catch((e) => { console.error(e); document.documentElement.classList.add("no-3d"); });
else document.documentElement.classList.add("no-3d");
