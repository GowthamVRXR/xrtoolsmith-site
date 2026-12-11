// Mobile menu, the before/after slider and the teaser player. No tracking, no cookies.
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
  var dlg = document.querySelector("dialog.player");
  if (dlg && dlg.showModal) {
    var vid = dlg.querySelector("video"), title = dlg.querySelector(".player-bar b");
    var trailer = document.querySelector(".trailer video");
    document.querySelectorAll(".teaser").forEach(function (card) {
      card.addEventListener("click", function () {
        if (trailer) trailer.pause();
        title.textContent = card.getAttribute("data-title");
        vid.src = card.getAttribute("data-video");
        dlg.showModal();
        var p = vid.play();
        if (p && p.catch) p.catch(function () {});
      });
    });
    var close = function () { dlg.close(); };
    dlg.querySelector(".player-close").addEventListener("click", close);
    dlg.addEventListener("click", function (e) { if (e.target === dlg) close(); });
    dlg.addEventListener("close", function () { vid.pause(); vid.removeAttribute("src"); vid.load(); });
  }
})();
