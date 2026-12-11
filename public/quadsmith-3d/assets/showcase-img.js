// Quadsmith 3D showcase, image version: rendered before/after pictures with a draggable slider.
// Pictures: assets/img/show/<id>-original.webp and <id>-result.webp; stats from showcase.json.
const BASE = "assets/3d/showcase/";
const fmt = (n) => (n == null ? "-" : Math.round(n).toLocaleString("en-US"));

function setup(root, data) {
  const box = root.querySelector(".compare");
  const [before, after] = box.querySelectorAll("img");
  const input = box.querySelector("input");
  const tags = box.querySelectorAll(".tag");
  const tabs = root.querySelector(".sc-tabs");
  const q = (sel) => root.querySelector(sel);
  const set = (sel, v) => { const el = q(sel); if (el) el.textContent = v; };
  const pos = () => box.style.setProperty("--pos", input.value + "%");
  input.addEventListener("input", pos);
  pos();

  const show = (i) => {
    const m = data[i];
    tabs.querySelectorAll("button").forEach((b, j) => b.setAttribute("aria-pressed", j === i ? "true" : "false"));
    before.src = `assets/img/show/${m.id}-original.webp`;
    before.alt = `${m.title}, the original model: ${fmt(m.source_triangles)} triangles`;
    after.src = `assets/img/show/${m.id}-result.webp`;
    after.alt = `${m.title} rebuilt by Quadsmith 3D: ${fmt(m.faces)} faces`;
    tags[0].textContent = `Original: ${fmt(m.source_triangles)} triangles`;
    tags[1].textContent = `Quadsmith 3D: ${fmt(m.faces)} faces`;
    set(".st-src", fmt(m.source_triangles));
    set(".st-faces", fmt(m.faces));
    set(".st-quads", m.faces ? (100 * m.quads / m.faces).toFixed(1) + "%" : "-");
    set(".st-dev", m.deviation_pct != null ? m.deviation_pct.toFixed(3) + "%" : "-");
    set(".st-time", m.seconds_total ? Math.round(m.seconds_total) + " s" : "-");
  };

  tabs.innerHTML = "";
  data.forEach((m, i) => {
    const b = document.createElement("button");
    b.innerHTML = `<b>${m.title}</b><small>${m.kind}</small>`;
    b.addEventListener("click", () => show(i));
    tabs.appendChild(b);
  });
  show(0);
}

fetch(BASE + "showcase.json").then((r) => r.json()).then((all) => {
  document.querySelectorAll("[data-showcase-img]").forEach((root) => {
    const data = root.dataset.showcaseImg.split(",").map((id) => all[id] && { id, ...all[id] }).filter(Boolean);
    if (data.length) setup(root, data);
  });
});
