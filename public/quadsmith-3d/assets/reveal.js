// Scroll reveals, count-ups and card tilt for the interactive page. Plain script, so the page
// still looks complete if the 3D library cannot load; then the static images are shown instead.
(function () {
  var root = document.documentElement;
  root.classList.add("js");
  var reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var fmt = function (n) { return Math.round(n).toLocaleString("en-US"); };

  function countTo(el, to, ms) {
    if (reduced) { el.textContent = fmt(to); return; }
    var t0 = performance.now();
    (function step(t) {
      var k = Math.min(1, (t - t0) / ms);
      el.textContent = fmt(to * (1 - Math.pow(1 - k, 3)));
      if (k < 1) requestAnimationFrame(step);
    })(t0);
  }

  function ready() {
    if (!("IntersectionObserver" in window)) {
      document.querySelectorAll(".rv").forEach(function (el) { el.classList.add("in"); });
      return;
    }
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
    }, { threshold: 0.12 });
    document.querySelectorAll(".rv").forEach(function (el) { io.observe(el); });

    document.querySelectorAll("[data-count]").forEach(function (el) {
      var o = new IntersectionObserver(function (es) {
        if (es[0].isIntersecting) { countTo(el, Number(el.dataset.count), 1400); o.disconnect(); }
      });
      o.observe(el);
    });

    if (!reduced && matchMedia("(hover: hover)").matches) {
      document.querySelectorAll(".tilt").forEach(function (card) {
        card.addEventListener("pointermove", function (e) {
          var r = card.getBoundingClientRect();
          var x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
          card.style.transform = "perspective(900px) rotateX(" + (-y * 6).toFixed(2) + "deg) rotateY(" + (x * 8).toFixed(2) + "deg) translateY(-2px)";
          card.style.setProperty("--mx", (x + 0.5) * 100 + "%");
          card.style.setProperty("--my", (y + 0.5) * 100 + "%");
        });
        card.addEventListener("pointerleave", function () { card.style.transform = ""; });
      });
    }

    // if the 3D viewers have not started after 10 s (offline, blocked CDN, old browser), show the images
    setTimeout(function () {
      if (!document.querySelector(".stage.ready")) root.classList.add("no-3d");
    }, 10000);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ready);
  else ready();
})();
