/* Plays the XR Toolsmith intro once per visit on the home page (see the head script in build.py).
   ?intro=1 replays it. It plays even when the system asks for reduced motion (the owner's choice). */
(function () {
  "use strict";
  var root = document.documentElement;
  var locked = [document.getElementById("main"), document.querySelector(".top"), document.querySelector(".foot")];
  function enter() {
    root.classList.remove("intro");
    locked.forEach(function (el) { if (el) el.inert = false; });
  }
  if (!root.classList.contains("intro") || !window.CinemaIntro) { enter(); return; }
  window.__introRunning = true;
  locked.forEach(function (el) { if (el) el.inert = true; });
  try { sessionStorage.setItem("xrts-intro-seen", "1"); } catch (e) { /* private mode */ }
  var forced = /[?&]intro=1/.test(location.search);
  window.CinemaIntro.play({ force: true }).then(function () {
    if (forced && history.replaceState) history.replaceState(null, "", location.pathname + location.hash);
    enter();
  });
})();
