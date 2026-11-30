/* MusBioMaus page: autoplaying bone clips (only while visible) and an image lightbox. */
(function () {
  "use strict";
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Loop the small bone videos while they are on screen.
  var clips = document.querySelectorAll("video[data-autoplay]");
  if (!reduce && "IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        var v = e.target;
        if (e.isIntersecting) { v.muted = true; var p = v.play(); if (p && p.catch) p.catch(function () {}); }
        else v.pause();
      });
    }, { threshold: 0.25 });
    clips.forEach(function (v) { io.observe(v); });
  }

  // Click an image to enlarge it.
  var box = document.querySelector(".mbm-lightbox");
  if (!box || typeof box.showModal !== "function") return;
  var img = box.querySelector("img");
  document.querySelectorAll("[data-zoom]").forEach(function (b) {
    b.addEventListener("click", function () {
      var inner = b.querySelector("img");
      img.src = b.dataset.zoom; img.alt = inner ? inner.alt : "";
      box.showModal();
    });
  });
  box.querySelector(".mbm-close").addEventListener("click", function () { box.close(); });
  box.addEventListener("click", function (e) { if (e.target === box) box.close(); });
})();

/* Copy BibTeX */
(function () {
  var btn = document.querySelector("[data-copy-bibtex]"), pre = document.querySelector("[data-bibtex]");
  if (!btn || !pre) return;
  btn.addEventListener("click", function () {
    var text = pre.textContent;
    function done() { btn.textContent = "Copied ✓"; setTimeout(function () { btn.textContent = "Copy BibTeX"; }, 1800); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback); else fallback();
    function fallback() { var r = document.createRange(); r.selectNodeContents(pre); var s = getSelection(); s.removeAllRanges(); s.addRange(r); try { document.execCommand("copy"); done(); } catch (e) {} }
  });
})();
