/* Diagrama 3D P–Mx–My · complemento de Excel (panel lateral)
 * Lee el "motor 3D" de cada bloque de 130 filas (columnas DU:NN) y dibuja
 * la superficie de interacción NTC con Plotly. El cálculo vive en Excel;
 * este panel solo lee y dibuja. */
(function () {
  "use strict";

  var BLOCK = 130;
  // Direcciones del bloque 1 (se desplazan 130 filas por bloque)
  var A = {
    tag: "DU2", th: "HP3:IN3", kd: "HO4:HO45",
    P: "HP4:IN45", Mx: "HP46:IN87", My: "HP88:IN129",
    combos: "EM4:ET12", params: "DV4:DV38", num: "I4", norma: "AQ5",
    bars: "AN30:AQ105", view: "AI76:AI81"
  };

  var C = {
    ink: "#0f172a", ink2: "#475569", ink3: "#94a3b8", line: "#e2e8f0",
    blue: "#2563eb", navy: "#1e3a8a", ok: "#16a34a", bad: "#dc2626", amber: "#f59e0b", gray: "#94a3b8"
  };
  var FONT = { family: "Segoe UI, system-ui, sans-serif", size: 11, color: C.ink2 };

  var state = {
    model: null, block: -1, sel: -1, pcut: NaN, inExcel: false,
    loadSeq: 0, spinning: false, tab: "t3d", demo: null
  };

  function $(id) { return document.getElementById(id); }
  function num(v) { return (typeof v === "number" && isFinite(v)) ? v : NaN; }
  function fmt(v, d) { return isFinite(v) ? v.toFixed(d) : "—"; }
  function shift(addr, k) {
    return addr.replace(/([A-Z]+)(\d+)/g, function (m, c, r) { return c + (parseInt(r, 10) + BLOCK * k); });
  }
  function msg(text, isErr) { var el = $("msg"); el.textContent = text || ""; el.className = "msg" + (isErr ? " err" : ""); }
  function debounce(fn, ms) { var t; return function () { var a = arguments; clearTimeout(t); t = setTimeout(function () { fn.apply(null, a); }, ms); }; }

  // ------------------------------------------------------------------ modelo
  function buildModel(raw) {
    var tag = String((raw.tag && raw.tag[0] && raw.tag[0][0]) || "");
    if (tag.indexOf("MOTOR 3D") !== 0) { var e = new Error("NOENGINE"); e.code = "NOENGINE"; throw e; }
    var prm = raw.params.map(function (r) { return r[0]; });
    var nameRaw = raw.num[0][0];
    var name = (typeof nameRaw === "number") ? ("C-" + nameRaw) : (String(nameRaw || "").trim() || ("C-" + (raw.block + 1)));
    var combos = [];
    raw.combos.forEach(function (r, i) {
      var c = { i: i, name: String(r[0] == null ? "" : r[0]).trim(), P: num(r[1]), Mx: num(r[2]), My: num(r[3]),
        dc: num(r[4]), estado: String(r[5] || ""), crit: (r[6] === 1 || r[6] === true) };
      if (c.name !== "" && isFinite(c.P) && isFinite(c.Mx) && isFinite(c.My)) combos.push(c);
    });
    var bars = [];
    raw.bars.forEach(function (r) { var b = { x: num(r[0]), y: num(r[1]), a: num(r[3]) }; if (isFinite(b.x) && isFinite(b.y) && b.a > 0) bars.push(b); });
    var m = {
      name: name, norma: String(raw.norma[0][0] || ""), block: raw.block,
      b: num(prm[0]), h: num(prm[1]), fc: num(prm[3]), fy: num(prm[4]),
      Pmax: num(prm[13]), Pmin: num(prm[14]), valid: prm[15] === true, Rmax: num(prm[16]),
      critName: String(prm[30] || ""), dcMax: num(prm[31]),
      th: raw.th[0].map(num),
      P: raw.P.map(function (r) { return r.map(num); }),
      MX: raw.Mx.map(function (r) { return r.map(num); }),
      MY: raw.My.map(function (r) { return r.map(num); }),
      combos: combos, bars: bars
    };
    m.crit = null;
    combos.forEach(function (c) { if (c.crit) m.crit = c; });
    m.ok = isFinite(m.Pmax) && isFinite(m.Pmin) && isFinite(m.Rmax) && m.Rmax > 0 && m.P.every(function (r) { return r.every(isFinite); });
    if (m.ok) buildSurface(m);
    return m;
  }

  // Superficie completa 360° a partir del primer cuadrante (sección doblemente simétrica)
  function buildSurface(m) {
    var nr = m.P.length, nq = m.th.length - 1, cols = [], j;
    for (j = 0; j <= nq; j++) cols.push([j, 1, 1]);        // +My → +Mx
    for (j = nq - 1; j >= 0; j--) cols.push([j, 1, -1]);   // +Mx → −My
    for (j = 1; j <= nq; j++) cols.push([j, -1, -1]);      // −My → −Mx
    for (j = nq - 1; j >= 0; j--) cols.push([j, -1, 1]);   // −Mx → +My
    var X = [], Y = [], Z = [], R = [];
    for (var i = 0; i < nr; i++) {
      var xr = [], yr = [], zr = [], rr = [];
      cols.forEach(function (c) {
        var x = m.MX[i][c[0]] * c[1], y = m.MY[i][c[0]] * c[2];
        xr.push(x); yr.push(y); zr.push(m.P[i][c[0]]); rr.push(Math.sqrt(x * x + y * y));
      });
      X.push(xr); Y.push(yr); Z.push(zr); R.push(rr);
    }
    m.S = { X: X, Y: Y, Z: Z, R: R, nr: nr, nc: cols.length };
  }

  // Contorno Mx–My a P constante (cerrado)
  function contourAt(m, p) {
    if (!m.S || !(p > m.Pmin && p < m.Pmax)) return null;
    var S = m.S, xs = [], ys = [];
    for (var c = 0; c < S.nc; c++) {
      var best = null, br = -1;
      for (var i = 0; i < S.nr - 1; i++) {
        var a = S.Z[i][c], b = S.Z[i + 1][c];
        if ((a - p) * (b - p) <= 0 && a !== b) {
          var t = (p - a) / (b - a);
          var x = S.X[i][c] + t * (S.X[i + 1][c] - S.X[i][c]);
          var y = S.Y[i][c] + t * (S.Y[i + 1][c] - S.Y[i][c]);
          var r = x * x + y * y;
          if (r > br) { br = r; best = [x, y]; }
        }
      }
      if (best) { xs.push(best[0]); ys.push(best[1]); }
    }
    return xs.length > 3 ? { x: xs, y: ys } : null;
  }

  // Curva P–M en la dirección phi (rad, desde +Mx, primer cuadrante)
  function meridianAt(m, phi) {
    var Ms = [], Ps = [], nq = m.th.length - 1;
    for (var i = 0; i < m.P.length; i++) {
      var found = null;
      for (var j = 0; j < nq; j++) {
        var x1 = m.MX[i][j], y1 = m.MY[i][j], x2 = m.MX[i][j + 1], y2 = m.MY[i][j + 1];
        var r1 = Math.hypot(x1, y1), r2 = Math.hypot(x2, y2);
        if (r1 < 1e-9 || r2 < 1e-9) continue;
        var a1 = Math.atan2(y1, x1), a2 = Math.atan2(y2, x2);
        var lo = Math.min(a1, a2), hi = Math.max(a1, a2);
        if (phi >= lo - 1e-9 && phi <= hi + 1e-9) {
          var w = (a2 === a1) ? 0 : (phi - a1) / (a2 - a1);
          found = [r1 + w * (r2 - r1), m.P[i][j] + w * (m.P[i][j + 1] - m.P[i][j])];
          break;
        }
      }
      if (!found) found = [0, m.P[i][0]];
      Ms.push(found[0]); Ps.push(found[1]);
    }
    return { M: Ms, P: Ps };
  }

  function phiOf(c) { return Math.atan2(Math.abs(c.My), Math.abs(c.Mx)); }
  function statusOf(c) { return !isFinite(c.dc) ? "na" : (c.dc <= 1 ? "ok" : "bad"); }
  function colorOf(c) { var s = statusOf(c); return s === "ok" ? C.ok : (s === "bad" ? C.bad : C.gray); }
  function selCombo() { var m = state.model; if (!m) return null; return m.combos.filter(function (c) { return c.i === state.sel; })[0] || m.crit || m.combos[0] || null; }

  // ------------------------------------------------------------------ dibujo 3D
  function axisRange(m) {
    var r = m.Rmax;
    m.combos.forEach(function (c) { r = Math.max(r, Math.abs(c.Mx), Math.abs(c.My)); });
    r *= 1.12;
    var zlo = m.Pmin, zhi = m.Pmax;
    m.combos.forEach(function (c) { zlo = Math.min(zlo, c.P); zhi = Math.max(zhi, c.P); });
    var pad = 0.06 * (zhi - zlo);
    return { r: r, z: [zlo - pad, zhi + pad] };
  }

  var CAMS = {
    iso: { eye: { x: 1.55, y: -1.55, z: 0.85 }, up: { x: 0, y: 0, z: 1 }, center: { x: 0, y: 0, z: -0.05 } },
    px: { eye: { x: 0.001, y: -2.4, z: 0.05 }, up: { x: 0, y: 0, z: 1 }, center: { x: 0, y: 0, z: 0 } },
    py: { eye: { x: 2.4, y: 0.001, z: 0.05 }, up: { x: 0, y: 0, z: 1 }, center: { x: 0, y: 0, z: 0 } },
    top: { eye: { x: 0, y: -0.001, z: 2.6 }, up: { x: 0, y: 1, z: 0 }, center: { x: 0, y: 0, z: 0 } }
  };

  function surfaceColors(mode) {
    if (mode === "mono") return [[0, "#3b82f6"], [1, "#3b82f6"]];
    if (mode === "m") return [[0, "#e0f2fe"], [0.5, "#38bdf8"], [1, "#0c4a6e"]];
    return [[0, "#1e3a8a"], [0.35, "#3b82f6"], [0.7, "#93c5fd"], [1, "#eff6ff"]];
  }

  function render3d() {
    var m = state.model, gd = $("plot3d");
    if (!m || !m.ok) { Plotly.purge(gd); return; }
    var S = m.S, ar = axisRange(m), traces = [];
    var mode = $("optColor").value, op = parseFloat($("optOpacity").value);
    traces.push({
      type: "surface", x: S.X, y: S.Y, z: S.Z, name: "Superficie",
      surfacecolor: mode === "m" ? S.R : S.Z, colorscale: surfaceColors(mode), showscale: false,
      opacity: op,
      lighting: { ambient: 0.62, diffuse: 0.65, specular: 0.25, roughness: 0.55, fresnel: 0.15 },
      lightposition: { x: 1200, y: -1500, z: 2500 },
      contours: {
        z: { show: $("optRings").checked, start: m.Pmin, end: m.Pmax, size: (m.Pmax - m.Pmin) / 17, color: "rgba(30,58,138,0.55)", width: 1,
             highlight: true, highlightcolor: C.amber, highlightwidth: 4 },
        x: { highlight: false }, y: { highlight: false }
      },
      hovertemplate: "Mx %{x:.2f} tf·m<br>My %{y:.2f} tf·m<br>P %{z:.1f} tf<extra>Superficie</extra>"
    });
    if ($("optMesh").checked) {
      var mx = [], my = [], mz = [];
      for (var c = 0; c < S.nc - 1; c += 2) {
        for (var i = 0; i < S.nr; i++) { mx.push(S.X[i][c]); my.push(S.Y[i][c]); mz.push(S.Z[i][c]); }
        mx.push(null); my.push(null); mz.push(null);
      }
      traces.push({ type: "scatter3d", mode: "lines", x: mx, y: my, z: mz, hoverinfo: "skip", showlegend: false,
        line: { color: "rgba(30,64,175,0.35)", width: 1.5 } });
    }
    if ($("optCut").checked) {
      var ct = contourAt(m, state.pcut);
      if (ct) {
        traces.push({ type: "scatter3d", mode: "lines", name: "Corte P = " + fmt(state.pcut, 1) + " tf",
          x: ct.x.concat([ct.x[0]]), y: ct.y.concat([ct.y[0]]), z: ct.x.concat([0]).map(function () { return state.pcut; }),
          line: { color: C.amber, width: 7 }, hoverinfo: "skip" });
      }
    }
    var sel = selCombo();
    var rays = m.combos.filter(function (c) { return isFinite(c.dc) && c.dc > 0 && ($("optRays").checked || c === sel); });
    rays.forEach(function (c) {
      var k = 1 / c.dc, isSel = (c === sel);
      traces.push({ type: "scatter3d", mode: "lines", showlegend: false, hoverinfo: "skip",
        x: [0, c.Mx * k, c.Mx], y: [0, c.My * k, c.My], z: [0, c.P * k, c.P],
        line: { color: isSel ? C.ink : "rgba(15,23,42,0.35)", width: isSel ? 4 : 2, dash: "dash" } });
      traces.push({ type: "scatter3d", mode: "markers", showlegend: false,
        x: [c.Mx * k], y: [c.My * k], z: [c.P * k],
        marker: { symbol: "circle-open", size: isSel ? 5 : 3, color: "#334155", line: { color: "#334155", width: 2 } },
        hovertemplate: "Capacidad en la dirección de " + c.name + "<br>P %{z:.1f} tf · Mx %{x:.2f} · My %{y:.2f}<extra></extra>" });
    });
    var groups = [["ok", "Cumple", C.ok], ["bad", "No cumple", C.bad], ["na", "Sin D/C", C.gray]];
    var showLbl = $("optLabels").checked;
    groups.forEach(function (g) {
      var pts = m.combos.filter(function (c) { return statusOf(c) === g[0]; });
      if (!pts.length) return;
      traces.push({ type: "scatter3d", mode: showLbl ? "markers+text" : "markers", name: g[1],
        x: pts.map(function (c) { return c.Mx; }), y: pts.map(function (c) { return c.My; }), z: pts.map(function (c) { return c.P; }),
        text: pts.map(function (c) { return c.name + "  " + fmt(c.dc, 2); }), textposition: "top center",
        textfont: { size: 10, color: C.ink, family: FONT.family },
        customdata: pts.map(function (c) { return [c.name, fmt(c.dc, 3)]; }),
        marker: { size: pts.map(function (c) { return c === sel ? 9 : 6; }), color: g[2],
                  line: { color: pts.map(function (c) { return c.crit ? C.amber : "#ffffff"; }), width: pts.map(function (c) { return c.crit ? 3 : 1; }) } },
        hovertemplate: "<b>%{customdata[0]}</b><br>Pu %{z:.2f} tf<br>Mx %{x:.2f} tf·m<br>My %{y:.2f} tf·m<br>D/C %{customdata[1]}<extra></extra>" });
    });
    traces.push({ type: "scatter3d", mode: "markers+text", showlegend: false, hoverinfo: "skip",
      x: [0, 0], y: [0, 0], z: [m.Pmax, m.Pmin], text: ["Pmáx " + fmt(m.Pmax, 1), "Pmín " + fmt(m.Pmin, 1)],
      textposition: ["top center", "bottom center"], textfont: { size: 10, color: C.ink2 },
      marker: { size: 3, color: C.ink } });
    var axis = function (title, rng) {
      return { title: { text: title, font: { size: state.content ? 12 : 11, color: state.content ? C.ink : C.ink2 } }, range: rng, gridcolor: C.line, zerolinecolor: "#94a3b8",
        showbackground: true, backgroundcolor: "#f8fafc", tickfont: { size: state.content ? 10 : 9, color: state.content ? C.ink2 : C.ink3 }, showspikes: false };
    };
    var layout = {
      margin: { l: 0, r: 0, t: 0, b: 0 }, paper_bgcolor: "#ffffff", font: FONT, modebar: { orientation: "v", bgcolor: "rgba(255,255,255,0.6)" },
      showlegend: true,
      legend: state.content
        ? { orientation: "h", x: 1, xanchor: "right", y: 1, font: { size: 10 }, bgcolor: "rgba(255,255,255,0.7)" }
        : { orientation: "h", x: 0, y: 1, font: { size: 10 }, bgcolor: "rgba(255,255,255,0.7)" },
      annotations: state.content ? [cornerNote("<b>" + m.name + "</b>  ·  D/C " + fmt(m.dcMax, 2) + (m.crit ? "  ·  manda " + m.crit.name : ""))] : [],
      uirevision: "b" + m.block,
      scene: {
        xaxis: axis("Mx (tf·m)", [-ar.r, ar.r]), yaxis: axis("My (tf·m)", [-ar.r, ar.r]), zaxis: axis("P (tf)", ar.z),
        aspectmode: "manual", aspectratio: { x: 1, y: 1, z: 1.25 }, camera: state.cam || CAMS[state.view || "iso"], dragmode: "orbit"
      }
    };
    Plotly.react(gd, traces, layout, { displaylogo: false, responsive: true, modeBarButtonsToRemove: ["toImage", "resetCameraLastSave3d"] }).then(function () {
      if (gd._d3dHooked || !gd.on) return;
      gd._d3dHooked = true;
      gd.on("plotly_relayout", function (ev) {
        if (!Object.keys(ev || {}).some(function (k) { return k.indexOf("scene.camera") === 0; })) return;
        var cam = gd.layout && gd.layout.scene && gd.layout.scene.camera;
        if (cam) { state.cam = JSON.parse(JSON.stringify(cam)); if (!state.spinning) persistUi(); }
      });
    });
  }

  function cornerNote(html) {
    return { xref: "paper", yref: "paper", x: 0, y: 1, xanchor: "left", yanchor: "top", xshift: 6, yshift: -4, align: "left",
      showarrow: false, text: html, font: { size: 11, color: C.ink }, bgcolor: "rgba(255,255,255,0.75)" };
  }

  // Brújula pequeña (esquina superior derecha) que marca la dirección θ del corte en el plano Mx–My
  function compass(phi) {
    var R = 20, cx = -R - 10, cy = -R - 8, s = [], a = [];
    var base = { xref: "paper", yref: "paper", xsizemode: "pixel", ysizemode: "pixel", xanchor: 1, yanchor: 1 };
    function sh(o) { var r = {}; Object.keys(base).forEach(function (k) { r[k] = base[k]; }); Object.keys(o).forEach(function (k) { r[k] = o[k]; }); return r; }
    s.push(sh({ type: "circle", x0: cx - R, x1: cx + R, y0: cy - R, y1: cy + R, line: { color: "#cbd5e1", width: 1 }, fillcolor: "rgba(255,255,255,0.85)" }));
    s.push(sh({ type: "line", x0: cx - R, x1: cx + R, y0: cy, y1: cy, line: { color: "#cbd5e1", width: 1 } }));
    s.push(sh({ type: "line", x0: cx, x1: cx, y0: cy - R, y1: cy + R, line: { color: "#cbd5e1", width: 1 } }));
    s.push(sh({ type: "line", x0: cx, y0: cy, x1: cx + R * Math.cos(phi), y1: cy + R * Math.sin(phi), line: { color: C.blue, width: 2.5 } }));
    var an = { xref: "paper", yref: "paper", x: 1, y: 1, showarrow: false, font: { size: 9, color: C.ink3 } };
    function at(o) { var r = {}; Object.keys(an).forEach(function (k) { r[k] = an[k]; }); Object.keys(o).forEach(function (k) { r[k] = o[k]; }); return r; }
    a.push(at({ text: "Mx", xshift: cx + R + 9, yshift: cy }));
    a.push(at({ text: "My", xshift: cx, yshift: cy + R + 7 }));
    a.push(at({ text: "θ " + fmt(phi * 180 / Math.PI, 1) + "°", xshift: cx, yshift: cy - R - 8, font: { size: 10, color: C.blue } }));
    return { shapes: s, annotations: a };
  }

  // ------------------------------------------------------------------ P–M
  function renderPM() {
    var m = state.model, gd = $("plotpm"), c = selCombo();
    if (!m || !m.ok || !c) { Plotly.purge(gd); return; }
    var phi = phiOf(c), mer = meridianAt(m, phi);
    var xs = mer.M.slice(), ys = mer.P.slice();
    for (var i = mer.M.length - 1; i >= 0; i--) { xs.push(-mer.M[i]); ys.push(mer.P[i]); }
    var Mr = Math.hypot(c.Mx, c.My), traces = [];
    traces.push({ x: xs, y: ys, mode: "lines", name: "Resistencia (NTC)", fill: "toself", fillcolor: "rgba(37,99,235,0.10)",
      line: { color: C.blue, width: 2.5 }, hovertemplate: "M %{x:.2f} tf·m<br>P %{y:.1f} tf<extra></extra>" });
    m.combos.forEach(function (o) {
      if (o === c) return;
      traces.push({ x: [Math.hypot(o.Mx, o.My)], y: [o.P], mode: "markers", showlegend: false,
        marker: { size: 7, color: "rgba(148,163,184,0.25)", line: { color: C.gray, width: 1 } },
        hovertemplate: "<b>" + o.name + "</b> (otra dirección)<br>M %{x:.2f} · P %{y:.2f}<extra></extra>" });
    });
    if (isFinite(c.dc) && c.dc > 0) {
      traces.push({ x: [0, Mr / c.dc, Mr], y: [0, c.P / c.dc, c.P], mode: "lines", name: "Rayo D/C", line: { color: C.ink, dash: "dash", width: 1.5 }, hoverinfo: "skip" });
      traces.push({ x: [Mr / c.dc], y: [c.P / c.dc], mode: "markers", name: "Capacidad", marker: { symbol: "circle-open", size: 11, color: "#334155", line: { color: "#334155", width: 2 } },
        hovertemplate: "Capacidad<br>M %{x:.2f} · P %{y:.2f}<extra></extra>" });
    }
    traces.push({ x: [Mr], y: [c.P], mode: "markers+text", name: c.name, text: [c.name + "  D/C " + fmt(c.dc, 2)], textposition: "top left",
      textfont: { size: state.content ? 12 : 11, color: C.ink },
      marker: { size: 12, color: colorOf(c), line: { color: c.crit ? C.amber : "#fff", width: c.crit ? 3 : 1.5 } },
      hovertemplate: "<b>" + c.name + "</b><br>M %{x:.2f} tf·m<br>P %{y:.2f} tf<extra></extra>" });
    var deg = phi * 180 / Math.PI;
    $("pmHint").textContent = c.name + " · dirección del momento " + fmt(deg, 1) + "° desde Mx · M = √(Mx² + My²)";
    var cp = compass(phi);
    var note = cornerNote((state.content ? "<b>" + m.name + "</b>  ·  " : "") + "<b>" + c.name + "</b>" + (c.crit ? " (manda)" : "") +
      "  ·  D/C " + fmt(c.dc, 2) + "<br>Corte a θ = " + fmt(deg, 1) + "° desde Mx  ·  M = √(Mx² + My²)");
    Plotly.react(gd, traces, {
      margin: state.content ? { l: 54, r: 14, t: 46, b: 40 } : { l: 52, r: 14, t: 46, b: 70 },
      font: state.content ? { family: FONT.family, size: 12, color: C.ink } : FONT, paper_bgcolor: "#fff", plot_bgcolor: "#fff",
      showlegend: !state.content, legend: { orientation: "h", y: -0.26, font: { size: 10 } },
      annotations: [note].concat(cp.annotations), shapes: cp.shapes,
      xaxis: { title: { text: "M resultante a θ = " + fmt(deg, 1) + "° (tf·m)" }, zeroline: true, zerolinecolor: "#64748b", gridcolor: C.line, linecolor: "#94a3b8" },
      yaxis: { title: { text: "P (tf)" }, zeroline: true, zerolinecolor: "#64748b", gridcolor: C.line, linecolor: "#94a3b8" },
      uirevision: "pm" + m.block + "_" + c.i
    }, { displaylogo: false, responsive: true });
  }

  // ------------------------------------------------------------------ Mx–My
  function renderMM() {
    var m = state.model, gd = $("plotmm");
    if (!m || !m.ok) { Plotly.purge(gd); return; }
    var traces = [], ct = contourAt(m, state.pcut), sel = selCombo();
    if (ct) traces.push({ x: ct.x.concat([ct.x[0]]), y: ct.y.concat([ct.y[0]]), mode: "lines", name: "Resistencia a P = " + fmt(state.pcut, 1) + " tf",
      fill: "toself", fillcolor: "rgba(245,158,11,0.10)", line: { color: C.amber, width: 2.5 },
      hovertemplate: "Mx %{x:.2f}<br>My %{y:.2f}<extra></extra>" });
    m.combos.forEach(function (c) {
      var isSel = (c === sel);
      traces.push({ x: [c.Mx], y: [c.My], mode: "markers+text", showlegend: false, text: [c.name], textposition: "top center",
        textfont: { size: 10, color: isSel ? C.ink : C.ink3 },
        marker: { size: isSel ? 12 : 8, color: colorOf(c), opacity: isSel ? 1 : 0.55, line: { color: c.crit ? C.amber : "#fff", width: c.crit ? 3 : 1 } },
        hovertemplate: "<b>" + c.name + "</b><br>Pu " + fmt(c.P, 2) + " tf<br>Mx %{x:.2f} · My %{y:.2f}<br>D/C " + fmt(c.dc, 3) + "<extra></extra>" });
    });
    Plotly.react(gd, traces, {
      margin: { l: 48, r: 14, t: state.content ? 30 : 10, b: 42 },
      font: state.content ? { family: FONT.family, size: 12, color: C.ink } : FONT, paper_bgcolor: "#fff", plot_bgcolor: "#fff",
      showlegend: !state.content, legend: { orientation: "h", y: -0.18, font: { size: 10 } },
      annotations: state.content ? [cornerNote("<b>" + m.name + "</b>  ·  corte Mx–My a P = " + fmt(state.pcut, 1) + " tf")] : [],
      xaxis: { title: { text: "Mx (tf·m)" }, zerolinecolor: "#94a3b8", gridcolor: C.line },
      yaxis: { title: { text: "My (tf·m)" }, zerolinecolor: "#94a3b8", gridcolor: C.line, scaleanchor: "x", scaleratio: 1 },
      uirevision: "mm" + m.block
    }, { displaylogo: false, responsive: true });
  }

  // ------------------------------------------------------------------ cabecera, tabla, croquis
  function renderHeader() {
    var m = state.model;
    if (!m) return;
    $("colName").textContent = m.name;
    $("colSub").textContent = fmt(m.b, 0) + " × " + fmt(m.h, 0) + " cm · f'c " + fmt(m.fc, 0) + " · fy " + fmt(m.fy, 0) + " kgf/cm² · " + m.norma;
    $("sheetInfo").textContent = "Diagrama de interacción · bloque " + (m.block + 1);
    var chip = $("statusChip");
    if (isFinite(m.dcMax)) { chip.textContent = m.dcMax <= 1 ? "CUMPLE" : "NO CUMPLE"; chip.className = "status " + (m.dcMax <= 1 ? "ok" : "bad"); }
    else { chip.textContent = "REVISAR DATOS"; chip.className = "status"; }
    $("kDc").textContent = fmt(m.dcMax, 2);
    $("kCrit").textContent = m.critName || "—";
    $("kPmax").textContent = fmt(m.Pmax, 1) + " tf";
    $("kPmin").textContent = fmt(m.Pmin, 1) + " tf";
    renderCroquis(m);
  }

  function renderCroquis(m) {
    var svg = $("croquis");
    if (!(m.b > 0 && m.h > 0)) { svg.innerHTML = ""; return; }
    var s = 80 / Math.max(m.b, m.h), w = m.b * s, h = m.h * s, x0 = 50 - w / 2, y0 = 50 - h / 2;
    var html = '<rect x="' + x0 + '" y="' + y0 + '" width="' + w + '" height="' + h + '" rx="2" fill="#e2e8f0" stroke="#64748b" stroke-width="1"/>';
    m.bars.forEach(function (b) {
      var r = Math.max(1.6, Math.sqrt(b.a / Math.PI) * s);
      html += '<circle cx="' + (50 + b.x * s) + '" cy="' + (50 - b.y * s) + '" r="' + r + '" fill="#1e3a8a"/>';
    });
    svg.innerHTML = html;
  }

  function renderTable() {
    var m = state.model, tb = $("combTable").tBodies[0], sel = selCombo();
    tb.innerHTML = "";
    if (!m) return;
    m.combos.forEach(function (c) {
      var tr = document.createElement("tr");
      if (c === sel) tr.className = "sel";
      var st = statusOf(c);
      tr.innerHTML = "<td>" + escapeHtml(c.name) + (c.crit ? '<span class="crit-dot" title="Crítica"></span>' : "") + "</td>" +
        "<td>" + fmt(c.P, 2) + "</td><td>" + fmt(c.Mx, 2) + "</td><td>" + fmt(c.My, 2) + "</td>" +
        '<td><span class="dc ' + (st === "na" ? "" : st) + '">' + fmt(c.dc, 2) + "</span></td>";
      tr.addEventListener("click", function () { selectCombo(c.i, true); });
      tb.appendChild(tr);
    });
  }

  function escapeHtml(s) { return String(s).replace(/[&<>"']/g, function (ch) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]; }); }

  function setSlider() {
    var m = state.model, sl = $("pSlider");
    if (!m || !m.ok) return;
    var lo = m.Pmin + 0.002 * (m.Pmax - m.Pmin), hi = m.Pmax - 0.002 * (m.Pmax - m.Pmin);
    if (!(state.pcut > lo && state.pcut < hi)) state.pcut = Math.min(hi, Math.max(lo, isFinite(state.pcut) ? state.pcut : (lo + hi) / 2));
    sl.min = lo; sl.max = hi; sl.step = (hi - lo) / 1000; sl.value = state.pcut;
    $("pVal").textContent = fmt(state.pcut, 1) + " tf";
  }

  function renderAll() {
    renderHeader(); renderTable(); setSlider();
    var m = state.model;
    if (m && !m.ok) msg("Los datos de esta columna no están completos o no son válidos (revisa geometría, armado y separación).", true);
    renderTab();
  }
  function renderTab() {
    if (state.tab === "t3d") render3d();
    else if (state.tab === "tpm") renderPM();
    else renderMM();
  }

  function selectCombo(i, movePcut) {
    state.sel = i;
    var c = selCombo();
    if (movePcut && c) state.pcut = c.P;
    renderTable(); setSlider(); renderTab();
  }

  // ------------------------------------------------------------------ Excel
  function sheetOf(ctx) {
    return state.sheetName ? ctx.workbook.worksheets.getItem(state.sheetName) : ctx.workbook.worksheets.getActiveWorksheet();
  }

  function readBlock(k) {
    return Excel.run(function (ctx) {
      var ws = sheetOf(ctx);
      var rs = {};
      Object.keys(A).forEach(function (key) { rs[key] = ws.getRange(shift(A[key], k)); rs[key].load("values"); });
      return ctx.sync().then(function () {
        var raw = { block: k };
        Object.keys(rs).forEach(function (key) { raw[key] = rs[key].values; });
        return raw;
      });
    });
  }

  function selectedBlock() {
    return Excel.run(function (ctx) {
      var r = ctx.workbook.getSelectedRange();
      r.load("rowIndex");
      return ctx.sync().then(function () { return Math.floor(r.rowIndex / BLOCK); });
    });
  }

  function setRaw(raw) {
    var newBlock = raw.block !== state.block || (raw.sheet || null) !== (state.sheet || null);
    state.sheet = raw.sheet || null;
    try {
      state.model = buildModel(raw);
    } catch (e) {
      state.model = null; state.block = raw.block;
      clearView(e.code === "NOENGINE"
        ? "Este bloque no tiene el motor 3D. Selecciona una celda dentro de una columna (C-1, C-2…) del archivo Columna_20_Diagrama3D_v2."
        : ("No se pudieron leer los datos: " + e.message));
      return;
    }
    state.block = raw.block;
    var m = state.model;
    if (newBlock || !m.combos.some(function (c) { return c.i === state.sel; })) {
      state.sel = m.crit ? m.crit.i : (m.combos[0] ? m.combos[0].i : -1);
      var c = selCombo();
      state.pcut = c ? c.P : (m.Pmax + m.Pmin) / 2;
    }
    if (state.inExcel) msg("");
    tagAutoOpen();
    renderAll();
  }

  function clearView(text) {
    $("colName").textContent = "—"; $("colSub").textContent = "Selecciona una celda dentro de un bloque de columna";
    $("statusChip").textContent = "—"; $("statusChip").className = "status";
    ["kDc", "kCrit", "kPmax", "kPmin"].forEach(function (id) { $(id).textContent = "—"; });
    $("croquis").innerHTML = ""; $("combTable").tBodies[0].innerHTML = "";
    ["plot3d", "plotpm", "plotmm"].forEach(function (id) { Plotly.purge($(id)); });
    msg(text, true);
  }

  function loadBlock(k) {
    var seq = ++state.loadSeq;
    return readBlock(k).then(function (raw) { if (seq === state.loadSeq) setRaw(raw); })
      .catch(function (e) { if (seq === state.loadSeq) clearView("No se pudo leer el bloque: " + (e && e.message ? e.message : e)); });
  }

  function refresh(force) {
    return selectedBlock().then(function (k) {
      if (force || k !== state.block) return loadBlock(k);
    }).catch(function () { /* selección múltiple u objeto: ignorar */ });
  }

  var onSelection = debounce(function () { refresh(false); }, 250);
  var onCalculated = debounce(function () { if (state.block >= 0) loadBlock(state.block); }, 450);

  function registerSheetEvents() {
    return Excel.run(function (ctx) {
      var ws = sheetOf(ctx);
      if (ws.onCalculated) ws.onCalculated.add(function () { onCalculated(); return Promise.resolve(); });
      return ctx.sync();
    }).catch(function () { });
  }

  function initExcel() {
    state.inExcel = true;
    Office.context.document.addHandlerAsync(Office.EventType.DocumentSelectionChanged, onSelection);
    Excel.run(function (ctx) {
      ctx.workbook.worksheets.onActivated.add(function () { registerSheetEvents(); state.block = -1; refresh(true); return Promise.resolve(); });
      return ctx.sync();
    }).catch(function () { });
    registerSheetEvents();
    refresh(true);
  }

  function insertImage() {
    var gd = currentPlot();
    if (!gd || !gd.data) { msg("No hay diagrama para insertar.", true); return; }
    if (!state.inExcel) { msg("En el visor web no hay hoja de Excel; usa Descargar PNG.", true); return; }
    if (!Office.context.requirements.isSetSupported("ExcelApi", "1.9")) { msg("Tu versión de Excel no permite insertar imágenes desde complementos; usa Descargar PNG.", true); return; }
    msg("Generando imagen…");
    Plotly.toImage(gd, { format: "png", width: 1200, height: 1000 }).then(function (url) {
      var b64 = url.split(",")[1];
      return Excel.run(function (ctx) {
        var ws = ctx.workbook.worksheets.getActiveWorksheet();
        var sel = ctx.workbook.getSelectedRange();
        sel.load("left,top");
        return ctx.sync().then(function () {
          var img = ws.shapes.addImage(b64);
          img.name = "Diagrama3D_img_" + (state.model ? state.model.name : "") + "_" + Date.now();
          img.lockAspectRatio = true;
          img.left = sel.left; img.top = sel.top; img.width = 430;
          return ctx.sync();
        });
      });
    }).then(function () { msg("Imagen insertada en la celda seleccionada."); })
      .catch(function (e) { msg("No se pudo insertar la imagen: " + (e && e.message ? e.message : e), true); });
  }

  function currentPlot() { return $(state.tab === "t3d" ? "plot3d" : (state.tab === "tpm" ? "plotpm" : "plotmm")); }

  // ------------------------------------------------------------------ demo (fuera de Excel)
  // Visor web: fuera de Excel se puede abrir el .xlsx que te compartieron; se leen los
  // valores ya calculados que Excel guarda en el archivo (no se recalcula nada).
  var XLSX_URL = "https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js";
  var webSources = [];

  function labelOf(d) {
    var n = d.num && d.num[0] ? d.num[0][0] : "";
    return (typeof n === "number") ? ("C-" + n) : (String(n || "").trim() || ("Bloque " + (d.block + 1)));
  }

  function fillSources(list, caption) {
    webSources = list; state.block = -1; state.sheet = null;
    var sel = $("demoSel");
    sel.innerHTML = "";
    var sheets = {};
    list.forEach(function (d) { sheets[d.sheet] = 1; });
    var multi = Object.keys(sheets).length > 1;
    list.forEach(function (d, i) {
      var o = document.createElement("option");
      o.value = i; o.textContent = (multi ? d.sheet + " · " : "") + labelOf(d);
      sel.appendChild(o);
    });
    $("demoTxt").textContent = caption;
    if (list.length) setRaw(list[0]);
  }

  function loadScript(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement("script");
      s.src = src; s.onload = res; s.onerror = function () { rej(new Error("No se pudo cargar el lector de Excel. Revisa tu conexión a internet.")); };
      document.head.appendChild(s);
    });
  }

  function cellVal(ws, addr) {
    var c = ws[addr];
    if (!c) return "";
    if (c.t === "e") return "#N/A";
    return c.v;
  }
  function rangeVals(ws, ref) {
    var r = XLSX.utils.decode_range(ref), out = [];
    for (var R = r.s.r; R <= r.e.r; R++) {
      var row = [];
      for (var K = r.s.c; K <= r.e.c; K++) row.push(cellVal(ws, XLSX.utils.encode_cell({ r: R, c: K })));
      out.push(row);
    }
    return out;
  }

  function openWorkbookFile(file) {
    msg("Leyendo " + file.name + "… (puede tardar unos segundos)");
    var p = window.XLSX ? Promise.resolve() : loadScript(XLSX_URL);
    p.then(function () { return file.arrayBuffer(); }).then(function (buf) {
      var wb = XLSX.read(buf, { type: "array", cellFormula: false, cellHTML: false, cellText: false, cellStyles: false, cellNF: false });
      var list = [];
      wb.SheetNames.forEach(function (sn) {
        var ws = wb.Sheets[sn];
        if (!ws || !ws["!ref"]) return;
        var maxR = XLSX.utils.decode_range(ws["!ref"]).e.r;
        for (var k = 0; k * BLOCK <= maxR; k++) {
          var t = cellVal(ws, shift(A.tag, k));
          if (typeof t === "string" && t.indexOf("MOTOR 3D") === 0) {
            var raw = { sheet: sn, block: k };
            Object.keys(A).forEach(function (key) { raw[key] = rangeVals(ws, shift(A[key], k)); });
            list.push(raw);
          }
        }
      });
      if (!list.length) throw new Error("Ese archivo no tiene columnas con el motor 3D. Usa Columna_20_Diagrama3D_v2.xlsx o una copia.");
      fillSources(list, file.name + " · " + list.length + " columna" + (list.length === 1 ? "" : "s"));
      msg("Valores tal como se guardaron en Excel. Si cambias datos, guarda el Excel y vuelve a abrirlo aquí.");
    }).catch(function (e) { msg(e && e.message ? e.message : String(e), true); });
  }

  function initWeb() {
    $("demoBar").hidden = false;
    $("demoSel").addEventListener("change", function () { setRaw(webSources[parseInt($("demoSel").value, 10)]); });
    $("fileIn").addEventListener("change", function () { var f = this.files && this.files[0]; if (f) openWorkbookFile(f); this.value = ""; });
    var bar = $("demoBar");
    bar.addEventListener("dragover", function (e) { e.preventDefault(); bar.classList.add("drop"); });
    bar.addEventListener("dragleave", function () { bar.classList.remove("drop"); });
    document.addEventListener("dragover", function (e) { e.preventDefault(); });
    document.addEventListener("drop", function (e) {
      e.preventDefault(); bar.classList.remove("drop");
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) openWorkbookFile(f);
    });
    var data = (window.DEMO_DATA || []).map(function (d) { var o = Object.assign({}, d); o.sheet = o.sheet || "Ejemplo"; return o; });
    if (data.length) fillSources(data, "Ejemplo · abre tu Excel para ver tus columnas");
    else { $("demoTxt").textContent = "Abre el Excel que te compartieron"; clearView(""); }
  }

  // Marca el libro para que el panel se abra solo cada vez que se abra el archivo
  // (en cualquier PC que tenga el complemento instalado). Se guarda al guardar el libro.
  var autoTagged = false;
  function tagAutoOpen() {
    if (autoTagged || !state.inExcel || state.content) return;
    autoTagged = true;
    try {
      var s = Office.context.document.settings;
      if (s.get("Office.AutoShowTaskpaneWithDocument") !== true) {
        s.set("Office.AutoShowTaskpaneWithDocument", true);
        s.saveAsync(function () { });
      }
    } catch (e) { /* sin permisos: ignorar */ }
  }

  // ------------------------------------------------------------------ gráfico dentro de la hoja (complemento de contenido)
  // Cada gráfico guarda en su propia configuración: hoja, bloque, un id y su vista (pestaña,
  // cámara, opciones). Al copiarlo, Excel copia esa configuración. La copia se reconoce porque
  // el original (mismo id) sigue "latiendo" en localStorage al mismo tiempo que ella; entonces
  // toma un id nuevo y se vincula al bloque donde se pegó (la selección) o al siguiente bloque
  // que no tenga un gráfico del mismo tipo.
  var HB_MS = 1200, HB_LIVE = 4000, CHECK_MS = 3000;
  var token = Math.random().toString(36).slice(2) + Date.now().toString(36);
  var hbOn = false, registered = {};

  function newId() { return "g" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); }
  function docKey() { try { return Office.context.document.url || "libro"; } catch (e) { return "libro"; } }
  function hbPrefix() { return "d3d|" + docKey() + "|"; }
  function claimsAll() {
    var out = [], old = [], pre = hbPrefix(), now = Date.now();
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf(pre) === 0) {
          try { var c = JSON.parse(localStorage.getItem(k)); if (now - c.t > 60000) old.push(k); else out.push(c); } catch (e) { old.push(k); }
        }
      }
      old.forEach(function (k) { localStorage.removeItem(k); });
    } catch (e) { }
    return out;
  }
  function liveClaims(filter) {
    var now = Date.now();
    return claimsAll().filter(function (c) { return c.token !== token && now - c.t < HB_LIVE && filter(c); });
  }
  function heartbeat() {
    if (!hbOn || state.block < 0 || !state.sheetName) return;
    try {
      localStorage.setItem(hbPrefix() + token, JSON.stringify({ token: token, id: state.gid, sheet: state.sheetName, block: state.block, tab: state.tab, t: Date.now() }));
    } catch (e) { }
  }

  function settingsSave() { try { Office.context.document.settings.saveAsync(function () { }); } catch (e) { } }
  function saveLink() {
    var s = Office.context.document.settings;
    s.set("d3dSheet", state.sheetName); s.set("d3dBlock", state.block); s.set("d3dId", state.gid);
    settingsSave();
  }

  // Vista de cada gráfico (se guarda con el gráfico y viaja con sus copias)
  function uiState() {
    return { tab: state.tab, view: state.view || "iso", cam: state.cam || null,
      mesh: $("optMesh").checked, rings: $("optRings").checked, labels: $("optLabels").checked,
      rays: $("optRays").checked, cut: $("optCut").checked, color: $("optColor").value, op: $("optOpacity").value };
  }
  var persistUi = debounce(function () {
    if (!state.content) return;
    try { Office.context.document.settings.set("d3dUi", uiState()); settingsSave(); } catch (e) { }
  }, 700);
  function applyUi(v) {
    if (!v) return;
    [["optMesh", "mesh"], ["optRings", "rings"], ["optLabels", "labels"], ["optRays", "rays"], ["optCut", "cut"]].forEach(function (p) {
      if (typeof v[p[1]] === "boolean") $(p[0]).checked = v[p[1]];
    });
    if (v.color) $("optColor").value = v.color;
    if (v.op) $("optOpacity").value = v.op;
    if (v.view) setView(v.view, true);
    state.cam = v.cam || null;
    if (v.tab) setTab(v.tab, true);
  }

  // Lista de bloques con motor 3D de la hoja: [{block, label}]
  function listBlocks() {
    return Excel.run(function (ctx) {
      var ws = sheetOf(ctx), used = ws.getUsedRange(true);
      used.load("rowCount,rowIndex");
      return ctx.sync().then(function () {
        var last = used.rowIndex + used.rowCount;
        var nb = Math.max(1, Math.ceil(last / BLOCK));
        var tags = [], nums = [];
        for (var k = 0; k < nb; k++) {
          var t = ws.getRange(shift(A.tag, k)); t.load("values"); tags.push(t);
          var u = ws.getRange(shift(A.num, k)); u.load("values"); nums.push(u);
        }
        return ctx.sync().then(function () {
          var out = [];
          tags.forEach(function (t, k) {
            var v = String(t.values[0][0] || "");
            if (v.indexOf("MOTOR 3D") === 0) {
              var n = nums[k].values[0][0];
              out.push({ block: k, label: (typeof n === "number") ? ("C-" + n) : (String(n || "").trim() || ("Bloque " + (k + 1))) });
            }
          });
          return out;
        });
      });
    });
  }

  function selectionTarget() {
    return Excel.run(function (ctx) {
      var r = ctx.workbook.getSelectedRange(), ws = ctx.workbook.worksheets.getActiveWorksheet();
      r.load("rowIndex"); ws.load("name");
      return ctx.sync().then(function () { return { sheet: ws.name, block: Math.floor(r.rowIndex / BLOCK) }; });
    });
  }

  function fillLinkSelect(blocks) {
    var sel = $("linkSel");
    if (!sel) return;
    sel.innerHTML = "";
    blocks.forEach(function (b) {
      var o = document.createElement("option"); o.value = b.block; o.textContent = b.label;
      if (b.block === state.block) o.selected = true;
      sel.appendChild(o);
    });
  }

  function linkTo(sheet, k, persist) {
    state.sheetName = sheet; state.block = -1;
    return loadBlock(k).then(function () {
      state.block = k;
      if (persist) saveLink();
      heartbeat();
      if (!registered[sheet]) { registered[sheet] = true; registerSheetEvents(); }
      return listBlocks().then(fillLinkSelect).catch(function () { });
    });
  }

  function freeBlock(sheet, exclude) {
    return listBlocks().then(function (bl) {
      var busy = liveClaims(function (c) { return c.sheet === sheet && c.tab === state.tab; }).map(function (c) { return c.block; });
      var f = bl.filter(function (b) { return b.block !== exclude && busy.indexOf(b.block) < 0; })[0];
      return f ? f.block : exclude;
    });
  }

  function becomeCopy(sh, blk) {
    state.gid = newId();
    return selectionTarget().catch(function () { return null; }).then(function (t) {
      if (t && t.sheet === sh) return t.block;
      return freeBlock(sh, blk);
    }).then(function (k) { hbOn = true; return linkTo(sh, k, true); });
  }

  function initContent() {
    state.inExcel = true; state.content = true;
    document.body.classList.add("content-mode");
    var s = Office.context.document.settings;
    var sh = s.get("d3dSheet"), blk = s.get("d3dBlock"), gid = s.get("d3dId");
    applyUi(s.get("d3dUi"));
    setInterval(heartbeat, HB_MS);
    var sel = $("linkSel");
    if (sel) sel.addEventListener("change", function () { linkTo(state.sheetName, parseInt(sel.value, 10), true); });
    var fail = function (e) { clearView("No se pudo vincular el gráfico: " + (e && e.message ? e.message : e)); };

    if (sh == null || blk == null) {
      // recién insertado: toma el bloque donde está la selección
      state.gid = newId(); hbOn = true;
      selectionTarget().then(function (t) { return linkTo(t.sheet, t.block, true); }).then(persistUi).catch(fail);
      return;
    }
    state.gid = gid || newId();
    var t0 = Date.now();
    var maybeCopy = liveClaims(function (c) { return c.id === state.gid; }).length > 0;
    linkTo(sh, blk, !gid).then(function () {
      if (!maybeCopy) { hbOn = true; heartbeat(); return; }
      // ¿el otro sigue vivo después de que arrancamos? entonces somos una copia
      setTimeout(function () {
        var alive = liveClaims(function (c) { return c.id === state.gid && c.t > t0 + 50; }).length > 0;
        if (alive) becomeCopy(sh, blk).catch(fail); else { hbOn = true; heartbeat(); }
      }, CHECK_MS);
    }).catch(fail);
  }

  // ------------------------------------------------------------------ UI
  function spin() {
    var gd = $("plot3d");
    if (state.spinning) { state.spinning = false; return; }
    if (!gd.data) return;
    state.spinning = true;
    var cam = (gd.layout && gd.layout.scene && gd.layout.scene.camera && gd.layout.scene.camera.eye) ? gd.layout.scene.camera : CAMS[state.view || "iso"];
    if (state.view === "top") cam = CAMS.iso;
    var r = Math.hypot(cam.eye.x, cam.eye.y), z = cam.eye.z, a0 = Math.atan2(cam.eye.y, cam.eye.x), t0 = performance.now();
    function step(t) {
      if (!state.spinning) return;
      var f = (t - t0) / 6000;
      if (f >= 1) { state.spinning = false; f = 1; }
      var a = a0 + 2 * Math.PI * f;
      Plotly.relayout(gd, { "scene.camera.eye": { x: r * Math.cos(a), y: r * Math.sin(a), z: z } });
      if (state.spinning) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  function setTab(name, silent) {
    if (!$(name)) return;
    state.tab = name;
    Array.prototype.forEach.call(document.querySelectorAll(".tab"), function (x) { x.classList.toggle("active", x.getAttribute("data-tab") === name); });
    Array.prototype.forEach.call(document.querySelectorAll(".pane"), function (p) { p.classList.toggle("active", p.id === name); });
    renderTab();
    setTimeout(function () { var gd = currentPlot(); if (gd && gd.data) Plotly.Plots.resize(gd); }, 30);
    if (!silent) { persistUi(); heartbeat(); }
  }
  function setView(name, silent) {
    if (!CAMS[name]) return;
    state.view = name; state.spinning = false; state.cam = null;
    Array.prototype.forEach.call(document.querySelectorAll("#viewSeg button"), function (x) { x.classList.toggle("on", x.getAttribute("data-view") === name); });
    var gd = $("plot3d"); if (gd.data && !silent) Plotly.relayout(gd, { "scene.camera": CAMS[name] });
    if (!silent) persistUi();
  }

  function wireUi() {    Array.prototype.forEach.call(document.querySelectorAll(".tab"), function (b) {
      b.addEventListener("click", function () { setTab(b.getAttribute("data-tab")); });
    });
    Array.prototype.forEach.call(document.querySelectorAll("#viewSeg button"), function (b) {
      b.addEventListener("click", function () { setView(b.getAttribute("data-view")); });
    });
    ["optMesh", "optRings", "optLabels", "optRays", "optCut", "optColor"].forEach(function (id) { $(id).addEventListener("change", function () { render3d(); persistUi(); }); });
    $("optOpacity").addEventListener("input", debounce(function () { var gd = $("plot3d"); if (gd.data) Plotly.restyle(gd, { opacity: parseFloat($("optOpacity").value) }, [0]); persistUi(); }, 60));
    $("pSlider").addEventListener("input", function () {
      state.pcut = parseFloat($("pSlider").value);
      $("pVal").textContent = fmt(state.pcut, 1) + " tf";
      pcutRender();
    });
    $("spinBtn").addEventListener("click", spin);
    $("refreshBtn").addEventListener("click", function () { if (state.content) loadBlock(state.block); else if (state.inExcel) refresh(true); else renderAll(); });
    $("insertBtn").addEventListener("click", insertImage);
    $("pngBtn").addEventListener("click", function () {
      var gd = currentPlot(); if (!gd || !gd.data) return;
      Plotly.downloadImage(gd, { format: "png", width: 1400, height: 1150, filename: (state.model ? state.model.name : "columna") + "_diagrama" });
    });
  }
  var pcutRender = debounce(function () { if (state.tab === "t3d") render3d(); else if (state.tab === "tmm") renderMM(); }, 40);

  function start() {
    wireUi();
    if (typeof Plotly === "undefined") { msg("No se pudo cargar la librería de gráficos (Plotly). Revisa tu conexión a internet.", true); return; }
    if (window.Office && Office.onReady) {
      Office.onReady(function (info) {
        if (info && info.host === Office.HostType.Excel) { if (window.D3D_MODE === "content") initContent(); else initExcel(); } else initWeb();
      });
    } else {
      initWeb();
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
