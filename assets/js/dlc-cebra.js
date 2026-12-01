/* DeepLabCut × CEBRA demo: video with keypoints, 3D embedding, ethograms, label-efficiency curve,
   and in-browser CEBRA inference with ExecuTorch (WebGPU, or WebAssembly on the CPU). */
(function () {
  "use strict";
  var root = document.querySelector("[data-p2a]");
  if (!root) return;
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var SRC = root.getAttribute("data-src") || "assets/data/dlc-cebra/demo.json";
  var RUNTIME = root.getAttribute("data-runtime") || "assets/vendor/executorch/";
  var COLORS = ["#4a475c", "#2dd4c4", "#8be04e", "#e23ce0"];   // rater classes: other, supported rear, unsupported rear, groom
  var CLASS_LABELS = ["not scored (walk, pause, sniff…)", "supported rear", "unsupported rear", "grooming"];
  var NAMES = { behavior: "CEBRA-Behavior", time: "CEBRA-Time", pca: "PCA" };
  // the hierarchy (after the figure in Mathis lab reviews): activity > actions > motion primitives
  // actions and activities use separate colors
  var ACT = [["Locomote", "#4d8dff"], ["Pause", "#8f8aa8"], ["Rear, supported", "#2dd4c4"], ["Rear, unsupported", "#8be04e"], ["Groom", "#e23ce0"]];
  var ACTIVITY = [["Explore", "#f5b544", "Exp"], ["Stopped", "#ff8a65", "Stop"], ["Self-care", "#ff9fbf", "Care"]];
  var WSEC = 30;   // seconds shown in the ethogram window

  var $ = function (s, el) { return (el || document).querySelector(s); };
  var vid = $("[data-p2a-video]", root), poseC = $("[data-p2a-pose]", root), embC = $("[data-p2a-emb]", root);
  var scrub = $("[data-p2a-scrub]", root), playBtn = $("[data-p2a-play]", root);
  var S = { method: "behavior", yaw: 0.6, pitch: 0.35, frame: 0, live: null };
  var D = null;

  function b64(str, Type) {
    var bin = atob(str), n = bin.length, buf = new Uint8Array(n);
    for (var i = 0; i < n; i++) buf[i] = bin.charCodeAt(i);
    return new Type(buf.buffer);
  }
  function fit(c) {
    var r = c.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    return dpr;
  }

  // ---------- load ----------
  function load() {
    fetch(SRC).then(function (r) { return r.json(); }).then(function (j) {
      D = j;
      D.kpA = b64(j.kp, Int16Array);
      D.ratersA = b64(j.raters, Uint8Array);
      D.likA = j.lik ? b64(j.lik, Uint8Array) : null;
      D.start = j.start || 0;
      D.votesA = b64(j.votes, Uint8Array);            // 3 raters x n (clip)
      var spd = b64(j.speed, Uint8Array);              // body lengths per second x 25, smoothed
      D.move = new Float32Array(D.n);
      for (var i = 0; i < D.n; i++) D.move[i] = 1 / (1 + Math.exp(-(spd[i] / 25 - 0.6) / 0.15));
      D.blen = j.blen;
      Object.keys(j.methods).forEach(function (k) {
        var m = j.methods[k], pr = b64(m.prob, Uint8Array), P = new Float32Array(pr.length);
        for (var i = 0; i < pr.length; i++) P[i] = pr[i] / 255;
        m.embA = b64(m.emb, Int16Array);
        prepare(m, P);
      });
      if (j.learn) { j.learn.lossA = b64(j.learn.loss, Float32Array); }
      vid.preload = "auto";
      buildLegend();
      var al = $("[data-p2a-acts]", root);
      al.innerHTML = ACT.map(function (a) { return "<li><i style='background:" + a[1] + "'></i>" + a[0] + "</li>"; }).join("");
      buildCurve();
      setMethod("behavior");
      root.classList.add("is-ready");
      learnInit();
      draw();
    });
  }

  function buildLegend() {
    var ul = $("[data-p2a-legend]", root);
    ul.innerHTML = CLASS_LABELS.map(function (c, i) { return "<li><i style='background:" + COLORS[i] + "'></i>" + c + "</li>"; }).join("");
  }

  // ---------- embedding view ----------
  var cloudCache = null;
  function embAt(m, i) {
    var c = i - D.start;
    if (S.live && S.showLive && m === D.methods.behavior && c >= 0 && c < S.live.n) return [S.live.emb[c * 3], S.live.emb[c * 3 + 1], S.live.emb[c * 3 + 2]];
    return [m.embA[i * 3] / 10000, m.embA[i * 3 + 1] / 10000, m.embA[i * 3 + 2] / 10000];
  }
  function proj(p, w, h, scale) {
    var cy = Math.cos(S.yaw), sy = Math.sin(S.yaw), cp = Math.cos(S.pitch), sp = Math.sin(S.pitch);
    var x1 = p[0] * cy - p[1] * sy, y1 = p[0] * sy + p[1] * cy;
    var y2 = y1 * cp - p[2] * sp, z2 = y1 * sp + p[2] * cp;
    return [w / 2 + x1 * scale, h / 2 - z2 * scale, y2];
  }
  // crisp round dots with a thin rim in the panel's background color, so overlapping dots stay separate
  var SPR = {}, EDGE = "#07060c";
  function sprite(col, r) {
    var k = col + r; if (SPR[k]) return SPR[k];
    var lw = Math.max(0.8, r * 0.28), R = Math.ceil(r + lw + 1), c = document.createElement("canvas"); c.width = c.height = R * 2;
    var g = c.getContext("2d");
    g.beginPath(); g.arc(R, R, r, 0, Math.PI * 2); g.fillStyle = col; g.fill();
    g.lineWidth = lw; g.strokeStyle = EDGE; g.stroke();
    return (SPR[k] = c);
  }
  function globe(ctx, w, h, scale) {   // faint sphere for depth
    var g = ctx.createRadialGradient(w / 2 - scale * 0.3, h / 2 - scale * 0.35, scale * 0.1, w / 2, h / 2, scale * 1.05);
    g.addColorStop(0, "rgba(125,108,246,.10)"); g.addColorStop(1, "rgba(125,108,246,0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(w / 2, h / 2, scale * 1.05, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.07)"; ctx.lineWidth = Math.max(1, w / 900); ctx.beginPath(); ctx.arc(w / 2, h / 2, scale * 1.02, 0, Math.PI * 2); ctx.stroke();
  }
  function dots(ctx, pts, base, alphaOf) {   // pts: [x, y, depth (+ far), color, key]; far first
    pts.sort(function (a, b) { return b[2] - a[2]; });
    pts.forEach(function (p) {
      var t = Math.max(0, Math.min(1, (1 - p[2]) / 2)), r = base * (0.75 + 0.5 * t), sp = sprite(p[3], Math.round(r * 4) / 4);
      ctx.globalAlpha = Math.min(1, alphaOf(p) * (0.55 + 0.45 * t));
      ctx.drawImage(sp, p[0] - sp.width / 2, p[1] - sp.height / 2);
    });
    ctx.globalAlpha = 1;
  }
  function buildCloud() {
    var w = embC.width, h = embC.height, m = D.methods[S.method], scale = Math.min(w, h) * 0.4 * (m.scale || 1);
    var off = document.createElement("canvas"); off.width = w; off.height = h;
    var ctx = off.getContext("2d"), pts = [];
    for (var i = 0; i < D.session_n; i += 2) {
      var q = proj(embAt(m, i), w, h, scale);
      pts.push([q[0], q[1], q[2], D.ratersA[i]]);
    }
    globe(ctx, w, h, scale);
    dots(ctx, pts.map(function (p) { return [p[0], p[1], p[2], COLORS[p[3]], p[3]]; }), Math.max(2, w / 260), function (p) { return p[4] === 0 ? 0.45 : 1; });
    cloudCache = { canvas: off, key: S.method + S.yaw.toFixed(3) + S.pitch.toFixed(3) + w + "x" + h + (S.live && S.showLive ? "L" : "") };
  }
  function drawEmb() {
    var dpr = fit(embC), ctx = embC.getContext("2d"), w = embC.width, h = embC.height;
    var key = S.method + S.yaw.toFixed(3) + S.pitch.toFixed(3) + w + "x" + h + (S.live && S.showLive ? "L" : "");
    if (!cloudCache || cloudCache.key !== key) buildCloud();
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(cloudCache.canvas, 0, 0);
    var m = D.methods[S.method], scale = Math.min(w, h) * 0.4 * (m.scale || 1), f = D.start + S.frame;
    // trail of the last 2 s
    ctx.lineWidth = 2 * dpr; ctx.lineCap = "round";
    var prev = null;
    for (var i = Math.max(D.start, f - 50); i <= f; i++) {
      var q = proj(embAt(m, i), w, h, scale);
      if (prev) {
        ctx.strokeStyle = "rgba(255,255,255," + (0.15 + 0.75 * (i - f + 50) / 50).toFixed(2) + ")";
        ctx.beginPath(); ctx.moveTo(prev[0], prev[1]); ctx.lineTo(q[0], q[1]); ctx.stroke();
      }
      prev = q;
    }
    var c = proj(embAt(m, f), w, h, scale), lab = D.ratersA[f];
    ctx.fillStyle = COLORS[lab]; ctx.strokeStyle = "#fff"; ctx.lineWidth = 2.5 * dpr;
    ctx.beginPath(); ctx.arc(c[0], c[1], 7 * dpr, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }

  // ---------- pose overlay ----------
  function drawPose() {
    var dpr = fit(poseC), ctx = poseC.getContext("2d"), w = poseC.width, h = poseC.height, f = S.frame;
    ctx.clearRect(0, 0, w, h);
    var sx = w / D.crop[0], sy = h / D.crop[1], K = D.body.length, base = f * K * 2;
    var P = function (j) { return [D.kpA[base + j * 2] / 10 * sx, D.kpA[base + j * 2 + 1] / 10 * sy]; };
    var lab = D.ratersA[D.start + f], ok = function (j) { return !D.likA || D.likA[f * K + j]; };
    // keypoints take the color of the current action (as the label and motion primitives do); rater
    // class 0 lumps locomote and pause together, so it cannot color them
    var m = curM(), best = 0; for (var k = 1; k < 5; k++) if (m.acts[k][f] > m.acts[best][f]) best = k;
    ctx.strokeStyle = "rgba(255,255,255,.75)"; ctx.lineWidth = 1.6 * dpr; ctx.lineCap = "round";
    D.edges.forEach(function (e) { if (!ok(e[0]) || !ok(e[1])) return; var a = P(e[0]), b = P(e[1]); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); });
    for (var j = 0; j < K; j++) {
      if (!ok(j)) continue;
      var p = P(j);
      ctx.fillStyle = ACT[best][1]; ctx.globalAlpha = 0.95;
      ctx.beginPath(); ctx.arc(p[0], p[1], 3.2 * dpr, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    $("[data-p2a-time]", root).textContent = (f / D.fps).toFixed(1) + " s";
    var cnt = 0; for (var r = 0; r < 3; r++) if (D.votesA[r * D.n + f] === lab) cnt++;
    $("[data-p2a-now]", root).innerHTML = "<i style='background:" + ACT[best][1] + "'></i>" + ACT[best][0] + " " + Math.round(m.acts[best][f] * 100) + "% · raters: " + CLASS_LABELS[lab].split(" (")[0] + " (" + cnt + "/3)";
  }

  // ---------- hierarchical ethogram ----------
  function smooth(x, sig) {
    var r = Math.ceil(sig * 3), k = [], ks = 0, n = x.length, y = new Float32Array(n);
    for (var j = -r; j <= r; j++) { var v = Math.exp(-j * j / (2 * sig * sig)); k.push(v); ks += v; }
    for (var i = 0; i < n; i++) { var a = 0; for (var j2 = -r; j2 <= r; j2++) { var q = Math.min(n - 1, Math.max(0, i + j2)); a += x[q] * k[j2 + r]; } y[i] = a / ks; }
    return y;
  }
  // P: n x 4 probabilities (other, supported rear, unsupported rear, groom) for the clip
  function prepare(m, P) {
    var n = D.n, col = function (c) { var a = new Float32Array(n); for (var i = 0; i < n; i++) a[i] = P[i * 4 + c]; return smooth(a, 3); };
    var p0 = col(0), p1 = col(1), p2 = col(2), p3 = col(3), loc = new Float32Array(n), pau = new Float32Array(n);
    for (var i = 0; i < n; i++) { loc[i] = p0[i] * D.move[i]; pau[i] = p0[i] * (1 - D.move[i]); }
    m.acts = [loc, pau, p1, p2, p3];
    var ex = new Float32Array(n), re = new Float32Array(n);
    for (var t = 0; t < n; t++) { ex[t] = loc[t] + p1[t] + p2[t]; re[t] = pau[t]; }
    ex = smooth(ex, 12); re = smooth(re, 12); var gr = smooth(p3, 12);
    var win = new Uint8Array(n);
    for (var u = 0; u < n; u++) win[u] = ex[u] >= re[u] && ex[u] >= gr[u] ? 0 : re[u] >= gr[u] ? 1 : 2;
    m.segs = [];
    for (var s0 = 0, e = 1; e <= n; e++) if (e === n || win[e] !== win[s0]) { m.segs.push([s0, e, win[s0]]); s0 = e; }
  }
  function curM() { return S.live && S.showLive && S.method === "behavior" ? S.live.m : D.methods[S.method]; }
  function rr(ctx, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function lvl(k) { var c = $("[data-lvl='" + k + "']", root), dpr = fit(c), ctx = c.getContext("2d"); ctx.clearRect(0, 0, c.width, c.height); return { c: c, ctx: ctx, w: c.width, h: c.height, dpr: dpr }; }
  function drawEtho() {
    var m = curM(), Wn = (root.clientWidth < 640 ? 12 : WSEC) * D.fps, f0 = S.frame - 0.4 * Wn, L, X;
    // activity
    L = lvl("activity"); X = function (i) { return (i - f0) / Wn * L.w; };
    L.ctx.font = (12 * L.dpr) + "px Poppins, system-ui, sans-serif"; L.ctx.textAlign = "center"; L.ctx.textBaseline = "middle";
    m.segs.forEach(function (g) {
      var x0 = X(g[0]), x1 = X(g[1]); if (x1 < 0 || x0 > L.w) return;
      var A = ACTIVITY[g[2]], pad = 2 * L.dpr;
      rr(L.ctx, x0 + pad, 4 * L.dpr, x1 - x0 - 2 * pad, L.h - 8 * L.dpr, 9 * L.dpr);
      L.ctx.fillStyle = A[1] + "40"; L.ctx.fill(); L.ctx.strokeStyle = A[1]; L.ctx.lineWidth = 1.3 * L.dpr; L.ctx.stroke();
      var vis = Math.min(x1, L.w) - Math.max(x0, 0), lab = vis > 70 * L.dpr ? A[0] : vis > 34 * L.dpr ? A[2] : "";   // short bouts get a short label
      if (lab) { L.ctx.fillStyle = A[1]; L.ctx.fillText(lab, (Math.max(x0, 0) + Math.min(x1, L.w)) / 2, L.h / 2); }
    });
    // actions: overlapping soft distributions on one track
    L = lvl("actions"); X = function (i) { return (i - f0) / Wn * L.w; };
    var i0 = Math.max(0, Math.floor(f0)), i1 = Math.min(D.n - 1, Math.ceil(f0 + Wn)), base = L.h - 1 * L.dpr, H = L.h - 6 * L.dpr;
    m.acts.forEach(function (a, k) {
      L.ctx.beginPath(); L.ctx.moveTo(X(i0), base);
      for (var i = i0; i <= i1; i++) L.ctx.lineTo(X(i), base - a[i] * H);
      L.ctx.lineTo(X(i1), base); L.ctx.closePath();
      L.ctx.fillStyle = ACT[k][1] + "55"; L.ctx.fill();
      L.ctx.beginPath(); for (var j = i0; j <= i1; j++) { var y = base - a[j] * H; if (j === i0) L.ctx.moveTo(X(j), y); else L.ctx.lineTo(X(j), y); }
      L.ctx.strokeStyle = ACT[k][1]; L.ctx.lineWidth = 1.5 * L.dpr; L.ctx.stroke();
    });
    playhead(L, X(S.frame));
    // raters: brightness = how many of the three chose the label
    L = lvl("raters"); X = function (i) { return (i - f0) / Wn * L.w; };
    var rc = COLORS, bw = L.w / Wn + 0.5;
    for (var q = i0; q <= i1; q++) {
      var cnt = [0, 0, 0, 0]; for (var r = 0; r < 3; r++) cnt[D.votesA[r * D.n + q]]++;
      for (var c = 1; c < 4; c++) if (cnt[c]) { L.ctx.globalAlpha = cnt[c] / 3; L.ctx.fillStyle = rc[c]; L.ctx.fillRect(X(q), 0, bw, L.h); }
    }
    L.ctx.globalAlpha = 1; playhead(L, X(S.frame));
    // motion primitives: the DeepLabCut pose every 2 s, aligned to the body axis
    L = lvl("prims"); X = function (i) { return (i - f0) / Wn * L.w; };
    var step = Math.max(2, Math.ceil(78 * L.dpr / (L.w / Wn) / D.fps)) * D.fps, h2 = Math.floor(step / 2), near = Math.round((S.frame - h2) / step) * step + h2;
    for (var g = Math.ceil((i0 - h2) / step) * step + h2; g <= i1; g += step) drawPrim(L, X(g), g, g === near);
    playhead(L, X(S.frame));
    // whole clip
    L = lvl("mini"); X = function (i) { return i / D.n * L.w; };
    m.acts.forEach(function (a, k) {
      L.ctx.beginPath(); L.ctx.moveTo(0, L.h);
      for (var i = 0; i < D.n; i += 3) L.ctx.lineTo(X(i), L.h - a[i] * (L.h - 2 * L.dpr));
      L.ctx.lineTo(L.w, L.h); L.ctx.closePath(); L.ctx.fillStyle = ACT[k][1] + "66"; L.ctx.fill();
    });
    L.ctx.strokeStyle = "#fff"; L.ctx.lineWidth = 1.5 * L.dpr;
    L.ctx.strokeRect(X(Math.max(0, f0)), 0.75 * L.dpr, X(Math.min(D.n, f0 + Wn)) - X(Math.max(0, f0)), L.h - 1.5 * L.dpr);
  }
  function playhead(L, x) { L.ctx.fillStyle = "rgba(255,255,255,.9)"; L.ctx.fillRect(x - L.dpr, 0, 2 * L.dpr, L.h); }
  var PRIM = null;
  // a motion primitive: half a second of pose (5 frames, oldest faintest), in the body frame of the newest one
  function drawPrim(L, x, f, hi) {
    if (f < 12 || f >= D.n) return;
    var K = D.body.length, ix = function (n) { return D.body.indexOf(n); };
    if (!PRIM) {
      PRIM = { c: ix("bodycentre"), n: ix("neck"), t: ix("tailbase"), skip: ix("tailtip") };
      PRIM.edges = D.edges.filter(function (e) { return e[0] !== PRIM.skip && e[1] !== PRIM.skip; });
    }
    var X = function (g, j) { return D.kpA[(g * K + j) * 2] / 10; }, Y = function (g, j) { return D.kpA[(g * K + j) * 2 + 1] / 10; };
    var vx = X(f, PRIM.n) - X(f, PRIM.t), vy = Y(f, PRIM.n) - Y(f, PRIM.t), a = -Math.atan2(vy, vx), ca = Math.cos(a), sa = Math.sin(a);
    var sc = L.h * 0.42 / D.blen, cx = X(f, PRIM.c), cy = Y(f, PRIM.c), ok = function (g, j) { return !D.likA || D.likA[g * K + j]; };
    var P = function (g, j) { var dx = X(g, j) - cx, dy = Y(g, j) - cy; return [x + (dx * ca - dy * sa) * sc, L.h / 2 + (dx * sa + dy * ca) * sc]; };
    var m = curM(), best = 0; for (var k = 1; k < 5; k++) if (m.acts[k][f] > m.acts[best][f]) best = k;
    L.ctx.lineCap = "round";
    for (var s2 = 4; s2 >= 0; s2--) {
      var g = f - s2 * 3, last = s2 === 0;
      L.ctx.globalAlpha = (hi ? 1 : 0.6) * (last ? 1 : 0.18 + 0.12 * (4 - s2));
      L.ctx.strokeStyle = last ? "#fff" : ACT[best][1]; L.ctx.lineWidth = (last ? 1.8 : 1.2) * L.dpr;
      PRIM.edges.forEach(function (e) {
        if (!ok(g, e[0]) || !ok(g, e[1])) return;
        var p = P(g, e[0]), q = P(g, e[1]);
        if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.9 * D.blen * sc) return;   // skip tracking jumps
        L.ctx.beginPath(); L.ctx.moveTo(p[0], p[1]); L.ctx.lineTo(q[0], q[1]); L.ctx.stroke();
      });
    }
    L.ctx.globalAlpha = hi ? 1 : 0.6; L.ctx.fillStyle = ACT[best][1];
    for (var j = 0; j < K; j++) {
      if (j === PRIM.skip || !ok(f, j)) continue;
      var p2 = P(f, j); L.ctx.beginPath(); L.ctx.arc(p2[0], p2[1], (hi ? 2.6 : 2) * L.dpr, 0, Math.PI * 2); L.ctx.fill();
    }
    L.ctx.globalAlpha = 1;
  }

  function draw() {
    if (!D) return;
    drawPose(); drawEmb(); drawEtho();
    scrub.value = String(S.frame);
  }

  function setMethod(k) {
    S.method = k;
    root.querySelectorAll("[data-method]").forEach(function (b) { b.classList.toggle("on", b.getAttribute("data-method") === k); });
    $("[data-p2a-emb-title]", root).textContent = NAMES[k] + " embedding";
    var live = S.live && S.showLive && k === "behavior";
    var src = $("[data-p2a-src]", root), tg = $("[data-p2a-srcs]", root);
    src.textContent = "computed with the CEBRA PyTorch API";
    src.hidden = !!S.live; tg.hidden = !S.live;
    tg.querySelectorAll("button").forEach(function (b) { b.classList.toggle("on", (b.getAttribute("data-src") === "live") === !!live); });
    if (S.live) tg.querySelector("[data-src='live']").textContent = "Your browser · " + S.live.backend;
    $("[data-p2a-f1]", root).textContent = D.methods[k].macro_f1.toFixed(2);
    cloudCache = null;
    draw();
  }
  root.querySelectorAll("[data-src]").forEach(function (b) { b.addEventListener("click", function () { S.showLive = b.getAttribute("data-src") === "live"; setMethod("behavior"); }); });
  root.querySelectorAll("[data-method]").forEach(function (b) { b.addEventListener("click", function () { setMethod(b.getAttribute("data-method")); }); });

  // ---------- transport: the video is the clock ----------
  function onFrame() {
    if (!D || vid.paused || vid.seeking) { if (!vid.paused) requestAnimationFrame(onFrame); return; }
    var f = Math.min(D.n - 1, Math.max(0, Math.floor(vid.currentTime * D.fps)));
    if (f !== S.frame) { S.frame = f; draw(); }
    if (!vid.paused) requestAnimationFrame(onFrame);
  }
  vid.addEventListener("play", function () { playBtn.textContent = "❚❚"; playBtn.setAttribute("aria-label", "Pause"); requestAnimationFrame(onFrame); });
  vid.addEventListener("pause", function () { playBtn.textContent = "▶"; playBtn.setAttribute("aria-label", "Play"); });
  vid.addEventListener("ended", function () { vid.currentTime = 0; vid.play(); });
  playBtn.addEventListener("click", function () { if (vid.paused) { var p = vid.play(); if (p && p.catch) p.catch(function () {}); } else vid.pause(); });
  scrub.addEventListener("input", function () {
    S.frame = parseInt(scrub.value, 10); vid.pause(); vid.currentTime = (S.frame + 0.5) / D.fps; draw();
  });

  // drag to rotate the embedding
  var drag = null;
  embC.addEventListener("pointerdown", function (e) { drag = { x: e.clientX, y: e.clientY, yaw: S.yaw, pitch: S.pitch }; embC.setPointerCapture(e.pointerId); root.classList.add("rotated"); });
  embC.addEventListener("pointermove", function (e) {
    if (!drag || !D) return;
    S.yaw = drag.yaw + (e.clientX - drag.x) * 0.01;
    S.pitch = Math.max(-1.5, Math.min(1.5, drag.pitch + (e.clientY - drag.y) * 0.01));
    drawEmb();
  });
  embC.addEventListener("pointerup", function () { drag = null; });
  embC.addEventListener("pointercancel", function () { drag = null; });
  window.addEventListener("resize", function () { cloudCache = null; draw(); drawCurve(); });

  // ---------- label-efficiency curve ----------
  var curveC = document.querySelector("[data-p2a-curve]");
  function buildCurve() {
    var ul = document.querySelector("[data-p2a-curve-legend]");
    if (ul) ul.innerHTML = ["behavior", "time", "pca"].map(function (k, i) { return "<li><i style='background:" + ["#2dd4c4", "#7d6cf6", "#a9a5bd"][i] + "'></i>" + NAMES[k] + "</li>"; }).join("");
    drawCurve();
  }
  function drawCurve() {
    if (!curveC || !D) return;
    var dpr = fit(curveC), ctx = curveC.getContext("2d"), w = curveC.width, h = curveC.height;
    var css = getComputedStyle(document.documentElement), muted = css.getPropertyValue("--muted").trim() || "#a9a5bd", line = css.getPropertyValue("--line").trim() || "rgba(255,255,255,.1)";
    ctx.clearRect(0, 0, w, h);
    var L = 52 * dpr, R = 16 * dpr, T = 12 * dpr, B = 40 * dpr;
    var fr = D.methods.behavior.curve.map(function (c) { return c[0]; });
    var lx0 = Math.log10(fr[0]), lx1 = Math.log10(fr[fr.length - 1]);
    var X = function (f) { return L + (Math.log10(f) - lx0) / (lx1 - lx0) * (w - L - R); };
    var Y = function (v) { return T + (1 - v / 0.8) * (h - T - B); };
    ctx.font = (11 * dpr) + "px Poppins, system-ui, sans-serif"; ctx.fillStyle = muted; ctx.strokeStyle = line; ctx.lineWidth = dpr;
    [0, 0.2, 0.4, 0.6, 0.8].forEach(function (v) { ctx.beginPath(); ctx.moveTo(L, Y(v)); ctx.lineTo(w - R, Y(v)); ctx.stroke(); ctx.textAlign = "right"; ctx.fillText(v.toFixed(1), L - 8 * dpr, Y(v) + 4 * dpr); });
    ctx.textAlign = "center";
    fr.forEach(function (f) { ctx.fillText((f * 100 < 1 ? (f * 100).toFixed(1) : Math.round(f * 100)) + "%", X(f), h - B + 18 * dpr); });
    ctx.fillText("labeled training frames used by the decoder", (L + w - R) / 2, h - 6 * dpr);
    ctx.save(); ctx.translate(14 * dpr, (T + h - B) / 2); ctx.rotate(-Math.PI / 2); ctx.fillText("macro F1 (held-out mouse)", 0, 0); ctx.restore();
    [["behavior", "#2dd4c4"], ["time", "#7d6cf6"], ["pca", "#a9a5bd"]].forEach(function (s) {
      var c = D.methods[s[0]].curve;
      ctx.strokeStyle = s[1]; ctx.fillStyle = s[1]; ctx.lineWidth = 2.5 * dpr;
      ctx.beginPath(); c.forEach(function (p, i) { if (i) ctx.lineTo(X(p[0]), Y(p[1])); else ctx.moveTo(X(p[0]), Y(p[1])); }); ctx.stroke();
      c.forEach(function (p) { ctx.beginPath(); ctx.arc(X(p[0]), Y(p[1]), 3.5 * dpr, 0, Math.PI * 2); ctx.fill(); });
    });
  }

  // ---------- small rotating sphere views (run panel, learning slider) ----------
  function sphere(c, pts, cols, n, yaw, alpha) {
    var dpr = fit(c), ctx = c.getContext("2d"), w = c.width, h = c.height, sc = Math.min(w, h) * 0.4;
    ctx.clearRect(0, 0, w, h);
    var cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(0.35), sp = Math.sin(0.35), r = Math.max(1, dpr * 1.2), list = [];
    for (var i = 0; i < n; i++) {
      var x = pts[i * 3], y = pts[i * 3 + 1], z = pts[i * 3 + 2];
      var x1 = x * cy - y * sy, y1 = x * sy + y * cy;
      list.push([w / 2 + x1 * sc, h / 2 - (y1 * sp + z * cp) * sc, y1 * cp - z * sp, i]);
    }
    globe(ctx, w, h, sc);
    dots(ctx, list.map(function (p) { return [p[0], p[1], p[2], cols[p[3]], p[3]]; }), Math.max(2, w / 220), function (p) { return (alpha && alpha[p[4]]) || 0.9; });
  }

  // ---------- watch CEBRA learn: snapshots every 100 steps ----------
  var LB = document.querySelector("[data-p2a-learn]"), LS = { i: 10, t: 10, yaw: 0.6, play: false, visible: false };
  function learnInit() {
    if (!LB || !D.learn) { if (LB) LB.closest("section").hidden = true; return; }
    var G = D.learn, k = G.every, n = Math.ceil(D.n / k);
    G.n = n; G.E = G.emb.map(function (e) { return b64(e, Int16Array); });
    G.cols = []; G.alpha = new Float32Array(n);
    for (var i = 0; i < n; i++) { var lab = D.ratersA[D.start + i * k]; G.cols.push(COLORS[lab]); G.alpha[i] = lab === 0 ? 0.3 : 0.85; }
    G.buf = new Float32Array(n * 3);
    var sl = LB.querySelector("[data-learn-step]"); sl.max = String(G.steps.length - 1); sl.value = sl.max; LS.i = LS.t = G.steps.length - 1;
    sl.addEventListener("input", function () { LS.play = false; setPlay(); LS.t = LS.i = +sl.value; drawLearn(); });
    LB.querySelector("[data-learn-play]").addEventListener("click", function () {
      LS.play = !LS.play; if (LS.play && LS.t >= G.steps.length - 1) LS.t = 0; setPlay();
    });
    LB.querySelector("[data-learn-legend]").innerHTML = [["#a9a5bd", "training loss (InfoNCE)"], ["#f5b544", "held-out mouse loss"], ["#2dd4c4", "held-out macro F1"]].map(function (a) { return "<li><i style='background:" + a[0] + "'></i>" + a[1] + "</li>"; }).join("");
    if ("IntersectionObserver" in window) new IntersectionObserver(function (es) { LS.visible = es[0].isIntersecting; }).observe(LB); else LS.visible = true;
    (function tick() {
      if (LS.visible && D) {
        if (!reduce) LS.yaw += 0.003;
        if (LS.play) { LS.t = Math.min(G.steps.length - 1, LS.t + 0.012); if (LS.t >= G.steps.length - 1) { LS.play = false; setPlay(); } sl.value = String(Math.round(LS.t)); }
        drawLearn();
      }
      requestAnimationFrame(tick);
    })();
  }
  function setPlay() { var b = LB.querySelector("[data-learn-play]"); b.textContent = LS.play ? "❚❚" : "▶"; b.setAttribute("aria-label", LS.play ? "Pause" : "Play"); }
  function drawLearn() {
    var G = D.learn, a = Math.floor(LS.t), b = Math.min(G.steps.length - 1, a + 1), f = LS.t - a, A = G.E[a], Bv = G.E[b];
    for (var i = 0; i < G.n; i++) {   // blend two snapshots and project back onto the sphere
      var x = (A[i * 3] * (1 - f) + Bv[i * 3] * f), y = (A[i * 3 + 1] * (1 - f) + Bv[i * 3 + 1] * f), z = (A[i * 3 + 2] * (1 - f) + Bv[i * 3 + 2] * f);
      var r = Math.hypot(x, y, z) || 1; G.buf[i * 3] = x / r; G.buf[i * 3 + 1] = y / r; G.buf[i * 3 + 2] = z / r;
    }
    sphere(LB.querySelector("[data-learn-emb]"), G.buf, G.cols, G.n, LS.yaw, G.alpha);
    var k = Math.round(LS.t), step = G.steps[k];
    LB.querySelector("[data-learn-label]").textContent = "step " + Math.round(G.steps[a] + (G.steps[b] - G.steps[a]) * f).toLocaleString();
    LB.querySelector("[data-learn-f1]").textContent = "held-out macro F1 " + G.f1[k].toFixed(2) + " · step " + step.toLocaleString();
    drawLearnChart();
  }
  function drawLearnChart() {
    var G = D.learn, c = LB.querySelector("[data-learn-chart]"), dpr = fit(c), ctx = c.getContext("2d"), w = c.width, h = c.height;
    var css = getComputedStyle(document.documentElement), muted = css.getPropertyValue("--muted").trim() || "#a9a5bd", line = css.getPropertyValue("--line").trim() || "rgba(255,255,255,.1)";
    ctx.clearRect(0, 0, w, h);
    var L = 44 * dpr, R = 40 * dpr, T = 8 * dpr, B = 22 * dpr, S1 = G.steps[G.steps.length - 1];
    var X = function (s) { return L + s / S1 * (w - L - R); };
    var lo = G.lmin, hi = G.lmax, YL = function (v) { return T + (hi - v) / (hi - lo) * (h - T - B); }, YF = function (v) { return T + (1 - v) * (h - T - B); };
    ctx.font = (10.5 * dpr) + "px Poppins, system-ui, sans-serif"; ctx.fillStyle = muted; ctx.strokeStyle = line; ctx.lineWidth = dpr;
    ctx.textAlign = "center"; G.steps.forEach(function (s) { ctx.fillText(s.toLocaleString(), X(s), h - 6 * dpr); });
    ctx.textAlign = "right"; [lo, (lo + hi) / 2, hi].forEach(function (v) { ctx.fillText(v.toFixed(2), L - 6 * dpr, YL(v) + 4 * dpr); ctx.beginPath(); ctx.moveTo(L, YL(v)); ctx.lineTo(w - R, YL(v)); ctx.stroke(); });
    ctx.textAlign = "left"; [0, 0.5, 1].forEach(function (v) { ctx.fillStyle = "#2dd4c4"; ctx.fillText(v.toFixed(1), w - R + 6 * dpr, YF(v) + 4 * dpr); });
    var loss = G.lossA; ctx.strokeStyle = "#a9a5bd"; ctx.lineWidth = 1.4 * dpr; ctx.beginPath();
    for (var i = 0; i < loss.length; i++) { var x = X(i + 1), y = YL(loss[i]); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); } ctx.stroke();
    [["#f5b544", G.test_loss, YL], ["#2dd4c4", G.f1, YF]].forEach(function (sr) {
      ctx.strokeStyle = sr[0]; ctx.fillStyle = sr[0]; ctx.lineWidth = 2 * dpr; ctx.beginPath();
      sr[1].forEach(function (v, i) { var x = X(G.steps[i]), y = sr[2](v); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.stroke();
      sr[1].forEach(function (v, i) { ctx.beginPath(); ctx.arc(X(G.steps[i]), sr[2](v), 2.8 * dpr, 0, Math.PI * 2); ctx.fill(); });
    });
    var sx = X(G.steps[Math.floor(LS.t)] + (G.steps[Math.min(G.steps.length - 1, Math.floor(LS.t) + 1)] - G.steps[Math.floor(LS.t)]) * (LS.t % 1));
    ctx.fillStyle = "rgba(255,255,255,.85)"; ctx.fillRect(sx - dpr, T, 2 * dpr, h - T - B);
  }

  // ---------- in-browser CEBRA with ExecuTorch ----------
  var runBox = document.querySelector("[data-p2a-run]");
  var runBtn = document.querySelector("[data-p2a-run-btn]");
  function setRun(k, v) { var el = runBox.querySelector("[data-run-" + k + "]"); if (el) el.textContent = v; }
  function loadScript(src) {
    return new Promise(function (res, rej) { var s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
  }
  function fetchBuf(u) {
    return fetch(u).then(function (r) {
      if (!r.ok) throw new Error(u);
      if (!/\.txt$/.test(u)) return r.arrayBuffer();
      return r.text().then(function (t) { return b64(t.trim(), Uint8Array).buffer; });   // base64 copy, for hosts that do not serve .pte
    });
  }
  var FORM = { yaw: 0.6, raf: 0 };
  function formDraw(out, upto, cols) {
    var c = runBox.querySelector("[data-run-emb]"), cc = [];
    for (var i = 0; i < upto; i++) cc.push(cols ? cols[i] : "#e8e6f3");
    FORM.yaw += 0.01; sphere(c, out, cc, upto, FORM.yaw, null);
    runBox.querySelector("[data-run-stage]").textContent = cols ? "Colored by the action your browser decoded." : "Embedding frame by frame…";
  }
  function formDone(out, n, cols) {
    cancelAnimationFrame(FORM.raf);
    (function spin() { formDraw(out, n, cols); FORM.raf = requestAnimationFrame(spin); })();
  }
  async function runInBrowser() {
    if (!D) return;
    if (!D.run) { runBox.querySelector("[data-run-msg]").textContent = "The in-browser model is being retrained on the new features; this button returns shortly."; return; }
    runBtn.disabled = true; runBtn.textContent = "Running…";
    var R = D.run, PADF = R.pad, clipN = D.n, n = clipN + 2 * PADF, C = R.C, Lw = R.L, B = R.batch;
    try {
      setRun("backend", "loading runtime…");
      await loadScript(RUNTIME + "executorch_web.js");
      var et = await window.createExecuTorch({ locateFile: function (p) { return RUNTIME + p; } });
      var backend = "CPU (WebAssembly)", pteFile = R.pte_cpu;
      if (navigator.gpu && et.initWebGPU) {
        try { await et.initWebGPU(); backend = "GPU (WebGPU)"; pteFile = R.pte_webgpu; } catch (e) { backend = "CPU (WebAssembly)"; }
      }
      setRun("backend", backend);
      var model = et.Module.load(new Uint8Array(await fetchBuf(pteFile)));
      var X = b64(R.inputs, Float32Array), ref = b64(R.ref, Float32Array);
      var out = new Float32Array(n * 3), win = new Float32Array(B * C * Lw), t0 = performance.now();
      for (var s = 0; s < n; s += B) {
        win.fill(0);
        for (var b = 0; b < B && s + b < n; b++)
          for (var c = 0; c < C; c++)
            for (var t = 0; t < Lw; t++) win[(b * C + c) * Lw + t] = X[(s + b + t) * C + c];
        var tin = et.Tensor.fromArray([B, C, Lw], Array.from(win));
        var res = await model.forward([tin]);
        var y = res[0].data;
        for (var i = 0; i < B * 3 && s * 3 + i < n * 3; i++) out[s * 3 + i] = y[i];
        tin.delete(); res.forEach(function (r) { if (r.delete) r.delete(); });
        setRun("frames", Math.min(n, s + B).toLocaleString() + " / " + n.toLocaleString());
        formDraw(out, Math.min(n, s + B), null);
        runBox.querySelector("[data-run-bar]").style.width = (Math.min(n, s + B) / n * 100) + "%";
        await new Promise(function (r) { setTimeout(r, 0); });
      }
      var dt = performance.now() - t0;
      setRun("time", (dt / 1000).toFixed(2) + " s · " + Math.round(n / (dt / 1000)).toLocaleString() + " frames/s");
      var md = 0; for (var k = 0; k < out.length; k++) md = Math.max(md, Math.abs(out[k] - ref[k]));
      out = out.subarray(0);
      setRun("diff", "max difference " + md.toExponential(1));
      // decode with the same MLP as in Python: 31 frames of the embedding -> 128 ReLU units -> 4 action probabilities
      var dec = R.decoder, W1 = b64(dec.W1, Float32Array), b1 = b64(dec.b1, Float32Array), W2 = b64(dec.W2, Float32Array), b2 = b64(dec.b2, Float32Array);
      var nin = dec.win * 3, nh = b1.length, nc = b2.length, P = new Float32Array(clipN * nc), hid = new Float32Array(nh);
      for (var q = 0; q < clipN; q++) {
        for (var u = 0; u < nh; u++) hid[u] = b1[u];
        for (var r2 = 0; r2 < nin; r2++) { var xv = out[q * 3 + r2]; if (!xv) continue; for (var u2 = 0; u2 < nh; u2++) hid[u2] += xv * W1[r2 * nh + u2]; }
        var z = [], zmax = -Infinity;
        for (var c2 = 0; c2 < nc; c2++) { var acc = b2[c2]; for (var u3 = 0; u3 < nh; u3++) if (hid[u3] > 0) acc += hid[u3] * W2[u3 * nc + c2]; z.push(acc); zmax = Math.max(zmax, acc); }
        var zs = 0; for (var c3 = 0; c3 < nc; c3++) { z[c3] = Math.exp(z[c3] - zmax); zs += z[c3]; }
        for (var c4 = 0; c4 < nc; c4++) P[q * nc + c4] = z[c4] / zs;
        if (q % 500 === 0) await new Promise(function (r) { setTimeout(r, 0); });
      }
      var pref = b64(R.prob_ref, Float32Array), pd = 0, agree = 0;
      for (var z2 = 0; z2 < clipN; z2++) {
        var am = 0, bm = 0;
        for (var c5 = 0; c5 < nc; c5++) { pd = Math.max(pd, Math.abs(P[z2 * nc + c5] - pref[z2 * nc + c5])); if (P[z2 * nc + c5] > P[z2 * nc + am]) am = c5; if (pref[z2 * nc + c5] > pref[z2 * nc + bm]) bm = c5; }
        if (am === bm) agree++;
      }
      setRun("agree", (agree / clipN * 100).toFixed(1) + "% of frames · probabilities within " + pd.toExponential(1));
      var lm = {}; prepare(lm, P);
      var dc = []; for (var z3 = 0; z3 < n; z3++) { var q3 = Math.min(clipN - 1, Math.max(0, z3 - PADF)), bi = 0; for (var c6 = 1; c6 < nc; c6++) if (P[q3 * nc + c6] > P[q3 * nc + bi]) bi = c6; dc.push(COLORS[bi]); }
      formDone(out, n, dc);
      S.live = { emb: out.subarray(PADF * 3), m: lm, n: clipN, backend: backend.split(" ")[0] }; S.showLive = true;
      setMethod("behavior");
      runBtn.textContent = "Done ✓";
      runBox.querySelector("[data-run-msg]").textContent = "The embedding and ethogram above now show your browser's result for the 150 s clip. Use the switch above the embedding to compare with the CEBRA PyTorch API.";
    } catch (e) {
      runBtn.disabled = false; runBtn.textContent = "Try again";
      setRun("backend", "failed");
      runBox.querySelector("[data-run-msg]").textContent = "Could not run here: " + (e && (e.message || e)) + ". The demo above still works.";
    }
  }
  if (runBtn) runBtn.addEventListener("click", runInBrowser);

  // lazy load
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (es) { if (es.some(function (e) { return e.isIntersecting; })) { io.disconnect(); load(); } }, { rootMargin: "300px 0px" });
    io.observe(root);
  } else load();
  if (reduce) vid.removeAttribute("autoplay");
})();
