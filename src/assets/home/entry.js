/* Plays the XR Toolsmith intro (assets/intro.js) once per visit, then reveals the home page.
   The <head> script already decided whether it plays (html.intro). Replay intro or ?intro=1 plays it again.
   It plays even when the system asks for reduced motion (the owner's choice). */
(function () {
  "use strict";
  var root = document.documentElement, KEY = "xrts-intro-seen";
  var replay = document.querySelector(".replay");
  if (replay) replay.addEventListener("click", function () {
    try { sessionStorage.removeItem(KEY); } catch (e) { /* private mode */ }
    location.search = "?intro=1";
  });
  var locked = [document.getElementById("main"), document.querySelector(".top"), document.querySelector(".foot")];
  function enter() {
    root.classList.remove("intro");
    locked.forEach(function (el) { if (el) el.inert = false; });
    document.body.classList.add("entered");
  }
  if (!root.classList.contains("intro") || !window.CinemaIntro) { enter(); return; }
  window.__introRunning = true;
  locked.forEach(function (el) { if (el) el.inert = true; });
  try { sessionStorage.setItem(KEY, "1"); } catch (e) { /* private mode */ }
  window.CinemaIntro.play({ force: true }).then(function () {
    if (/[?&]intro=/.test(location.search) && history.replaceState) history.replaceState(null, "", location.pathname + location.hash);
    enter();
  });
})();
