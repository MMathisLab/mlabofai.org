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


  /*INSIDE-START*/
  var DLCX_INSIDE = (function () {
    var FAM = {
      resnet: ["ResNet", "He et al., CVPR 2016", "Classic backbone, bottom-up or top-down"],
      hrnet: ["HRNet", "Wang et al., TPAMI 2020", "High-resolution backbone, bottom-up or top-down"],
      cspnext: ["CSPNeXt", "Jiang et al., 2023", "Efficient backbone from RTMPose"],
      rtmpose: ["RTMPose", "Jiang et al., 2023", "Fast top-down pose estimation"],
      dekr: ["DEKR", "Geng et al., CVPR 2021", "Bottom-up, disentangled keypoint regression"],
      dlcrnet: ["DLCRNet", "Lauer et al., Nature Methods 2022", "Multi-animal, with part-affinity fields", 1],
      ctd: ["BUCTD", "Zhou, Stoffl et al., ICCV 2023", "Conditional top-down for crowded scenes", 1],
      animaltokenpose: ["AnimalTokenPose", "Ye et al., Nature Communications 2024", "Transformer, adapted from TokenPose", 1]
    };
    var SA = { quadruped: "Quadruped", topviewmouse: "TopViewMouse", humanbody: "HumanBody", bird: "Bird" };
    function esc(v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
    var nf = function (n) { return Number(n).toLocaleString("en-US"); };
    return function (s) {
      var m = s && s.models; if (!m) return "";
      var fams = Object.keys(m.families || {});
      var order = Object.keys(FAM).filter(function (k) { return fams.indexOf(k) >= 0; }).concat(fams.filter(function (k) { return !FAM[k]; }));
      var sas = m.superanimals || [], lift = m.lifters_3d || [], dets = m.detectors || [];
      var h = '<div class="dlcx-inv-sum">' +
        '<div><b>' + fams.length + '</b><span>architecture families</span></div>' +
        '<div><b>' + nf(m.variants) + '</b><span>model variants to train</span></div>' +
        '<div><b>' + sas.length + '</b><span>SuperAnimal models</span></div>' +
        '<div><b>' + lift.length + '</b><span>3D lifting models</span></div>' +
        '<div><b>' + dets.length + '</b><span>animal detectors</span></div></div>';
      h += '<h3 class="dlcx-inv-h">Pose architectures</h3><div class="dlcx-inv-grid">';
      order.forEach(function (k) {
        var f = FAM[k] || [k.charAt(0).toUpperCase() + k.slice(1), "", ""];
        h += '<article class="dlcx-inv-card' + (f[3] ? " lab" : "") + '"><div class="t"><h4>' + esc(f[0]) + '</h4>' + (f[3] ? '<span class="dlcx-lab">From the lab</span>' : "") + '</div>' +
          (f[2] ? '<p>' + esc(f[2]) + '</p>' : "") +
          '<div class="v">' + m.families[k].map(function (v) { return "<code>" + esc(v) + "</code>"; }).join("") + '</div>' +
          (f[1] ? '<span class="c">' + esc(f[1]) + '</span>' : "") + '</article>';
      });
      h += '</div><h3 class="dlcx-inv-h">Pretrained, ready to run</h3><div class="dlcx-inv-grid pre">';
      sas.forEach(function (a) {
        var k = a.name.replace("superanimal_", "");
        h += '<article class="dlcx-inv-card lab"><div class="t"><h4>SuperAnimal-' + esc(SA[k] || k) + '</h4><span class="dlcx-lab">From the lab</span></div>' +
          '<p><b class="kp">' + esc(a.keypoints) + '</b> keypoints</p><div class="v"><code>' + esc(a.name) + '</code></div></article>';
      });
      lift.forEach(function (n) {
        h += '<article class="dlcx-inv-card lab"><div class="t"><h4>FMPose3D · ' + esc(n.replace("fmpose3d_", "")) + '</h4><span class="dlcx-lab">From the lab</span></div>' +
          '<p>Lifts 2D keypoints to 3D from a single camera</p><div class="v"><code>' + esc(n) + '</code></div><span class="c">Wang, Yu &amp; Mathis, CVPR 2026</span></article>';
      });
      h += '<article class="dlcx-inv-card"><div class="t"><h4>Animal detectors</h4></div><p>Find each animal before top-down pose estimation</p><div class="v">' +
        dets.map(function (d) { return "<code>" + esc(d) + "</code>"; }).join("") + '</div></article></div>';
      h += '<p class="dlcx-note mt-24">Read from DeepLabCut’s main branch (commit <span class="dlcx-mono">' + esc((s.head_commit || "").slice(0, 7)) + '</span>, ' + esc(s.head_commit_date || "") + '). Updated nightly.</p>';
      return h;
    };
  })();
  /*INSIDE-END*/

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
      var inside = $("[data-inside]");
      if (inside && s.models) inside.innerHTML = DLCX_INSIDE(s);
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

    // Link timeline steps and the "Key publications" list (rendered by main.js from data.js,
    // which runs after this script, so wait for DOMContentLoaded).
    function linkPapers() {
      var list = $("#dlc-pubs-primary");
      if (!list) return;
      var norm = function (t) { return t.toLowerCase().replace(/\s+/g, " ").trim(); };
      var items = $$("#dlc-pubs-primary li.pub, #dlc-pubs-more li.pub");
      panels.forEach(function (p, i) {
        var title = p.dataset.paper;
        if (!title) return;
        var li = items.filter(function (el) { var a = $(".pub-title a", el); return a && norm(a.textContent) === norm(title); })[0];
        if (!li) return;
        li.style.setProperty("--c", p.style.getPropertyValue("--c"));
        li.classList.add("dlcx-linked");
        // list -> timeline
        var chip = document.createElement("button");
        chip.type = "button"; chip.className = "dlcx-tl-chip";
        chip.innerHTML = '<span aria-hidden="true">↑</span> On the timeline · ' + p.dataset.tlYear;
        chip.addEventListener("click", function () { select(i); tl.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" }); tabs[i].focus({ preventScroll: true }); });
        var main = $(".pub-main", li); (main || li).appendChild(chip);
        // timeline -> list
        var a = document.createElement("a");
        a.href = "#" + li.id; a.className = "dlcx-cite";
        a.innerHTML = 'Full citation <span aria-hidden="true">↓</span>';
        a.addEventListener("click", function (e) {
          e.preventDefault();
          li.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
          li.classList.remove("dlcx-flash"); void li.offsetWidth; li.classList.add("dlcx-flash");
        });
        $(".dlcx-links", p).appendChild(a);
        p._li = li;
      });
    }
    var _select = select;
    select = function (i, focus) {
      _select(i, focus);
      panels.forEach(function (p, k) { if (p._li) p._li.classList.toggle("dlcx-current", k === i); });
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { linkPapers(); select(0); });
    else { linkPapers(); select(0); }
    window.addEventListener("resize", function () { var i = tabs.findIndex(function (t) { return t.getAttribute("aria-selected") === "true"; }); select(Math.max(0, i)); });
  })();


  /* ================= model anatomy + chooser ================= */
  var BLK = {
    input: ["Video frame", "Each frame of your video (or a single image).", ""],
    det_frcnn: ["Faster R-CNN detector", "Finds each animal and crops it, so a top-down model can focus on one animal at a time.", "fasterrcnn_resnet50_fpn_v2 · fasterrcnn_mobilenet_v3_large_fpn"],
    det_ssd: ["SSDLite detector", "A lighter detector for the same job, when speed matters.", "ssdlite"],
    cond: ["Pose conditions", "Keypoints predicted by a bottom-up model, encoded as an extra input. The top-down model refines them instead of relying on boxes.", "StackedKeypointEncoder · BUCTD (CTD) models"],
    bb_resnet: ["ResNet", "The classic ImageNet-pretrained backbone behind the original DeepLabCut, and the multi-scale backbone of DLCRNet.", "resnet_50 · resnet_101 · dlcrnet_stride16/32_ms5"],
    bb_hrnet: ["HRNet", "Keeps high-resolution features throughout the network, which suits precise keypoints.", "hrnet_w18 · hrnet_w32 · hrnet_w48"],
    bb_coam: ["HRNet-CoAM", "HRNet with a conditional attention module that reads the pose conditions.", "ctd_coam_w32 · ctd_coam_w48"],
    bb_csp: ["CSPNeXt", "An efficient backbone, from RTMPose.", "cspnext_s · cspnext_m · cspnext_x"],
    neck_tr: ["Transformer neck", "Keypoint tokens attend to image features, as in TokenPose.", "Transformer neck · AnimalTokenPose"],
    head_hm: ["Heatmap + location refinement", "One score map per body part; an offset map refines each peak to sub-pixel precision.", "HeatmapHead"],
    head_paf: ["Part-affinity fields", "Maps that link body parts belonging to the same animal, so keypoints can be assembled into individuals.", "DLCRNetHead · PartAffinityFieldPredictor"],
    head_id: ["Identity (re-ID)", "One map per individual, to tell apart animals you can distinguish by eye (a collar, a marker). Turn on with identity: True.", "IdentityPredictor"],
    head_dekr: ["DEKR head", "Disentangled keypoint regression: predicts each animal's keypoints from its center.", "DEKRHead"],
    head_simcc: ["SimCC head", "Predicts keypoint coordinates as classification along x and y.", "RTMCCHead"],
    head_tr: ["Transformer head", "Turns keypoint tokens into heatmaps.", "TransformerHead"],
    out_kp: ["Keypoints + confidence", "x, y and a confidence score for every body part, saved to .h5 and .csv.", ""],
    out_ind: ["Individuals", "Body parts grouped into animals.", ""],
    out_ids: ["Identities & tracks", "The same animal followed across frames.", ""],
    out_3d: ["3D pose", "2D keypoints lifted to 3D from a single camera with FMPose3D.", ""]
  };
  var REC = {
    single: { t: "One animal per frame", d: "The original DeepLabCut recipe: an ImageNet-pretrained backbone and a heatmap head. Fast to train with a few hundred labeled frames.", b: ["input", "bb_resnet", "head_hm", "out_kp"], net: "resnet_50",
      code: 'deeplabcut.create_training_dataset(config, net_type="resnet_50")\ndeeplabcut.train_network(config)\ndeeplabcut.analyze_videos(config, videos)' },
    topdown: { t: "Several animals, mostly apart", d: "Top-down: a detector finds each animal, then a pose model handles one crop at a time.", b: ["input", "det_frcnn", "bb_hrnet", "head_hm", "out_kp", "out_ind"], net: "top_down_hrnet_w32",
      code: 'deeplabcut.create_training_dataset(config, net_type="top_down_hrnet_w32")\ndeeplabcut.train_network(config)\ndeeplabcut.analyze_videos(config, videos)' },
    dlcrnet: { t: "Multi-animal, bottom-up, with identity", d: "DLCRNet (Lauer et al., 2022) predicts all keypoints at once, links them with part-affinity fields and can learn identities when animals look different.", b: ["input", "bb_resnet", "head_hm", "head_paf", "head_id", "out_kp", "out_ind", "out_ids"], net: "dlcrnet_stride32_ms5",
      code: '# config.yaml: identity: True  (only if you can tell individuals apart)\ndeeplabcut.create_training_dataset(config, net_type="dlcrnet_stride32_ms5")\ndeeplabcut.train_network(config)\ndeeplabcut.analyze_videos(config, videos)\ndeeplabcut.convert_detections2tracklets(config, videos, track_method="ellipse")\ndeeplabcut.stitch_tracklets(config, videos)' },
    dekr: { t: "Multi-animal, bottom-up regression", d: "DEKR regresses each animal's keypoints from its center. Powerful for multi-animal data, but heavy (slow).", b: ["input", "bb_hrnet", "head_dekr", "out_kp", "out_ind"], net: "dekr_w32",
      code: 'deeplabcut.create_training_dataset(config, net_type="dekr_w32")\ndeeplabcut.train_network(config)\ndeeplabcut.analyze_videos(config, videos)' },
    buctd: { t: "Crowded scenes", d: "BUCTD (Zhou, Stoffl et al., ICCV 2023): a bottom-up model's predictions condition a top-down model, which resolves ambiguity when animals overlap. It can also track inside the model.", b: ["input", "cond", "bb_coam", "head_hm", "out_kp", "out_ind", "out_ids"], net: "ctd_coam_w32",
      code: '# condition on trained bottom-up shuffle 1, last snapshot (-1)\ndeeplabcut.create_training_dataset(config, Shuffles=[2], net_type="ctd_coam_w32", ctd_conditions=(1, -1))\ndeeplabcut.train_network(config, shuffle=2)\ndeeplabcut.analyze_videos(config, videos, shuffle=2, ctd_tracking=True)\n# setting up conditions: examples/COLAB/COLAB_BUCTD_and_CTD_tracking.ipynb' },
    rtmpose: { t: "Fast top-down", d: "RTMPose: a CSPNeXt backbone with a SimCC head, paired with a detector.", b: ["input", "det_frcnn", "det_ssd", "bb_csp", "head_simcc", "out_kp", "out_ind"], net: "rtmpose_s",
      code: 'deeplabcut.create_training_dataset(config, net_type="rtmpose_s")\ndeeplabcut.train_network(config)\ndeeplabcut.analyze_videos(config, videos)' },
    tokenpose: { t: "Transformer", d: "AnimalTokenPose (used in the SuperAnimal paper): an HRNet backbone, a transformer neck with keypoint tokens and a transformer head.", b: ["input", "bb_hrnet", "neck_tr", "head_tr", "out_kp"], net: "animaltokenpose_base",
      code: 'deeplabcut.create_training_dataset(config, net_type="animaltokenpose_base")\ndeeplabcut.train_network(config)\ndeeplabcut.analyze_videos(config, videos)' },
    fm3d: { t: "3D from a single camera", d: "SuperAnimal finds 2D keypoints, then FMPose3D (CVPR 2026) lifts them to 3D. No labels and no camera calibration needed.", b: ["input", "det_frcnn", "bb_hrnet", "head_hm", "out_kp", "out_3d"], net: "fmpose3d_animals",
      code: 'deeplabcut.video_inference_superanimal(\n    videos,\n    superanimal_name="quadruped",\n    model_name="fmpose3d_animals",  # or "fmpose3d_humans" with superanimal_name="human"\n    fmpose_return_3d=True,\n)' }
  };
  var anat = $("#dlcx-anat");
  var showRecipe = function () {};
  if (anat) (function () {
    var blks = $$(".dlcx-blk", anat), chips = $$("[data-recipe]", anat), cur = null;
    var T = $("[data-a-title]", anat), X = $("[data-a-text]", anat), P = $("[data-a-parts]", anat), N = $("[data-a-net]", anat), C = $("[data-a-code]", anat);
    function light(on) { blks.forEach(function (b) { var a = on.indexOf(b.dataset.blk) >= 0; b.classList.toggle("on", a); b.classList.toggle("off", !a); }); }
    showRecipe = function (k) {
      var r = REC[k]; if (!r) return; cur = k;
      press(chips, $('[data-recipe="' + k + '"]', anat)); light(r.b);
      T.textContent = r.t; X.textContent = r.d;
      P.textContent = "Parts: " + r.b.filter(function (b) { return b !== "input"; }).map(function (b) { return BLK[b][0]; }).join(" → ");
      N.textContent = 'net_type = "' + r.net + '"'; C.textContent = r.code;
    };
    chips.forEach(function (c) { c.addEventListener("click", function () { showRecipe(c.dataset.recipe); }); });
    blks.forEach(function (b) { b.addEventListener("click", function () {
      var d = BLK[b.dataset.blk]; T.textContent = d[0]; X.textContent = d[1]; P.textContent = d[2] ? "In the code: " + d[2] : "";
      var uses = Object.keys(REC).filter(function (k) { return REC[k].b.indexOf(b.dataset.blk) >= 0; });
      light([b.dataset.blk]); press(chips, null);
      N.textContent = uses.length ? "Used in: " + uses.map(function (k) { return REC[k].t; }).join(" · ") : ""; C.textContent = uses.length ? REC[uses[0]].code : "";
    }); });
    $("[data-a-copy]", anat).addEventListener("click", function (e) {
      var btn = e.currentTarget;
      (navigator.clipboard ? navigator.clipboard.writeText(C.textContent) : Promise.reject()).then(function () { btn.textContent = "Copied"; setTimeout(function () { btn.textContent = "Copy"; }, 1500); }).catch(function () {});
    });
    showRecipe("single");
  })();

  var chooser = $("#dlcx-chooser");
  if (chooser) (function () {
    var log = $("[data-chat-log]", chooser), opts = $("[data-chat-opts]", chooser), A = {};
    function say(who, text) {
      var d = document.createElement("div"); d.className = "dlcx-msg " + who; d.textContent = text; log.appendChild(d);
      log.scrollTop = log.scrollHeight;
    }
    function ask(q, choices) {
      say("bot", q); opts.innerHTML = "";
      choices.forEach(function (c) {
        var b = document.createElement("button"); b.type = "button"; b.className = "dlcx-chip"; b.textContent = c[1];
        b.addEventListener("click", function () { say("you", c[1]); A[c[0].split(":")[0]] = c[0].split(":")[1]; next(); });
        opts.appendChild(b);
      });
    }
    var FM_LINKS = [["FMPose3D model card", "https://huggingface.co/DeepLabCut/FMPose3D"], ["Project page", "https://xiu-cs.github.io/FMPose3D/"]];
    function answer(title, why, code, recipe, extra, links) {
      opts.innerHTML = "";
      var d = document.createElement("div"); d.className = "dlcx-msg bot dlcx-answer";
      var h = document.createElement("b"); h.textContent = title; d.appendChild(h);
      var p = document.createElement("p"); p.textContent = why; d.appendChild(p);
      (extra || []).forEach(function (t) { var q = document.createElement("p"); q.className = "dlcx-note"; q.textContent = t; d.appendChild(q); });
      if (code) { var pre = document.createElement("pre"); pre.textContent = code; d.appendChild(pre); }
      if (links && links.length) {
        var lr = document.createElement("div"); lr.className = "dlcx-answer-links";
        links.forEach(function (l) { var a = document.createElement("a"); a.href = l[1]; a.target = "_blank"; a.rel = "noopener"; a.textContent = l[0] + " ↗"; lr.appendChild(a); });
        d.appendChild(lr);
      }
      var row = document.createElement("div"); row.className = "dlcx-answer-row";
      if (recipe) { var s = document.createElement("button"); s.type = "button"; s.className = "dlcx-chip"; s.textContent = "Show it in the diagram"; s.addEventListener("click", function () { showRecipe(recipe); anat.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" }); }); row.appendChild(s); }
      var r = document.createElement("button"); r.type = "button"; r.className = "dlcx-chip"; r.textContent = "Start over"; r.addEventListener("click", start); row.appendChild(r);
      d.appendChild(row); log.appendChild(d); log.scrollTop = d.offsetTop - log.offsetTop - 8;
    }
    var SAQ = 'deeplabcut.video_inference_superanimal(\n    videos,\n    superanimal_name="superanimal_%s",\n    model_name="hrnet_w32",\n    detector_name="fasterrcnn_resnet50_fpn_v2",\n    video_adapt=True,  # optional: self-supervised adaptation to your videos\n)';
    function next() {
      if (!A.start) return ask("Hi! Let's find a model for your videos. Do you want to start without labeling anything, or are you ready to label some frames?", [["start:zoo", "Start without labeling"], ["start:label", "I can label frames"]]);
      if (A.start === "zoo") {
        if (!A.sp) return ask("What do your videos show?", [["sp:quad", "Four-legged animals, side view"], ["sp:mouse", "Lab mice, from above"], ["sp:human", "People"], ["sp:bird", "Birds"], ["sp:other", "Something else"]]);
        if ((A.sp === "quad" || A.sp === "human") && !A.d3) return ask("Do you need 3D poses from a single camera?", [["d3:no", "No, 2D is fine"], ["d3:one", "Yes, 3D from one camera"]]);
        if (A.d3 === "one") return answer("FMPose3D, from the Model Zoo", "SuperAnimal finds 2D keypoints, and FMPose3D lifts them to 3D from a single camera, with no labels or calibration.",
          'deeplabcut.video_inference_superanimal(\n    videos,\n    superanimal_name="' + (A.sp === "quad" ? "quadruped" : "human") + '",\n    model_name="' + (A.sp === "quad" ? "fmpose3d_animals" : "fmpose3d_humans") + '",\n    fmpose_return_3d=True,\n)', "fm3d", null, FM_LINKS);
        if (A.sp === "quad") return answer("SuperAnimal-Quadruped", "A pretrained model for many four-legged species, filmed from the side. Run it with no labels; if it isn't accurate enough, fine-tune it with a few labeled frames (10–100× more data efficient than ImageNet transfer learning).", SAQ.replace("%s", "quadruped"), "topdown");
        if (A.sp === "mouse") return answer("SuperAnimal-TopViewMouse", "A pretrained model for lab mice filmed from above, across many arenas and home cages. Run it with no labels, or fine-tune it.", SAQ.replace("%s", "topviewmouse"), "topdown");
        if (A.sp === "human") return answer("SuperAnimal-HumanBody", "A top-down RTMPose model for people, with 17 body parts (COCO format), paired with a person detector.", 'deeplabcut.video_inference_superanimal(\n    videos,\n    superanimal_name="superanimal_humanbody",\n    model_name="rtmpose_x",\n)\n# see the Model Zoo docs for the matching detector', "rtmpose");
        if (A.sp === "bird") return answer("Check the Model Zoo, or label your own", "A SuperAnimal-Bird configuration (42 keypoints) ships in DeepLabCut's main branch, but it isn't described in the Model Zoo guide yet. Check the Model Zoo docs for its status; otherwise, label frames and train a custom model.", "", null, ["Model Zoo docs: deeplabcut.github.io/DeepLabCut/docs/ModelZoo.html"]);
        return answer("Label a few frames and train a custom model", "None of the pretrained models covers your animals yet, but DeepLabCut was built for exactly this: label 50–200 frames and train a model for any species and any body parts.", "", null, ["Restart and choose “I can label frames” for a model recommendation."]);
      }
      if (!A.n) return ask("How many animals are in each frame?", [["n:1", "One"], ["n:apart", "Several, mostly apart"], ["n:crowd", "Several, often touching or crowded"]]);
      if (A.n !== "1" && !A.id) return ask("Can you tell the individuals apart by eye, for example by a collar, a marker or fur color?", [["id:yes", "Yes"], ["id:no", "No, they look alike"]]);
      if (!A.rt) return ask("Do you need real-time feedback, for example closed-loop experiments?", [["rt:yes", "Yes"], ["rt:no", "No, offline analysis is fine"]]);
      if (!A.d3) return ask("Do you need 3D? With several synchronized cameras, DeepLabCut triangulates your keypoints. With a single camera, FMPose3D lifts 2D keypoints to 3D.", [["d3:no", "No, 2D is fine"], ["d3:multi", "Yes, with 2+ synchronized cameras"], ["d3:one", "Yes, from a single camera"]]);
      var rec = A.n === "1" ? (A.rt === "yes" ? "single" : "single") : A.n === "apart" ? (A.rt === "yes" ? "rtmpose" : "topdown") : "buctd";
      var r = REC[rec], extra = [];
      if (A.n !== "1") extra.push(A.id === "yes" ? "Keep identity: False in config.yaml: this model does not support identity prediction." :"Your animals look alike: keep identity: False. DeepLabCut links them over time with tracking.");
      if (A.n === "1") extra.push("Want more precision? Compare against hrnet_w32.");
      if (A.rt === "yes") extra.push("For real time, export the trained model with deeplabcut.export_model(config) and run it with DeepLabCut-Live! (within 15 ms at more than 100 FPS on suitable hardware, Kane et al., 2020).");
      if (A.d3 === "multi") extra.push("For 3D with several cameras, create a 3D project, calibrate the cameras and triangulate (deeplabcut.create_new_project_3d, calibrate_cameras, triangulate).");
      if (A.d3 === "one") extra.push("For 3D from a single camera, use FMPose3D: it lifts 2D keypoints to 3D, with no calibration (fmpose3d_animals for quadrupeds, fmpose3d_humans for people). It is in the DeepLabCut Model Zoo: deeplabcut.video_inference_superanimal(videos, superanimal_name=\"quadruped\", model_name=\"fmpose3d_animals\", fmpose_return_3d=True).");
      answer(r.t + ": " + r.net, r.d, 'import deeplabcut\n\nconfig = deeplabcut.create_new_project("my-project", "me", videos' + (A.n !== "1" ? ", multianimal=True" : "") + ')\n# extract and label frames, then:\n' + r.code, rec, extra, A.d3 === "one" ? FM_LINKS : null);
    }
    function start() { A = {}; log.innerHTML = ""; next(); }
    $("[data-chat-restart]", chooser).addEventListener("click", start);
    start();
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
