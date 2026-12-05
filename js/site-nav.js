// Phone menu for the site header. At 640 px and below the header links fold into a menu button.
// Without this script the header keeps its plain link row.
(function () {
  "use strict";
  var button = document.querySelector(".nav-toggle");
  if (!button) return;
  var header = button.closest("header");
  var nav = document.getElementById(button.getAttribute("aria-controls"));
  if (!header || !nav) return;
  header.classList.add("has-nav-toggle");
  function setOpen(open) {
    header.classList.toggle("menu-open", open);
    button.setAttribute("aria-expanded", open ? "true" : "false");
    button.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  }
  button.addEventListener("click", function () { setOpen(!header.classList.contains("menu-open")); });
  nav.addEventListener("click", function (e) { if (e.target.closest("a, button")) setOpen(false); });
  document.addEventListener("click", function (e) { if (header.classList.contains("menu-open") && !header.contains(e.target)) setOpen(false); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && header.classList.contains("menu-open")) { setOpen(false); button.focus(); }
  });
})();
