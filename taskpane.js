/* Diagrama 3D P–Mx–My · complemento de Excel (panel lateral)
 * Lee el "motor 3D" de cada bloque de 130 filas (columnas DU:NN) y dibuja
 * la superficie de interacción y sus cortes como DITRIES (diagrama.js). La resistencia
 * se calcula en Excel; el D/C se mide a P constante, igual que en DITRIES. */
(function () {
  "use strict";

  var BLOCK = 130, TAG_ROW0 = 1; // filas por bloque; la etiqueta está en la 2.ª fila (DU2)
  // Direcciones del bloque 1. Cada bloque se identifica por su "base": las filas que está
  // desplazado respecto al bloque 1. Se ubica buscando la etiqueta "MOTOR 3D" en la columna DU,
  // así que no importa si se insertaron o borraron filas entre columnas.
  var A = {
    tag: "DU2", th: "HP3:IN3", kd: "HO4:HO45",
    P: "HP4:IN45", Mx: "HP46:IN87", My: "HP88:IN129",
    combos: "EM4:ET12", raw: "AL113:AO121", params: "DV4:DV38", num: "I4", norma: "AQ5",
    bars: "AN30:AQ105", view: "AI76:AI81"
  };

  var state = {
    model: null, block: -1, sel: -1, inExcel: false,
    loadSeq: 0, tab: "t3d", demo: null
  };

  function $(id) { return document.getElementById(id); }
  function num(v) { return (typeof v === "number" && isFinite(v)) ? v : NaN; }
  function fmt(v, d) { return isFinite(v) ? v.toFixed(d) : "—"; }
  function shift(addr, k) {
    return addr.replace(/([A-Z]+)(\d+)/g, function (m, c, r) { return c + (parseInt(r, 10) + k); });
  }
  function msg(text, isErr) { var el = $("msg"); el.textContent = text || ""; el.className = "msg" + (isErr ? " err" : ""); }
  function debounce(fn, ms) { var t; return function () { var a = arguments; clearTimeout(t); t = setTimeout(function () { fn.apply(null, a); }, ms); }; }

  // ------------------------------------------------------------------ modelo
  function buildModel(raw) {
    var tag = String((raw.tag && raw.tag[0] && raw.tag[0][0]) || "");
    if (tag.indexOf("MOTOR 3D") !== 0) { var e = new Error("NOENGINE"); e.code = "NOENGINE"; throw e; }
    var prm = raw.params.map(function (r) { return r[0]; });
    var nameRaw = raw.num[0][0];
    var name = (typeof nameRaw === "number") ? ("C-" + nameRaw) : (String(nameRaw || "").trim() || ("Fila " + (raw.block + 1)));
    var combos = [];
    raw.combos.forEach(function (r, i) {
      // cargas tal como se capturaron; la excentricidad mínima se revisa aparte
      var q = raw.raw && raw.raw[i];
      if (q && isFinite(num(q[1])) && isFinite(num(q[2])) && isFinite(num(q[3]))) r = [r[0], q[1], q[2], q[3]];
      var c = { i: i, name: String(r[0] == null ? "" : r[0]).trim(), P: num(r[1]), Mx: num(r[2]), My: num(r[3]), dc: NaN, crit: false };
      if (c.name !== "" && isFinite(c.P) && isFinite(c.Mx) && isFinite(c.My)) combos.push(c);
    });
    var bars = [];
    raw.bars.forEach(function (r) { var b = { x: num(r[0]), y: num(r[1]), a: num(r[3]) }; if (isFinite(b.x) && isFinite(b.y) && b.a > 0) bars.push(b); });
    var m = {
      name: name, norma: String(raw.norma[0][0] || ""), block: raw.block,
      b: num(prm[0]), h: num(prm[1]), fc: num(prm[3]), fy: num(prm[4]),
      Pmax: num(prm[13]), Pmin: num(prm[14]), valid: prm[15] === true, Rmax: num(prm[16]),
      th: raw.th[0].map(num),
      P: raw.P.map(function (r) { return r.map(num); }),
      MX: raw.Mx.map(function (r) { return r.map(num); }),
      MY: raw.My.map(function (r) { return r.map(num); }),
      combos: combos, bars: bars
    };
    m.crit = null; m.dcMax = NaN; m.critName = "";
    m.ok = m.valid && isFinite(m.Pmax) && isFinite(m.Pmin) && m.Pmax > m.Pmin && m.P.every(function (r) { return r.every(isFinite); });
    if (m.ok) {
      m.S = new Interaccion.Surface({ P: m.P, Mx: m.MX, My: m.MY, th: m.th, Pmax: m.Pmax, Pmin: m.Pmin });
      combos.forEach(function (c) { var k = m.S.check(c.P, c.Mx, c.My, m.b, m.h); c.dc = k.dc; c.min = k.min || ""; if (!m.crit || c.dc > m.crit.dc) m.crit = c; });
      if (m.crit) { m.crit.crit = true; m.dcMax = m.crit.dc; m.critName = m.crit.name; }
    }
    return m;
  }

  function statusOf(c) { return !isFinite(c.dc) ? "na" : (c.dc <= 1 ? "ok" : "bad"); }
  function selCombo() { var m = state.model; if (!m) return null; return m.combos.filter(function (c) { return c.i === state.sel; })[0] || m.crit || m.combos[0] || null; }

  // ------------------------------------------------------------------ dibujo
  var MODES = { t3d: 0, tmm: 1, tpx: 2, tpy: 3, tpm: 4 }, charts = {};
  function chart(tab) {
    if (!charts[tab]) charts[tab] = new Interaccion.Chart($("plot_" + tab), MODES[tab], {
      select: function (d) { selectCombo(d.i); }, view: function () { if (tab === "t3d") persistUi(); }
    });
    return charts[tab];
  }
  function renderTab() {
    var m = state.model, g = chart(state.tab);
    if (!m || !m.ok) { g.clear(); return; }
    // la que manda va primero, como en DITRIES
    var list = m.combos.filter(function (c) { return isFinite(c.dc); }).sort(function (a, b) { return b.dc - a.dc; });
    var sel = selCombo();
    g.all = $("optAll").checked; g.section = m;
    g.setData(m.S, list, list.indexOf(sel), m.name);
  }

  // ------------------------------------------------------------------ cabecera, tabla, croquis
  function renderHeader() {
    var m = state.model;
    if (!m) return;
    $("colName").textContent = m.name;
    $("colSub").textContent = fmt(m.b, 0) + " × " + fmt(m.h, 0) + " cm · f'c " + fmt(m.fc, 0) + " · fy " + fmt(m.fy, 0) + " kgf/cm² · " + m.norma;
    $("sheetInfo").textContent = "Diagrama de interacción · " + m.name;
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
      tr.addEventListener("click", function () { selectCombo(c.i); });
      tb.appendChild(tr);
    });
  }

  function escapeHtml(s) { return String(s).replace(/[&<>"']/g, function (ch) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]; }); }

  function renderAll() {
    renderHeader(); renderTable();
    var m = state.model;
    if (m && !m.ok) msg("Los datos de esta columna no están completos o no son válidos (revisa geometría, armado y separación).", true);
    renderTab();
  }
  function selectCombo(i) {
    state.sel = i;
    renderTable(); renderTab(); renderHeader();
  }

  // ------------------------------------------------------------------ Excel
  function sheetOf(ctx) {
    return state.sheetName ? ctx.workbook.worksheets.getItem(state.sheetName) : ctx.workbook.worksheets.getActiveWorksheet();
  }

  function isTag(v) { return typeof v === "string" && v.indexOf("MOTOR 3D") === 0; }
  function numLabel(n, base) { return (typeof n === "number") ? ("C-" + n) : (String(n || "").trim() || ("Fila " + (base + 1))); }

  // Bloques con motor 3D de una hoja: [{block: base, label}]
  function scanBlocks(ctx, ws) {
    var used = ws.getUsedRangeOrNullObject(true);
    used.load("rowCount,rowIndex");
    return ctx.sync().then(function () {
      if (used.isNullObject) return [];
      var col = ws.getRange("DU1:DU" + Math.max(2, used.rowIndex + used.rowCount));
      col.load("values");
      return ctx.sync().then(function () {
        var found = [];
        col.values.forEach(function (r, i) {
          if (i < TAG_ROW0 || !isTag(r[0])) return;
          var base = i - TAG_ROW0, n = ws.getRange(shift(A.num, base));
          n.load("values"); found.push({ block: base, n: n });
        });
        if (!found.length) return [];
        return ctx.sync().then(function () {
          return found.map(function (f) { return { block: f.block, label: numLabel(f.n.values[0][0], f.block) }; });
        });
      });
    });
  }

  // Bloque que contiene una fila (índice desde 0); -1 si la fila no es de ninguna columna
  function blockAtRow(blocks, row) {
    var k = -1;
    blocks.forEach(function (b) { if (b.block <= row && row < b.block + BLOCK) k = b.block; });
    return k;
  }

  // Encuentra el bloque guardado aunque se haya movido: misma fila, si no el mismo nombre
  // de columna y si no el más cercano (a menos de medio bloque). -1 si no aparece.
  function locate(blocks, base, label) {
    if (blocks.some(function (b) { return b.block === base; })) return base;
    var same = label ? blocks.filter(function (b) { return b.label === label; }) : [];
    if (same.length === 1) return same[0].block;
    var best = -1, d = BLOCK / 2;
    blocks.forEach(function (b) { var e = Math.abs(b.block - base); if (e < d) { d = e; best = b.block; } });
    return best;
  }

  // Hoja del gráfico: la guardada; si la renombraron, por su id; si el gráfico viene de otro libro,
  // la hoja activa si tiene columnas, o la única del libro que las tenga.
  function resolveSheet() {
    if (!state.content || !state.sheetName) return Promise.resolve(false);
    return Excel.run(function (ctx) {
      var all = ctx.workbook.worksheets, byName = all.getItemOrNullObject(state.sheetName);
      var byId = state.sheetId ? all.getItemOrNullObject(state.sheetId) : null, act = all.getActiveWorksheet();
      byName.load("name,id"); if (byId) byId.load("name,id"); act.load("name,id");
      return ctx.sync().then(function () {
        if (!byName.isNullObject) return byName;
        if (byId && !byId.isNullObject) return byId;
        return scanBlocks(ctx, act).then(function (bl) {
          if (bl.length) return act;
          all.load("items/name,items/id");
          return ctx.sync().then(function () {
            var cols = all.items.map(function (w) {
              var r = w.getRange("DU1:DU" + (BLOCK * 2)); r.load("values"); return { w: w, r: r };
            });
            return ctx.sync().then(function () {
              var hit = cols.filter(function (c) { return c.r.values.some(function (v) { return isTag(v[0]); }); });
              if (hit.length === 1) return hit[0].w;
              throw new Error("la hoja \"" + state.sheetName + "\" no existe en este libro. Abre la hoja de tus columnas y pulsa ⚙ → Actualizar.");
            });
          });
        });
      }).then(function (ws) {
        var changed = ws.name !== state.sheetName || ws.id !== state.sheetId;
        state.sheetName = ws.name; state.sheetId = ws.id;
        return changed;
      });
    });
  }

  function readBlock(k) {
    return Excel.run(function (ctx) {
      var ws = sheetOf(ctx);
      return scanBlocks(ctx, ws).then(function (blocks) {
        var base = locate(blocks, k, state.content ? state.linkLabel : null);
        if (base < 0) { var e = new Error("NOENGINE"); e.code = "NOENGINE"; throw e; }
        var rs = {};
        Object.keys(A).forEach(function (key) { rs[key] = ws.getRange(shift(A[key], base)); rs[key].load("values"); });
        return ctx.sync().then(function () {
          var raw = { block: base };
          Object.keys(rs).forEach(function (key) { raw[key] = rs[key].values; });
          return raw;
        });
      });
    });
  }

  function selectedBlock() {
    return Excel.run(function (ctx) {
      var r = ctx.workbook.getSelectedRange();
      r.load("rowIndex");
      return ctx.sync().then(function () { return scanBlocks(ctx, ctx.workbook.worksheets.getActiveWorksheet()); })
        .then(function (blocks) { return blockAtRow(blocks, r.rowIndex); });
    });
  }

  var NO_ENGINE = "No encontré aquí una columna con motor 3D. Selecciona una celda dentro de una columna (C-1, C-2…).";

  function setRaw(raw) {
    var newBlock = raw.block !== state.block || (raw.sheet || null) !== (state.sheet || null);
    state.sheet = raw.sheet || null;
    try {
      state.model = buildModel(raw);
    } catch (e) {
      state.model = null; state.block = raw.block;
      clearView(e.code === "NOENGINE"
        ? NO_ENGINE
        : ("No se pudieron leer los datos: " + e.message));
      return;
    }
    state.block = raw.block;
    var m = state.model;
    if (newBlock || !m.combos.some(function (c) { return c.i === state.sel; })) {
      state.sel = m.crit ? m.crit.i : (m.combos[0] ? m.combos[0].i : -1);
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
    Object.keys(charts).forEach(function (t) { charts[t].clear(); });
    msg(text, true);
  }

  function loadBlock(k) {
    var seq = ++state.loadSeq;
    return resolveSheet().then(function (changed) {
      return readBlock(k).then(function (raw) {
        if (seq !== state.loadSeq) return;
        setRaw(raw);
        if (!state.content || !state.model) return;
        // guarda el vínculo si la hoja o la columna cambiaron de nombre o de lugar
        var moved = changed || raw.block !== k || state.linkLabel !== state.model.name;
        state.linkLabel = state.model.name;
        if (changed) { registered[state.sheetName] = true; registerSheetEvents(); }
        if (moved && state.gid) saveLink();
      });
    }).catch(function (e) {
      if (seq !== state.loadSeq) return;
      state.model = null;
      clearView(e && e.code === "NOENGINE" ? NO_ENGINE : "No se pudo leer la columna: " + (e && e.message ? e.message : e));
    });
  }

  function refresh(force) {
    return selectedBlock().then(function (k) {
      if (k < 0) { if (force || state.block >= 0) { state.loadSeq++; state.block = -1; state.model = null; clearView(NO_ENGINE); } return; }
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
    var gd = chart(state.tab);
    if (!gd.surface) { msg("No hay diagrama para insertar.", true); return; }
    if (!state.inExcel) { msg("En el visor web no hay hoja de Excel; usa Descargar PNG.", true); return; }
    if (!Office.context.requirements.isSetSupported("ExcelApi", "1.9")) { msg("Tu versión de Excel no permite insertar imágenes desde complementos; usa Descargar PNG.", true); return; }
    msg("Generando imagen…");
    gd.png(600, 500, 3).then(function (url) {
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

  // ------------------------------------------------------------------ demo (fuera de Excel)
  // Visor web: fuera de Excel se puede abrir el .xlsx que te compartieron; se leen los
  // valores ya calculados que Excel guarda en el archivo (no se recalcula nada).
  var XLSX_URL = "https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js";
  var webSources = [];

  function labelOf(d) {
    var n = d.num && d.num[0] ? d.num[0][0] : "";
    return numLabel(n, d.block);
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
        for (var k = 0; k + TAG_ROW0 <= maxR; k++) {
          if (isTag(cellVal(ws, shift(A.tag, k)))) {
            var raw = { sheet: sn, block: k };
            Object.keys(A).forEach(function (key) { raw[key] = rangeVals(ws, shift(A[key], k)); });
            list.push(raw);
          }
        }
      });
      if (!list.length) throw new Error("Ese archivo no tiene columnas con el motor 3D. Usa un libro que tenga la hoja de columnas con diagrama 3D.");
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
    s.set("d3dSheet", state.sheetName); s.set("d3dSheetId", state.sheetId || null);
    s.set("d3dBlock", Math.round(state.block / BLOCK)); s.set("d3dRow", state.block);
    s.set("d3dCol", state.linkLabel || null); s.set("d3dId", state.gid);
    settingsSave();
  }

  // Vista de cada gráfico (se guarda con el gráfico y viaja con sus copias)
  function uiState() { return { tab: state.tab, all: $("optAll").checked, view: chart("t3d").view() }; }
  var persistUi = debounce(function () {
    if (!state.content) return;
    try { Office.context.document.settings.set("d3dUi", uiState()); settingsSave(); } catch (e) { }
  }, 700);
  function applyUi(v) {
    if (!v) return;
    if (typeof v.all === "boolean") $("optAll").checked = v.all;
    if (v.view && typeof v.view === "object") chart("t3d").setView(v.view); // las vistas de la versión anterior no aplican
    if (v.tab) setTab(v.tab, true);
  }

  function listBlocks() {
    return Excel.run(function (ctx) { return scanBlocks(ctx, sheetOf(ctx)); });
  }

  function selectionTarget() {
    return Excel.run(function (ctx) {
      var r = ctx.workbook.getSelectedRange(), ws = ctx.workbook.worksheets.getActiveWorksheet();
      r.load("rowIndex"); ws.load("name");
      return ctx.sync().then(function () { return scanBlocks(ctx, ws); }).then(function (blocks) {
        var k = blockAtRow(blocks, r.rowIndex);
        // fuera de una columna: la más cercana
        if (k < 0) blocks.forEach(function (b) { if (k < 0 || Math.abs(b.block - r.rowIndex) < Math.abs(k - r.rowIndex)) k = b.block; });
        return { sheet: ws.name, block: k };
      });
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

  function linkTo(sheet, k, persist, label) {
    if (sheet !== state.sheetName) state.sheetId = null;
    state.sheetName = sheet; state.block = -1; state.linkLabel = label || null;
    return loadBlock(k).then(function () {
      if (!state.model) { state.block = k; return; } // sin datos: conserva el vínculo guardado para poder reintentar
      if (persist) saveLink();
      heartbeat();
      if (!registered[state.sheetName]) { registered[state.sheetName] = true; registerSheetEvents(); }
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
      if (t && t.sheet === sh && t.block >= 0) return t.block;
      return freeBlock(sh, blk);
    }).then(function (k) { hbOn = true; return linkTo(sh, k, true); });
  }

  function initContent() {
    state.inExcel = true; state.content = true;
    document.body.classList.add("content-mode");
    var s = Office.context.document.settings;
    var sh = s.get("d3dSheet"), blk = s.get("d3dBlock"), row = s.get("d3dRow"), gid = s.get("d3dId");
    if (blk != null) blk = row != null ? row : blk * BLOCK; // los gráficos anteriores solo guardan el número de bloque
    state.sheetName = sh; state.sheetId = s.get("d3dSheetId") || null;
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
    linkTo(sh, blk, !gid, s.get("d3dCol")).then(function () {
      if (!maybeCopy) { hbOn = true; heartbeat(); return; }
      // ¿el otro sigue vivo después de que arrancamos? entonces somos una copia
      setTimeout(function () {
        var alive = liveClaims(function (c) { return c.id === state.gid && c.t > t0 + 50; }).length > 0;
        if (alive) becomeCopy(state.sheetName, state.block).catch(fail); else { hbOn = true; heartbeat(); }
      }, CHECK_MS);
    }).catch(fail);
  }

  // ------------------------------------------------------------------ UI
  function setTab(name, silent) {
    if (!(name in MODES) || !$(name)) return;
    state.tab = name;
    Array.prototype.forEach.call(document.querySelectorAll(".tab"), function (x) { x.classList.toggle("active", x.getAttribute("data-tab") === name); });
    Array.prototype.forEach.call(document.querySelectorAll(".pane"), function (p) { p.classList.toggle("active", p.id === name); });
    renderTab();
    if (!silent) { persistUi(); heartbeat(); }
  }
  function wireUi() {    Array.prototype.forEach.call(document.querySelectorAll(".tab"), function (b) {
      b.addEventListener("click", function () { setTab(b.getAttribute("data-tab")); });
    });
    $("optAll").addEventListener("change", function () { renderTab(); persistUi(); });
    $("refreshBtn").addEventListener("click", function () { if (state.content) linkTo(state.sheetName, state.block, false, state.linkLabel); else if (state.inExcel) refresh(true); else renderAll(); });
    $("insertBtn").addEventListener("click", insertImage);
    $("pngBtn").addEventListener("click", function () {
      var gd = chart(state.tab); if (!gd.surface) return;
      gd.png(700, 575, 3).then(function (url) { var a = document.createElement("a"); a.href = url; a.download = (state.model ? state.model.name : "columna") + "_diagrama.png"; a.click(); });
    });
  }

  function start() {
    wireUi();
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
