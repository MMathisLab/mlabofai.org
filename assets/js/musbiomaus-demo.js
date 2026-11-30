/* MusBioMaus "How the code works": pipeline steps plus a replay of the demo run
   (3D arm, 50-muscle raster, hand traces). Data: assets/data/musbiomaus-replay.json. */
(function () {
  "use strict";
  var root = document.querySelector("[data-mbm-demo]");
  if (!root) return;
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---------- pipeline steps ----------
  var tabs = root.querySelectorAll("[data-step]");
  var panels = root.querySelectorAll("[data-panel]");
  // which replay layers / signal each step emphasizes
  var stepView = [
    { layers: {}, signal: "a" },
    { layers: {}, signal: "a" },
    { layers: {}, signal: "a" },
    { layers: {}, signal: "a" },
    { layers: {}, signal: "fIa" }
  ];
  function selectStep(i, fromUser) {
    tabs.forEach(function (t, j) { t.setAttribute("aria-selected", j === i ? "true" : "false"); });
    panels.forEach(function (p, j) { p.hidden = j !== i; });
    if (fromUser && state.ready) {
      var v = stepView[i];
      Object.keys(v.layers).forEach(function (k) {
        state.layers[k] = v.layers[k];
        var cb = root.querySelector('[data-layer="' + k + '"]'); if (cb) cb.checked = v.layers[k];
      });
      setSignal(v.signal);
      draw();
    }
  }
  tabs.forEach(function (t, i) {
    t.addEventListener("click", function () { selectStep(i, true); });
    t.addEventListener("keydown", function (e) {
      var d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!d) return;
      var n = (i + d + tabs.length) % tabs.length; tabs[n].focus(); selectStep(n, true);
    });
  });

  // ---------- replay ----------
  var state = {
    ready: false, frame: 0, playing: false, speed: 0.5, last: 0, acc: 0,
    yaw: parseFloat(root.getAttribute("data-yaw") || "1.31"), pitch: parseFloat(root.getAttribute("data-pitch") || "0.3"), layers: { mouse: false, ik: true, model: true, muscles: true }, signal: "a"
  };
  var D = null, yaw0 = state.yaw, pitch0 = state.pitch;
  var armC = root.querySelector("[data-arm]"), glC = root.querySelector("[data-bones]"), rasC = root.querySelector("[data-raster]"), trC = root.querySelector("[data-traces]");
  var scrub = root.querySelector("[data-scrub]"), playBtn = root.querySelector("[data-play]");
  var elTime = root.querySelector("[data-time]"), elPhase = root.querySelector("[data-phase]"), elErr = root.querySelector("[data-err]");

  function css(name, fb) { var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim(); return v || fb; }
  function b64(str, Type) {
    var bin = atob(str), n = bin.length, buf = new Uint8Array(n);
    for (var i = 0; i < n; i++) buf[i] = bin.charCodeAt(i);
    return new Type(buf.buffer);
  }
  function fitCanvas(c) {
    var r = c.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    return dpr;
  }

  function load() {
    var src = root.getAttribute("data-src") || "assets/data/musbiomaus-replay.json";
    fetch(src).then(function (r) { return r.json(); }).then(function (j) {
      var n = j.n, M = j.markers.length;
      function pts(key) {
        var a = b64(j[key], Int16Array), out = new Float32Array(a.length);
        for (var i = 0; i < a.length; i++) out[i] = a[i] === -32768 ? NaN : a[i] / 1000;
        return out;
      }
      // Gaussian smoothing over time (sigma in frames) to remove tracking and sampling jitter
      function smooth(arr, sigma) {
        var r = Math.ceil(sigma * 3), ker = [], ks = 0, out = new Float32Array(arr.length), stride = M * 3;
        for (var k = -r; k <= r; k++) { var g = Math.exp(-k * k / (2 * sigma * sigma)); ker.push(g); ks += g; }
        for (var c = 0; c < stride; c++) for (var f = 0; f < n; f++) {
          var acc = 0, wsum = 0;
          for (var k2 = -r; k2 <= r; k2++) {
            var ff = f + k2; if (ff < 0 || ff >= n) continue;
            var v = arr[ff * stride + c]; if (v !== v) continue;
            acc += v * ker[k2 + r]; wsum += ker[k2 + r];
          }
          out[f * stride + c] = wsum ? acc / wsum : NaN;
        }
        return out;
      }
      D = {
        n: n, fps: j.fps, t0: j.t0, M: M, markers: j.markers, muscles: j.muscles, phases: j.phases,
        mouse: smooth(pts("mouse"), 3), model: smooth(pts("model"), 2), ik: smooth(pts("ik"), 3),
        sig: { a: b64(j.a, Uint8Array), fIa: b64(j.fIa, Uint8Array), fII: b64(j.fII, Uint8Array) },
        nm: j.muscles.length,
        mcol: (j.mcolors || []).map(function (h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; })
      };
      var rIa = root.querySelector("[data-range-fIa]"), rII = root.querySelector("[data-range-fII]");
      if (rIa) rIa.textContent = Math.round(j.fIaRange[0]) + "–" + Math.round(j.fIaRange[1]);
      if (rII) rII.textContent = Math.round(j.fIIRange[0]) + "–" + Math.round(j.fIIRange[1]);
      // bounds for the 3D view: center on all points
      var mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
      [D.mouse, D.model].forEach(function (a) {
        for (var i = 0; i < a.length; i += 3) for (var k = 0; k < 3; k++) { var v = a[i + k]; if (v === v) { if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; } }
      });
      D.center = [(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2];
      D.extent = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]);
      // hand traces range
      var hi = D.markers.indexOf("hand"); D.hand = hi;
      var tmn = 1e9, tmx = -1e9;
      for (var f = 0; f < n; f++) for (var k2 = 0; k2 < 3; k2++) {
        [D.mouse, D.model].forEach(function (a) { var v = a[(f * M + hi) * 3 + k2]; if (v === v) { if (v < tmn) tmn = v; if (v > tmx) tmx = v; } });
      }
      D.trRange = [tmn, tmx];
      buildPhases();
      buildRaster();
      if (vid) { vid.preload = "auto"; vid.load(); }
      loadBones();
      scrub.max = String(n - 1);
      state.ready = true;
      root.classList.add("is-ready");
      draw();
    }).catch(function () { root.classList.add("is-error"); });
  }


  // ----- bones (WebGL) and muscle paths, computed with MuJoCo forward kinematics from the simulated joint angles -----
  var GL = null, B = null, MU = null;
  function loadBones() {
    var base = root.getAttribute("data-bones-src") || "assets/data/musbiomaus-bones.bin";
    var mbase = root.getAttribute("data-muscles-src") || "assets/data/musbiomaus-muscles.bin";
    function bin(u) {
      return fetch(u).then(function (r) {
        if (!r.ok) throw new Error(u);
        if (!/\.txt$/.test(u)) return r.arrayBuffer();
        // base64 text variant (for hosts that do not serve .bin)
        return r.text().then(function (t) { var b = atob(t.trim()), a = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a.buffer; });
      });
    }
    function hdr(buf) { var n = new DataView(buf).getUint32(0, true); return { h: JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), off: 4 + n }; }
    bin(base).then(function (buf) {
      var o = hdr(buf), h = o.h, off = o.off;
      B = { n: h.n, g: h.g, meshes: [] };
      h.meshes.forEach(function (m) {
        var q = new Int16Array(buf, off + m.v, m.nv * 3), f = new Uint16Array(buf, off + m.f, m.nf * 3);
        var v = new Float32Array(m.nv * 3), nrm = new Float32Array(m.nv * 3);
        for (var i = 0; i < m.nv; i++) for (var k = 0; k < 3; k++) v[i * 3 + k] = m.lo[k] + (q[i * 3 + k] + 32767) * m.sc[k];
        for (var t = 0; t < m.nf; t++) {
          var a = f[t * 3] * 3, b = f[t * 3 + 1] * 3, c = f[t * 3 + 2] * 3;
          var ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
          var nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
          [a, b, c].forEach(function (j) { nrm[j] += nx; nrm[j + 1] += ny; nrm[j + 2] += nz; });
        }
        B.meshes.push({ name: m.name, v: v, n: nrm, f: f });
      });
      B.pos = new Int16Array(buf, off + h.pos, h.n * h.g * 3);
      B.quat = new Int16Array(buf, off + h.quat, h.n * h.g * 4);
      // widen the view to include the scapula and humerus
      var mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
      for (var i2 = 0; i2 < B.pos.length; i2 += 3) for (var k3 = 0; k3 < 3; k3++) { var vv = B.pos[i2 + k3] / 1000; if (vv < mn[k3]) mn[k3] = vv; if (vv > mx[k3]) mx[k3] = vv; }
      for (var k4 = 0; k4 < 3; k4++) { mn[k4] = Math.min(mn[k4], D.center[k4] - D.extent / 2); mx[k4] = Math.max(mx[k4], D.center[k4] + D.extent / 2); }
      D.center = [(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2];
      D.extent = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) * 1.05;
      if (initGL()) root.classList.add("has-bones");
      draw();
    }).catch(function () {});
    bin(mbase).then(function (buf) {
      var o = hdr(buf), h = o.h;
      MU = { n: h.n, step: h.step, K: h.K, tot: h.K.reduce(function (a, b) { return a + b; }, 0), p: new Int16Array(buf, o.off, h.n * h.K.reduce(function (a, b) { return a + b; }, 0) * 3) };
      draw();
    }).catch(function () {});
  }
  function initGL() {
    if (!glC) return false;
    var gl = glC.getContext("webgl", { antialias: true, alpha: true, premultipliedAlpha: true });
    if (!gl) return false;
    var vs = "attribute vec3 aP;attribute vec3 aN;uniform vec4 uQ;uniform vec3 uT;uniform vec3 uC;uniform vec4 uR;uniform vec3 uS;varying vec3 vN;varying float vD;" +
      "vec3 qr(vec4 q,vec3 v){return v+2.0*cross(q.xyz,cross(q.xyz,v)+q.w*v);}" +
      "vec3 vw(vec3 w){float x1=w.x*uR.x-w.y*uR.y;float y1=w.x*uR.y+w.y*uR.x;return vec3(x1,y1*uR.z-w.z*uR.w,y1*uR.w+w.z*uR.z);}" +
      "void main(){vec3 w=qr(uQ,aP)+uT-uC;vec3 v=vw(w);vN=vw(qr(uQ,aN));vD=v.y;gl_Position=vec4(v.x*uS.x,v.z*uS.y,v.y*uS.z,1.0);}";
    var fs = "precision mediump float;varying vec3 vN;varying float vD;uniform vec3 uCol;" +
      "void main(){vec3 n=normalize(vN);vec3 nv=vec3(n.x,n.z,-n.y);float d1=abs(dot(nv,normalize(vec3(-0.4,0.6,0.7))));float d2=abs(dot(nv,vec3(0.0,0.0,1.0)));" +
      "float l=0.42+0.6*d1+0.25*pow(d2,4.0);float fog=clamp(0.9-vD*0.12,0.7,1.0);gl_FragColor=vec4(min(uCol*l*fog,vec3(1.0)),1.0);}";
    function sh(t, src) { var x = gl.createShader(t); gl.shaderSource(x, src); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; }
    try {
      var pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return false;
    } catch (e) { return false; }
    var loc = { aP: gl.getAttribLocation(pr, "aP"), aN: gl.getAttribLocation(pr, "aN") };
    ["uQ", "uT", "uC", "uR", "uS", "uCol"].forEach(function (u) { loc[u] = gl.getUniformLocation(pr, u); });
    B.meshes.forEach(function (m) {
      m.vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, m.vb); gl.bufferData(gl.ARRAY_BUFFER, m.v, gl.STATIC_DRAW);
      m.nb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, m.nb); gl.bufferData(gl.ARRAY_BUFFER, m.n, gl.STATIC_DRAW);
      m.ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.f, gl.STATIC_DRAW);
    });
    GL = { gl: gl, pr: pr, loc: loc };
    return true;
  }
  function drawBones(on) {
    if (!GL) return;
    var gl = GL.gl, L = GL.loc;
    fitCanvas(glC);
    gl.viewport(0, 0, glC.width, glC.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!on) return;
    gl.enable(gl.DEPTH_TEST); gl.useProgram(GL.pr);
    var w = glC.width, h = glC.height, s = Math.min(w, h) / D.extent * 0.95;
    gl.uniform3f(L.uC, D.center[0], D.center[1], D.center[2]);
    gl.uniform4f(L.uR, Math.cos(state.yaw), Math.sin(state.yaw), Math.cos(state.pitch), Math.sin(state.pitch));
    gl.uniform3f(L.uS, s / (w / 2), s / (h / 2), 1 / (D.extent * 1.5));
    gl.uniform3f(L.uCol, 0.93, 0.9, 0.84);
    var f = state.frame * (B.n - 1) / (D.n - 1), f0 = Math.floor(f), f1 = Math.min(B.n - 1, f0 + 1), t = f - f0;
    for (var g = 0; g < B.g; g++) {
      var m = B.meshes[g], i0 = (f0 * B.g + g), i1 = (f1 * B.g + g);
      var px = (B.pos[i0 * 3] + (B.pos[i1 * 3] - B.pos[i0 * 3]) * t) / 1000, py = (B.pos[i0 * 3 + 1] + (B.pos[i1 * 3 + 1] - B.pos[i0 * 3 + 1]) * t) / 1000, pz = (B.pos[i0 * 3 + 2] + (B.pos[i1 * 3 + 2] - B.pos[i0 * 3 + 2]) * t) / 1000;
      var q = [0, 1, 2, 3].map(function (k) { return (B.quat[i0 * 4 + k] + (B.quat[i1 * 4 + k] - B.quat[i0 * 4 + k]) * t) / 32767; });
      var ql = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
      // MuJoCo quaternions are (w, x, y, z); the shader takes (x, y, z, w)
      gl.uniform4f(L.uQ, q[1] / ql, q[2] / ql, q[3] / ql, q[0] / ql);
      gl.uniform3f(L.uT, px, py, pz);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.vb); gl.enableVertexAttribArray(L.aP); gl.vertexAttribPointer(L.aP, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.nb); gl.enableVertexAttribArray(L.aN); gl.vertexAttribPointer(L.aN, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib); gl.drawElements(gl.TRIANGLES, m.f.length, gl.UNSIGNED_SHORT, 0);
    }
  }
  function drawMuscles(ctx, w, h, dpr) {
    if (!MU) return;
    var f = state.frame * (MU.n - 1) / (D.n - 1), f0 = Math.floor(f), f1 = Math.min(MU.n - 1, f0 + 1), t = f - f0;
    var act = D.sig.a, fa = Math.round(state.frame), m = D.nm, order = [];
    for (var k = 0; k < MU.K.length; k++) order.push(k);
    order.sort(function (a, b) { return act[fa * m + a] - act[fa * m + b]; });
    var offs = [], o = 0; MU.K.forEach(function (K) { offs.push(o); o += K; });
    var sel = selection();
    if (sel) order.sort(function (a, b) { return (sel[a] ? 1 : 0) - (sel[b] ? 1 : 0); });   // selected muscles on top
    mScr = [];
    ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round";
    order.forEach(function (k) {
      // each muscle keeps its MuJoCo color (as in the render); activation sets opacity and width
      var a = act[fa * m + k] / 255, on = !sel || sel[k];
      var c = D.mcol[k] || cmap(stopsAct, 0.25 + 0.75 * a);
      var alpha = sel ? (on ? 0.7 + 0.3 * a : 0.06) : 0.3 + 0.65 * a;
      ctx.strokeStyle = "rgba(" + (c[0] | 0) + "," + (c[1] | 0) + "," + (c[2] | 0) + "," + alpha.toFixed(3) + ")";
      ctx.lineWidth = ((sel && on ? 2.2 : 0.8) + 2.4 * a * a) * dpr;
      var pts = []; mScr[k] = pts;
      ctx.beginPath(); var pen = false;
      for (var j = 0; j < MU.K[k]; j++) {
        var i0 = ((f0 * MU.tot) + offs[k] + j) * 3, i1 = ((f1 * MU.tot) + offs[k] + j) * 3;
        if (MU.p[i0] === -32768 || MU.p[i1] === -32768) { pen = false; continue; }
        var x = (MU.p[i0] + (MU.p[i1] - MU.p[i0]) * t) / 1000, y = (MU.p[i0 + 1] + (MU.p[i1 + 1] - MU.p[i0 + 1]) * t) / 1000, z = (MU.p[i0 + 2] + (MU.p[i1 + 2] - MU.p[i0 + 2]) * t) / 1000;
        var q = project(x, y, z, w, h);
        pts.push(pen ? [q[0], q[1]] : [q[0], q[1], 1]);
        if (!pen) { ctx.moveTo(q[0], q[1]); pen = true; } else ctx.lineTo(q[0], q[1]);
      }
      ctx.stroke();
    });
    ctx.restore();
  }

  // ----- colormaps -----
  function lerp(a, b, t) { return a + (b - a) * t; }
  var stopsAct = [[11, 10, 18], [40, 28, 100], [125, 108, 246], [45, 212, 196], [190, 248, 240]];
  var stopsSense = [[11, 10, 18], [70, 18, 84], [226, 60, 224], [250, 170, 236]];
  function cmap(stops, t) {
    var x = Math.max(0, Math.min(1, t)) * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(x)), f = x - i, a = stops[i], b = stops[i + 1];
    return [lerp(a[0], b[0], f), lerp(a[1], b[1], f), lerp(a[2], b[2], f)];
  }

  // ----- raster image (time x muscle), rebuilt when the signal changes -----
  var rasImg = null;
  function buildRaster() {
    var s = D.sig[state.signal], n = D.n, m = D.nm, stops = state.signal === "a" ? stopsAct : stopsSense;
    var off = document.createElement("canvas"); off.width = n; off.height = m;
    var ctx = off.getContext("2d"), img = ctx.createImageData(n, m);
    for (var f = 0; f < n; f++) for (var j = 0; j < m; j++) {
      var c = cmap(stops, s[f * m + j] / 255), p = (j * n + f) * 4;
      img.data[p] = c[0]; img.data[p + 1] = c[1]; img.data[p + 2] = c[2]; img.data[p + 3] = 255;
    }
    ctx.putImageData(img, 0, 0); rasImg = off;
  }
  function setSignal(sig) {
    state.signal = sig;
    root.querySelectorAll("[data-signal]").forEach(function (b) { b.classList.toggle("on", b.getAttribute("data-signal") === sig); });
    if (D) buildRaster();
  }

  function buildPhases() {
    var wrap = root.querySelector("[data-phases]"), dur = D.n / D.fps;
    wrap.innerHTML = "";
    D.phases.forEach(function (p) {
      var el = document.createElement("span");
      el.className = "ph ph-" + p[0];
      el.style.left = ((p[1] - D.t0) / dur * 100) + "%";
      el.style.width = ((p[2] - p[1]) / dur * 100) + "%";
      el.textContent = p[0];
      wrap.appendChild(el);
    });
  }

  // ----- 3D arm -----
  var bones = [["shoulder", "elbow"], ["elbow", "wrist"], ["wrist", "hand"], ["hand", "finger1_3"], ["hand", "finger2_3"]];
  function project(x, y, z, w, h) {
    var c = D.center, s = Math.min(w, h) / D.extent * 0.95;
    x -= c[0]; y -= c[1]; z -= c[2];
    var cy = Math.cos(state.yaw), sy = Math.sin(state.yaw), cp = Math.cos(state.pitch), sp = Math.sin(state.pitch);
    var x1 = x * cy - y * sy, y1 = x * sy + y * cy;      // yaw about z
    var y2 = y1 * cp - z * sp, z2 = y1 * sp + z * cp;    // pitch about x
    return [w / 2 + x1 * s, h / 2 - z2 * s, y2];
  }
  function P(arr, f, mi) {
    var f0 = Math.floor(f), f1 = Math.min(D.n - 1, f0 + 1), t = f - f0;
    var i = (f0 * D.M + mi) * 3, j = (f1 * D.M + mi) * 3;
    return [arr[i] + (arr[j] - arr[i]) * t, arr[i + 1] + (arr[j + 1] - arr[i + 1]) * t, arr[i + 2] + (arr[j + 2] - arr[i + 2]) * t];
  }

  function drawArm() {
    var dpr = fitCanvas(armC), ctx = armC.getContext("2d"), w = armC.width, h = armC.height, f = state.frame;
    ctx.clearRect(0, 0, w, h);
    var cViolet = css("--violet", "#7d6cf6"), cTeal = css("--teal", "#2dd4c4"), cMag = css("--magenta", "#e23ce0"), cAmber = css("--amber", "#f5c451"), cMuted = css("--dim", "#6f6b85");
    // floor grid
    ctx.save(); ctx.strokeStyle = cMuted; ctx.globalAlpha = 0.18; ctx.lineWidth = 1 * dpr;
    var c = D.center, e = D.extent * 0.6, zf = c[2] - D.extent * 0.55;
    for (var g = -4; g <= 4; g++) {
      var a1 = project(c[0] + g * e / 4, c[1] - e, zf, w, h), a2 = project(c[0] + g * e / 4, c[1] + e, zf, w, h);
      var b1 = project(c[0] - e, c[1] + g * e / 4, zf, w, h), b2 = project(c[0] + e, c[1] + g * e / 4, zf, w, h);
      ctx.beginPath(); ctx.moveTo(a1[0], a1[1]); ctx.lineTo(a2[0], a2[1]); ctx.moveTo(b1[0], b1[1]); ctx.lineTo(b2[0], b2[1]); ctx.stroke();
    }
    ctx.restore();

    // hand trail (last ~1.5 s) for each visible layer
    function trail(arr, color, dash) {
      var hi = D.hand, start = Math.max(0, Math.floor(f) - 110);
      ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = 1.6 * dpr; if (dash) ctx.setLineDash([4 * dpr, 4 * dpr]);
      for (var k = start + 1; k <= Math.ceil(f); k++) {
        var p0 = P(arr, k - 1, hi), p1 = P(arr, Math.min(k, f), hi); if (p0[0] !== p0[0] || p1[0] !== p1[0]) continue;
        var q0 = project(p0[0], p0[1], p0[2], w, h), q1 = project(p1[0], p1[1], p1[2], w, h);
        ctx.globalAlpha = 0.65 * (k - start) / (f - start + 1);
        ctx.beginPath(); ctx.moveTo(q0[0], q0[1]); ctx.lineTo(q1[0], q1[1]); ctx.stroke();
      }
      ctx.restore();
    }
    function skeleton(arr, color, width, dotR, dash) {
      ctx.save(); ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineCap = "round"; ctx.lineWidth = width * dpr;
      if (dash) ctx.setLineDash([5 * dpr, 5 * dpr]);
      if (width > 0) bones.forEach(function (b) {
        var p0 = P(arr, f, D.markers.indexOf(b[0])), p1 = P(arr, f, D.markers.indexOf(b[1]));
        if (p0[0] !== p0[0] || p1[0] !== p1[0]) return;
        var q0 = project(p0[0], p0[1], p0[2], w, h), q1 = project(p1[0], p1[1], p1[2], w, h);
        ctx.beginPath(); ctx.moveTo(q0[0], q0[1]); ctx.lineTo(q1[0], q1[1]); ctx.stroke();
      });
      ctx.setLineDash([]);
      for (var mi = 0; mi < D.M; mi++) {
        var p = P(arr, f, mi); if (p[0] !== p[0]) continue;
        var q = project(p[0], p[1], p[2], w, h);
        ctx.beginPath(); ctx.arc(q[0], q[1], dotR * dpr, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
    drawBones(state.layers.model);
    if (state.layers.muscles) drawMuscles(ctx, w, h, dpr);
    if (state.layers.model) {
      trail(D.model, cTeal, false);
      if (GL) skeleton(D.model, cTeal, 0, 3.5, false); else skeleton(D.model, cTeal, 7, 5, false);
    }
    if (state.layers.ik) skeleton(D.ik, cAmber, 2.5, 3.5, false);
    if (state.layers.mouse) { trail(D.mouse, cMag, true); skeleton(D.mouse, cMag, 2, 4, true); }
    void cViolet;

    // readouts
    var t = D.t0 + f / D.fps;
    elTime.textContent = t.toFixed(2) + " s";
    var ph = "between phases";
    D.phases.forEach(function (p) { if (t >= p[1] && t <= p[2]) ph = p[0]; });
    elPhase.textContent = ph;
    elPhase.className = "ph-label ph-" + ph.replace(/\s/g, "-");
    var a = P(D.model, f, D.hand), b = P(D.mouse, f, D.hand);
    var d = Math.sqrt(Math.pow(a[0] - b[0], 2) + Math.pow(a[1] - b[1], 2) + Math.pow(a[2] - b[2], 2));
    elErr.textContent = d === d ? (d * 10).toFixed(2) + " mm" : "—";
  }

  // ----- linking the heat map and the 3D arm -----
  // hover a heat-map row or a group label -> that muscle/group lights up on the arm; click a muscle on the arm -> its row is picked
  var GROUPS = [[0, 11], [11, 16], [16, 24], [24, 38], [38, 50]];
  var hover = -1, ghover = null, pin = null, mScr = [];
  var elSel = root.querySelector("[data-msel]");
  function selection() {
    var set = null, add = function (a, b) { set = set || {}; for (var j = a; j < b; j++) set[j] = true; };
    if (hover >= 0) add(hover, hover + 1);
    else if (ghover) add(ghover[0], ghover[1]);
    else if (pin) add(pin[0], pin[1]);
    return set;
  }
  function updateSelLabel() {
    if (!elSel) return;
    var r = hover >= 0 ? [hover, hover + 1] : ghover || pin;
    if (!r) { elSel.hidden = true; return; }
    var gi = -1; GROUPS.forEach(function (g, i) { if (g[0] === r[0] && g[1] === r[1]) gi = i; });
    var names = ["Shoulder girdle", "Rotator cuff", "Upper arm", "Hand", "Forearm"];
    elSel.hidden = false;
    elSel.querySelector("b").textContent = r[1] - r[0] === 1 ? nice(D.muscles[r[0]]) : (gi >= 0 ? names[gi] + " muscles" : "");
    elSel.querySelector("button").hidden = !pin || (hover >= 0) || !!ghover;
  }
  if (elSel) elSel.querySelector("button").addEventListener("click", function () { pin = null; groupBtns.forEach(function (b) { b.setAttribute("aria-pressed", "false"); }); draw(); });
  var groupBtns = root.querySelectorAll("[data-mgroup]");
  groupBtns.forEach(function (b, i) {
    b.addEventListener("mouseenter", function () { ghover = GROUPS[i]; draw(); });
    b.addEventListener("mouseleave", function () { ghover = null; draw(); });
    b.addEventListener("focus", function () { ghover = GROUPS[i]; draw(); });
    b.addEventListener("blur", function () { ghover = null; draw(); });
    b.addEventListener("click", function () {
      var same = pin && pin[0] === GROUPS[i][0] && pin[1] === GROUPS[i][1];
      pin = same ? null : GROUPS[i];
      groupBtns.forEach(function (o, j) { o.setAttribute("aria-pressed", !same && j === i ? "true" : "false"); });
      draw();
    });
  });
  function pickMuscle(cx, cy) {
    var r = armC.getBoundingClientRect(), dpr = armC.width / r.width, x = (cx - r.left) * dpr, y = (cy - r.top) * dpr, best = -1, bd = 1e9;
    mScr.forEach(function (pts, k) {
      for (var j = 1; j < pts.length; j++) {
        if (pts[j][2]) continue;
        var ax = pts[j - 1][0], ay = pts[j - 1][1], bx = pts[j][0], by = pts[j][1], dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1;
        var t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)), d = Math.hypot(ax + t * dx - x, ay + t * dy - y);
        if (d < bd) { bd = d; best = k; }
      }
    });
    return bd < 10 * dpr ? best : -1;
  }

  // ----- raster + playhead -----
  function drawRaster() {
    if (!rasImg) return;
    var dpr = fitCanvas(rasC), ctx = rasC.getContext("2d"), w = rasC.width, h = rasC.height;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(rasImg, 0, 0, w, h);
    // group separators
    var cuts = [11, 16, 24, 38]; ctx.strokeStyle = "rgba(0,0,0,.65)"; ctx.lineWidth = 1.5 * dpr;
    cuts.forEach(function (k) { var y = k / D.nm * h; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); });
    // phase shading on top edge
    var x = (state.frame + 0.5) / D.n * w;
    ctx.fillStyle = "rgba(255,255,255,.9)"; ctx.fillRect(x - 1 * dpr, 0, 2 * dpr, h);
    var sel = selection();
    if (sel) {
      ctx.fillStyle = "rgba(7,6,12,.68)";
      for (var j = 0; j < D.nm; j++) if (!sel[j]) ctx.fillRect(0, j / D.nm * h, w, h / D.nm + 0.5);
    }
    if (hover >= 0) { var y0 = hover / D.nm * h; ctx.strokeStyle = "rgba(255,255,255,.8)"; ctx.lineWidth = 1 * dpr; ctx.strokeRect(0.5, y0 + 0.5, w - 1, h / D.nm - 1); }
  }
  function nice(name) { return name.replace(/^ex_/, "extensor ").replace(/^fx_/, "flexor ").replace(/_/g, " "); }
  rasC.addEventListener("mousemove", function (e) {
    if (!D) return; var r = rasC.getBoundingClientRect();
    hover = Math.max(0, Math.min(D.nm - 1, Math.floor((e.clientY - r.top) / r.height * D.nm)));
    rasC.title = nice(D.muscles[hover]);
    var fr = Math.round((e.clientX - r.left) / r.width * (D.n - 1));
    if (!state.playing) setFrame(fr); else draw();
  });
  rasC.addEventListener("mouseleave", function () { hover = -1; draw(); });
  rasC.addEventListener("click", function (e) {
    var r = rasC.getBoundingClientRect(), j = Math.max(0, Math.min(D.nm - 1, Math.floor((e.clientY - r.top) / r.height * D.nm)));
    pin = pin && pin[0] === j && pin[1] === j + 1 ? null : [j, j + 1];
    groupBtns.forEach(function (o) { o.setAttribute("aria-pressed", "false"); });
    setFrame(Math.round((e.clientX - r.left) / r.width * (D.n - 1)));
  });

  // ----- hand traces under the scrubber -----
  function drawTraces() {
    var dpr = fitCanvas(trC), ctx = trC.getContext("2d"), w = trC.width, h = trC.height, M = D.M, hi = D.hand;
    ctx.clearRect(0, 0, w, h);
    var cols = [css("--teal", "#2dd4c4"), css("--violet", "#7d6cf6"), css("--magenta", "#e23ce0")];
    var lo = D.trRange[0], span = D.trRange[1] - D.trRange[0] || 1;
    for (var k = 0; k < 3; k++) {
      [[D.mouse, true], [D.model, false]].forEach(function (pair) {
        var arr = pair[0];
        ctx.save(); ctx.strokeStyle = cols[k]; ctx.lineWidth = (pair[1] ? 1.2 : 1.8) * dpr; ctx.globalAlpha = pair[1] ? 0.55 : 0.95;
        if (pair[1]) ctx.setLineDash([3 * dpr, 3 * dpr]);
        ctx.beginPath(); var started = false;
        for (var f = 0; f < D.n; f++) {
          var v = arr[(f * M + hi) * 3 + k]; if (v !== v) { started = false; continue; }
          var x = f / (D.n - 1) * w, y = h - 4 * dpr - (v - lo) / span * (h - 8 * dpr);
          if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
        }
        ctx.stroke(); ctx.restore();
      });
    }
    var x0 = state.frame / (D.n - 1) * w;
    ctx.fillStyle = "rgba(255,255,255,.85)"; ctx.fillRect(x0 - 1 * dpr, 0, 2 * dpr, h);
  }

  function draw() {
    if (!D) return;
    drawArm(); drawRaster(); drawTraces(); updateSelLabel(); syncVideo();
    scrub.value = String(Math.round(state.frame));
  }
  // ----- the MuJoCo render of the same run, kept in step with the replay (video: 600 frames at 30 fps = one per replay frame) -----
  var vid = root.querySelector("[data-render]");
  function syncVideo() {
    if (!vid || vid.readyState < 1) return;
    var tgt = (state.frame + 0.5) / 30;
    if (state.playing) {
      var rate = state.speed * D.fps / 30;
      if (Math.abs(vid.playbackRate - rate) > 1e-3) vid.playbackRate = rate;
      if (vid.paused) { var pr = vid.play(); if (pr && pr.catch) pr.catch(function () {}); }
      if (Math.abs(vid.currentTime - tgt) > 0.2) vid.currentTime = tgt;
    } else {
      if (!vid.paused) vid.pause();
      if (Math.abs(vid.currentTime - tgt) > 0.02) vid.currentTime = tgt;
    }
  }
  if (vid) vid.addEventListener("loadedmetadata", function () { if (D) syncVideo(); });

  function setFrame(f) { state.frame = Math.max(0, Math.min(D.n - 1, f)); draw(); }

  // ----- transport -----
  function tick(ts) {
    if (!state.playing) return;
    if (!state.last) state.last = ts;
    var dt = Math.min(0.1, (ts - state.last) / 1000); state.last = ts;
    state.frame = (state.frame + dt * D.fps * state.speed) % (D.n - 1); draw();
    requestAnimationFrame(tick);
  }
  function setPlaying(on) {
    state.playing = on && state.ready; state.last = 0; state.acc = 0;
    playBtn.textContent = state.playing ? "❚❚" : "▶";
    playBtn.setAttribute("aria-label", state.playing ? "Pause" : "Play");
    if (state.playing) requestAnimationFrame(tick);
    if (D) syncVideo();
  }
  playBtn.addEventListener("click", function () { setPlaying(!state.playing); });
  scrub.addEventListener("input", function () { setPlaying(false); setFrame(parseInt(scrub.value, 10)); });
  root.querySelectorAll("[data-speed]").forEach(function (b) {
    b.addEventListener("click", function () {
      state.speed = parseFloat(b.getAttribute("data-speed"));
      root.querySelectorAll("[data-speed]").forEach(function (o) { o.classList.toggle("on", o === b); });
    });
  });
  root.querySelectorAll("[data-signal]").forEach(function (b) {
    b.addEventListener("click", function () { setSignal(b.getAttribute("data-signal")); draw(); });
  });
  root.querySelectorAll("[data-layer]").forEach(function (cb) {
    cb.addEventListener("change", function () { state.layers[cb.getAttribute("data-layer")] = cb.checked; draw(); });
  });

  // drag to rotate
  var drag = null;
  armC.addEventListener("pointerdown", function (e) { drag = { x: e.clientX, y: e.clientY, yaw: state.yaw, pitch: state.pitch, moved: false }; armC.setPointerCapture(e.pointerId); });
  armC.addEventListener("pointermove", function (e) {
    if (!drag || !D) return;
    if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 4) drag.moved = true;
    state.yaw = drag.yaw + (e.clientX - drag.x) * 0.01;
    state.pitch = Math.max(-1.4, Math.min(1.4, drag.pitch + (e.clientY - drag.y) * 0.01));
    draw();
  });
  armC.addEventListener("pointerup", function (e) {
    if (drag && !drag.moved && D && state.layers.muscles) {
      var k = pickMuscle(e.clientX, e.clientY);
      pin = k < 0 ? null : (pin && pin[0] === k && pin[1] === k + 1 ? null : [k, k + 1]);
      groupBtns.forEach(function (o) { o.setAttribute("aria-pressed", "false"); });
      draw();
    }
    drag = null;
  });
  var resetBtn = root.querySelector("[data-reset-view]");
  if (resetBtn) resetBtn.addEventListener("click", function () { state.yaw = yaw0; state.pitch = pitch0; draw(); });
  armC.addEventListener("pointerdown", function () { root.classList.add("rotated"); });
  armC.addEventListener("pointercancel", function () { drag = null; });

  window.addEventListener("resize", function () { if (D) draw(); });

  // load when near the viewport; autoplay once visible (unless reduced motion)
  if ("IntersectionObserver" in window) {
    var started = false;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting && !started) { started = true; load(); }
        if (state.ready && !reduce) setPlaying(e.isIntersecting && (state.autoplay !== false));
      });
    }, { rootMargin: "200px 0px", threshold: 0.15 });
    io.observe(root.querySelector(".mbm-replay"));
    // stop autoplay forever once the user takes control
    ["pointerdown", "keydown"].forEach(function (ev) { root.querySelector(".mbm-replay").addEventListener(ev, function () { state.autoplay = false; }, true); });
  } else load();
  // first autoplay right after data arrives, if visible
  var readyPoll = setInterval(function () {
    if (!state.ready) return; clearInterval(readyPoll);
    var r = root.querySelector(".mbm-replay").getBoundingClientRect();
    if (!reduce && r.top < window.innerHeight && r.bottom > 0 && state.autoplay !== false) setPlaying(true);
  }, 100);
})();
