/* DYSCO × CEBRA hippocampus demo: held-out laps, place-cell raster, learned equations integrated in the browser. */
(function () {
  "use strict";
  var root = document.querySelector("[data-dh]");
  if (!root) return;
  var $ = function (s) { return root.querySelector(s); };
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var TEAL = "#2dd4c4", MAG = "#e23ce0", AMBER = "#f5b544", WHITE = "#ffffff";
  var D = null, S = { f: 0, play: false, H: 4, set: "2", seed: null, last: 0 };
  // a small rat, facing dir (+1 right, -1 left), centred at (x, y); s = body length in px
  function ratIcon(ctx, x, y, s, dir, fill) {
    ctx.save(); ctx.translate(x, y); ctx.scale(dir, 1);
    ctx.strokeStyle = fill; ctx.lineWidth = Math.max(1, s * 0.07); ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(-s * 0.45, s * 0.05);                                   // tail
    ctx.bezierCurveTo(-s * 0.75, s * 0.05, -s * 0.8, -s * 0.3, -s * 1.05, -s * 0.18); ctx.stroke();
    ctx.fillStyle = fill; ctx.strokeStyle = "#07060c"; ctx.lineWidth = Math.max(1, s * 0.05);
    ctx.beginPath(); ctx.ellipse(-s * 0.05, 0, s * 0.42, s * 0.24, 0, 0, 6.283); ctx.fill(); ctx.stroke();   // body
    ctx.beginPath(); ctx.moveTo(s * 0.22, -s * 0.17); ctx.quadraticCurveTo(s * 0.45, -s * 0.16, s * 0.58, s * 0.02);
    ctx.quadraticCurveTo(s * 0.45, s * 0.14, s * 0.22, s * 0.15); ctx.closePath(); ctx.fill(); ctx.stroke();      // head
    ctx.beginPath(); ctx.arc(s * 0.26, -s * 0.2, s * 0.1, 0, 6.283); ctx.fill(); ctx.stroke();                     // ear
    ctx.fillStyle = "#07060c"; ctx.beginPath(); ctx.arc(s * 0.4, -s * 0.04, Math.max(0.8, s * 0.035), 0, 6.283); ctx.fill();   // eye
    ctx.restore();
  }


  function b64(s, T) { var bin = atob(s), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new T(u.buffer); }
  function fit(c) {
    var dpr = Math.min(window.devicePixelRatio || 1, 2), r = c.getBoundingClientRect();
    var w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    return dpr;
  }
  // viridis-like ramp for position
  var VIR = [[68, 1, 84], [59, 82, 139], [33, 145, 140], [94, 201, 98], [253, 231, 37]];
  function vir(t) { t = Math.max(0, Math.min(1, t)) * 4; var i = Math.min(3, Math.floor(t)), f = t - i, a = VIR[i], b = VIR[i + 1];
    return "rgb(" + Math.round(a[0] + (b[0] - a[0]) * f) + "," + Math.round(a[1] + (b[1] - a[1]) * f) + "," + Math.round(a[2] + (b[2] - a[2]) * f) + ")"; }

  // ---------- equations ----------
  var TERMS = null;   // list of index arrays, e.g. [] for 1, [0] for y0, [0,1] for y0*y1
  function field(coef, y, out) {
    for (var j = 0; j < 3; j++) out[j] = 0;
    for (var t = 0; t < TERMS.length; t++) {
      var m = 1, ix = TERMS[t];
      for (var q = 0; q < ix.length; q++) m *= y[ix[q]];
      for (var j2 = 0; j2 < 3; j2++) { var c = coef[j2][t]; if (c) out[j2] += c * m; }
    }
    return out;
  }
  function rollout(coef, y0, n, dt) {
    var y = y0.slice(), path = [y.slice()], k1 = [0, 0, 0], k2 = [0, 0, 0], k3 = [0, 0, 0], k4 = [0, 0, 0], tmp = [0, 0, 0];
    for (var s = 0; s < n; s++) {
      field(coef, y, k1);
      for (var i = 0; i < 3; i++) tmp[i] = y[i] + dt / 2 * k1[i]; field(coef, tmp, k2);
      for (i = 0; i < 3; i++) tmp[i] = y[i] + dt / 2 * k2[i]; field(coef, tmp, k3);
      for (i = 0; i < 3; i++) tmp[i] = y[i] + dt * k3[i]; field(coef, tmp, k4);
      for (i = 0; i < 3; i++) y[i] += dt / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
      if (!isFinite(y[0]) || Math.abs(y[0]) > 12 || Math.abs(y[1]) > 12 || Math.abs(y[2]) > 12) break;
      path.push(y.slice());
    }
    return path;
  }
  // position read from the neural state: k nearest training states (k = 25)
  function decode(y) {
    var T = D.trainY, P = D.trainPos, n = P.length, K = 25, best = [], bd = [];
    for (var i = 0; i < n; i++) {
      var dx = T[i * 3] - y[0], dy = T[i * 3 + 1] - y[1], dz = T[i * 3 + 2] - y[2], d = dx * dx + dy * dy + dz * dz;
      if (best.length < K) { best.push(i); bd.push(d); continue; }
      var w = 0; for (var q = 1; q < K; q++) if (bd[q] > bd[w]) w = q;
      if (d < bd[w]) { bd[w] = d; best[w] = i; }
    }
    var s = 0; for (var k = 0; k < best.length; k++) s += P[best[k]];
    return s / best.length;
  }
  function yAt(f) { return [D.Y[f * 3], D.Y[f * 3 + 1], D.Y[f * 3 + 2]]; }

  // ---------- load ----------
  fetch("assets/data/dysco-hpc/demo.json").then(function (r) { return r.json(); }).then(function (j) {
    D = j;
    D.Y = Float32Array.from(b64(j.y, Int16Array), function (v) { return v / 1000; });
    D.pos = Float32Array.from(b64(j.pos, Int16Array), function (v) { return v / 1000; });
    D.dir = b64(j.dir, Int8Array);
    D.spk = b64(j.spikes, Uint8Array);
    D.trainY = Float32Array.from(b64(j.train_y, Int16Array), function (v) { return v / 1000; });
    D.trainPos = Float32Array.from(b64(j.train_pos, Int16Array), function (v) { return v / 1000; });
    D.trainDir = b64(j.train_dir, Int8Array);
    TERMS = j.terms.map(function (t) { return t === "1" ? [] : t.split("·").map(function (s) { return +s.slice(1); }); });
    // phase-plane extent from the training states (x = y1, y = y0)
    var xs = [], ys = [];
    for (var i = 0; i < D.trainPos.length; i++) { xs.push(D.trainY[i * 3 + 1]); ys.push(D.trainY[i * 3]); }
    xs.sort(function (a, b) { return a - b; }); ys.sort(function (a, b) { return a - b; });
    var q = function (a, p) { return a[Math.floor(p * (a.length - 1))]; };
    D.ext = { x0: q(xs, 0.005) - 0.6, x1: q(xs, 0.995) + 0.6, y0: q(ys, 0.005) - 0.6, y1: q(ys, 0.995) + 0.6 };
    $("[data-dh-scrub]").max = String(D.n - 1);
    $("[data-dh-raster-title]").textContent = D.neurons + " neurons, sorted by place field";
    buildTable(); setSet(S.set); draw();
  });

  // ---------- equations text and table ----------
  function sub(i) { return "y" + "₀₁₂"[i]; }
  function termHTML(t) {
    if (t === "1") return "";
    var ix = t.split("·").map(function (s) { return +s.slice(1); }), cnt = [0, 0, 0], out = [];
    ix.forEach(function (i) { cnt[i]++; });
    for (var i = 0; i < 3; i++) if (cnt[i]) out.push(sub(i) + (cnt[i] > 1 ? "<sup>" + cnt[i] + "</sup>" : ""));
    return out.join(" ");
  }
  function eqHTML(key) {
    var s = D.sets[key], rows = [];
    [1, 0, 2].forEach(function (j) {
      var parts = [];
      s.coef[j].forEach(function (c, t) {
        if (!c) return;
        var a = Math.abs(c).toFixed(2), sign = c < 0 ? "−" : (parts.length ? "+" : "");
        parts.push("<span class='t'>" + sign + " " + a + (D.terms[t] === "1" ? "" : " " + termHTML(D.terms[t])) + "</span>");
      });
      rows.push("<div><span class='lhs'>d" + sub(j) + "/dt =</span>" + (parts.length ? parts.join(" ") : "0") + "</div>");
    });
    return rows.join("");
  }
  function buildTable() {
    var body = document.querySelector("[data-dh-table]");
    if (!body) return;
    var names = { "60": "Full DYSCO field", "8": "Pruned", "4": "Pruned", "2": "Oscillator" };
    body.innerHTML = ["60", "8", "4", "2"].map(function (k) {
      var s = D.sets[k];
      return "<tr><td>" + names[k] + "</td><td>" + s.terms + "</td><td>" + s.field_r2.toFixed(2) + "</td><td>" + s.move_corr.toFixed(2) + "</td></tr>";
    }).join("");
  }
  function setSet(k) {
    S.set = k; S.seed = null;
    root.querySelectorAll("[data-set]").forEach(function (b) { b.classList.toggle("on", b.getAttribute("data-set") === k); });
    var s = D.sets[k];
    $("[data-dh-eq]").innerHTML = eqHTML(k);
    $("[data-dh-eqstats]").textContent = s.terms + " terms · matches the full field with R² " + s.field_r2.toFixed(2) +
      " on held-out states · predicted vs actual 100 ms movement r = " + s.move_corr.toFixed(2) + " (decoding the true future state: r = " + D.stats.decode_future_corr.toFixed(2) + ")";
    flowCache = null; draw();
  }

  // ---------- drawing ----------
  var flowCache = null;
  function phaseXY(c, x, y) {
    var E = D.ext, padL = 28, padB = 26, w = c.width, h = c.height, dpr = c._dpr || 1;
    return [padL * dpr + (x - E.x0) / (E.x1 - E.x0) * (w - (padL + 10) * dpr), h - padB * dpr - (y - E.y0) / (E.y1 - E.y0) * (h - (padB + 10) * dpr)];
  }
  function phaseInv(c, px, py) {
    var E = D.ext, padL = 28, padB = 26, w = c.width, h = c.height, dpr = c._dpr || 1;
    return [E.x0 + (px - padL * dpr) / (w - (padL + 10) * dpr) * (E.x1 - E.x0), E.y0 + (h - padB * dpr - py) / (h - (padB + 10) * dpr) * (E.y1 - E.y0)];
  }
  function drawPhase(fc) {
    var c = $("[data-dh-phase]"); c._dpr = fit(c); var ctx = c.getContext("2d"), dpr = c._dpr;
    ctx.clearRect(0, 0, c.width, c.height);
    var yc = yAt(S.f), coef = D.sets[S.set].coef;
    // training states, colored by position
    var n = D.trainPos.length;
    for (var i = 0; i < n; i += 1) {
      var p = phaseXY(c, D.trainY[i * 3 + 1], D.trainY[i * 3]);
      ctx.fillStyle = vir(D.trainPos[i] / 1.6); ctx.globalAlpha = 0.28;
      ctx.beginPath(); ctx.arc(p[0], p[1], 1.6 * dpr, 0, 6.283); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // flow of the selected equations in the (y1, y0) plane at the current y2
    var key = S.set + ":" + Math.round(yc[2] * 10);
    if (!flowCache || flowCache.key !== key || flowCache.w !== c.width) {
      var arr = [], E = D.ext, NX = c.width / dpr < 500 ? 12 : 20, NY = c.width / dpr < 500 ? 11 : 15, v = [0, 0, 0];
      for (var a = 0; a < NX; a++) for (var b = 0; b < NY; b++) {
        var y = [E.y0 + (b + 0.5) / NY * (E.y1 - E.y0), E.x0 + (a + 0.5) / NX * (E.x1 - E.x0), yc[2]];
        field(coef, y, v); arr.push([y[1], y[0], v[1], v[0]]);
      }
      flowCache = { key: key, w: c.width, arr: arr };
    }
    var maxs = 0; flowCache.arr.forEach(function (a) { maxs = Math.max(maxs, Math.hypot(a[2], a[3])); });
    ctx.strokeStyle = "rgba(255,255,255,.32)"; ctx.lineWidth = 1.1 * dpr; ctx.lineCap = "round";
    flowCache.arr.forEach(function (a) {
      var p0 = phaseXY(c, a[0], a[1]), sp = Math.hypot(a[2], a[3]); if (!sp) return;
      var L = (6 + 10 * Math.sqrt(sp / maxs)) * dpr, ux = a[2] / sp, uy = a[3] / sp;
      var p1 = phaseXY(c, a[0] + ux * 1e-3, a[1] + uy * 1e-3), dx = p1[0] - p0[0], dy = p1[1] - p0[1], dl = Math.hypot(dx, dy) || 1;
      dx /= dl; dy /= dl;
      var x1 = p0[0] + dx * L, y1 = p0[1] + dy * L;
      ctx.beginPath(); ctx.moveTo(p0[0] - dx * L / 2, p0[1] - dy * L / 2); ctx.lineTo(x1 - dx * L / 2, y1 - dy * L / 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x1 - dx * L / 2, y1 - dy * L / 2);
      ctx.lineTo(x1 - dx * L / 2 - dx * 4 * dpr + dy * 3 * dpr, y1 - dy * L / 2 - dy * 4 * dpr - dx * 3 * dpr); ctx.stroke();
    });
    // axes
    ctx.strokeStyle = "rgba(255,255,255,.12)"; ctx.lineWidth = dpr;
    var o = phaseXY(c, 0, 0), l = phaseXY(c, D.ext.x0, D.ext.y0), r = phaseXY(c, D.ext.x1, D.ext.y1);
    ctx.beginPath(); ctx.moveTo(l[0], o[1]); ctx.lineTo(r[0], o[1]); ctx.moveTo(o[0], l[1]); ctx.lineTo(o[0], r[1]); ctx.stroke();
    // free run seeded by a click
    if (S.seed) {
      ctx.strokeStyle = WHITE; ctx.lineWidth = 1.6 * dpr; ctx.globalAlpha = 0.9; ctx.beginPath();
      S.seed.forEach(function (y, k) { var p = phaseXY(c, y[1], y[0]); if (k) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
      ctx.stroke(); ctx.globalAlpha = 1;
      var s0 = phaseXY(c, S.seed[0][1], S.seed[0][0]); ctx.fillStyle = WHITE; ctx.beginPath(); ctx.arc(s0[0], s0[1], 3.5 * dpr, 0, 6.283); ctx.fill();
    }
    // recent path (2 s) of the held-out lap
    var a0 = Math.max(0, S.f - 80);
    for (var f = a0 + 1; f <= S.f; f++) {
      var p1 = phaseXY(c, D.Y[(f - 1) * 3 + 1], D.Y[(f - 1) * 3]), p2 = phaseXY(c, D.Y[f * 3 + 1], D.Y[f * 3]);
      ctx.strokeStyle = D.dir[f] > 0 ? TEAL : MAG; ctx.globalAlpha = 0.15 + 0.85 * (f - a0) / (S.f - a0 + 1); ctx.lineWidth = 2 * dpr;
      ctx.beginPath(); ctx.moveTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // forecast
    var pc = phaseXY(c, yc[1], yc[0]);
    if (fc.length > 1) {
      ctx.strokeStyle = AMBER; ctx.lineWidth = 2.4 * dpr; ctx.setLineDash([5 * dpr, 4 * dpr]); ctx.beginPath();
      fc.forEach(function (y, k) { var p = phaseXY(c, y[1], y[0]); if (k) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
      ctx.stroke(); ctx.setLineDash([]);
      var e = fc[fc.length - 1], pe = phaseXY(c, e[1], e[0]);
      ctx.fillStyle = AMBER; ctx.beginPath(); ctx.arc(pe[0], pe[1], 3.5 * dpr, 0, 6.283); ctx.fill();
    }
    ctx.fillStyle = WHITE; ctx.strokeStyle = "#07060c"; ctx.lineWidth = 1.5 * dpr;
    ctx.beginPath(); ctx.arc(pc[0], pc[1], 5 * dpr, 0, 6.283); ctx.fill(); ctx.stroke();
  }
  function drawTrack(pNow, pDec, pFc) {
    var c = $("[data-dh-track]"), dpr = fit(c), ctx = c.getContext("2d"), w = c.width, h = c.height;
    ctx.clearRect(0, 0, w, h);
    var L = 16 * dpr, R = w - 16 * dpr, X = function (p) { return L + p / 1.6 * (R - L); }, ym = h * 0.55;
    // track with a position color strip
    for (var i = 0; i < 80; i++) { ctx.fillStyle = vir(i / 79); ctx.globalAlpha = 0.35; ctx.fillRect(L + i / 80 * (R - L), ym - 5 * dpr, (R - L) / 80 + 1, 10 * dpr); }
    ctx.globalAlpha = 1; ctx.fillStyle = "#a9a5bd"; ctx.font = (10.5 * dpr) + "px Poppins, system-ui, sans-serif"; ctx.textAlign = "center";
    [0, 0.4, 0.8, 1.2, 1.6].forEach(function (p) { ctx.fillText(p.toFixed(1) + " m", X(p), h - 4 * dpr); });
    // forecast arrow from decoded position
    if (pFc != null) {
      ctx.strokeStyle = AMBER; ctx.fillStyle = AMBER; ctx.lineWidth = 3 * dpr;
      ctx.beginPath(); ctx.moveTo(X(pDec), ym - 16 * dpr); ctx.lineTo(X(pFc), ym - 16 * dpr); ctx.stroke();
      var dir = pFc >= pDec ? 1 : -1;
      ctx.beginPath(); ctx.moveTo(X(pFc) + dir * 6 * dpr, ym - 16 * dpr); ctx.lineTo(X(pFc) - dir * 2 * dpr, ym - 21 * dpr); ctx.lineTo(X(pFc) - dir * 2 * dpr, ym - 11 * dpr); ctx.fill();
    }
    ctx.strokeStyle = TEAL; ctx.lineWidth = 2.5 * dpr; ctx.beginPath(); ctx.arc(X(pDec), ym, 9 * dpr, 0, 6.283); ctx.stroke();
    ratIcon(ctx, X(pNow), ym, 26 * dpr, D.dir[S.f] > 0 ? 1 : -1, WHITE);
  }
  function drawRaster() {
    var c = $("[data-dh-raster]"), dpr = fit(c), ctx = c.getContext("2d"), w = c.width, h = c.height, N = D.neurons;
    ctx.clearRect(0, 0, w, h);
    var span = 8 / D.dt, f0 = S.f - span * 0.75, X = function (f) { return (f - f0) / span * w; }, rh = h / N;
    var a = Math.max(0, Math.floor(f0)), b = Math.min(D.n - 1, Math.ceil(f0 + span));
    for (var f = a; f <= b; f++) {
      var x = X(f), base = f * N;
      for (var k = 0; k < N; k++) {
        var s = D.spk[base + k]; if (!s) continue;
        ctx.fillStyle = D.neuron_dir[k] > 0 ? TEAL : MAG; ctx.globalAlpha = Math.min(1, 0.45 + 0.25 * s);
        ctx.fillRect(x, k * rh, Math.max(1.2 * dpr, w / span * 0.7), Math.max(1, rh * 0.85));
      }
    }
    ctx.globalAlpha = 1; ctx.fillStyle = "rgba(255,255,255,.85)"; ctx.fillRect(X(S.f) - dpr, 0, 2 * dpr, h);
  }
  function draw() {
    if (!D) return;
    var y = yAt(S.f), fc = rollout(D.sets[S.set].coef, y, S.H, D.dt);
    var pDec = decode(y), pFc = fc.length > S.H ? decode(fc[fc.length - 1]) : null;
    drawPhase(fc); drawTrack(D.pos[S.f], pDec, pFc); drawRaster();
    $("[data-dh-time]").textContent = (S.f * D.dt).toFixed(1) + " s";
    $("[data-dh-scrub]").value = String(S.f);
  }

  // ---------- interaction ----------
  function tick(now) {
    if (!S.play) return;
    var dt = S.last ? Math.min(0.1, (now - S.last) / 1000) : 0; S.last = now;
    S.acc = (S.acc || 0) + dt / D.dt;
    var adv = Math.floor(S.acc); S.acc -= adv;
    if (adv) { S.f += adv; if (S.f >= D.n - 1) { S.f = 0; } draw(); }
    requestAnimationFrame(tick);
  }
  function setPlay(on) {
    S.play = on; var b = $("[data-dh-play]"); b.textContent = on ? "❚❚" : "▶"; b.setAttribute("aria-label", on ? "Pause" : "Play");
    if (on) { S.last = 0; requestAnimationFrame(tick); }
  }
  $("[data-dh-play]").addEventListener("click", function () { if (D) setPlay(!S.play); });
  $("[data-dh-scrub]").addEventListener("input", function (e) { if (!D) return; setPlay(false); S.f = +e.target.value; draw(); });
  root.querySelectorAll("[data-h]").forEach(function (b) {
    b.addEventListener("click", function () {
      S.H = +b.getAttribute("data-h");
      root.querySelectorAll("[data-h]").forEach(function (x) { x.classList.toggle("on", x === b); });
      draw();
    });
  });
  root.querySelectorAll("[data-set]").forEach(function (b) { b.addEventListener("click", function () { if (D) setSet(b.getAttribute("data-set")); }); });
  $("[data-dh-phase]").addEventListener("click", function (e) {
    if (!D) return;
    var c = e.currentTarget, r = c.getBoundingClientRect(), dpr = c._dpr || 1;
    var q = phaseInv(c, (e.clientX - r.left) * dpr, (e.clientY - r.top) * dpr);
    S.seed = rollout(D.sets[S.set].coef, [q[1], q[0], yAt(S.f)[2]], 240, D.dt);   // 6 s
    $("[data-dh-click-note]").textContent = "The equations, run for 6 s from your click";
    draw();
  });
  window.addEventListener("resize", function () { flowCache = null; draw(); });
  if (!reduce && "IntersectionObserver" in window) {
    var started = false;
    new IntersectionObserver(function (es) { if (es[0].isIntersecting && D && !started) { started = true; setPlay(true); } }).observe(root);
  }
})();

/* Playground: dy1/dt = a*y0, dy0/dt = -b*y1 - c*y0, turned back into a virtual rat and place-cell spikes. */
(function () {
  "use strict";
  var root = document.querySelector("[data-dhp]");
  if (!root) return;
  var $ = function (s) { return root.querySelector(s); };
  var TEAL = "#2dd4c4", MAG = "#e23ce0", AMBER = "#f5b544", A0 = 1.73, B0 = 1.57;
  // a small rat, facing dir (+1 right, -1 left), centred at (x, y); s = body length in px
  function ratIcon(ctx, x, y, s, dir, fill) {
    ctx.save(); ctx.translate(x, y); ctx.scale(dir, 1);
    ctx.strokeStyle = fill; ctx.lineWidth = Math.max(1, s * 0.07); ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(-s * 0.45, s * 0.05);                                   // tail
    ctx.bezierCurveTo(-s * 0.75, s * 0.05, -s * 0.8, -s * 0.3, -s * 1.05, -s * 0.18); ctx.stroke();
    ctx.fillStyle = fill; ctx.strokeStyle = "#07060c"; ctx.lineWidth = Math.max(1, s * 0.05);
    ctx.beginPath(); ctx.ellipse(-s * 0.05, 0, s * 0.42, s * 0.24, 0, 0, 6.283); ctx.fill(); ctx.stroke();   // body
    ctx.beginPath(); ctx.moveTo(s * 0.22, -s * 0.17); ctx.quadraticCurveTo(s * 0.45, -s * 0.16, s * 0.58, s * 0.02);
    ctx.quadraticCurveTo(s * 0.45, s * 0.14, s * 0.22, s * 0.15); ctx.closePath(); ctx.fill(); ctx.stroke();      // head
    ctx.beginPath(); ctx.arc(s * 0.26, -s * 0.2, s * 0.1, 0, 6.283); ctx.fill(); ctx.stroke();                     // ear
    ctx.fillStyle = "#07060c"; ctx.beginPath(); ctx.arc(s * 0.4, -s * 0.04, Math.max(0.8, s * 0.035), 0, 6.283); ctx.fill();   // eye
    ctx.restore();
  }

  var P = { a: A0, b: B0, c: 0, y: [0, 1.6], trail: [], run: true, visible: false, last: 0, ext: null, pf: null, map: null, n: 0, spikes: [] };
  function fit(c) {
    var dpr = Math.min(window.devicePixelRatio || 1, 2), r = c.getBoundingClientRect();
    var w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    return dpr;
  }
  function b64(s, T) { var bin = atob(s), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new T(u.buffer); }
  var VIR = [[68, 1, 84], [59, 82, 139], [33, 145, 140], [94, 201, 98], [253, 231, 37]];
  function vir(t) { t = Math.max(0, Math.min(1, t)) * 4; var i = Math.min(3, Math.floor(t)), f = t - i, a = VIR[i], b = VIR[i + 1];
    return "rgb(" + Math.round(a[0] + (b[0] - a[0]) * f) + "," + Math.round(a[1] + (b[1] - a[1]) * f) + "," + Math.round(a[2] + (b[2] - a[2]) * f) + ")"; }
  // state y = [y0 (velocity), y1 (position)]
  function f(y) { return [-P.b * y[1] - P.c * y[0], P.a * y[0]]; }
  function step(y, dt) {
    var k1 = f(y), k2 = f([y[0] + dt / 2 * k1[0], y[1] + dt / 2 * k1[1]]), k3 = f([y[0] + dt / 2 * k2[0], y[1] + dt / 2 * k2[1]]), k4 = f([y[0] + dt * k3[0], y[1] + dt * k3[1]]);
    return [y[0] + dt / 6 * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]), y[1] + dt / 6 * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1])];
  }
  function XY(c, x, y) { var E = P.ext, d = c._dpr || 1; return [28 * d + (x - E.x0) / (E.x1 - E.x0) * (c.width - 38 * d), c.height - 26 * d - (y - E.y0) / (E.y1 - E.y0) * (c.height - 36 * d)]; }
  function inv(c, px, py) { var E = P.ext, d = c._dpr || 1; return [E.x0 + (px - 28 * d) / (c.width - 38 * d) * (E.x1 - E.x0), E.y0 + (c.height - 26 * d - py) / (c.height - 36 * d) * (E.y1 - E.y0)]; }

  fetch("assets/data/dysco-hpc/demo.json").then(function (r) { return r.json(); }).then(function (j) {
    var TY = Float32Array.from(b64(j.train_y, Int16Array), function (v) { return v / 1000; });
    var xs = [], ys = [];
    for (var i = 0; i < TY.length / 3; i++) { xs.push(TY[i * 3 + 1]); ys.push(TY[i * 3]); }
    xs.sort(function (a, b) { return a - b; }); ys.sort(function (a, b) { return a - b; });
    var q = function (a, p) { return a[Math.floor(p * (a.length - 1))]; };
    P.ext = { x0: q(xs, 0.005) - 0.8, x1: q(xs, 0.995) + 0.8, y0: q(ys, 0.005) - 0.8, y1: q(ys, 0.995) + 0.8 };
    P.n = j.neurons; P.pf = b64(j.place_fields, Uint16Array); P.map = j.pos_map; P.ndir = j.neuron_dir;
    P.ty = TY; P.tp = Float32Array.from(b64(j.train_pos, Int16Array), function (v) { return v / 1000; });
    if ("IntersectionObserver" in window) new IntersectionObserver(function (es) { P.visible = es[0].isIntersecting; }).observe(root); else P.visible = true;
    update(); requestAnimationFrame(tick);
  });

  function update() {
    P.a = +$("[data-dhp-a]").value; P.b = +$("[data-dhp-b]").value; P.c = +$("[data-dhp-c]").value;
    $("[data-dhp-av]").textContent = P.a.toFixed(2); $("[data-dhp-bv]").textContent = P.b.toFixed(2); $("[data-dhp-cv]").textContent = P.c.toFixed(2);
    $("[data-dhp-eq]").innerHTML = "<div><span class='lhs'>position:</span> dy₁/dt = <b>" + P.a.toFixed(2) + "</b> y₀</div>" +
      "<div><span class='lhs'>momentum:</span> dy₀/dt = −<b>" + P.b.toFixed(2) + "</b> y₁" + (P.c ? " <span class='c'>" + (P.c > 0 ? "− " : "+ ") + Math.abs(P.c).toFixed(2) + " y₀</span>" : "") + "</div>";
    var disc = 4 * P.a * P.b - P.c * P.c, note;
    if (disc > 0) {
      var T = 2 * Math.PI / Math.sqrt(disc / 4);
      $("[data-dhp-period]").textContent = "one swing every " + T.toFixed(1) + " s";
      note = "A stiffer spring or a lighter mass swings faster: one swing takes 2π/√(a·b) = " + (2 * Math.PI / Math.sqrt(P.a * P.b)).toFixed(1) + " s" + (P.c ? " (" + T.toFixed(1) + " s with friction)" : "") + ". The learned values give 3.8 s, close to the rat's median lap of 4.8 s.";
    } else {
      $("[data-dhp-period]").textContent = "no swinging";
      note = "So much friction that the mass creeps back to the middle without swinging.";
    }
    if (P.c > 0.005) note += " <b>Friction</b> makes every swing smaller: the rat runs shorter laps and stops in the middle.";
    else if (P.c < -0.005) note += " <b>Negative friction</b> pumps energy in: the swings grow until the rat is pinned at the ends.";
    else note += " Without friction, how far it swings depends only on how it was started.";
    $("[data-dhp-notes]").innerHTML = note;
  }
  ["a", "b", "c"].forEach(function (k) { $("[data-dhp-" + k + "]").addEventListener("input", update); });
  $("[data-dhp-reset]").addEventListener("click", function () { $("[data-dhp-a]").value = A0; $("[data-dhp-b]").value = B0; $("[data-dhp-c]").value = 0; P.y = [0, 1.6]; P.trail = []; update(); });
  $("[data-dhp-pause]").addEventListener("click", function (e) { P.run = !P.run; e.currentTarget.textContent = P.run ? "Pause" : "Play"; });
  $("[data-dhp-phase]").addEventListener("click", function (e) {
    var c = e.currentTarget, r = c.getBoundingClientRect(), d = c._dpr || 1, v = inv(c, (e.clientX - r.left) * d, (e.clientY - r.top) * d);
    P.y = [v[1], v[0]]; P.trail = [];
  });

  function ratPos(y) { return Math.max(0, Math.min(1.6, P.map[0] * y[1] + P.map[1])); }
  function drawPhase() {
    var c = $("[data-dhp-phase]"), d = (c._dpr = fit(c)), ctx = c.getContext("2d"), E = P.ext;
    ctx.clearRect(0, 0, c.width, c.height);
    for (var i = 0; i < P.tp.length; i++) { var p = XY(c, P.ty[i * 3 + 1], P.ty[i * 3]); ctx.fillStyle = vir(P.tp[i] / 1.6); ctx.globalAlpha = 0.18; ctx.fillRect(p[0] - d, p[1] - d, 2 * d, 2 * d); }
    ctx.globalAlpha = 1;
    // flow arrows
    ctx.strokeStyle = "rgba(255,255,255,.3)"; ctx.lineWidth = 1.1 * d; ctx.lineCap = "round";
    var NX = c.width / d < 500 ? 12 : 18, NY = c.width / d < 500 ? 11 : 14, max = 0, arr = [];
    for (var a = 0; a < NX; a++) for (var b = 0; b < NY; b++) {
      var y = [E.y0 + (b + .5) / NY * (E.y1 - E.y0), E.x0 + (a + .5) / NX * (E.x1 - E.x0)], v = f(y);
      arr.push([y, v]); max = Math.max(max, Math.hypot(v[0], v[1]));
    }
    arr.forEach(function (it) {
      var y = it[0], v = it[1], s = Math.hypot(v[0], v[1]); if (!s) return;
      var p0 = XY(c, y[1], y[0]), p1 = XY(c, y[1] + v[1] * 1e-3, y[0] + v[0] * 1e-3), dx = p1[0] - p0[0], dy = p1[1] - p0[1], l = Math.hypot(dx, dy) || 1;
      dx /= l; dy /= l; var L = (6 + 10 * Math.sqrt(s / max)) * d;
      ctx.beginPath(); ctx.moveTo(p0[0] - dx * L / 2, p0[1] - dy * L / 2); ctx.lineTo(p0[0] + dx * L / 2, p0[1] + dy * L / 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p0[0] + dx * L / 2, p0[1] + dy * L / 2); ctx.lineTo(p0[0] + dx * L / 2 - dx * 4 * d + dy * 3 * d, p0[1] + dy * L / 2 - dy * 4 * d - dx * 3 * d); ctx.stroke();
    });
    // two ghost orbits of other sizes, 8 s each
    [0.8, 2.2].forEach(function (r0) {
      var y = [0, r0]; ctx.strokeStyle = "rgba(245,181,68,.28)"; ctx.lineWidth = 1.2 * d; ctx.beginPath();
      for (var k = 0; k < 320; k++) { var p = XY(c, y[1], y[0]); if (k) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); y = step(y, 0.025); if (Math.abs(y[0]) > 20 || Math.abs(y[1]) > 20) break; }
      ctx.stroke();
    });
    // trail and state
    ctx.strokeStyle = AMBER; ctx.lineWidth = 2.4 * d; ctx.beginPath();
    P.trail.forEach(function (y, k) { var p = XY(c, y[1], y[0]); if (k) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
    ctx.stroke();
    var pc = XY(c, P.y[1], P.y[0]); ctx.fillStyle = AMBER; ctx.strokeStyle = "#07060c"; ctx.lineWidth = 1.5 * d;
    ctx.beginPath(); ctx.arc(pc[0], pc[1], 6 * d, 0, 6.283); ctx.fill(); ctx.stroke();
  }
  function drawSpring() {
    var c = $("[data-dhp-spring]"), d = fit(c), ctx = c.getContext("2d"), w = c.width, h = c.height;
    ctx.clearRect(0, 0, w, h);
    var wall = 18 * d, ym = h * 0.5, L = wall + 40 * d, R = w - 50 * d, p = ratPos(P.y), x = L + p / 1.6 * (R - L), bw = 34 * d;
    ctx.fillStyle = "rgba(255,255,255,.18)"; ctx.fillRect(0, 10 * d, wall, h - 20 * d);                          // wall
    ctx.strokeStyle = "rgba(255,255,255,.12)"; ctx.lineWidth = d; ctx.beginPath(); ctx.moveTo(wall, h - 12 * d); ctx.lineTo(w, h - 12 * d); ctx.stroke();
    var mid = L + 0.8 / 1.6 * (R - L); ctx.setLineDash([3 * d, 4 * d]); ctx.beginPath(); ctx.moveTo(mid, 8 * d); ctx.lineTo(mid, h - 12 * d); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = "#a9a5bd"; ctx.font = (10 * d) + "px Poppins, system-ui, sans-serif"; ctx.textAlign = "center"; ctx.fillText("middle", mid, h - 2 * d);
    var coils = 14, s0 = wall, s1 = x - bw / 2; ctx.strokeStyle = "#e8e6f3"; ctx.lineWidth = 1.6 * d; ctx.beginPath(); ctx.moveTo(s0, ym);  // spring
    for (var k = 1; k <= coils * 2; k++) ctx.lineTo(s0 + (s1 - s0) * k / (coils * 2 + 1), ym + (k % 2 ? -1 : 1) * 12 * d);
    ctx.lineTo(s1, ym); ctx.stroke();
    var dir = P.y[0] >= 0 ? 1 : -1;
    ctx.fillStyle = "#f5b544"; ctx.fillRect(x - bw / 2, ym - bw / 2, bw, bw);
    ctx.fillStyle = dir > 0 ? "#2dd4c4" : "#e23ce0"; ctx.beginPath(); ctx.moveTo(x + dir * (bw / 2 + 12 * d), ym); ctx.lineTo(x + dir * bw / 2 + dir * 2 * d, ym - 6 * d); ctx.lineTo(x + dir * bw / 2 + dir * 2 * d, ym + 6 * d); ctx.fill();
  }
  function drawRat() {
    var c = $("[data-dhp-track]"), d = fit(c), ctx = c.getContext("2d"), w = c.width, h = c.height, L = 14 * d, R = w - 14 * d, ym = h * 0.5;
    ctx.clearRect(0, 0, w, h);
    for (var i = 0; i < 80; i++) { ctx.fillStyle = vir(i / 79); ctx.globalAlpha = 0.35; ctx.fillRect(L + i / 80 * (R - L), ym - 5 * d, (R - L) / 80 + 1, 10 * d); }
    ctx.globalAlpha = 1;
    var p = ratPos(P.y), x = L + p / 1.6 * (R - L), dir = P.y[0] >= 0 ? 1 : -1;
    ratIcon(ctx, x, ym, 30 * d, dir, dir > 0 ? TEAL : MAG);
    $("[data-dhp-dir]").textContent = p.toFixed(2) + " m · running " + (dir > 0 ? "right" : "left");
  }
  function drawRaster() {
    var c = $("[data-dhp-raster]"), d = fit(c), ctx = c.getContext("2d"), w = c.width, h = c.height, N = P.n, rh = h / N, span = 240;
    ctx.clearRect(0, 0, w, h);
    P.spikes.forEach(function (col, k) {
      var x = w - (P.spikes.length - k) / span * w;
      col.forEach(function (n) { ctx.fillStyle = P.ndir[n] > 0 ? TEAL : MAG; ctx.fillRect(x, n * rh, Math.max(1.5 * d, w / span), Math.max(1, rh * .85)); });
    });
  }
  function tick(now) {
    requestAnimationFrame(tick);
    if (!P.visible || !P.ext) return;
    var dt = P.last ? Math.min(0.1, (now - P.last) / 1000) : 0; P.last = now;
    if (P.run && dt) {
      var nsteps = Math.max(1, Math.round(dt / 0.025));
      for (var s = 0; s < nsteps; s++) {
        P.y = step(P.y, 0.025);
        if (!isFinite(P.y[0]) || Math.abs(P.y[0]) > 50 || Math.abs(P.y[1]) > 50) { P.y = [0, 1.6]; P.trail = []; }
        P.trail.push(P.y.slice()); if (P.trail.length > 160) P.trail.shift();
        // spikes from the real place fields at the virtual rat's position and direction
        var p = ratPos(P.y), bin = Math.min(31, Math.floor(p / 0.05)), di = P.y[0] >= 0 ? 0 : 1, col = [];
        for (var n = 0; n < P.n; n++) { var rate = P.pf[(n * 2 + di) * 32 + bin] / 10; if (Math.random() < rate * 0.025) col.push(n); }
        P.spikes.push(col); if (P.spikes.length > 240) P.spikes.shift();
      }
    }
    drawSpring(); drawPhase(); drawRat(); drawRaster();
  }
  window.addEventListener("resize", function () { P.last = 0; });
})();

/* CEBRA embedding + DYSCO equations: four views of one latent, side by side. */
(function () {
  "use strict";
  var root = document.querySelector("[data-dhe]");
  if (!root) return;
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var D = null, TERMS = null, TY = null, TP = null, COL = null, B = null, N = 0, PICK = "2", visible = false, last = 0, clock = 0;
  var SUB = "₀₁₂";
  function b64(s, T) { var bin = atob(s), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new T(u.buffer); }
  var VIR = [[68, 1, 84], [59, 82, 139], [33, 145, 140], [94, 201, 98], [253, 231, 37]];
  function vir(t) { t = Math.max(0, Math.min(1, t)) * 4; var i = Math.min(3, Math.floor(t)), f = t - i, a = VIR[i], b = VIR[i + 1];
    return "rgb(" + Math.round(a[0] + (b[0] - a[0]) * f) + "," + Math.round(a[1] + (b[1] - a[1]) * f) + "," + Math.round(a[2] + (b[2] - a[2]) * f) + ")"; }
  function field(coef, y, out) {
    out[0] = out[1] = out[2] = 0;
    for (var t = 0; t < TERMS.length; t++) {
      var m = 1, ix = TERMS[t];
      for (var q = 0; q < ix.length; q++) m *= y[ix[q]];
      for (var j = 0; j < 3; j++) { var c = coef[j][t]; if (c) out[j] += c * m; }
    }
    return out;
  }
  var k1 = [0, 0, 0], k2 = [0, 0, 0], k3 = [0, 0, 0], k4 = [0, 0, 0], tmp = [0, 0, 0];
  function rk4(coef, y, dt) {
    field(coef, y, k1);
    for (var i = 0; i < 3; i++) tmp[i] = y[i] + dt / 2 * k1[i]; field(coef, tmp, k2);
    for (i = 0; i < 3; i++) tmp[i] = y[i] + dt / 2 * k2[i]; field(coef, tmp, k3);
    for (i = 0; i < 3; i++) tmp[i] = y[i] + dt * k3[i]; field(coef, tmp, k4);
    for (i = 0; i < 3; i++) y[i] += dt / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
  }
  function ease(x) { return x < .5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2; }
  function wrap(a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }
  function inv3(m) {
    var a = m[0][0], b = m[0][1], c = m[0][2], d = m[1][0], e = m[1][1], f = m[1][2], g = m[2][0], h = m[2][1], i = m[2][2];
    var A = e * i - f * h, Bq = -(d * i - f * g), C = d * h - e * g, det = a * A + b * Bq + c * C;
    return [[A / det, -(b * i - c * h) / det, (b * f - c * e) / det], [Bq / det, (a * i - c * g) / det, -(a * f - c * d) / det], [C / det, -(a * h - b * g) / det, (a * e - b * d) / det]];
  }
  var BASE = { yaw: 0.6, pitch: -0.35 };

  // one panel: t = 0 shows the latent as learned (centred, one overall scale), t = 1 the standard frame y
  function Panel(cv, cfg) {
    var P = { cv: cv, ctx: cv.getContext("2d"), cfg: cfg, t: cfg.t, yaw: cfg.t ? 0 : BASE.yaw, pitch: cfg.t ? 0 : BASE.pitch, off: 0, dragT: -1e9, parts: [], order: null, scr: null };
    if (cfg.flow) for (var n = 0; n < 150; n++) { var q = {}; spawn(q); q.age = Math.random() * q.life; P.parts.push(q); }
    var drag = null;
    cv.addEventListener("pointerdown", function (e) { drag = { x: e.clientX, y: e.clientY }; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener("pointermove", function (e) {
      if (!drag) return;
      P.off += (e.clientX - drag.x) * 0.01; P.pitchOff = Math.max(-1.4, Math.min(1.4, (P.pitchOff || 0) + (e.clientY - drag.y) * 0.01));
      drag.x = e.clientX; drag.y = e.clientY; P.dragT = performance.now();
      if (!visible || reduce) { pose(P); draw(P); }
    });
    cv.addEventListener("pointerup", function () { drag = null; });
    cv.addEventListener("pointercancel", function () { drag = null; });
    return P;
  }
  function spawn(p) {
    var i = Math.floor(Math.random() * N);
    p.y = [TY[i * 3] + (Math.random() - .5) * .1, TY[i * 3 + 1] + (Math.random() - .5) * .1, TY[i * 3 + 2] + (Math.random() - .5) * .1];
    p.trail = [p.y.slice()]; p.tt = []; p.life = 0.8 + Math.random() * 1.4; p.age = 0;
  }
  function coefOf(P) { return D.sets[P.cfg.prune ? PICK : "60"].coef; }
  function advance(P, dt) {
    var coef = coefOf(P);
    for (var n = 0; n < P.parts.length; n++) {
      var p = P.parts[n];
      p.age += dt; rk4(coef, p.y, dt);
      if (p.age > p.life || !isFinite(p.y[0]) || p.y[0] * p.y[0] + p.y[1] * p.y[1] + p.y[2] * p.y[2] > 12) { spawn(p); continue; }   // the field is learned only near the data
      p.trail.push(p.y.slice()); p.tt.push(dt);
      var s = 0; for (var k = 0; k < p.tt.length; k++) s += p.tt[k];
      while (p.trail.length > 2 && s > 0.2) { s -= p.tt.shift(); p.trail.shift(); }
    }
  }
  function staticTrails(P) {
    var coef = coefOf(P);
    P.parts.forEach(function (p, n) {
      var i = (n * 9973) % N, y = [TY[i * 3], TY[i * 3 + 1], TY[i * 3 + 2]], tr = [y.slice()];
      for (var s = 0; s < 8; s++) { rk4(coef, y, 0.025); if (y[0] * y[0] + y[1] * y[1] > 12) break; tr.push(y.slice()); }
      p.trail = tr; p.age = 1; p.life = 2;
    });
  }
  // camera and frame for this moment
  function pose(P) {
    var c = P.cfg, po = P.pitchOff || 0;
    if (c.morph && !reduce) {
      // hold the learned frame, morph to the standard frame, hold, morph back: 9 s loop
      var u = (clock % 9) / 9, e = u < .2 ? 0 : u < .45 ? ease((u - .2) / .25) : u < .7 ? 1 : u < .95 ? 1 - ease((u - .7) / .25) : 0;
      P.t = e; P.yaw = (BASE.yaw + P.off) * (1 - e); P.pitch = (BASE.pitch + po) * (1 - e);
    } else if (c.t === 0) {
      var sway = reduce ? 0 : 0.5 * Math.sin(clock * 0.35);
      P.yaw = BASE.yaw + P.off + sway; P.pitch = BASE.pitch + po;
    } else { P.yaw = P.off; P.pitch = po; }
  }
  function draw(P) {
    var cv = P.cv, ctx = P.ctx, DPR = Math.min(window.devicePixelRatio || 1, 2);
    var r = cv.getBoundingClientRect(), w = Math.max(1, Math.round(r.width * DPR)), h = Math.max(1, Math.round(r.height * DPR));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    var W = w, H = h, SC = Math.min(W, H) / 7.4, t = P.t;
    var cyw = Math.cos(P.yaw), syw = Math.sin(P.yaw), cpt = Math.cos(P.pitch), spt = Math.sin(P.pitch);
    var m = [0, 1, 2].map(function (i) { return [0, 1, 2].map(function (k) { return (1 - t) * B[i][k] + (i === k ? t : 0); }); });
    function proj(y, out) {
      var p0 = y[0] * m[0][0] + y[1] * m[1][0] + y[2] * m[2][0], p1 = y[0] * m[0][1] + y[1] * m[1][1] + y[2] * m[2][1], p2 = y[0] * m[0][2] + y[1] * m[1][2] + y[2] * m[2][2];
      var X = p1, Y = p0, Z = p2, x1 = X * cyw + Z * syw, z1 = -X * syw + Z * cyw, y2 = Y * cpt - z1 * spt, z2 = Y * spt + z1 * cpt, f = 1 / (1 - 0.06 * z2);
      out[0] = W / 2 + x1 * SC * f; out[1] = H / 2 - y2 * SC * f; out[2] = z2; return out;
    }
    ctx.clearRect(0, 0, W, H);
    var labels = [], o = [0, 0, 0], o2 = [0, 0, 0], iv = inv3(m), names = t < 0.5 ? "z" : "y", note = t > 0.95 ? { 1: " ≈ position", 0: " ≈ velocity" } : {};
    ctx.font = (10 * DPR) + "px Poppins, system-ui, sans-serif"; ctx.textBaseline = "middle";
    for (var a = 0; a < 3; a++) {
      var e = [iv[a][0] * 2.4, iv[a][1] * 2.4, iv[a][2] * 2.4];
      proj([-e[0], -e[1], -e[2]], o); proj(e, o2);
      ctx.strokeStyle = "rgba(255,255,255,.15)"; ctx.lineWidth = DPR; ctx.beginPath(); ctx.moveTo(o[0], o[1]); ctx.lineTo(o2[0], o2[1]); ctx.stroke();
      if (Math.hypot(o2[0] - o[0], o2[1] - o[1]) > 30 * DPR) {
        var lab = names + SUB[a] + (note[a] || ""), tw = ctx.measureText(lab).width;
        labels.push([lab, Math.min(W - tw - 6 * DPR, Math.max(6 * DPR, o2[0] + 4 * DPR)), Math.max(10 * DPR, Math.min(H - 10 * DPR, o2[1])), tw]);
      }
    }
    if (!P.scr) { P.scr = new Float32Array(N * 3); P.order = new Uint16Array(N); for (var i0 = 0; i0 < N; i0++) P.order[i0] = i0; }
    var scr = P.scr, order = P.order, y = [0, 0, 0];
    for (var i = 0; i < N; i++) { y[0] = TY[i * 3]; y[1] = TY[i * 3 + 1]; y[2] = TY[i * 3 + 2]; proj(y, o); scr[i * 3] = o[0]; scr[i * 3 + 1] = o[1]; scr[i * 3 + 2] = o[2]; }
    Array.prototype.sort.call(order, function (p, q) { return scr[p * 3 + 2] - scr[q * 3 + 2]; });
    var rad = 2.1 * DPR;
    ctx.globalAlpha = P.cfg.flow ? 0.55 : 1; ctx.lineWidth = 0.7 * DPR; ctx.strokeStyle = "rgba(7,6,12,.85)";
    for (var k = 0; k < N; k++) { var j = order[k]; ctx.fillStyle = COL[j]; ctx.beginPath(); ctx.arc(scr[j * 3], scr[j * 3 + 1], rad, 0, 6.283); ctx.fill(); ctx.stroke(); }
    ctx.globalAlpha = 1;
    if (P.cfg.flow) {
      ctx.lineCap = "round"; ctx.lineWidth = 1.3 * DPR;
      P.parts.forEach(function (p) {
        var tr = p.trail; if (tr.length < 2) return;
        var fade = reduce ? 1 : Math.max(0, Math.min(1, p.age / 0.25, (p.life - p.age) / 0.25));
        proj(tr[0], o);
        for (var s = 1; s < tr.length; s++) {
          proj(tr[s], o2);
          ctx.strokeStyle = "rgba(255,255,255," + (fade * 0.9 * s / tr.length).toFixed(3) + ")";
          ctx.beginPath(); ctx.moveTo(o[0], o[1]); ctx.lineTo(o2[0], o2[1]); ctx.stroke();
          o[0] = o2[0]; o[1] = o2[1];
        }
        ctx.fillStyle = "rgba(255,255,255," + fade.toFixed(3) + ")"; ctx.beginPath(); ctx.arc(o[0], o[1], 1.5 * DPR, 0, 6.283); ctx.fill();
      });
    }
    labels.forEach(function (L) {           // axis labels on top, on a dark chip
      ctx.fillStyle = "rgba(7,6,12,.72)"; ctx.fillRect(L[1] - 3 * DPR, L[2] - 7 * DPR, L[3] + 6 * DPR, 14 * DPR);
      ctx.fillStyle = "#c9c6d9"; ctx.fillText(L[0], L[1], L[2]);
    });
  }

  var PANELS = [];
  function eqHTML(key) {
    var s = D.sets[key], rows = [];
    [1, 0, 2].forEach(function (j) {
      var parts = [];
      s.coef[j].forEach(function (c, t) {
        if (!c) return;
        var nm = D.terms[t], cnt = [0, 0, 0], out = [];
        if (nm !== "1") nm.split("·").forEach(function (q) { cnt[+q.slice(1)]++; });
        for (var i = 0; i < 3; i++) if (cnt[i]) out.push("y" + SUB[i] + (cnt[i] > 1 ? "<sup>" + cnt[i] + "</sup>" : ""));
        parts.push("<span class='t'>" + (c < 0 ? "−" : (parts.length ? "+" : "")) + " " + Math.abs(c).toFixed(2) + (out.length ? " " + out.join(" ") : "") + "</span>");
      });
      if (j === 2 && !parts.length) return;
      rows.push("<div><span class='lhs'>dy" + SUB[j] + "/dt =</span>" + (parts.length ? parts.join(" ") : "0") + "</div>");
    });
    return rows.join("") + "<p class='muted dhe-eqnote'>" + s.terms + " terms · matches the full field with R² " + s.field_r2.toFixed(2) + " on held-out states</p>";
  }
  function setPick(k) {
    PICK = k;
    root.querySelectorAll("[data-dhe-set]").forEach(function (b) { b.classList.toggle("on", b.getAttribute("data-dhe-set") === k); });
    root.querySelector("[data-dhe-eq]").innerHTML = eqHTML(k);
    if (reduce) { staticTrails(PANELS[3]); draw(PANELS[3]); }
  }
  function frame(now) {
    if (!visible) { last = 0; return; }
    var dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016; last = now; clock += dt;
    PANELS.forEach(function (P) { pose(P); if (P.cfg.flow) advance(P, dt); draw(P); });
    requestAnimationFrame(frame);
  }
  root.querySelectorAll("[data-dhe-set]").forEach(function (b) { b.addEventListener("click", function () { if (D) setPick(b.getAttribute("data-dhe-set")); }); });
  window.addEventListener("resize", function () { if (D && (reduce || !visible)) PANELS.forEach(function (P) { pose(P); draw(P); }); });

  fetch("assets/data/dysco-hpc/demo.json").then(function (r) { return r.json(); }).then(function (j) {
    D = j; B = j.embed_B;
    TERMS = j.terms.map(function (t) { return t === "1" ? [] : t.split("·").map(function (s) { return +s.slice(1); }); });
    TY = Float32Array.from(b64(j.train_y, Int16Array), function (v) { return v / 1000; });
    TP = Float32Array.from(b64(j.train_pos, Int16Array), function (v) { return v / 1000; });
    N = TP.length; COL = []; for (var i = 0; i < N; i++) COL.push(vir(TP[i] / D.track_m));
    // start about 35 degrees off face-on to the ring of the learned latent
    var n = [B[0][1] * B[1][2] - B[0][2] * B[1][1], B[0][2] * B[1][0] - B[0][0] * B[1][2], B[0][0] * B[1][1] - B[0][1] * B[1][0]];
    var X = n[1], Yw = n[0], Zw = n[2]; if (Zw < 0) { X = -X; Yw = -Yw; Zw = -Zw; }
    var yaw = Math.atan2(-X, Zw), z1 = -X * Math.sin(yaw) + Zw * Math.cos(yaw), pitch = Math.atan2(Yw, z1);
    BASE = { yaw: wrap(yaw + 0.45), pitch: Math.max(-1.2, Math.min(1.2, pitch - 0.3)) };
    var cfgs = [{ t: 0 }, { t: 0, flow: true }, { t: 0, flow: true, morph: true }, { t: 1, flow: true, prune: true }];
    root.querySelectorAll("[data-dhe-c]").forEach(function (cv) { var k = +cv.getAttribute("data-dhe-c"); PANELS[k] = Panel(cv, cfgs[k]); });
    setPick("2");
    if (reduce) PANELS.forEach(function (P) { if (P.cfg.morph) P.t = 1; if (P.cfg.flow) staticTrails(P); });
    PANELS.forEach(function (P) { pose(P); draw(P); });
    if ("IntersectionObserver" in window && !reduce) {
      new IntersectionObserver(function (es) {
        var v = es.some(function (e) { return e.isIntersecting; });
        if (v && !visible) { visible = true; requestAnimationFrame(frame); } else if (!v) visible = false;
      }, { threshold: 0.02 }).observe(root);
    }
  });
})();
