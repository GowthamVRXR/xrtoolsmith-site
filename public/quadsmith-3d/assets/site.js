// Mobile menu and the before/after slider. No tracking, no cookies.
(function () {
  var btn = document.querySelector(".menu"), nav = document.getElementById("nav");
  if (btn && nav) {
    btn.addEventListener("click", function () {
      var open = nav.classList.toggle("open");
      btn.setAttribute("aria-expanded", open ? "true" : "false");
    });
  }
  document.querySelectorAll(".compare").forEach(function (box) {
    var input = box.querySelector("input");
    if (!input) return;
    var set = function () { box.style.setProperty("--pos", input.value + "%"); };
    input.addEventListener("input", set);
    set();
  });
})();
