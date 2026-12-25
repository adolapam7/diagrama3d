/* Superficie de interacción y cortes con el método y el dibujo de DITRIES.
 * - El D/C se mide a P constante: momento actuante entre momento resistente en su dirección.
 * - La excentricidad mínima (0.05h, no menor que 2 cm) se revisa en un eje a la vez.
 * La resistencia sale de la malla que calcula Excel (P, Mx, My por ángulo y profundidad del eje neutro). */
(function (root) {
  "use strict";
  var SIDES = 40, LEVELS = 32, TONES = 7;
  var PAPER = "#FFFFFF", INK = "#1F2D3D", MUTED = "#5F7186", GRID = "#E4EAF1", AXIS = "#8A9BAE",
    WITHIN = "#1C5CAB", BEYOND = "#D03B3B", BLUE = "#2A78D6", FONT = "Segoe UI, system-ui, sans-serif";

  // ---------------------------------------------------------------- resistencia
  // g: { P, Mx, My: [profundidad][ángulo], th: [grados desde el eje de b], Pmax, Pmin }
  function Surface(g) { this.g = g; this.max = g.Pmax; this.min = g.Pmin; this.cache = {}; }
  // Momentos resistentes a P constante para cada ángulo de la malla (primer cuadrante)
  Surface.prototype.slice = function (p) {
    if (this.cache[p]) return this.cache[p];
    var g = this.g, n = g.th.length, x = new Array(n), y = new Array(n);
    for (var j = 0; j < n; j++) {
      x[j] = y[j] = 0;
      if (p <= this.min || p >= this.max) continue;
      for (var i = g.P.length - 2; i >= 0; i--) {
        var a = g.P[i][j], b = g.P[i + 1][j];
        if (!(a < p && b >= p)) continue;
        var t = (p - a) / (b - a);
        x[j] = g.Mx[i][j] + t * (g.Mx[i + 1][j] - g.Mx[i][j]);
        y[j] = g.My[i][j] + t * (g.My[i + 1][j] - g.My[i][j]);
        break;
      }
    }
    return (this.cache[p] = { x: x, y: y });
  };
  // Resistencia a P constante en la dirección de (mx, my)
  Surface.prototype.toward = function (p, mx, my) {
    var u = Math.abs(mx), v = Math.abs(my), size = Math.hypot(u, v), s = this.slice(p), best = 0;
    if (!(size > 0)) { u = 1; v = 0; size = 1; }
    u /= size; v /= size;
    function side(j) { var c = s.x[j] * v - s.y[j] * u; return Math.abs(c) < 1e-7 ? 0 : c; }
    for (var j = 0; j < s.x.length - 1; j++) {
      var a = side(j), b = side(j + 1);
      if (a * b > 0) continue;
      var w = a === b ? 0 : a / (a - b);
      best = Math.max(best, Math.hypot(s.x[j] + w * (s.x[j + 1] - s.x[j]), s.y[j] + w * (s.y[j + 1] - s.y[j])));
      if (a === b) best = Math.max(best, Math.hypot(s.x[j + 1], s.y[j + 1]));
    }
    return { P: p, Mx: best * u * (mx < 0 ? -1 : 1), My: best * v * (my < 0 ? -1 : 1), M: best };
  };
  Surface.prototype.ring = function (p) {
    var s = this.slice(p), th = this.g.th, out = [];
    for (var i = 0; i < SIDES; i++) {
      var a = i * 2 * Math.PI / SIDES, cx = Math.cos(a), cy = Math.sin(a);
      var t = Math.atan2(Math.abs(cx), Math.abs(cy)) * 180 / Math.PI, j = 0;
      while (j < th.length - 2 && th[j + 1] < t) j++;
      var w = Math.min(1, Math.max(0, (t - th[j]) / (th[j + 1] - th[j])));
      out.push({ P: p, Mx: (s.x[j] + w * (s.x[j + 1] - s.x[j])) * (cx < -1e-12 ? -1 : 1), My: (s.y[j] + w * (s.y[j + 1] - s.y[j])) * (cy < -1e-12 ? -1 : 1) });
    }
    return out;
  };
  // Contorno completo a P constante, con todos los ángulos de la malla
  Surface.prototype.outline = function (p) {
    var s = this.slice(p), n = s.x.length, out = [], i;
    function add(j, a, b) { out.push({ P: p, Mx: a * s.x[j], My: b * s.y[j] }); }
    for (i = 0; i < n; i++) add(i, 1, 1);
    for (i = n - 2; i >= 0; i--) add(i, 1, -1);
    for (i = 1; i < n; i++) add(i, -1, -1);
    for (i = n - 2; i > 0; i--) add(i, -1, 1);
    return out;
  };
  // D/C de una demanda. b y h en cm; Mx flexiona h y My flexiona b.
  Surface.prototype.check = function (p, mx, my, b, h) {
    if (p <= this.min) return { dc: p / this.min, Mx: mx, My: my };
    if (p >= this.max) return { dc: p / this.max, Mx: mx, My: my };
    var self = this;
    function one(x, y) {
      var m = Math.hypot(x, y); if (m < 1e-9) return { dc: 0, Mx: x, My: y };
      var r = self.toward(p, x, y).M; return { dc: r > 1e-9 ? m / r : Infinity, Mx: x, My: y };
    }
    var best = one(mx, my);
    if (p > 0) {
      var ex = p * Math.max(2, 0.05 * h) / 100, ey = p * Math.max(2, 0.05 * b) / 100, c;
      if (Math.abs(mx) < ex) { c = one(mx < 0 ? -ex : ex, 0); if (c.dc > best.dc) { best = c; best.min = "Excentricidad mínima Mx"; } }
      if (Math.abs(my) < ey) { c = one(0, my < 0 ? -ey : ey); if (c.dc > best.dc) { best = c; best.min = "Excentricidad mínima My"; } }
    }
    return best;
  };

  // ---------------------------------------------------------------- utilerías de dibujo
  var pen = null;
  function width(text, size, bold) {
    if (!pen) { var c = document.createElement("canvas"); pen = c.getContext && c.getContext("2d"); }
    if (!pen) return text.length * size * .55;
    pen.font = (bold ? "600 " : "") + size + "px " + FONT;
    return pen.measureText(text).width;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function n1(v) { return (Math.round(v * 100) / 100).toString(); }
  function number(v, digits) { return v.toLocaleString("es-MX", { maximumFractionDigits: digits }); }
  function brief(v) { var s = Math.abs(v); return s < 1e-9 ? "0" : s >= 100 ? number(v, 0) : s >= 1 ? number(v, 2) : number(v, 3); }
  function ratio(d) { return isFinite(d.dc) ? d.dc.toLocaleString("es-MX", { minimumFractionDigits: 3, maximumFractionDigits: 3 }) : "∞"; }
  function clamp(v, a, b) { return Math.min(Math.max(v, a), Math.max(a, b)); }
  function ticks(lo, hi, count) {
    var raw = (hi - lo) / Math.max(1, count), out = []; if (!(raw > 0) || !isFinite(raw)) return out;
    var pw = Math.pow(10, Math.floor(Math.log10(raw))), q = raw / pw, st = pw * (q <= 1 ? 1 : q <= 2 ? 2 : q <= 2.5 ? 2.5 : q <= 5 ? 5 : 10);
    for (var i = Math.ceil(lo / st - 1e-9); i * st <= hi + st * 1e-9; i++) out.push(i * st);
    return out;
  }
  function outside(d) { return !(d.dc <= 1 + 1e-9); }
  function cross(a, b, c) { return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x); }

  function Pen() { this.out = []; }
  Pen.prototype = {
    line: function (a, b, color, w, dash) { this.out.push('<line x1="' + n1(a.x) + '" y1="' + n1(a.y) + '" x2="' + n1(b.x) + '" y2="' + n1(b.y) + '" stroke="' + color + '" stroke-width="' + w + '" stroke-linecap="round"' + (dash ? ' stroke-dasharray="' + 4 * w + " " + 3 * w + '"' : "") + "/>"); },
    path: function (d, fill, alpha, stroke, w, rule) { if (d) this.out.push('<path d="' + d + '" fill="' + (fill || "none") + '"' + (fill && alpha < 1 ? ' fill-opacity="' + alpha.toFixed(3) + '"' : "") + (stroke ? ' stroke="' + stroke[0] + '" stroke-opacity="' + stroke[1] + '" stroke-width="' + w + '" stroke-linejoin="round" stroke-linecap="round"' : "") + "/>"); },
    dot: function (c, r, fill, stroke, w) { this.out.push('<circle cx="' + n1(c.x) + '" cy="' + n1(c.y) + '" r="' + r + '" fill="' + (fill || "none") + '"' + (stroke ? ' stroke="' + stroke + '" stroke-width="' + w + '"' : "") + "/>"); },
    box: function (x, y, w, h, r, fill, alpha, stroke) { this.out.push('<rect x="' + n1(x) + '" y="' + n1(y) + '" width="' + n1(w) + '" height="' + n1(h) + '" rx="' + r + '" fill="' + fill + '" fill-opacity="' + alpha + '"' + (stroke ? ' stroke="' + stroke + '"' : "") + "/>"); },
    // x, y: esquina superior izquierda, como en DITRIES
    text: function (s, x, y, size, color, bold, cls) { this.out.push("<text" + (cls ? ' class="' + cls + '"' : "") + ' x="' + n1(x) + '" y="' + n1(y + size * 1.06) + '" font-size="' + size + '" fill="' + color + '"' + (bold ? ' font-weight="600"' : "") + ">" + esc(s) + "</text>"); },
    mark: function (c, out, size) {
      if (!out) { this.dot(c, size, WITHIN, PAPER, 1.5); return; }
      var s = size * 1.35;
      this.out.push('<path d="M' + n1(c.x) + " " + n1(c.y - s) + "L" + n1(c.x + s) + " " + n1(c.y) + "L" + n1(c.x) + " " + n1(c.y + s) + "L" + n1(c.x - s) + " " + n1(c.y) + 'Z" fill="' + BEYOND + '" stroke="' + PAPER + '" stroke-width="1.5" stroke-linejoin="round"/>');
    }
  };
  function poly(points, open) { return points.map(function (p, i) { return (i ? "L" : "M") + n1(p.x) + " " + n1(p.y); }).join("") + (open ? "" : "Z"); }

  // ---------------------------------------------------------------- gráfico
  // modo: 0 superficie, 1 Mx–My a Pu, 2 P–Mx, 3 P–My, 4 P–Mθ
  function Chart(el, mode, events) {
    this.el = el; this.mode = mode; this.on = events || {};
    this.all = true; this.title = ""; this.focus = 0; this.demands = []; this.surface = null;
    this.reset();
    if (el && el.addEventListener && mode != null) this.wire();
  }
  Chart.prototype = {
    reset: function () { this.heading = -.73; this.pitch = .30; this.zoom = 1; this.pan = { x: 0, y: 0 }; this.turned = false; },
    view: function () { return { heading: this.heading, pitch: this.pitch, zoom: this.zoom, pan: this.pan, turned: this.turned }; },
    setView: function (v) { if (!v) return; var self = this; ["heading", "pitch", "zoom"].forEach(function (k) { if (isFinite(v[k])) self[k] = v[k]; }); if (v.pan) this.pan = v.pan; this.turned = !!v.turned; },
    // demands: [{name, P, Mx, My, dc}]; focus: índice de la elegida
    setData: function (surface, demands, focus, title) {
      if (surface !== this.surface) this.rings = null;
      this.surface = surface; this.demands = demands || []; this.focus = Math.max(0, Math.min(focus || 0, this.demands.length - 1));
      this.title = title || ""; this.hover = -1; this.probe = -1; this.draw();
    },
    clear: function () { this.surface = null; this.demands = []; if (this.el) this.el.innerHTML = ""; this.marks = []; this.probes = []; },
    visible: function () {
      var d = this.demands, f = this.focus, self = this, idx = d.map(function (_, i) { return i; });
      if (!d.length) return [];
      if (!this.all) return [f];
      if (this.mode === 1) { var near = .01 * (this.surface.max - this.surface.min); return idx.filter(function (i) { return i === f || Math.abs(d[i].P - d[f].P) <= near; }); }
      if (this.mode === 4) {
        var a = Math.abs(d[f].Mx), b = Math.abs(d[f].My), s = Math.hypot(a, b);
        return idx.filter(function (i) { return i === f || s > 1e-9 && Math.abs(Math.abs(d[i].Mx) * b - Math.abs(d[i].My) * a) <= .03 * s * Math.hypot(d[i].Mx, d[i].My); });
      }
      return idx;
    },
    contact: function (d) {
      var s = this.surface;
      return isFinite(d.dc) && d.dc > 0 && Math.abs(d.Mx) + Math.abs(d.My) > 1e-9 && d.P > s.min && d.P < s.max ? s.toward(d.P, d.Mx, d.My) : null;
    },
    svg: function (w, h) {
      var g = new Pen(), s = this.surface;
      this.w = w; this.h = h; this.marks = []; this.probes = [];
      g.box(0, 0, w, h, 0, PAPER, 1);
      if (!this.rings) { this.rings = []; for (var i = 0; i <= LEVELS; i++) this.rings.push(s.ring(s.min + (s.max - s.min) * i / LEVELS)); }
      if (this.mode === 0) this.drawSurface(g); else this.drawCut(g);
      var m = this.mode === 0 || this.mode === 1 ? "Mx y My" : this.mode === 2 ? "Mx" : this.mode === 3 ? "My" : "Mθ";
      var x = 12;
      if (this.title) { g.text(this.title, x, 7, 12, INK, true); x += width(this.title, 12, true) + 9; }
      g.text(this.mode === 1 ? m + " en t·m" : "P en t · " + m + " en t·m", x, 9, 10.5, MUTED);
      this.legend(g, x + width("P en t · Mx y My en t·m", 10.5));
      var hint = this.mode === 0 ? "Arrastra para girar · rueda para acercar · acerca el mouse a un punto para ver su D/C · doble clic restablece"
        : this.mode === 1 ? "Corte al Pu del punto elegido · haz clic en otro punto del 3D para cambiarlo"
          : this.mode === 4 ? "Corte en la dirección del momento del punto elegido" : "Vista proyectada · el color usa el D/C con los dos momentos";
      if (w < width(hint, 10) + 24) hint = hint.split(" · ").slice(0, 2).join(" · ");
      g.text(hint, 12, h - 18, 10, MUTED, false, "d-hint");
      return '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '" font-family="' + FONT + '" shape-rendering="geometricPrecision">' + g.out.join("") + '<g class="d-over"></g></svg>';
    },
    draw: function () {
      var el = this.el; if (!el || !this.surface) return;
      var w = el.clientWidth, h = el.clientHeight; if (w < 60 || h < 85) return;
      el.innerHTML = this.svg(w, h);
    },
    legend: function (g, used) {
      var d = this.demands, v = this.visible(); if (!v.length) return;
      var out = v.filter(function (i) { return outside(d[i]); }).length, a = "Dentro · " + (v.length - out), b = "Fuera, D/C > 1 · " + out;
      var wa = width(a, 10.5), wb = width(b, 10.5), x = this.w - wa - wb - 52, y = x < used + 10 ? 25 : 9;
      g.mark({ x: x, y: y + 7 }, false, 4); g.text(a, x + 9, y, 10.5, INK);
      x += wa + 25; g.mark({ x: x, y: y + 7 }, true, 4); g.text(b, x + 9, y, 10.5, INK);
    },
    drawSurface: function (g) {
      var self = this, R = this.rings, D = this.demands, L = LEVELS, S = SIDES, vis = this.visible(), used = vis.map(function (i) { return D[i]; });
      function top(f, base) { return used.reduce(function (m, d) { return Math.max(m, Math.abs(f(d))); }, base); }
      var maxX = 1e-6, maxY = 1e-6; R.forEach(function (r) { r.forEach(function (p) { maxX = Math.max(maxX, Math.abs(p.Mx)); maxY = Math.max(maxY, Math.abs(p.My)); }); });
      var kP = top(function (d) { return d.P; }, Math.max(this.surface.max, -this.surface.min)), kx = top(function (d) { return d.Mx; }, maxX), ky = top(function (d) { return d.My; }, maxY);
      if (!this.turned && D.length) {
        // la demanda que manda (la primera) se ve de lado
        var y0 = D[0].My / ky, x0 = D[0].Mx / kx;
        this.heading = Math.abs(x0) + Math.abs(y0) < 1e-9 ? -.73 : .42 - Math.atan2(y0, x0);
      }
      var size = .42 * Math.min(this.w * .9, this.h - 48) * this.zoom, mid = (this.surface.max + this.surface.min) / 2 / kP;
      var c = { x: this.w / 2 + this.pan.x, y: this.h / 2 + 2 + this.pan.y };
      var cs = Math.cos(this.heading), sn = Math.sin(this.heading), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
      function map(p, mx, my) {
        var x = mx / kx, y = my / ky, z = p / kP - mid, right = x * cs - y * sn, depth = x * sn + y * cs;
        return { x: c.x + right * size, y: c.y - (z * cp * 1.15 - depth * sp) * size, near: depth * cp + z * sp };
      }
      this.place = map;
      for (var q = -4; q <= 4; q++) {
        g.line(map(0, q / 4 * kx, -ky), map(0, q / 4 * kx, ky), GRID, 1);
        g.line(map(0, -kx, q / 4 * ky), map(0, kx, q / 4 * ky), GRID, 1);
      }
      var net = R.map(function (row) { return row.map(function (p) { return map(p.P, p.Mx, p.My); }); }), area = [], orient = 0, i, j;
      for (i = 0; i < L; i++) { area.push([]); for (j = 0; j < S; j++) {
        var a = net[i][j], b = net[i][(j + 1) % S], e = net[i + 1][(j + 1) % S], d = net[i + 1][j], v = cross(a, b, e) + cross(a, e, d);
        area[i].push(v); orient += v * (a.near + b.near + e.near + d.near);
      } }
      function front(i, j) { return area[i][j] * orient > 0; }
      function faces(f) {
        var t = []; for (var k = 0; k < TONES; k++) t.push([]);
        for (var i = 0; i < L; i++) for (var j = 0; j < S; j++) {
          if (front(i, j) !== f || Math.abs(area[i][j]) < 1e-9) continue;
          var mx = (net[i][j].x + net[i + 1][(j + 1) % S].x) / 2, light = .5 - .5 * Math.min(1, Math.max(-1, (mx - c.x) / Math.max(1, size)));
          t[Math.min(TONES - 1, Math.max(0, Math.floor(light * TONES)))].push(poly([net[i][j], net[i][(j + 1) % S], net[i + 1][(j + 1) % S], net[i + 1][j]]));
        }
        t.forEach(function (p, k) { g.path(p.join(""), BLUE, (f ? 46 - 4 * k : 34 - 3 * k) / 255); });
      }
      function wires(f) {
        var p = [], i, j;
        for (i = 0; i <= L; i += 4) for (j = 0; j < S; j++) if (front(Math.min(i, L - 1), j) === f) p.push(poly([net[i][j], net[i][(j + 1) % S]], true));
        for (j = 0; j < S; j += 2) for (i = 0; i < L; i++) if (front(i, j) === f) p.push(poly([net[i][j], net[i + 1][j]], true));
        g.path(p.join(""), null, 1, [BLUE, ((f ? 120 : 45) / 255).toFixed(3)], f ? .9 : .7);
      }
      function lid(f) {
        [0, L].forEach(function (end) {
          if (((end === L) === (self.pitch > 0)) === f && R[end].some(function (p) { return Math.abs(p.Mx) + Math.abs(p.My) > 1e-6; })) g.path(poly(net[end]), BLUE, (f ? 40 : 26) / 255, [BLUE, .588], 1);
        });
      }
      function plot(k) { var d = D[k], at = map(d.P, d.Mx, d.My); g.mark(at, outside(d), k === self.focus ? 5.6 : 3.8); self.marks.push({ x: at.x, y: at.y, i: k }); }
      function ray(d) {
        var t = self.contact(d); if (!t) return;
        var col = outside(d) ? BEYOND : WITHIN, at = map(d.P, d.Mx, d.My), edge = map(t.P, t.Mx, t.My);
        g.line(map(d.P, 0, 0), at, col, 1.5); if (!outside(d)) g.line(at, edge, MUTED, 1, true);
        g.dot(edge, 3.8, PAPER, col, 1.5);
      }
      function order(a, b) { return (a === self.focus) - (b === self.focus) || map(D[a].P, D[a].Mx, D[a].My).near - map(D[b].P, D[b].Mx, D[b].My).near; }
      var F = D[this.focus];
      faces(false); wires(false); lid(false);
      if (F && !outside(F)) ray(F);
      vis.filter(function (k) { return !outside(D[k]); }).sort(order).forEach(plot);
      faces(true); wires(true); lid(true);
      var low = Math.min(0, this.surface.min / kP) * kP;
      function arrow(from, to, name, limit) {
        g.line(from, to, AXIS, 1.1);
        var x = to.x - from.x, y = to.y - from.y, len = Math.hypot(x, y); if (len < 12) return; x /= len; y /= len;
        g.path(poly([to, { x: to.x - x * 7 - y * 3, y: to.y - y * 7 + x * 3 }, { x: to.x - x * 7 + y * 3, y: to.y - y * 7 - x * 3 }]), AXIS, 1);
        var cx = to.x + x * 10 - width(name, 12, true) / 2, cy = to.y + y * 10 - 8;
        g.text(name, cx, cy, 12, INK, true); if (limit) g.text(limit, cx, cy + 15, 9.5, MUTED);
      }
      arrow(map(low, 0, 0), map(kP * 1.16, 0, 0), "P");
      arrow(map(0, -kx * 1.05, 0), map(0, kx * 1.14, 0), "Mx", brief(kx) + " en ●");
      arrow(map(0, 0, -ky * 1.05), map(0, 0, ky * 1.14), "My", brief(ky) + " en ●");
      ticks(low, kP, 4).forEach(function (p) { if (Math.abs(p) < 1e-9) return; var at = map(p, 0, 0); g.dot(at, 1.8, AXIS); g.text(brief(p), at.x + 5, at.y - 7, 9.5, MUTED); });
      g.dot(map(0, kx, 0), 2.6, AXIS); g.dot(map(0, 0, ky), 2.6, AXIS);
      if (F && outside(F)) ray(F);
      vis.filter(function (k) { return outside(D[k]); }).sort(order).forEach(plot);
      if (F) {
        var s = "D/C " + ratio(F), wt = width(s, 11.5, true), p = map(F.P, F.Mx, F.My);
        var x = clamp(p.x + 12, 4, this.w - wt - 6), y = clamp(p.y + (F.P < 0 ? 7 : -27), 26, this.h - 40);
        g.box(x - 3, y - 1, wt + 6, 17, 3, PAPER, .9); g.text(s, x, y, 11.5, outside(F) ? BEYOND : INK, true);
      }
      for (i = 2; i < L; i += 3) for (j = 0; j < S; j += 4) if (front(i, j)) this.probes.push({ x: net[i][j].x, y: net[i][j].y, v: R[i][j] });
    },
    drawCut: function (g) {
      var self = this, D = this.demands, s = this.surface, mode = this.mode, F = D[this.focus] || { P: 0, Mx: 1, My: 0, dc: 0 };
      var dir = Math.atan2(F.My, F.Mx), c2 = Math.cos(dir), c3 = Math.sin(dir), cut;
      function vertical(u, v) { var up = self.rings.map(function (r) { return s.toward(r[0].P, u, v); }); return up.concat(self.rings.slice().reverse().map(function (r) { return s.toward(r[0].P, -u, -v); })); }
      cut = mode === 1 ? s.outline(Math.min(s.max, Math.max(s.min, F.P))) : mode === 2 ? vertical(1, 0) : mode === 3 ? vertical(0, 1) : vertical(c2, c3);
      function flat(p, x, y) { return mode === 1 ? { x: x, y: y } : mode === 2 ? { x: x, y: p } : mode === 3 ? { x: y, y: p } : { x: x * c2 + y * c3, y: p }; }
      var curve = cut.map(function (p) { return flat(p.P, p.Mx, p.My); }), vis = this.visible();
      var pts = curve.concat(vis.map(function (i) { return flat(D[i].P, D[i].Mx, D[i].My); }), [{ x: 0, y: 0 }]);
      function lim(k, f) { return pts.reduce(function (m, p) { return f(m, p[k]); }, pts[0][k]); }
      var l = lim("x", Math.min), r = lim("x", Math.max), bt = lim("y", Math.min), tp = lim("y", Math.max);
      var spanX = Math.max(1e-6, r - l) * 1.12, spanY = Math.max(1e-6, tp - bt) * 1.12;
      // en el corte P–Mθ la derecha queda para la sección con su ángulo
      var side = mode === 4 && this.section && this.w >= 300 ? clamp(this.w * .36, 110, 300) : 0;
      var B = { x: 58, y: 42, w: Math.max(20, this.w - 74 - side), h: Math.max(20, this.h - 98) }; B.r = B.x + B.w; B.b = B.y + B.h;
      var sx = B.w / spanX, sy = B.h / spanY;
      if (mode === 1 && Math.max(spanX / spanY, spanY / spanX) <= 3) sx = sy = Math.min(sx, sy);
      sx *= this.zoom; sy *= this.zoom;
      var cx = (l + r) / 2, cy = (bt + tp) / 2, C = { x: B.x + B.w / 2 + this.pan.x, y: B.y + B.h / 2 + this.pan.y };
      function screen(p) { return { x: C.x + (p.x - cx) * sx, y: C.y - (p.y - cy) * sy }; }
      this.place = function (p, x, y) { return screen(flat(p, x, y)); };
      var place = this.place;
      g.box(B.x, B.y, B.w, B.h, 0, "#FBFCFE", 1);
      ticks(cx + (B.x - C.x) / sx, cx + (B.r - C.x) / sx, Math.max(3, Math.floor(B.w / 65))).forEach(function (x) {
        var at = screen({ x: x, y: 0 }).x, t = brief(x); g.line({ x: at, y: B.y }, { x: at, y: B.b }, Math.abs(x) < 1e-9 ? AXIS : GRID, 1); g.text(t, at - width(t, 10) / 2, B.b + 4, 10, MUTED);
      });
      ticks(cy - (B.b - C.y) / sy, cy - (B.y - C.y) / sy, Math.max(3, Math.floor(B.h / 45))).forEach(function (y) {
        var at = screen({ x: 0, y: y }).y, t = brief(y); g.line({ x: B.x, y: at }, { x: B.r, y: at }, Math.abs(y) < 1e-9 ? AXIS : GRID, 1); g.text(t, B.x - width(t, 10) - 6, at - 7, 10, MUTED);
      });
      var nx = (mode === 1 || mode === 2 ? "Mx" : mode === 3 ? "My" : "Mθ") + " (t·m)";
      g.text(nx, B.r - width(nx, 11, true), B.b + 17, 11, INK, true);
      if (mode === 4) {
        var where = "θ = " + number(Math.atan2(Math.abs(F.My), Math.abs(F.Mx)) * 180 / Math.PI, 1) + "° desde Mx" + (F.name ? " · " + F.name : "");
        if (width(where, 10.5) > B.w - width(nx, 11, true) - 12) where = F.name || "";
        g.text(where, B.x, B.b + 17, 10.5, MUTED);
      }
      g.text(mode === 1 ? "My (t·m) · Pu = " + number(F.P, 3) + " t" : "P (t) · compresión hacia arriba", B.x, B.y - 16, 11, INK, true);
      var id = "c" + Math.random().toString(36).slice(2);
      g.out.push('<clipPath id="' + id + '"><rect x="' + B.x + '" y="' + B.y + '" width="' + B.w + '" height="' + B.h + '"/></clipPath><g clip-path="url(#' + id + ')">');
      g.path(poly(curve.map(screen)), BLUE, 36 / 255, [BLUE, 1], 2);
      cut.forEach(function (p) { var at = place(p.P, p.Mx, p.My); self.probes.push({ x: at.x, y: at.y, v: p }); });
      if (D.length) {
        var out = outside(F), col = out ? BEYOND : WITHIN, at = place(F.P, F.Mx, F.My), t = mode === 1 || mode === 4 ? this.contact(F) : null, edge = t && place(t.P, t.Mx, t.My);
        if (t) { g.line(place(F.P, 0, 0), at, col, 1.6); if (!out) g.line(at, edge, MUTED, 1, true); g.dot(edge, 4, PAPER, col, 1.6); }
        vis.slice().sort(function (a, b) { return outside(D[a]) - outside(D[b]) || (a === self.focus) - (b === self.focus); }).forEach(function (i) {
          var p = place(D[i].P, D[i].Mx, D[i].My); g.mark(p, outside(D[i]), i === self.focus ? 5.6 : 3.8);
          if (p.x >= B.x && p.x <= B.r && p.y >= B.y && p.y <= B.b) self.marks.push({ x: p.x, y: p.y, i: i });
        });
        var tx = "D/C " + ratio(F), wt = width(tx, 11.5, true), x = at.x + 9, y = at.y - 18;
        if (!out && edge && edge.x >= at.x && edge.y < at.y - 1) y = at.y + 6;
        if (x + wt > B.r - 5) x = at.x - wt - 11;
        if (y < B.y + 2) y = at.y + 9;
        x = clamp(x, B.x + 4, B.r - wt - 5); y = clamp(y, B.y + 2, B.b - 17);
        g.box(x - 3, y - 1, wt + 6, 17, 3, PAPER, .9); g.text(tx, x, y, 11.5, out ? BEYOND : INK, true);
      }
      g.out.push("</g>");
      if (mode === 4 && this.section) this.compass(g, B, F, side);
    },
    // Sección vista en planta con la dirección θ del corte
    compass: function (g, B, F, side) {
      var q = this.section; if (!(q.b > 0 && q.h > 0)) return;
      var top = 34, low = this.h - 10, R = side ? Math.max(20, Math.min((side - 40) / 2, (low - top - 44) / 2)) : clamp(B.h * .17, 20, 42), big = R >= 44;
      var c = side ? { x: B.r + (this.w - B.r) / 2 - 2, y: (top + low) / 2 - 2 } : { x: B.r - R - 26, y: B.y + R + 16 };
      var k = (side ? 1.7 : 1.5) * R / Math.hypot(q.b, q.h), w = q.b * k, h = q.h * k, t = Math.atan2(Math.abs(F.My), Math.abs(F.Mx)), f1 = big ? 11 : 9, f2 = big ? 14 : 10.5;
      if (!side) g.box(c.x - R - 14, B.y + 1, 2 * R + 38, 2 * R + 36, 4, PAPER, .88);
      g.box(c.x - w / 2, c.y - h / 2, w, h, 1.5, "#EEF2F7", 1, AXIS);
      (q.bars || []).forEach(function (v) { g.dot({ x: c.x + v.x * k, y: c.y - v.y * k }, Math.max(1.1, Math.sqrt(v.a / Math.PI) * k).toFixed(2), INK); });
      g.line({ x: c.x - R, y: c.y }, { x: c.x + R, y: c.y }, AXIS, .8); g.line({ x: c.x, y: c.y + R }, { x: c.x, y: c.y - R }, AXIS, .8);
      var e = { x: c.x + R * Math.cos(t), y: c.y - R * Math.sin(t) }, r = R * .5;
      g.path("M" + n1(c.x + r) + " " + n1(c.y) + "A" + n1(r) + " " + n1(r) + " 0 0 0 " + n1(c.x + r * Math.cos(t)) + " " + n1(c.y - r * Math.sin(t)), null, 1, [BLUE, 1], big ? 1.6 : 1.2);
      g.line({ x: 2 * c.x - e.x, y: 2 * c.y - e.y }, e, BLUE, big ? 2.4 : 2);
      g.text("Mx", c.x + R + 3, c.y - f1 * .7, f1, MUTED); g.text("My", c.x - width("My", f1) / 2, c.y - R - f1 - 5, f1, MUTED);
      var a = "θ = " + number(t * 180 / Math.PI, 1) + "°"; g.text(a, c.x - width(a, f2, true) / 2, c.y + R + 4, f2, BLUE, true);
    },
    over: function () {
      var layer = this.el.querySelector && this.el.querySelector(".d-over"); if (!layer) return;
      var g = new Pen(), d = this.demands[this.hover], p = this.probes[this.probe];
      if (d) {
        var at = this.place(d.P, d.Mx, d.My), col = outside(d) ? BEYOND : WITHIN, t = this.mode === 0 || this.mode === 1 || this.mode === 4 ? this.contact(d) : null;
        if (t) { var e = this.place(t.P, t.Mx, t.My); g.line(this.place(d.P, 0, 0), at, col, 1.6); if (!outside(d)) g.line(at, e, MUTED, 1.1, true); g.dot(e, 4, PAPER, col, 1.6); }
        g.mark(at, outside(d), 6.2); g.dot(at, 10.5, null, col, 1.6);
        this.card(g, at, d.name, [["P", number(d.P, 3) + " t"], ["Mx", number(d.Mx, 3) + " t·m"], ["My", number(d.My, 3) + " t·m"], ["D/C", ratio(d)]], d);
      } else if (p) {
        g.dot(p, 4, PAPER, BLUE, 2);
        this.card(g, p, "Resistencia de diseño", [["P", number(p.v.P, 3) + " t"], ["Mx", number(p.v.Mx, 3) + " t·m"], ["My", number(p.v.My, 3) + " t·m"]]);
      }
      layer.innerHTML = g.out.join("");
    },
    card: function (g, at, title, rows, d) {
      var end = d ? (outside(d) ? "Fuera de la resistencia" : "Dentro de la resistencia") : "", names = 0, w = Math.max(width(title, 11.5, true), width(end, 10.5, true));
      rows.forEach(function (r) { names = Math.max(names, width(r[0], 11) + 12); });
      rows.forEach(function (r) { w = Math.max(w, names + width(r[1], 11, r[0] === "D/C")); });
      w += 20; var h = 13 + 17 + rows.length * 17 + (d ? 16 : 0), x = at.x + 16 + w <= this.w - 4 ? at.x + 16 : at.x - 16 - w, y = clamp(at.y - h / 2, 4, this.h - h - 4);
      x = clamp(x, 4, this.w - w - 4);
      g.box(x + 1, y + 2, w, h, 7, "#000000", .12); g.box(x, y, w, h, 6, PAPER, 1, "#CFDAE6");
      var r = y + 7; g.text(title, x + 10, r, 11.5, INK, true); r += 17;
      rows.forEach(function (q) { var dc = q[0] === "D/C"; g.text(q[0], x + 10, r, 11, MUTED); g.text(q[1], x + 10 + names, r, 11, dc && d && outside(d) ? BEYOND : INK, dc); r += 17; });
      if (d) g.text(end, x + 10, r, 10.5, outside(d) ? BEYOND : WITHIN, true);
    },
    nearest: function (q) {
      function find(list, limit) { var b = limit * limit, k = -1; list.forEach(function (m, i) { var e = (m.x - q.x) * (m.x - q.x) + (m.y - q.y) * (m.y - q.y); if (e < b) { b = e; k = i; } }); return k; }
      var m = find(this.marks || [], 13); return m >= 0 ? [this.marks[m].i, -1] : [-1, find(this.probes || [], 8)];
    },
    wire: function () {
      var self = this, el = this.el, drag = null, pressed, moved;
      function pos(e) { var r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
      function changed() { if (self.on.view) self.on.view(); }
      el.addEventListener("contextmenu", function (e) { e.preventDefault(); });
      el.addEventListener("dblclick", function () { self.reset(); self.draw(); changed(); });
      el.addEventListener("pointerdown", function (e) { pressed = drag = pos(e); drag.b = e.button; moved = false; if (el.setPointerCapture) try { el.setPointerCapture(e.pointerId); } catch (x) { } });
      el.addEventListener("pointermove", function (e) {
        if (!self.surface) return;
        var p = pos(e);
        if (drag) {
          if (!moved && Math.hypot(p.x - pressed.x, p.y - pressed.y) < 4) return;
          moved = true; var dx = p.x - drag.x, dy = p.y - drag.y;
          if (self.mode === 0 && drag.b === 0) { self.turned = true; self.heading += dx * .011; self.pitch = Math.min(1.45, Math.max(-1.45, self.pitch + dy * .011)); }
          else self.pan = { x: self.pan.x + dx, y: self.pan.y + dy };
          p.b = drag.b; drag = p; self.hover = self.probe = -1; self.draw(); return;
        }
        var n = self.nearest(p); if (n[0] === self.hover && n[1] === self.probe) return;
        self.hover = n[0]; self.probe = n[1]; el.style.cursor = n[0] >= 0 ? "pointer" : ""; self.over();
      });
      function up() { if (!drag) return; var b = drag.b; drag = null; if (moved) changed(); else if (b === 0 && self.hover >= 0 && self.hover !== self.focus && self.on.select) self.on.select(self.demands[self.hover]); }
      el.addEventListener("pointerup", up); el.addEventListener("pointercancel", function () { drag = null; });
      el.addEventListener("pointerleave", function () { if (!drag && (self.hover >= 0 || self.probe >= 0)) { self.hover = self.probe = -1; self.over(); } });
      el.addEventListener("wheel", function (e) { if (!self.surface) return; e.preventDefault(); self.zoom = Math.min(8, Math.max(.44, self.zoom * Math.pow(1.16, -e.deltaY / 100))); self.draw(); changed(); }, { passive: false });
      if (root.ResizeObserver) new ResizeObserver(function () { self.draw(); }).observe(el);
    },
    // Imagen PNG del gráfico (promesa con data URL)
    png: function (w, h, scale) {
      var copy = Object.create(Chart.prototype), self = this; Object.keys(this).forEach(function (k) { copy[k] = self[k]; }); copy.pan = { x: 0, y: 0 };
      var svg = copy.svg(w, h).replace(/<text class="d-hint"[^>]*>[^<]*<\/text>/, "");
      return new Promise(function (ok, bad) {
        var im = new Image();
        im.onload = function () { var c = document.createElement("canvas"); c.width = w * scale; c.height = h * scale; var x = c.getContext("2d"); x.drawImage(im, 0, 0, c.width, c.height); ok(c.toDataURL("image/png")); };
        im.onerror = function () { bad(new Error("no se pudo crear la imagen")); };
        im.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
      });
    }
  };
  root.Interaccion = { Surface: Surface, Chart: Chart };
})(typeof window !== "undefined" ? window : globalThis);
