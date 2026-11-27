/* DeepLabCut page: hero demos + "under the hood", live GitHub stats,
   timeline, SuperAnimal charts and the on-demand Hugging Face app. */
(function () {
  "use strict";
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var SVGNS = "http://www.w3.org/2000/svg";
  function svg(tag, attrs) { var el = document.createElementNS(SVGNS, tag); for (var k in attrs) el.setAttribute(k, attrs[k]); return el; }
  function press(btns, active, attr) { btns.forEach(function (b) { b.setAttribute(attr || "aria-pressed", b === active ? "true" : "false"); }); }
  // SVG elements have no .hidden property, so toggle the attribute for every element.
  function show(el, on) { if (on) el.removeAttribute("hidden"); else el.setAttribute("hidden", ""); }
  function play(v) { if (!v) return; v.muted = true; var p = v.play(); if (p && p.catch) p.catch(function () {}); }

  /* ================= hero ================= */
  var hero = $("#dlcx-hero");
  if (hero) (function () {
    var R = "assets/video/reel/", D = "assets/video/dlc/";
    var CLIPS = [
      ["Cheetah", R + "cheetah.mp4", R + "cheetah.jpg"],
      ["Mice, multi-animal", R + "mice-multi.mp4", R + "mice-multi.jpg"],
      ["Horse", R + "horse.mp4", R + "horse.jpg"],
      ["Mouse whiskers", R + "whiskers.mp4", R + "whiskers.jpg"],
      ["Pupil tracking", R + "pupil.mp4", R + "pupil.jpg"],
      ["Racehorse", R + "racehorse.mp4", R + "racehorse.jpg"],
      ["Mouse on a wheel", R + "mouse-wheel.mp4", R + "mouse-wheel.jpg"],
      ["Mouse following an odor trail", R + "odor-trail.mp4", R + "odor-trail.jpg"],
      ["Fruit fly", R + "fly-egg-laying.mp4", R + "fly-egg-laying.jpg"],
      ["Human reaching, in 3D", R + "human-3d.mp4", R + "human-3d.jpg"],
      ["Cheetah in 3D (AcinoSet)", D + "cheetah3d.mp4", D + "cheetah3d.jpg"],
      ["Mouse in 3D, two cameras", D + "mouse3d.mp4", D + "mouse3d.jpg"],
      ["Mice in 3D, multi-animal", D + "ma3d.mp4", D + "ma3d.jpg"],
      ["FMPose3D: 3D from one camera", "assets/video/fmpose3d.mp4", "assets/video/fmpose3d-poster.jpg"]
    ];
    // Real hand labels from examples/Reaching-Mackenzie-2018-08-30 in the DeepLabCut repository (832 x 747 px frames).
    var LAB = {
      36: { Hand: [411.5, 463.4], Finger1: [467.7, 459.5], Joystick1: [359.1, 469.8], Joystick2: [366.8, 624.4] },
      75: { Hand: [319.5, 496.6], Finger1: [316.9, 511.9], Joystick1: [276.0, 469.8], Joystick2: [284.9, 635.9] },
      103: { Hand: [224.9, 494.0], Finger1: [215.9, 503.0], Tongue: [595.5, 321.5], Joystick1: [182.7, 468.5], Joystick2: [201.9, 664.0] },
      201: { Hand: [259.4, 437.8], Finger1: [268.3, 467.2], Tongue: [605.8, 341.9], Joystick1: [232.5, 468.5], Joystick2: [247.9, 683.2] },
      228: { Hand: [245.3, 524.7], Finger1: [265.8, 545.2], Joystick1: [310.5, 469.8], Joystick2: [314.3, 664.0] },
      245: { Hand: [162.2, 620.6], Finger1: [189.1, 650.0], Tongue: [594.3, 290.8], Joystick1: [371.9, 472.3], Joystick2: [369.3, 664.0] }
    };
    var FRAMES = [36, 75, 103, 201, 228, 245];
    var PARTS = ["Hand", "Finger1", "Tongue", "Joystick1", "Joystick2"];
    var PNAME = { Hand: "hand", Finger1: "finger", Tongue: "tongue", Joystick1: "joystick top", Joystick2: "joystick base" };
    var PCOL = { Hand: "#FF3EA5", Finger1: "#8C7BFF", Tongue: "#2EE6D6", Joystick1: "#ffffff", Joystick2: "#ffffff" };
    var NOTES = {
      label: "Real hand labels from the DeepLabCut reaching example: 40 frames labeled with 5 body parts. That is all the network gets to learn from.",
      train: "Starting from ImageNet weights, the network learns to output one score map per body part. The maps sharpen as training goes on (animation is illustrative).",
      predict: "For every new frame, each score map lights up where the body part is likely to be, and its peak becomes the keypoint. Maps here are drawn around the hand labels to illustrate the output."
    };
    var TAGS = { label: "Step 1 · A person clicks each body part", predict: "Step 3 · Score maps → keypoints" };

    var stage = $(".dlcx-stage", hero), vid = $("video[data-demo]", hero), img = $("[data-hood-img]", hero);
    var layers = { label: $("[data-label-layer]", hero), heat: $("[data-heat-layer]", hero), peak: $("[data-peak-layer]", hero), train: $("[data-train-layer]", hero) };
    var st = { mode: "demos", clip: 0, step: "label", fi: 2, part: "all", tp: 1 };
    var timers = [];
    function clearTimers() { timers.forEach(function (t) { clearTimeout(t); clearInterval(t); cancelAnimationFrame(t); }); timers = []; }

    // --- demos ---
    var thumbs = $("[data-thumbs]", hero);
    CLIPS.forEach(function (c, i) {
      var b = document.createElement("button");
      b.className = "dlcx-thumb"; b.type = "button"; b.setAttribute("aria-label", "Show " + c[0]); b.setAttribute("aria-pressed", i === 0 ? "true" : "false");
      b.innerHTML = '<img src="' + c[2] + '" alt="" loading="lazy"><span></span>';
      b.lastChild.textContent = c[0];
      b.addEventListener("click", function () { setClip(i); });
      thumbs.appendChild(b);
    });
    function setClip(i) {
      st.clip = i; var c = CLIPS[i];
      vid.src = c[1]; vid.poster = c[2]; vid.setAttribute("aria-label", c[0] + ", tracked with DeepLabCut");
      $("[data-demo-name]", hero).textContent = c[0];
      $("[data-demo-count]", hero).textContent = (i + 1) + " / " + CLIPS.length;
      press($$(".dlcx-thumb", thumbs), thumbs.children[i]);
      if (!reduce && st.mode === "demos") play(vid);
    }
    vid.addEventListener("ended", function () { setClip((st.clip + 1) % CLIPS.length); });

    // --- under the hood ---
    var framesEl = $("[data-frames]", hero);
    FRAMES.forEach(function (f, i) {
      var b = document.createElement("button");
      b.className = "dlcx-frame"; b.type = "button"; b.setAttribute("aria-label", "Frame " + f);
      b.innerHTML = '<img src="assets/img/dlc/reach/f' + String(f).padStart(3, "0") + '.webp" alt="">';
      b.addEventListener("click", function () { st.fi = i; renderHood(); });
      framesEl.appendChild(b);
    });
    var partsEl = $("[data-parts]", hero);
    [["all", "All body parts"], ["Hand", "Hand"], ["Finger1", "Finger"], ["Tongue", "Tongue"], ["Joystick", "Joystick"]].forEach(function (p) {
      var b = document.createElement("button");
      b.className = "dlcx-chip"; b.type = "button"; b.textContent = p[1]; b.dataset.part = p[0];
      b.addEventListener("click", function () { st.part = p[0]; renderHood(); });
      partsEl.appendChild(b);
    });
    var tilesEl = $("[data-tiles]", hero);
    PARTS.forEach(function (k) {
      var fig = document.createElement("figure");
      var s = svg("svg", { viewBox: "0 0 832 747", preserveAspectRatio: "none", "aria-hidden": "true" });
      s.appendChild(svg("circle", { cx: 416, cy: 373, r: 200, fill: "url(#dlcx-hm)", opacity: 0 }));
      fig.appendChild(s);
      var cap = document.createElement("figcaption"); cap.textContent = PNAME[k]; fig.appendChild(cap);
      tilesEl.appendChild(fig);
    });

    var TRAIN = function (p) { return 0.04 + 0.96 * Math.exp(-5.2 * p) + 0.035 * Math.sin(p * 97) * Math.exp(-2 * p) + 0.012 * Math.sin(p * 241); };
    var VAL = function (p) { return 0.11 + 0.89 * Math.exp(-4.3 * p); };
    var Y = function (l) { return 205 - Math.max(0, Math.min(1.05, l)) * 185; };

    function renderTrain() {
      var L = LAB[FRAMES[st.fi]], tp = st.tp, pts = [], n = Math.max(1, Math.round(tp * 200));
      for (var i = 0; i <= n; i++) { var p = i / 200; pts.push((p * 600).toFixed(1) + "," + Y(TRAIN(p)).toFixed(1)); }
      $("[data-train-line]", hero).setAttribute("points", pts.join(" "));
      var ep = Math.floor(tp * 50 + 1e-6), dots = $("[data-val-dots]", hero), vpts = [];
      dots.innerHTML = "";
      for (var e = 0; e <= ep; e += 5) { var x = (e / 50 * 600).toFixed(1), y = Y(VAL(e / 50)).toFixed(1); vpts.push(x + "," + y); dots.appendChild(svg("circle", { cx: x, cy: y, r: 5, fill: "#FF3EA5" })); }
      $("[data-val-line]", hero).setAttribute("points", vpts.join(" "));
      var dot = $("[data-train-dot]", hero); dot.setAttribute("cx", (tp * 600).toFixed(1)); dot.setAttribute("cy", Y(TRAIN(tp)).toFixed(1));
      $("[data-epoch]", hero).textContent = "epoch " + ep + " / 50 · train " + TRAIN(tp).toFixed(3) + " · val " + VAL(Math.floor(ep / 5) * 5 / 50).toFixed(3);
      $("[data-train-pct]", hero).textContent = "training " + Math.round(tp * 100) + "%";
      $$("figure circle", tilesEl).forEach(function (c, i) {
        var v = L[PARTS[i]];
        c.setAttribute("cx", v ? v[0] : 416); c.setAttribute("cy", v ? v[1] : 373);
        c.setAttribute("r", (260 - 190 * tp).toFixed(1)); c.setAttribute("opacity", v ? (0.15 + 0.85 * tp).toFixed(2) : 0);
      });
    }

    function renderHood() {
      var f = FRAMES[st.fi], L = LAB[f], present = PARTS.filter(function (k) { return L[k]; });
      img.src = "assets/img/dlc/reach/f" + String(f).padStart(3, "0") + ".webp";
      img.alt = "Mouse reaching for a joystick, hand-labeled frame " + f;
      img.style.filter = st.step === "predict" ? "brightness(.55)" : "";
      press($$(".dlcx-frame", framesEl), framesEl.children[st.fi]);
      press($$("[data-step]", hero), $('[data-step="' + st.step + '"]', hero));
      press($$(".dlcx-chip", partsEl), $('[data-part="' + st.part + '"]', partsEl));
      show(img, st.step !== "train");
      show(layers.label, st.step === "label");
      show(layers.heat, st.step === "predict"); show(layers.peak, st.step === "predict");
      show(layers.train, st.step === "train");
      show(partsEl, st.step === "predict");
      show($("[data-heat-key]", hero), st.step === "predict");
      var tag = $("[data-hood-tag]", hero); show(tag, st.step !== "train"); tag.textContent = TAGS[st.step] || "";
      $("[data-step-note]", hero).textContent = NOTES[st.step];

      layers.label.innerHTML = "";
      present.forEach(function (k) {
        var x = L[k][0], y = L[k][1], g = svg("g", {});
        g.appendChild(svg("circle", { cx: x, cy: y, r: 13, fill: "none", stroke: PCOL[k], "stroke-width": 3 }));
        g.appendChild(svg("line", { x1: x - 22, y1: y, x2: x + 22, y2: y, stroke: PCOL[k], "stroke-width": 2 }));
        g.appendChild(svg("line", { x1: x, y1: y - 22, x2: x, y2: y + 22, stroke: PCOL[k], "stroke-width": 2 }));
        var t = svg("text", { x: x + 20, y: k === "Finger1" ? y + 40 : y - 18, fill: "#fff", "font-size": 22, "font-weight": 600, "font-family": "Poppins, sans-serif" }); t.textContent = PNAME[k]; g.appendChild(t);
        layers.label.appendChild(g);
      });
      layers.heat.innerHTML = ""; layers.peak.innerHTML = "";
      present.filter(function (k) { return st.part === "all" || k === st.part || (st.part === "Joystick" && k.indexOf("Joystick") === 0); }).forEach(function (k) {
        var x = L[k][0], y = L[k][1];
        layers.heat.appendChild(svg("circle", { cx: x, cy: y, r: k.indexOf("Joystick") === 0 ? 55 : 70, fill: "url(#dlcx-hm)" }));
        var g = svg("g", {});
        g.appendChild(svg("circle", { cx: x, cy: y, r: 7, fill: "#fff", stroke: "#000", "stroke-width": 2 }));
        var t = svg("text", { x: x + 16, y: k === "Finger1" ? y + 36 : y - 16, fill: "#fff", "font-size": 22, "font-weight": 600, "font-family": "Poppins, sans-serif" }); t.textContent = PNAME[k]; g.appendChild(t);
        layers.peak.appendChild(g);
      });
      renderTrain();
    }

    function train(then) {
      st.step = "train";
      if (reduce) { st.tp = 1; renderHood(); if (then) timers.push(setTimeout(then, 800)); return; }
      st.tp = 0; renderHood();
      var t0 = performance.now();
      (function tick(now) {
        st.tp = Math.min(1, (now - t0) / 3200); renderTrain();
        if (st.tp < 1) timers.push(requestAnimationFrame(tick));
        else if (then) timers.push(setTimeout(then, 500));
      })(t0);
    }
    function runAll() {
      clearTimers(); st.step = "label"; st.tp = 1; renderHood();
      var btn = $("[data-run]", hero); btn.textContent = "Running…";
      timers.push(setTimeout(function () { train(function () { st.step = "predict"; renderHood(); btn.textContent = "Run pipeline"; }); }, 1800));
    }

    function setMode(m) {
      clearTimers(); st.mode = m; stage.dataset.mode = m;
      press($$("[data-mode]", hero).filter(function (b) { return b.tagName === "BUTTON"; }), $('button[data-mode="' + m + '"]', hero));
      $$("[data-demo-only]", hero).forEach(function (el) { show(el, m === "demos"); });
      $$("[data-hood-only]", hero).forEach(function (el) { show(el, m === "hood"); });
      show(vid, m === "demos");
      if (m === "demos") {
        [img, layers.label, layers.heat, layers.peak, layers.train, $("[data-hood-tag]", hero), $("[data-heat-key]", hero)].forEach(function (el) { show(el, false); });
        if (!reduce) play(vid);
      } else { vid.pause(); runAll(); }
    }

    $$("button[data-mode]", hero).forEach(function (b) { b.addEventListener("click", function () { setMode(b.dataset.mode); }); });
    $$("[data-step]", hero).forEach(function (b) {
      b.addEventListener("click", function () { clearTimers(); $("[data-run]", hero).textContent = "Run pipeline"; if (b.dataset.step === "train") train(); else { st.step = b.dataset.step; st.tp = 1; renderHood(); } });
    });
    $("[data-run]", hero).addEventListener("click", runAll);

    setClip(0); renderHood(); setMode("demos");
    // pause the hero video when it scrolls out of view
    if ("IntersectionObserver" in window) new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (st.mode !== "demos" || reduce) return; if (e.isIntersecting) play(vid); else vid.pause(); });
    }).observe(stage);
  })();

  /* ================= live GitHub stats ================= */
  (function () {
    var fmt = new Intl.NumberFormat("en-US");
    function get(o, path) { return path.split(".").reduce(function (a, k) { return a == null ? a : a[k]; }, o); }
    function countUp(el, target) {
      if (reduce) { el.textContent = fmt.format(target); return; }
      var t0 = performance.now();
      (function tick(now) { var p = Math.min(1, (now - t0) / 1400), e = 1 - Math.pow(1 - p, 3); el.textContent = fmt.format(Math.round(target * e)); if (p < 1) requestAnimationFrame(tick); })(t0);
    }
    fetch("assets/data/dlc-stats.json", { cache: "no-cache" }).then(function (r) { return r.json(); }).then(function (s) {
      var by = s.churn_by_type || {};
      s.churn_other = (by.cpp || 0) + (by.other || 0);
      var io = "IntersectionObserver" in window ? new IntersectionObserver(function (es) {
        es.forEach(function (e) { if (!e.isIntersecting) return; var v = get(s, e.target.dataset.stat); if (typeof v === "number") countUp(e.target, v); io.unobserve(e.target); });
      }) : null;
      $$("[data-stat]").forEach(function (el) {
        var v = get(s, el.dataset.stat);
        if (typeof v !== "number") return; // keep the fallback text in the HTML
        if (io) io.observe(el); else el.textContent = fmt.format(v);
      });
      var bar = $("[data-churn-bar]");
      if (bar && by.python) { var w = [by.python, by.notebooks || 0, by.docs || 0, s.churn_other]; $$("span", bar).forEach(function (sp, i) { sp.style.flexGrow = w[i]; }); }
      var t = $("[data-stat-updated]");
      if (t && s.updated_at) { t.dateTime = s.updated_at; t.textContent = new Date(s.updated_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }); }
    }).catch(function () {});
  })();

  /* ================= timeline ================= */
  var tl = $("#timeline");
  if (tl) (function () {
    var tabs = $$(".dlcx-node", tl), panels = $$(".dlcx-panel", tl), fill = $(".dlcx-rail-fill", tl);
    function select(i, focus) {
      tabs.forEach(function (t, k) { t.setAttribute("aria-selected", k === i ? "true" : "false"); t.tabIndex = k === i ? 0 : -1; t.classList.toggle("done", k <= i); });
      panels.forEach(function (p, k) { p.hidden = k !== i; var v = $("video", p); if (v) { if (k === i && !reduce) play(v); else v.pause(); } });
      var rail = fill.parentNode.getBoundingClientRect(), r = tabs[i].getBoundingClientRect();
      fill.style.width = Math.max(0, r.left + r.width / 2 - rail.left) + "px";
      if (focus) tabs[i].focus();
    }
    tabs.forEach(function (t, i) {
      t.addEventListener("click", function () { select(i); });
      t.addEventListener("keydown", function (e) {
        if (e.key === "ArrowRight") { e.preventDefault(); select((i + 1) % tabs.length, true); }
        if (e.key === "ArrowLeft") { e.preventDefault(); select((i - 1 + tabs.length) % tabs.length, true); }
      });
    });
    panels.forEach(function (p) {
      var btns = $$("[data-view]", p);
      btns.forEach(function (b) { b.addEventListener("click", function () {
        press(btns, b); $(".dlcx-sci", p).hidden = b.dataset.view !== "sci"; $(".dlcx-code", p).hidden = b.dataset.view !== "code";
      }); });
      var copy = $(".dlcx-copy", p);
      if (copy) copy.addEventListener("click", function () {
        var txt = $("pre", p).innerText;
        (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(function () { copy.textContent = "Copied"; setTimeout(function () { copy.textContent = "Copy"; }, 1500); }).catch(function () {});
      });
    });
    select(0);
    window.addEventListener("resize", function () { var i = tabs.findIndex(function (t) { return t.getAttribute("aria-selected") === "true"; }); select(Math.max(0, i)); });
  })();

  /* ================= SuperAnimal ================= */
  var sa = $("#superanimal");
  if (sa) (function () {
    function grow(scope) { $$(".dlcx-fill", scope).forEach(function (f) { f.style.width = f.dataset.w + "%"; var n = f.nextElementSibling; if (n && parseFloat(f.dataset.w) > 85) n.classList.add("in"); }); }
    var btabs = $$("[data-bench]", sa);
    btabs.forEach(function (b) { b.addEventListener("click", function () {
      press(btabs, b, "aria-selected");
      btabs.forEach(function (x) { var p = $("#bench-" + x.dataset.bench); p.hidden = x !== b; });
      var panel = $("#bench-" + b.dataset.bench); $$(".dlcx-fill", panel).forEach(function (f) { f.style.width = "0"; });
      requestAnimationFrame(function () { requestAnimationFrame(function () { grow(panel); }); });
    }); });
    if ("IntersectionObserver" in window && !reduce) {
      var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { grow(e.target); io.unobserve(e.target); } }); }, { threshold: .3 });
      $$(".dlcx-chart", sa).forEach(function (c) { io.observe(c); });
    } else grow(sa);

    var ztabs = $$("[data-zoo]", sa);
    ztabs.forEach(function (b) { b.addEventListener("click", function () {
      press(ztabs, b, "aria-selected");
      $$("[data-zoo-panel]", sa).forEach(function (p) { p.hidden = p.dataset.zooPanel !== b.dataset.zoo; });
    }); });

    var load = $("[data-load-app]", sa);
    if (load) load.addEventListener("click", function () {
      var body = $("[data-app-body]", sa), f = document.createElement("iframe");
      f.src = "https://deeplabcut-deeplabcutmodelzoo-superanimals.hf.space";
      f.title = "DeepLabCut Model Zoo: SuperAnimal demo on Hugging Face";
      f.loading = "lazy"; f.allow = "clipboard-write";
      body.replaceWith(f);
    });
  })();
})();
