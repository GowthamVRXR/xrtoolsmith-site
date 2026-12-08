/* Origin story panels: one Act is open at a time. Hover, click, focus or arrow keys open another.
   While the section is on screen and nobody has touched it, the Acts advance on their own. */
(function () {
  "use strict";
  var list = document.querySelector(".acts");
  if (!list) return;
  var rows = Array.prototype.slice.call(list.querySelectorAll(".act-row"));
  var wide = matchMedia("(min-width: 761px)");
  var still = matchMedia("(prefers-reduced-motion: reduce)");
  var MS = 7000, timer = 0, touched = false, visible = false;
  list.style.setProperty("--act-ms", MS + "ms");

  rows.forEach(function (row, i) {
    var tick = document.createElement("span");
    tick.className = "acts-tick"; tick.setAttribute("aria-hidden", "true");
    tick.appendChild(document.createElement("i"));
    row.appendChild(tick);
    row.addEventListener("click", function () { stopAuto(); open(i); });
    row.addEventListener("focus", function () { stopAuto(); open(i); });
    row.addEventListener("mouseenter", function () { if (wide.matches) { stopAuto(); open(i); } });
    row.addEventListener("keydown", function (e) {
      var d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      rows[(i + d + rows.length) % rows.length].focus();
    });
  });

  function current() { for (var i = 0; i < rows.length; i++) if (rows[i].classList.contains("on")) return i; return 0; }
  function open(i) {
    rows.forEach(function (r, k) {
      r.classList.toggle("on", k === i);
      r.classList.remove("auto");
      r.setAttribute("aria-current", k === i ? "true" : "false");
    });
  }
  function stopAuto() { touched = true; clearTimeout(timer); rows.forEach(function (r) { r.classList.remove("auto"); }); }
  function schedule() {
    clearTimeout(timer);
    if (touched || !visible || !wide.matches || still.matches) return;
    var i = current();
    var row = rows[i];
    row.classList.remove("auto"); void row.offsetWidth; row.classList.add("auto");
    timer = setTimeout(function () { open((i + 1) % rows.length); schedule(); }, MS);
  }
  open(current());
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) {
      visible = entries[0].isIntersecting;
      if (visible) schedule(); else { clearTimeout(timer); rows.forEach(function (r) { r.classList.remove("auto"); }); }
    }, { threshold: 0.45 }).observe(list);
  }
})();
