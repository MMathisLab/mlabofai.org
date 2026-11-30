/* MusBioMaus skeleton explorer: the arm's bone meshes (as used in the MuJoCo model), rotatable,
   with an exploded view and bone highlighting; plus a CT posture viewer. */
(function () {
  "use strict";
  var root = document.querySelector("[data-bone-explorer]");
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---------- CT posture viewer ----------
  (function () {
    var ct = document.querySelector("[data-ct]");
    if (!ct) return;
    var img = ct.querySelector("[data-ct-img]"), range = ct.querySelector("[data-ct-range]"), label = ct.querySelector("[data-ct-label]");
    var thumbs = ct.querySelectorAll("[data-ct-i]");
    function show(i) {
      var t = thumbs[i];
      img.src = t.getAttribute("data-src"); img.alt = t.querySelector("img").alt;
      ct.querySelector("[data-zoom]").setAttribute("data-zoom", t.getAttribute("data-src"));
      thumbs.forEach(function (b, j) { b.classList.toggle("on", j === i); b.setAttribute("aria-pressed", j === i ? "true" : "false"); });
      range.value = String(i); label.textContent = (i + 1) + " / " + thumbs.length;
    }
    thumbs.forEach(function (b, i) { b.addEventListener("click", function () { show(i); }); });
    range.addEventListener("input", function () { show(parseInt(range.value, 10)); });
    show(0);
  })();

  if (!root) return;
  var glC = root.querySelector("canvas"), nameEl = root.querySelector("[data-bone-name]"), explode = root.querySelector("[data-explode]");
  var chips = root.querySelectorAll("[data-group]");
  var groups = {
    scapula: { label: "Scapula", match: /scapula/ },
    humerus: { label: "Humerus", match: /humerus/ },
    forearm: { label: "Radius & ulna", match: /forearm/ },
    hand: { label: "Metacarpals", match: /metacarpals/ },
    thumb: { label: "Thumb", match: /thumb/ },
    fingers: { label: "Fingers", match: /finger/ }
  };
  var S = { yaw: 1.31, pitch: 0.3, auto: !reduce, drift: !reduce, frame: 0, clock: 0, ex: 0, exTarget: 0, hover: null, pinned: null, visible: false, last: 0 };
  var M = null, GL = null;

  function fitCanvas(c) {
    var r = c.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  }
  function qrot(q, v) { // q = [w, x, y, z]
    var x = q[1], y = q[2], z = q[3], w = q[0];
    var cx = y * v[2] - z * v[1] + w * v[0], cy = z * v[0] - x * v[2] + w * v[1], cz = x * v[1] - y * v[0] + w * v[2];
    return [v[0] + 2 * (y * cz - z * cy), v[1] + 2 * (z * cx - x * cz), v[2] + 2 * (x * cy - y * cx)];
  }

  function load() {
    var src = root.getAttribute("data-src") || "assets/data/musbiomaus-bones.bin";
    fetch(src).then(function (r) {
      if (!r.ok) throw new Error(src);
      if (!/\.txt$/.test(src)) return r.arrayBuffer();
      return r.text().then(function (t) { var b = atob(t.trim()), a = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a.buffer; });
    }).then(function (buf) {
      var n = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), off = 4 + n;
      var frame = parseInt(root.getAttribute("data-frame") || "0", 10);
      var pos = new Int16Array(buf, off + h.pos, h.n * h.g * 3), quat = new Int16Array(buf, off + h.quat, h.n * h.g * 4);
      M = { parts: [], center: [0, 0, 0], extent: 1 };
      var mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
      h.meshes.forEach(function (m, g) {
        var q = new Int16Array(buf, off + m.v, m.nv * 3), f = new Uint16Array(buf, off + m.f, m.nf * 3);
        var v = new Float32Array(m.nv * 3), nrm = new Float32Array(m.nv * 3), c = [0, 0, 0];
        for (var i = 0; i < m.nv; i++) for (var k = 0; k < 3; k++) { v[i * 3 + k] = m.lo[k] + (q[i * 3 + k] + 32767) * m.sc[k]; c[k] += v[i * 3 + k] / m.nv; }
        for (var t = 0; t < m.nf; t++) {
          var a = f[t * 3] * 3, b = f[t * 3 + 1] * 3, cc = f[t * 3 + 2] * 3;
          var ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[cc] - v[a], wy = v[cc + 1] - v[a + 1], wz = v[cc + 2] - v[a + 2];
          var nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
          [a, b, cc].forEach(function (j) { nrm[j] += nx; nrm[j + 1] += ny; nrm[j + 2] += nz; });
        }
        var grp = null; Object.keys(groups).forEach(function (key) { if (groups[key].match.test(m.name)) grp = key; });
        var smp = []; for (var si = 0; si < 40; si++) smp.push(Math.floor(si * m.nv / 40) * 3);
        M.parts.push({ name: m.name, group: grp, smp: smp, hl: 1, hb: 0, v: v, n: nrm, f: f, c: c, P: [0, 0, 0], Q: [1, 0, 0, 0], wc: [0, 0, 0], dir: [0, 0, 0] });
      });
      M.n = h.n; M.g = h.g; M.pos = pos; M.quat = quat;
      // camera bounds over the whole movement, so the view stays still while the limb moves
      for (var fr = 0; fr < h.n; fr += 5) {
        setPose(fr);
        M.parts.forEach(function (p) { for (var k2 = 0; k2 < 3; k2++) { mn[k2] = Math.min(mn[k2], p.wc[k2]); mx[k2] = Math.max(mx[k2], p.wc[k2]); } });
      }
      M.center = [(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2];
      M.extent = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) * 1.25;
      S.frame = frame; setPose(frame);
      if (!initGL()) { root.classList.add("is-error"); return; }
      root.classList.add("is-ready");
      requestAnimationFrame(loop);
    }).catch(function () { root.classList.add("is-error"); });
  }

  // pose every bone at (fractional) frame f from the simulated joint angles; explode directions point away from the arm's centroid
  function setPose(f) {
    var f0 = Math.floor(f), f1 = Math.min(M.n - 1, f0 + 1), t = f - f0, mean = [0, 0, 0];
    M.parts.forEach(function (p, g) {
      var a = f0 * M.g + g, b = f1 * M.g + g, k;
      for (k = 0; k < 3; k++) p.P[k] = (M.pos[a * 3 + k] + (M.pos[b * 3 + k] - M.pos[a * 3 + k]) * t) / 1000;
      for (k = 0; k < 4; k++) p.Q[k] = (M.quat[a * 4 + k] + (M.quat[b * 4 + k] - M.quat[a * 4 + k]) * t) / 32767;
      var ql = Math.hypot(p.Q[0], p.Q[1], p.Q[2], p.Q[3]) || 1; for (k = 0; k < 4; k++) p.Q[k] /= ql;
      var w = qrot(p.Q, p.c); for (k = 0; k < 3; k++) { p.wc[k] = w[k] + p.P[k]; mean[k] += p.wc[k] / M.parts.length; }
    });
    M.parts.forEach(function (p) { for (var k = 0; k < 3; k++) p.dir[k] = p.wc[k] - mean[k]; });
  }

  function initGL() {
    var gl = glC.getContext("webgl", { antialias: true, alpha: true });
    if (!gl) return false;
    var vs = "attribute vec3 aP;attribute vec3 aN;uniform vec4 uQ;uniform vec3 uT;uniform vec3 uC;uniform vec4 uR;uniform vec3 uS;varying vec3 vN;varying float vD;" +
      "vec3 qr(vec4 q,vec3 v){return v+2.0*cross(q.xyz,cross(q.xyz,v)+q.w*v);}" +
      "vec3 vw(vec3 w){float x1=w.x*uR.x-w.y*uR.y;float y1=w.x*uR.y+w.y*uR.x;return vec3(x1,y1*uR.z-w.z*uR.w,y1*uR.w+w.z*uR.z);}" +
      "void main(){vec3 w=qr(uQ,aP)+uT-uC;vec3 v=vw(w);vN=vw(qr(uQ,aN));vD=v.y;gl_Position=vec4(v.x*uS.x,v.z*uS.y,v.y*uS.z,1.0);}";
    var fs = "precision mediump float;varying vec3 vN;varying float vD;uniform vec3 uCol;uniform float uA;" +
      "void main(){vec3 n=normalize(vN);vec3 nv=vec3(n.x,n.z,-n.y);float d1=abs(dot(nv,normalize(vec3(-0.4,0.6,0.7))));float d2=abs(dot(nv,vec3(0.0,0.0,1.0)));" +
      "vec3 nm=0.5+0.5*vec3(nv.x,nv.y,abs(nv.z));" +  // normal-map coloring: blue to teal to green, like the turntables
      "float l=0.78+0.32*d1;float fog=clamp(0.95-vD*0.2,0.72,1.0);" +
      "gl_FragColor=vec4(min(nm*l*fog*uCol,vec3(1.0))*uA,uA);}";
    function sh(t, s) { var x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; }
    var pr;
    try { pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(pr); } catch (e) { return false; }
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return false;
    var L = { aP: gl.getAttribLocation(pr, "aP"), aN: gl.getAttribLocation(pr, "aN") };
    ["uQ", "uT", "uC", "uR", "uS", "uCol", "uA"].forEach(function (u) { L[u] = gl.getUniformLocation(pr, u); });
    M.parts.forEach(function (m) {
      m.vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, m.vb); gl.bufferData(gl.ARRAY_BUFFER, m.v, gl.STATIC_DRAW);
      m.nb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, m.nb); gl.bufferData(gl.ARRAY_BUFFER, m.n, gl.STATIC_DRAW);
      m.ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.f, gl.STATIC_DRAW);
    });
    GL = { gl: gl, pr: pr, L: L };
    return true;
  }

  function project(p) { // world -> canvas px (same orthographic view as the shader)
    var w = glC.width, h = glC.height, s = Math.min(w, h) / (M.extent * (1 + 0.5 * S.ex)) * 1.05;
    var x = p[0] - M.center[0], y = p[1] - M.center[1], z = p[2] - M.center[2];
    var cy = Math.cos(S.yaw), sy = Math.sin(S.yaw), cp = Math.cos(S.pitch), sp = Math.sin(S.pitch);
    var x1 = x * cy - y * sy, y1 = x * sy + y * cy;
    return [w / 2 + x1 * s, h / 2 - (y1 * sp + z * cp) * s, y1 * cp - z * sp];
  }
  function partOffset(p) { var k = S.ex * 0.9; return [p.dir[0] * k, p.dir[1] * k, p.dir[2] * k]; }

  function render() {
    var gl = GL.gl, L = GL.L;
    fitCanvas(glC);
    gl.viewport(0, 0, glC.width, glC.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(GL.pr);
    var w = glC.width, h = glC.height, s = Math.min(w, h) / (M.extent * (1 + 0.5 * S.ex)) * 1.05;
    gl.uniform3f(L.uC, M.center[0], M.center[1], M.center[2]);
    gl.uniform4f(L.uR, Math.cos(S.yaw), Math.sin(S.yaw), Math.cos(S.pitch), Math.sin(S.pitch));
    gl.uniform3f(L.uS, s / (w / 2), s / (h / 2), 1 / (M.extent * 1.2));
    var focus = S.pinned || S.hover;
    // opaque parts first, then faded ones (fades are eased per part in loop())
    [false, true].forEach(function (dimPass) {
      M.parts.forEach(function (p) {
        var dim = p.hl < 0.98;
        if (dim !== dimPass) return;
        var o = partOffset(p);
        gl.depthMask(!dim);
        gl.uniform4f(L.uQ, p.Q[1], p.Q[2], p.Q[3], p.Q[0]);
        gl.uniform3f(L.uT, p.P[0] + o[0], p.P[1] + o[1], p.P[2] + o[2]);
        var b = 1 + 0.18 * p.hb; gl.uniform3f(L.uCol, b, b, b);
        gl.uniform1f(L.uA, 0.2 + 0.8 * p.hl);
        gl.bindBuffer(gl.ARRAY_BUFFER, p.vb); gl.enableVertexAttribArray(L.aP); gl.vertexAttribPointer(L.aP, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, p.nb); gl.enableVertexAttribArray(L.aN); gl.vertexAttribPointer(L.aN, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, p.ib); gl.drawElements(gl.TRIANGLES, p.f.length, gl.UNSIGNED_SHORT, 0);
      });
    });
    gl.depthMask(true);
    nameEl.textContent = focus ? groups[focus].label : "Hover or pick a bone";
    chips.forEach(function (c) { c.classList.toggle("on", c.getAttribute("data-group") === focus); c.setAttribute("aria-pressed", c.getAttribute("data-group") === S.pinned ? "true" : "false"); });
  }

  function loop(ts) {
    if (!S.visible) { S.last = 0; return; }
    var dt = S.last ? Math.min(0.05, (ts - S.last) / 1000) : 0; S.last = ts;
    var still = !!ptr;   // hold everything still while the pointer is over the bones, so hovering is steady
    if (S.auto && !drag && !still) {
      S.yaw += dt * 0.2;
      S.frame = (S.frame + dt * 75 * 0.5) % (M.n - 1);   // replay the run at half speed
      setPose(S.frame);
    }
    if (S.drift && S.auto && !still) {
      S.clock += dt;
      S.exTarget = 0.5 - 0.5 * Math.cos(S.clock * 2 * Math.PI / 12);   // assembled -> exploded -> assembled every 12 s
      explode.value = S.exTarget.toFixed(2);
    }
    S.ex += (S.exTarget - S.ex) * Math.min(1, dt * 8);
    updateHover(ts);
    var focus = S.pinned || S.hover, ease = Math.min(1, dt * 7);
    M.parts.forEach(function (p) {
      var on = !focus || p.group === focus;
      p.hl += ((on ? 1 : 0) - p.hl) * ease;
      p.hb += ((focus && p.group === focus ? 1 : 0) - p.hb) * ease;
    });
    render();
    requestAnimationFrame(loop);
  }

  // hover picking: distance from the pointer to sample points on each bone, per group
  function groupDistances(cx, cy) {
    var r = glC.getBoundingClientRect(), dpr = glC.width / r.width, x = (cx - r.left) * dpr, y = (cy - r.top) * dpr, d = {};
    M.parts.forEach(function (p) {
      var o = partOffset(p);
      p.smp.forEach(function (i) {
        var w = qrot(p.Q, [p.v[i], p.v[i + 1], p.v[i + 2]]);
        var q = project([w[0] + p.P[0] + o[0], w[1] + p.P[1] + o[1], w[2] + p.P[2] + o[2]]);
        var dd = Math.hypot(q[0] - x, q[1] - y) / dpr;
        if (d[p.group] === undefined || dd < d[p.group]) d[p.group] = dd;
      });
    });
    return d;
  }
  function pick(cx, cy, current) {
    var d = groupDistances(cx, cy), best = null, bd = 1e9;
    Object.keys(d).forEach(function (g) { if (d[g] < bd) { bd = d[g]; best = g; } });
    // hysteresis: keep the current bone unless another is clearly closer
    if (current && d[current] !== undefined && d[current] < 46 && d[current] < bd + 14) return current;
    return bd < 36 ? best : null;
  }
  var ptr = null, cand = null, candT = 0;
  function updateHover(ts) {
    if (!ptr || drag) return;
    var g = pick(ptr.x, ptr.y, S.hover);
    if (g === S.hover) { cand = null; return; }
    if (g !== cand) { cand = g; candT = ts; return; }
    if (ts - candT > (g ? 90 : 220)) { S.hover = g; cand = null; }   // dwell before switching; a little longer before clearing
  }
  var drag = null;
  glC.addEventListener("pointerdown", function (e) { drag = { x: e.clientX, y: e.clientY, yaw: S.yaw, pitch: S.pitch, moved: false }; glC.setPointerCapture(e.pointerId); });
  glC.addEventListener("pointermove", function (e) {
    if (!M) return;
    if (drag) {
      if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 3) drag.moved = true;
      S.yaw = drag.yaw + (e.clientX - drag.x) * 0.01;
      S.pitch = Math.max(-1.4, Math.min(1.4, drag.pitch + (e.clientY - drag.y) * 0.01));
    } else ptr = { x: e.clientX, y: e.clientY };
  });
  glC.addEventListener("pointerup", function (e) {
    if (drag && !drag.moved && M) { var g = pick(e.clientX, e.clientY, S.hover); S.pinned = S.pinned === g ? null : g; }
    drag = null;
  });
  glC.addEventListener("pointerleave", function () { ptr = null; cand = null; S.hover = null; });
  chips.forEach(function (c) {
    c.addEventListener("click", function () { var g = c.getAttribute("data-group"); S.pinned = S.pinned === g ? null : g; });
    c.addEventListener("mouseenter", function () { S.hover = c.getAttribute("data-group"); });
    c.addEventListener("mouseleave", function () { S.hover = null; });
  });
  explode.addEventListener("input", function () { S.drift = false; S.exTarget = parseFloat(explode.value); });
  var spin = root.querySelector("[data-spin]");
  if (spin) spin.addEventListener("click", function () {
    S.auto = !S.auto; if (S.auto) S.drift = true;
    spin.textContent = S.auto ? "Pause" : "Play";
  });
  if (spin && !S.auto) spin.textContent = "Play";

  if ("IntersectionObserver" in window) {
    var started = false;
    new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        S.visible = e.isIntersecting;
        if (e.isIntersecting && !started) { started = true; load(); }
        else if (e.isIntersecting && GL) requestAnimationFrame(loop);
      });
    }, { rootMargin: "200px 0px" }).observe(root);
  } else { S.visible = true; load(); }
})();
