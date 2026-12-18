/* SQLForge — the app. One page, four sections, everything on the device. */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var T = function (k, v) { return window.SFI18n.t(k, v); };
  var P = window.SFParse;
  var MAX_FILE = 30 * 1024 * 1024;
  var QUERY_TIMEOUT = 25000;
  var SHARE_LIMIT = 22000;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  var S = {
    lang: 'ar',
    tables: [],
    query: '',
    result: null,
    chart: { type: 'bar', x: null, y: null },
    history: [],
    busy: false,
    worker: null,
    seq: 0,
    pending: {},
    engineSig: '',
    restored: false,
    previewId: null
  };

  /* ================= worker bridge ================= */

  function startWorker() {
    if (S.worker) { try { S.worker.terminate(); } catch (e) {} }
    S.worker = new Worker('sql-worker.js');
    S.worker.onmessage = function (e) {
      var msg = e.data || {};
      var entry = S.pending[msg.id];
      if (!entry) return;
      delete S.pending[msg.id];
      clearTimeout(entry.timer);
      entry.resolve(msg);
    };
    S.worker.onerror = function () {
      Object.keys(S.pending).forEach(function (id) {
        var entry = S.pending[id];
        clearTimeout(entry.timer);
        entry.resolve({ ok: false, error: 'worker_error' });
        delete S.pending[id];
      });
    };
    S.engineSig = '';
  }

  function workerCall(type, payload, timeoutMs) {
    if (!S.worker) startWorker();
    var id = 'r' + (++S.seq);
    return new Promise(function (resolve) {
      var timer = setTimeout(function () {
        if (!S.pending[id]) return;
        delete S.pending[id];
        startWorker();          /* a runaway query kills its worker, not the page */
        resolve({ ok: false, error: 'timeout' });
      }, timeoutMs || QUERY_TIMEOUT);
      S.pending[id] = { resolve: resolve, timer: timer };
      S.worker.postMessage(Object.assign({ id: id, type: type }, payload || {}));
    });
  }

  function engineSig() {
    return S.tables.map(function (t) { return t.name + ':' + t.rows.length + ':' + t.columns.length; }).join('|');
  }

  function pushTables() {
    var sig = engineSig();
    if (sig === S.engineSig) return Promise.resolve({ ok: true, skipped: true });
    var payload = S.tables.map(function (t) {
      return { name: t.name, columns: t.columns.map(function (c) { return { name: c.name, type: c.type }; }), rows: t.rows };
    });
    return workerCall('load', { tables: payload }, 120000).then(function (res) {
      if (res && res.ok) S.engineSig = sig;
      return res;
    });
  }

  /* ================= toast + sheet ================= */

  var toastTimer = null;
  function toast(text) {
    var el = $('#toast');
    el.textContent = text;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 2600);
  }

  function closeSheet() {
    var host = $('#sheetHost');
    host.innerHTML = '';
  }

  function openSheet(inner) {
    var host = $('#sheetHost');
    host.innerHTML = '<div class="sheet-backdrop" id="sheetBack"></div><div class="sheet" role="dialog" aria-modal="true">' +
      '<div class="sheet-grab"></div>' + inner + '</div>';
    $('#sheetBack').addEventListener('click', closeSheet);
    return host.querySelector('.sheet');
  }

  /* ================= messages ================= */

  function msgHtml(kind, text, extra) {
    var icon = kind === 'err'
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5"/><circle cx="12" cy="16.6" r=".9" fill="currentColor" stroke="none"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="m8 12.4 2.6 2.6L16 9.6"/></svg>';
    return '<div class="msg ' + kind + '">' + icon + '<div>' + text + (extra ? extra : '') + '</div></div>';
  }
  function clearMsg(sel) { var el = $(sel); if (el) el.innerHTML = ''; }
  function showMsg(sel, kind, text, extra) { var el = $(sel); if (el) el.innerHTML = msgHtml(kind, text, extra); }

  /* ================= files ================= */

  function decodeText(buffer) {
    var bytes = new Uint8Array(buffer);
    var utf8 = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    if (utf8.indexOf('\uFFFD') === -1) return utf8;
    try {
      var legacy = new TextDecoder('windows-1256').decode(bytes);
      /* only take the legacy reading when it actually removes the damage */
      if (legacy.indexOf('\uFFFD') === -1) return legacy;
    } catch (e) { /* TextDecoder may not know 1256 */ }
    return utf8;
  }

  function uniqueTableName(base) {
    var used = {};
    S.tables.forEach(function (t) { used[t.name.toLowerCase()] = true; });
    var name = base || 'table', n = 2;
    while (used[name.toLowerCase()]) { name = base + '_' + n; n++; }
    return name;
  }

  function addTable(table) {
    table.id = 't' + Date.now() + Math.floor(Math.random() * 1000);
    table.name = uniqueTableName(table.name);
    S.tables.push(table);
    return table;
  }

  function dateFixMatrix(matrix) {
    return matrix.map(function (row) {
      return row.map(function (v) {
        if (v instanceof Date) {
          var iso = v.toISOString();
          return iso.length > 10 ? iso.slice(0, 19).replace('T', ' ') : iso.slice(0, 10);
        }
        return v == null ? '' : v;
      });
    });
  }

  function readCSVFile(file, buffer) {
    var text = decodeText(buffer);
    if (!text.trim()) throw new Error('errEmptyFile');
    var parsed = P.parseCSVText(text, file.name);
    if (!parsed.rows.length) throw new Error('errNoRows');
    return [{
      name: parsed.name, label: file.name, source: file.name, sheet: '',
      columns: parsed.columns, rows: parsed.rows, header: parsed.header, delimiter: parsed.delimiter, notes: parsed.notes
    }];
  }

  /* The Excel parser is 930 KB, and most visitors only ever paste a CSV, so it
     is no longer in the first paint. It is still in the service worker's shell
     list, so it downloads with the rest of the app and stays available offline;
     this only decides when the browser parses and runs it. */
  var xlsxReady = null;
  function ensureXLSX() {
    if (typeof XLSX !== 'undefined') return Promise.resolve();
    if (!xlsxReady) {
      xlsxReady = new Promise(function (resolve, reject) {
        var s = document.createElement('script');
        s.src = 'xlsx.full.min.js';
        s.onload = function () { resolve(); };
        s.onerror = function () { xlsxReady = null; reject(new Error('errFile')); };
        document.head.appendChild(s);
      });
    }
    return xlsxReady;
  }

  function readExcelFile(file, buffer) {
    if (typeof XLSX === 'undefined') throw new Error('errFile');
    var wb = XLSX.read(new Uint8Array(buffer), { type: 'array', cellDates: true, dense: false });
    var out = [];
    var sheetNames = wb.SheetNames || [];
    sheetNames.forEach(function (sn) {
      var ws = wb.Sheets[sn];
      if (!ws) return;
      var matrix = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: false });
      if (!matrix || matrix.length === 0) return;
      matrix = dateFixMatrix(matrix).map(function (r) { return r.map(function (v) { return v == null ? '' : String(v); }); });
      var built = P.buildTable(matrix);
      if (!built.rows.length) return;
      var base = P.tableNameFromFile(file.name);
      var name = sheetNames.length > 1 ? base + '_' + P.sanitizeIdent(sn, 'sheet') : base;
      out.push({
        name: name, label: file.name + (sheetNames.length > 1 ? ' · ' + sn : ''), source: file.name, sheet: sn,
        columns: built.columns, rows: built.rows, header: built.header, notes: built.notes
      });
    });
    if (!out.length) throw new Error('errNoRows');
    return out;
  }

  /* Warm the parser in the background once the page is idle: it comes from the
     service worker cache, so this costs no network and Excel is ready on tap. */
  function warmXLSX() {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(function () { ensureXLSX().catch(function () {}); }, { timeout: 4000 });
    else setTimeout(function () { ensureXLSX().catch(function () {}); }, 2500);
  }
  if (document.readyState === 'complete') warmXLSX();
  else addEventListener('load', warmXLSX);

  function handleFiles(fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length || S.busy) return;
    S.busy = true;
    showMsg('#loadMsg', 'ok', T('loading'));
    $('#loadMsg').innerHTML = '<div class="card tight"><div style="font-size:13px;font-weight:700;color:var(--blue800)">' + esc(T('loading')) + '</div><div class="bar"><i></i></div></div>';

    var chain = Promise.resolve();
    var added = 0, failures = [];

    files.forEach(function (file) {
      chain = chain.then(function () {
        if (file.size > MAX_FILE) { failures.push(file.name + ': ' + T('errSize')); return; }
        var isExcel = /\.(xlsx|xlsm|xls)$/i.test(file.name);
        var isCSV = /\.(csv|tsv|txt)$/i.test(file.name);
        if (!isExcel && !isCSV) { failures.push(file.name + ': ' + T('errExt')); return; }
        return (isExcel ? ensureXLSX() : Promise.resolve()).then(function () { return new Promise(function (resolve) {
          var reader = new FileReader();
          reader.onload = function () {
            try {
              var buffer = reader.result;
              var tables = isExcel ? readExcelFile(file, buffer) : readCSVFile(file, buffer);
              tables.forEach(function (t) { addTable(t); added++; });
            } catch (err) {
              var key = String(err && err.message || '');
              failures.push(file.name + ': ' + (T(key) !== key ? T(key) : T('errFile')));
            }
            resolve();
          };
          reader.onerror = function () { failures.push(file.name + ': ' + T('errFile')); resolve(); };
          reader.readAsArrayBuffer(file);
        }); });
      });
    });

    chain.then(function () {
      S.busy = false;
      clearMsg('#loadMsg');
      if (added) {
        renderTables();
        renderSnippets();
        updateTabs();
        saveSession();
        showMsg('#loadMsg', 'ok', '<b>' + added + '</b> ' + esc(T('tablesTitle')));
        pushTables().then(function (res) {
          if (!res.ok) showMsg('#loadMsg', 'err', T('errWorker'));
        });
        go('query');
      }
      if (failures.length) showMsg('#loadMsg', 'err', esc(failures.join('<br>')));
    });
  }

  /* ================= tables UI ================= */

  var TYPE_CLASS = { INTEGER: 't-int', REAL: 't-real', DATE: 't-date', TEXT: 't-text' };

  function renderTables() {
    var list = $('#tablesList');
    var sect = $('#tablesSect');
    if (!S.tables.length) {
      sect.hidden = true;
      list.innerHTML = '';
      $('#previewSect').hidden = true;
      return;
    }
    sect.hidden = false;
    list.innerHTML = S.tables.map(function (t) {
      var open = S.previewId === t.id;
      var cols = t.columns.map(function (c) {
        return '<div class="colrow"><span><code>' + esc(c.name) + '</code>' +
          (c.label && c.label !== c.name ? '<span class="orig">' + esc(c.label) + '</span>' : '') + '</span>' +
          '<span class="typetag ' + (TYPE_CLASS[c.type] || 't-text') + '">' + esc(c.type) + '</span></div>';
      }).join('');
      return '<div class="tcard" data-id="' + t.id + '">' +
        '<div class="tcard-head">' +
          '<span class="tcard-ico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><ellipse cx="12" cy="5.5" rx="7" ry="2.7"/><path d="M5 5.5v6c0 1.5 3.1 2.7 7 2.7s7-1.2 7-2.7v-6"/><path d="M5 11.5v6c0 1.5 3.1 2.7 7 2.7s7-1.2 7-2.7v-6"/></svg></span>' +
          '<span class="tcard-meta">' +
            '<span class="tcard-name"><code>' + esc(t.name) + '</code></span>' +
            '<span class="tcard-sub">' + t.rows.length.toLocaleString('en-US') + ' ' + esc(T('rows')) +
              ' · ' + t.columns.length + ' ' + esc(T('cols')) + (t.sheet ? ' · ' + esc(t.sheet) : '') + '</span>' +
          '</span>' +
          '<span class="tcard-tools">' +
            '<button class="minibtn" data-act="toggle" aria-label="' + esc(T('expand')) + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16"/><path d="M4 12h16"/><path d="M4 17h10"/></svg></button>' +
            '<button class="minibtn" data-act="del" aria-label="' + esc(T('del')) + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 7h14"/><path d="M9 7V5h6v2"/><path d="M7 7l1 12h8l1-12"/></svg></button>' +
          '</span>' +
        '</div>' +
        '<div class="schema' + (open ? ' open' : '') + '">' + cols + '</div>' +
      '</div>';
    }).join('');

    $$('#tablesList .tcard').forEach(function (card) {
      var id = card.getAttribute('data-id');
      var t = S.tables.filter(function (x) { return x.id === id; })[0];
      card.querySelector('[data-act="toggle"]').addEventListener('click', function () {
        var schema = card.querySelector('.schema');
        schema.classList.toggle('open');
        S.previewId = schema.classList.contains('open') ? id : null;
        renderPreview(t);
      });
      card.querySelector('[data-act="del"]').addEventListener('click', function () {
        S.tables = S.tables.filter(function (x) { return x.id !== id; });
        if (S.previewId === id) S.previewId = null;
        renderTables(); renderSnippets(); updateTabs(); saveSession();
        pushTables();
        toast(T('deleted'));
      });
    });
    if (S.previewId) {
      var active = S.tables.filter(function (x) { return x.id === S.previewId; })[0];
      if (active) renderPreview(active);
    }
  }

  function renderPreview(t) {
    var sect = $('#previewSect');
    if (!t) { sect.hidden = true; return; }
    sect.hidden = false;
    $('#previewName').textContent = t.name;
    var cols = t.columns;
    var rows = t.rows.slice(0, 25);
    var head = '<tr>' + cols.map(function (c) {
      var numeric = c.type === 'INTEGER' || c.type === 'REAL';
      return '<th class="' + (numeric ? 'n' : '') + '">' + esc(c.label || c.name) + '</th>';
    }).join('') + '</tr>';
    var body = rows.map(function (r) {
      return '<tr>' + cols.map(function (c, i) {
        var v = r[i];
        var numeric = c.type === 'INTEGER' || c.type === 'REAL';
        if (v === null || v === undefined) return '<td class="n null">NULL</td>';
        var text = typeof v === 'number' ? (Number.isInteger(v) ? v.toLocaleString('en-US') : String(Math.round(v * 1000) / 1000)) : String(v);
        return '<td class="' + (numeric ? 'n' : '') + '">' + esc(text) + '</td>';
      }).join('') + '</tr>';
    }).join('');
    $('#previewWrap').innerHTML = '<table class="grid"><thead>' + head + '</thead><tbody>' + body + '</tbody></table>';
    var note = '';
    if (t.rows.length > rows.length) note = '<div class="small muted" style="padding:var(--sp-8) var(--sp-10)">' + esc(T('showing')) + ' ' + rows.length + ' ' + esc(T('of')) + ' ' + t.rows.length.toLocaleString('en-US') + '</div>';
    $('#previewWrap').insertAdjacentHTML('beforeend', note);
  }

  /* ================= samples ================= */

  function renderSamples() {
    var box = $('#sampleChips');
    box.innerHTML = (window.SFSamples ? window.SFSamples.list : []).map(function (s) {
      return '<button data-sample="' + s.id + '">' + esc(S.lang === 'ar' ? s.titleAr : s.titleEn) + '</button>';
    }).join('');
    $$('#sampleChips button').forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-sample');
        var def = window.SFSamples.list.filter(function (x) { return x.id === id; })[0];
        if (!def) return;
        var tables = def.build();
        S.tables = [];
        S.previewId = null;
        tables.forEach(function (t) {
          addTable({ name: t.name, label: t.name, source: 'sample', sheet: '', columns: t.columns, rows: t.rows, header: true, notes: [] });
        });
        renderTables(); renderSnippets(); updateTabs(); saveSession(); pushTables();
        toast(T('sampleLoaded'));
        go('query');
      });
    });
  }

  /* ================= tabs ================= */

  function go(view) {
    $$('.view').forEach(function (v) { v.classList.toggle('active', v.id === 'view-' + view); });
    $$('.tab').forEach(function (t) { t.classList.toggle('active', t.getAttribute('data-view') === view); });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function updateTabs() {
    var cnt = $('#resCount');
    if (S.result && S.result.rows.length) {
      cnt.hidden = false;
      cnt.textContent = S.result.rows.length > 999 ? '999+' : String(S.result.rows.length);
    } else {
      cnt.hidden = true;
    }
    $('#tab-query').disabled = false;
  }

  /* ================= snippets ================= */

  function renderSnippets() {
    var box = $('#snips');
    if (!box) return;
    var t = S.tables[0];
    if (!t) { box.innerHTML = ''; return; }
    var ar = S.lang === 'ar';
    var items = [];
    items.push({ label: ar ? 'كل الصفوف' : 'All rows', sql: 'SELECT *\nFROM ' + t.name + '\nLIMIT 100;' });
    items.push({ label: ar ? 'عدد الصفوف' : 'Count rows', sql: 'SELECT COUNT(*) AS total\nFROM ' + t.name + ';' });
    var textCol = t.columns.filter(function (c) { return c.type === 'TEXT'; })[0] || t.columns[0];
    if (textCol) {
      items.push({
        label: (ar ? 'تجميع حسب ' : 'Group by ') + textCol.name,
        sql: 'SELECT ' + textCol.name + ', COUNT(*) AS n\nFROM ' + t.name + '\nGROUP BY ' + textCol.name + '\nORDER BY n DESC;'
      });
    }
    var numCol = t.columns.filter(function (c) { return c.type === 'INTEGER' || c.type === 'REAL'; })[0];
    if (numCol) {
      items.push({
        label: (ar ? 'مجموع ' : 'Sum ') + numCol.name,
        sql: 'SELECT SUM(' + numCol.name + ') AS total, AVG(' + numCol.name + ') AS average\nFROM ' + t.name + ';'
      });
    }
    if (S.tables.length > 1) {
      var a = S.tables[0], b = S.tables[1];
      var shared = a.columns.filter(function (ca) {
        return b.columns.some(function (cb) { return cb.name.toLowerCase() === ca.name.toLowerCase(); });
      })[0];
      if (shared) {
        items.push({
          label: ar ? 'دمج ' + a.name + ' و' + b.name : 'Join ' + a.name + ' + ' + b.name,
          sql: 'SELECT *\nFROM ' + a.name + ' AS a\nJOIN ' + b.name + ' AS b ON b.' + shared.name + ' = a.' + shared.name + '\nLIMIT 100;'
        });
      }
    }
    box.innerHTML = items.map(function (it, i) {
      return '<button data-i="' + i + '">' + esc(it.label) + '</button>';
    }).join('');
    $$('#snips button').forEach(function (b) {
      b.addEventListener('click', function () {
        var it = items[+b.getAttribute('data-i')];
        $('#sql').value = it.sql;
        S.query = it.sql;
        $('#sql').focus();
      });
    });
  }

  /* ================= query ================= */

  function setBusy(on) {
    S.busy = on;
    var btn = $('#runBtn');
    if (btn) btn.disabled = on;
    var lbl = $('#runLbl');
    if (lbl) lbl.textContent = on ? T('running') : T('run');
  }

  function tableNames() { return S.tables.map(function (t) { return t.name; }).join('، '); }

  function friendlyError(raw) {
    var m = String(raw || '');
    var low = m.toLowerCase();
    var ar = S.lang === 'ar';
    if (low === 'timeout') return { text: esc(T('errTimeout')), raw: '' };
    if (low.indexOf('no such table') >= 0) {
      var tn = (m.split(':')[1] || '').trim();
      return {
        text: (ar ? 'مفيش جدول اسمه <code>' + esc(tn) + '</code>.' : 'No table called <code>' + esc(tn) + '</code>.') +
          ' <span class="fix">' + (ar ? 'الجداول اللي عندك: ' : 'Your tables: ') + esc(tableNames()) + '</span>',
        raw: m
      };
    }
    if (low.indexOf('no such column') >= 0) {
      var cn = (m.split(':')[1] || '').trim();
      var cols = S.tables[0] ? S.tables[0].columns.map(function (c) { return c.name; }).join('، ') : '';
      return {
        text: (ar ? 'مفيش عمود اسمه <code>' + esc(cn) + '</code>.' : 'No column called <code>' + esc(cn) + '</code>.') +
          (cols ? ' <span class="fix">' + (ar ? 'أعمدة ' + S.tables[0].name + ': ' : 'Columns of ' + S.tables[0].name + ': ') + esc(cols) + '</span>' : ''),
        raw: m
      };
    }
    if (low.indexOf('syntax error') >= 0) {
      return { text: esc(T('errSyntax')) + ' <span class="fix">' + esc(T('sqlErrorHelp')) + '</span>', raw: m };
    }
    if (low === 'worker_error') return { text: esc(T('errWorker')), raw: '' };
    return { text: esc(T('errTitle')), raw: m };
  }

  function runQuery() {
    if (S.busy) return;
    var sql = $('#sql').value.trim();
    S.query = sql;
    if (!sql) { showMsg('#queryMsg', 'warn', esc(T('tipLimit'))); return; }
    if (!S.tables.length) {
      showMsg('#queryMsg', 'err', esc(T('emptyData')));
      go('data');
      return;
    }
    clearMsg('#queryMsg');
    setBusy(true);
    pushTables().then(function (loaded) {
      if (!loaded.ok) { setBusy(false); showMsg('#queryMsg', 'err', esc(T('errWorker'))); return; }
      return workerCall('query', { sql: sql }, QUERY_TIMEOUT).then(function (res) {
        setBusy(false);
        if (!res || !res.ok) {
          var fe = friendlyError(res && res.error);
          var extra = fe.raw ? '<span class="fix">' + esc(T('sqlErrorHelp')) + ' <code>' + esc(fe.raw) + '</code></span>' : '';
          showMsg('#queryMsg', 'err', fe.text, extra);
          return;
        }
        S.result = {
          columns: (res.columns || []).map(function (c) { return { name: c.name, label: c.name, type: 'TEXT' }; }),
          rows: res.rows || [], ms: res.ms || 0, truncated: !!res.truncated, sql: sql
        };
        if (!S.result.columns.length) {
          showMsg('#queryMsg', 'ok', (S.lang === 'ar' ? 'الاستعلام اتنفّذ من غير نتيجة جدول.' : 'The statement ran and returned no table.') +
            ' <span class="fix">' + (S.lang === 'ar' ? 'صفوف اتأثرت: ' : 'Rows changed: ') + (res.changes || 0) + '</span>');
          return;
        }
        addHistory(sql);
        renderResult();
        saveSession();
        go('result');
      });
    });
  }

  function addHistory(sql) {
    S.history = [sql].concat(S.history.filter(function (q) { return q !== sql; })).slice(0, 12);
    renderHistory();
  }

  function renderHistory() {
    var sect = $('#histSect'), list = $('#histList');
    if (!sect || !list) return;
    if (!S.history.length) { sect.hidden = true; return; }
    sect.hidden = false;
    list.innerHTML = S.history.map(function (q, i) {
      return '<div class="hrow"><code>' + esc(q.replace(/\s+/g, ' ')) + '</code>' +
        '<button class="hbtn" data-i="' + i + '">' + esc(T('run')) + '</button></div>';
    }).join('');
    $$('#histList .hbtn').forEach(function (b) {
      b.addEventListener('click', function () {
        $('#sql').value = S.history[+b.getAttribute('data-i')];
        runQuery();
      });
    });
  }

  /* ================= result ================= */

  function isNumericCol(rows, idx) {
    var seen = 0;
    for (var i = 0; i < rows.length && seen < 200; i++) {
      var v = rows[i][idx];
      if (v === null || v === undefined) continue;
      seen++;
      if (typeof v !== 'number') return false;
    }
    return seen > 0;
  }

  function fmtCell(v) {
    if (v === null || v === undefined) return '<td class="n null">NULL</td>';
    if (typeof v === 'number') {
      var s = Number.isInteger(v) ? v.toLocaleString('en-US') : String(Math.round(v * 1000) / 1000);
      return '<td class="n">' + esc(s) + '</td>';
    }
    return '<td>' + esc(String(v)) + '</td>';
  }

  function renderResult() {
    var res = S.result;
    if (!res) {
      $('#resEmpty').hidden = false;
      $('#resBody').hidden = true;
      updateTabs();
      return;
    }
    $('#resEmpty').hidden = true;
    $('#resBody').hidden = false;
    $('#resStat').innerHTML =
      '<span class="s">' + res.rows.length.toLocaleString('en-US') + ' ' + esc(T('rows')) + '</span>' +
      '<span class="s">' + res.columns.length + ' ' + esc(T('cols')) + '</span>' +
      '<span class="s">' + res.ms + ' ' + esc(T('inMs')) + '</span>';
    var head = '<tr>' + res.columns.map(function (c, i) {
      return '<th class="' + (isNumericCol(res.rows, i) ? 'n' : '') + '">' + esc(c.label || c.name) + '</th>';
    }).join('') + '</tr>';
    var limit = Math.min(res.rows.length, 300);
    var body = '';
    for (var r = 0; r < limit; r++) {
      body += '<tr>' + res.columns.map(function (c, i) { return fmtCell(res.rows[r][i]); }).join('') + '</tr>';
    }
    var foot = '';
    if (res.rows.length > limit) {
      foot += '<div class="small muted" style="padding:var(--sp-8) var(--sp-10)">' + esc(T('showing')) + ' ' + limit +
        ' ' + esc(T('of')) + ' ' + res.rows.length.toLocaleString('en-US') + '</div>';
    }
    if (res.truncated) {
      foot += '<div class="small" style="padding:0 var(--sp-10) var(--sp-8);color:var(--warn)">' + esc(T('truncated')) + '</div>';
    }
    $('#resTableWrap').innerHTML = '<table class="grid"><thead>' + head + '</thead><tbody>' + body + '</tbody></table>' + foot;
    renderChartControls();
    renderChart();
    updateTabs();
  }

  /* ================= chart ================= */

  function chartCandidateCols() {
    var res = S.result;
    if (!res) return { x: [], y: [] };
    var xs = [], ys = [];
    res.columns.forEach(function (c, i) {
      if (isNumericCol(res.rows, i)) ys.push({ idx: i, name: c.label || c.name });
      else xs.push({ idx: i, name: c.label || c.name });
    });
    if (!xs.length) xs = res.columns.map(function (c, i) { return { idx: i, name: c.label || c.name }; });
    return { x: xs, y: ys };
  }

  function renderChartControls() {
    var cand = chartCandidateCols();
    var types = [['bar', T('chartBar')], ['line', T('chartLine')], ['area', T('chartArea')], ['donut', T('chartDonut')]];
    $('#chartTypes').innerHTML = types.map(function (t) {
      return '<button data-type="' + t[0] + '" class="' + (S.chart.type === t[0] ? 'on' : '') + '">' + esc(t[1]) + '</button>';
    }).join('');
    $$('#chartTypes button').forEach(function (b) {
      b.addEventListener('click', function () {
        S.chart.type = b.getAttribute('data-type');
        renderChartControls(); renderChart(); saveSession();
      });
    });
    if (!S.chart.x || !cand.x.some(function (c) { return c.name === S.chart.x; })) S.chart.x = cand.x.length ? cand.x[0].name : null;
    if (!S.chart.y || !cand.y.some(function (c) { return c.name === S.chart.y; })) S.chart.y = cand.y.length ? cand.y[0].name : null;
    $('#xCol').innerHTML = cand.x.map(function (c) {
      return '<option value="' + esc(c.name) + '"' + (c.name === S.chart.x ? ' selected' : '') + '>' + esc(c.name) + '</option>';
    }).join('');
    $('#yCol').innerHTML = cand.y.length
      ? cand.y.map(function (c) {
        return '<option value="' + esc(c.name) + '"' + (c.name === S.chart.y ? ' selected' : '') + '>' + esc(c.name) + '</option>';
      }).join('')
      : '<option value="">—</option>';
    $('#xCol').onchange = function () { S.chart.x = this.value; renderChart(); saveSession(); };
    $('#yCol').onchange = function () { S.chart.y = this.value; renderChart(); saveSession(); };
    $('#chartCtl').hidden = !cand.y.length;
  }

  function buildChartData() {
    var res = S.result;
    var cand = chartCandidateCols();
    if (!cand.y.length) return null;
    var xi = -1, yi = -1;
    res.columns.forEach(function (c, i) {
      if ((c.label || c.name) === S.chart.x) xi = i;
      if ((c.label || c.name) === S.chart.y) yi = i;
    });
    if (xi < 0 || yi < 0) return null;
    var order = [], buckets = {};
    res.rows.forEach(function (row) {
      var key = row[xi] == null ? 'NULL' : String(row[xi]);
      var val = typeof row[yi] === 'number' ? row[yi] : 0;
      if (!(key in buckets)) { buckets[key] = 0; order.push(key); }
      buckets[key] += val;
    });
    var labels = order, values = order.map(function (k) { return buckets[k]; });
    if (labels.length > 60) {
      var pairs = labels.map(function (l, i) { return [l, values[i]]; });
      pairs.sort(function (a, b) { return b[1] - a[1]; });
      pairs = pairs.slice(0, 60);
      labels = pairs.map(function (p) { return p[0]; });
      values = pairs.map(function (p) { return p[1]; });
    }
    if (S.chart.type === 'line' || S.chart.type === 'area') {
      var idx = labels.map(function (l, i) { return i; });
      idx.sort(function (a, b) { return labels[a] < labels[b] ? -1 : labels[a] > labels[b] ? 1 : 0; });
      labels = idx.map(function (i) { return labels[i]; });
      values = idx.map(function (i) { return values[i]; });
    }
    return { labels: labels, values: values, name: S.chart.y };
  }

  function renderChart() {
    var data = buildChartData();
    if (!data) {
      $('#chartWrap').innerHTML = '<div class="empty">' + esc(T('noChart')) + '</div>';
      $('#chartLegend').innerHTML = '';
      return;
    }
    $('#chartWrap').innerHTML = window.SFChart.render({
      labels: data.labels,
      series: [{ name: data.name, values: data.values }],
      type: S.chart.type,
      emptyText: T('noChart')
    });
    $('#chartLegend').innerHTML = '<span><i style="background:#1457c0"></i>' + esc(data.name) + ' · ' +
      data.labels.length + ' ' + esc(S.lang === 'ar' ? 'قيمة' : 'points') + '</span>';
  }

  /* ================= export ================= */

  function download(name, text, mime) {
    var blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return false; });
    }
    try {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      var ok = document.execCommand('copy'); ta.remove();
      return Promise.resolve(ok);
    } catch (e) { return Promise.resolve(false); }
  }

  /* ================= share ================= */

  function encodeTables() {
    return S.tables.map(function (t) {
      return {
        n: t.name,
        c: t.columns.map(function (c) { return [c.name, c.label || c.name, c.type]; }),
        r: t.rows
      };
    });
  }

  function decodeTables(arr) {
    return (arr || []).map(function (t) {
      return {
        name: t.n,
        columns: (t.c || []).map(function (c) { return { name: c[0], label: c[1] || c[0], type: c[2] || 'TEXT' }; }),
        rows: t.r || [],
        label: t.n, source: 'link', sheet: '', header: true, notes: []
      };
    });
  }

  function shareUrl(packed) {
    return location.origin + location.pathname + location.search + '#s=' + packed;
  }

  function buildShare() {
    var full = { v: 1, l: S.lang, q: $('#sql').value || S.query, ch: S.chart, t: encodeTables() };
    return window.SFShare.pack(full).then(function (packed) {
      var url = shareUrl(packed);
      if (url.length <= SHARE_LIMIT) return { url: url, mode: 'full' };
      var snap = {
        v: 1, l: S.lang, q: full.q, ch: S.chart, snf: 1,
        sn: {
          c: S.result.columns.map(function (c) { return [c.name, c.label, c.type]; }),
          r: S.result.rows.slice(0, 500)
        }
      };
      return window.SFShare.pack(snap).then(function (p2) {
        var u2 = shareUrl(p2);
        if (u2.length <= SHARE_LIMIT * 1.6) return { url: u2, mode: 'snap' };
        snap.sn.r = S.result.rows.slice(0, 100);
        return window.SFShare.pack(snap).then(function (p3) { return { url: shareUrl(p3), mode: 'snap100' }; });
      });
    });
  }

  function openShareSheet() {
    if (!S.result) { toast(T('noResultYet')); return; }
    buildShare().then(function (out) {
      var note = out.mode === 'full' ? '' : '<p class="msg warn" style="display:block">' +
        esc(out.mode === 'snap' ? T('shareSnapNote') : T('shareTooBig')) + '</p>';
      openSheet(
        '<h3>' + esc(T('shareTitle')) + '</h3>' +
        '<p>' + esc(T('shareDesc')) + '</p>' + note +
        '<div class="linkrow"><input class="link" id="shareLink" readonly value="' + esc(out.url) + '">' +
        '<button class="btn sm" id="copyLink">' + esc(T('shareCopy')) + '</button></div>' +
        (navigator.share ? '<button class="btn ghost wide" id="nativeShare">' + esc(T('shareNative')) + '</button>' : '') +
        '<div class="small muted" style="margin-top:var(--sp-10);text-align:center">' +
        out.url.length.toLocaleString('en-US') + ' ' + esc(S.lang === 'ar' ? 'حرف' : 'chars') + '</div>'
      );
      $('#copyLink').addEventListener('click', function () {
        var input = $('#shareLink');
        input.select();
        copyText(out.url).then(function (ok) { toast(ok ? T('shareReady') : T('copyFailed')); });
      });
      var native = $('#nativeShare');
      if (native) native.addEventListener('click', function () {
        navigator.share({ title: 'SQLForge', text: T('sharedFrom'), url: out.url }).catch(function () {});
      });
    }).catch(function () { toast(T('shareFailed')); });
  }

  function loadFromHash() {
    var h = location.hash || '';
    var i = h.indexOf('s=');
    if (i < 0) return Promise.resolve(false);
    return window.SFShare.unpack(h.slice(i + 2)).then(function (obj) {
      if (!obj || obj.v !== 1) return false;
      if (obj.l) setLang(obj.l, false);
      S.tables = [];
      if (obj.t) decodeTables(obj.t).forEach(function (t) { addTable(t); });
      if (obj.q) { S.query = obj.q; $('#sql').value = obj.q; }
      if (obj.ch) S.chart = { type: obj.ch.type || 'bar', x: obj.ch.x || null, y: obj.ch.y || null };
      if (obj.snf && obj.sn) {
        S.result = {
          columns: obj.sn.c.map(function (c) { return { name: c[0], label: c[1], type: c[2] }; }),
          rows: obj.sn.r, ms: 0, truncated: false, sql: obj.q
        };
      }
      renderTables(); renderSnippets(); updateTabs();
      if (S.result) { renderResult(); go('result'); }
      else if (obj.q) { go('query'); runQuery(); }
      else go(S.tables.length ? 'query' : 'data');
      toast(T('sharedLoaded'));
      return true;
    }).catch(function () { return false; });
  }

  /* ================= session ================= */

  var saveTimer = null;
  function saveSession() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      if (!window.SFStore) return;
      var payload = {
        v: 1, savedAt: Date.now(), lang: S.lang,
        query: $('#sql') ? $('#sql').value : S.query,
        chart: S.chart, history: S.history,
        tables: S.tables.map(function (t) {
          return {
            name: t.name, label: t.label, source: t.source, sheet: t.sheet, header: t.header,
            columns: t.columns, rows: t.rows
          };
        })
      };
      try { window.SFStore.save(payload); } catch (e) { /* quota */ }
    }, 700);
  }

  function restoreSession() {
    if (!window.SFStore) return Promise.resolve(false);
    return window.SFStore.load().then(function (data) {
      if (!data || data.v !== 1 || !data.tables || !data.tables.length) return false;
      if (data.lang) setLang(data.lang, false);
      S.tables = [];
      data.tables.forEach(function (t) { addTable(t); });
      S.chart = data.chart || S.chart;
      S.history = data.history || [];
      if (data.query) { S.query = data.query; $('#sql').value = data.query; }
      renderTables(); renderSnippets(); renderHistory(); updateTabs();
      S.restored = true;
      return true;
    }).catch(function () { return false; });
  }

  /* ================= help ================= */

  function helpHtml() {
    var ar = S.lang === 'ar';
    if (!ar) {
      return '<p>' + esc(T('helpIntro')) + '</p>' +
        '<h3>How to use it</h3><ul>' +
        '<li>Drop a CSV or Excel file, or tap one of the sample sets.</li>' +
        '<li>Each file becomes a table; each sheet of an Excel file becomes its own table.</li>' +
        '<li>Write SQL in the Query tab and press Run (Ctrl+Enter also runs).</li>' +
        '<li>The Result tab shows the table, a chart from any numeric column, CSV/JSON export and a share link.</li></ul>' +
        '<h3>What SQL works</h3><p>The engine is SQLite compiled to WebAssembly, so real SQL works: <code>SELECT</code>, ' +
        '<code>WHERE</code>, <code>JOIN</code>, <code>GROUP BY</code>, <code>HAVING</code>, subqueries, ' +
        '<code>WITH</code> clauses and window functions like <code>ROW_NUMBER() OVER</code>, <code>CASE</code>, ' +
        'and date functions like <code>strftime</code>.</p>' +
        '<h3>How types are read</h3><p>Whole numbers become INTEGER, decimals REAL, ISO dates DATE. ' +
        'Dates written like <code>03/04/2025</code> are read as dates only when the day and month cannot be ' +
        'confused; otherwise they stay text, so a day never silently turns into a month.</p>' +
        '<h3>Privacy</h3><p>Files are parsed and queried inside this tab. Nothing is uploaded and the app has no ' +
        'server. Your tables and query are saved in this browser only, so closing the tab does not lose the work.</p>' +
        '<h3>Sharing</h3><p>A share link carries the data and the query inside the link itself, compressed. ' +
        'Large files fall back to a link that carries the result only. Anyone with the link can read the data ' +
        'you shared, so treat the link like the file.</p>' +
        '<h3>Limits</h3><p>Up to 30 MB per file, 200,000 rows per table, 20,000 rows returned by one query ' +
        '(the table view shows the first 300). A query running longer than 25 seconds is stopped.</p>';
    }
    return '<p>' + esc(T('helpIntro')) + '</p>' +
      '<h3>إزاي تستخدمها</h3><ul>' +
      '<li>ارمي ملف CSV أو Excel، أو دوس على واحد من البيانات الجاهزة.</li>' +
      '<li>كل ملف بيبقى جدول، وكل شيت في ملف Excel بيبقى جدول لوحده.</li>' +
      '<li>اكتب SQL في تبويب الاستعلام ودوس شغّل (Ctrl+Enter بيشغّل كمان).</li>' +
      '<li>تبويب النتيجة فيه الجدول، ورسم من أي عمود رقمي، وتنزيل CSV أو JSON، ورابط تشارك بيه.</li></ul>' +
      '<h3>إيه SQL اللي شغال</h3><p>المحرك SQLite مترجم لـWebAssembly، يعني SQL حقيقي: <code>SELECT</code> ' +
      'و<code>WHERE</code> و<code>JOIN</code> و<code>GROUP BY</code> و<code>HAVING</code> والاستعلامات المتداخلة ' +
      'و<code>WITH</code> ودوال الـwindow زي <code>ROW_NUMBER() OVER</code> و<code>CASE</code> ودوال التاريخ زي ' +
      '<code>strftime</code>.</p>' +
      '<h3>الأنواع بتتقري إزاي</h3><p>عمود الأرقام الصحيحة بيبقى INTEGER، والكسور REAL، والتواريخ بصيغة ISO بتبقى ' +
      'DATE. التواريخ اللي زي <code>03/04/2025</code> بتتحول لتاريخ بس لما اليوم والشهر ما يبقوش ملتبسين، وغير ' +
      'كده بتفضل نص — عشان اليوم ما يتحولش لشهر في صمت.</p>' +
      '<h3>الخصوصية</h3><p>الملفات بتتقري وتتستعلم جوه التاب نفسه. مفيش رفع ولا سيرفر خالص. الجداول والاستعلام ' +
      'بيتحفظوا في المتصفح ده بس، فلو قفلت التاب شغلك مش بيضيع.</p>' +
      '<h3>المشاركة</h3><p>رابط المشاركة شايل البيانات والاستعلام جواه في الرابط نفسه (مضغوطين). الملفات الكبيرة ' +
      'بيرجع لرابط فيه النتيجة بس. أي حد معاه الرابط يقدر يقرا البيانات اللي شاركتها، فتعامل معاه زي الملف نفسه.</p>' +
      '<h3>الحدود</h3><p>30 ميجا للملف، 200 ألف صف للجدول، 20 ألف صف في نتيجة الاستعلام (والجدول بيعرض أول 300)، ' +
      'والاستعلام اللي يعدي 25 ثانية بيتوقف.</p>';
  }

  /* ================= language ================= */

  var STATIC_IDS = {
    brandSub: 'brandSub', dataSub: 'dataSub', dropTitle: 'dropTitle', dropSub: 'dropSub',
    pickLbl: 'pickLbl', sampleTitle: 'sampleTitle', tablesTitle: 'tablesTitle', clearAll: 'clearAll',
    previewTitle: 'previewTitle', querySub: 'querySub', editorHint: 'editorHint', runLbl: 'run',
    formatBtn: 'format', clearSql: 'clear', snipTitle: 'snipTitle', histTitle: 'histTitle',
    clearHist: 'clear', copyRes: 'copy', shareLbl: 'shareLbl', chartTitle: 'chartTitle',
    resEmpty: 'resEmpty', installBtn: 'installHint'
  };
  var HEAD_IDS = { hData: 'data', hQuery: 'query', hRes: 'result', hHelp: 'help' };

  function setLang(lang, rerender) {
    S.lang = window.SFI18n.setLang(lang);
    try { localStorage.setItem('sf_lang', S.lang); } catch (e) {}
    Object.keys(STATIC_IDS).forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.textContent = T(STATIC_IDS[id]);
    });
    Object.keys(HEAD_IDS).forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.textContent = T(HEAD_IDS[id]);
    });
    window.SFI18n.applyStatic();
    var lb = $('#langBtn');
    if (lb) { lb.textContent = T('langLabel'); lb.title = T('langTitle'); }
    if (rerender !== false) {
      renderSamples(); renderTables(); renderSnippets(); renderHistory();
      if (S.result) renderResult();
      if ($('#helpBody')) $('#helpBody').innerHTML = helpHtml();
    }
  }

  /* ================= wiring ================= */

  function formatSQL(sql) {
    var kw = ['select', 'from', 'where', 'group by', 'order by', 'having', 'limit', 'left join', 'right join',
      'inner join', 'outer join', 'join', 'union all', 'union', 'with', 'on', 'case', 'when', 'then', 'else', 'end'];
    var out = String(sql || '').replace(/\s+/g, ' ').trim();
    kw.forEach(function (k) {
      var re = new RegExp('\\b' + k.replace(/ /g, '\\s+') + '\\b', 'gi');
      out = out.replace(re, k.toUpperCase());
    });
    ['FROM', 'WHERE', 'GROUP BY', 'ORDER BY', 'HAVING', 'LIMIT', 'LEFT JOIN', 'RIGHT JOIN', 'INNER JOIN',
      'OUTER JOIN', 'JOIN', 'UNION ALL', 'UNION'].forEach(function (k) {
      out = out.replace(new RegExp('\\s+' + k.replace(/ /g, '\\s+') + '\\b', 'g'), '\n' + k);
    });
    return out.trim();
  }

  function wire() {
    $$('.tab').forEach(function (t) {
      t.addEventListener('click', function () { go(t.getAttribute('data-view')); });
    });
    $('#langBtn').addEventListener('click', function () {
      setLang(S.lang === 'ar' ? 'en' : 'ar', true);
      saveSession();
    });
    $('#pickBtn').addEventListener('click', function (e) { e.stopPropagation(); $('#fileInput').click(); });
    $('#drop').addEventListener('click', function () { $('#fileInput').click(); });
    $('#drop').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#fileInput').click(); }
    });
    $('#fileInput').addEventListener('change', function () {
      handleFiles(this.files);
      this.value = '';
    });
    ['dragenter', 'dragover'].forEach(function (ev) {
      $('#drop').addEventListener(ev, function (e) { e.preventDefault(); $('#drop').classList.add('over'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      $('#drop').addEventListener(ev, function (e) { e.preventDefault(); $('#drop').classList.remove('over'); });
    });
    $('#drop').addEventListener('drop', function (e) {
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) handleFiles(e.dataTransfer.files);
    });
    $('#clearAll').addEventListener('click', function () {
      if (!confirm(T('clearConfirm'))) return;
      S.tables = []; S.result = null; S.previewId = null; S.history = []; S.engineSig = '';
      $('#sql').value = ''; S.query = '';
      renderTables(); renderSnippets(); renderHistory(); renderResult(); updateTabs();
      if (window.SFStore) window.SFStore.clear();
      pushTables();
      go('data');
    });
    $('#runBtn').addEventListener('click', runQuery);
    $('#sql').addEventListener('input', function () { S.query = this.value; });
    $('#sql').addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); runQuery(); }
    });
    $('#clearSql').addEventListener('click', function () { $('#sql').value = ''; S.query = ''; $('#sql').focus(); });
    $('#formatBtn').addEventListener('click', function () { $('#sql').value = formatSQL($('#sql').value); });
    $('#clearHist').addEventListener('click', function () { S.history = []; renderHistory(); saveSession(); });
    $('#copyRes').addEventListener('click', function () {
      if (!S.result) return;
      var lines = [S.result.columns.map(function (c) { return c.label || c.name; }).join('\t')];
      S.result.rows.slice(0, 2000).forEach(function (r) {
        lines.push(r.map(function (v) { return v === null || v === undefined ? '' : String(v); }).join('\t'));
      });
      copyText(lines.join('\n')).then(function (ok) { toast(ok ? T('copiedTable') : T('copyFailed')); });
    });
    $('#dlCsv').addEventListener('click', function () {
      if (!S.result) return;
      download('sqlforge-result.csv', P.toCSV(S.result.columns, S.result.rows), 'text/csv;charset=utf-8');
    });
    $('#dlJson').addEventListener('click', function () {
      if (!S.result) return;
      var objs = S.result.rows.map(function (r) {
        var o = {};
        S.result.columns.forEach(function (c, i) { o[c.label || c.name] = r[i]; });
        return o;
      });
      download('sqlforge-result.json', JSON.stringify(objs, null, 2), 'application/json');
    });
    $('#shareBtn').addEventListener('click', openShareSheet);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeSheet(); });
  }

  /* ================= boot ================= */

  function boot() {
    var savedLang = 'ar';
    try { savedLang = localStorage.getItem('sf_lang') || 'ar'; } catch (e) {}
    setLang(savedLang, false);
    renderSamples();
    $('#helpBody').innerHTML = helpHtml();
    wire();
    renderTables();
    renderSnippets();
    renderHistory();
    updateTabs();
    startWorker();

    var installEvt = null;
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      installEvt = e;
      $('#installBtn').hidden = false;
    });
    $('#installBtn').addEventListener('click', function () {
      if (installEvt) { installEvt.prompt(); installEvt = null; $('#installBtn').hidden = true; }
    });

    loadFromHash().then(function (fromLink) {
      if (fromLink) { saveSession(); return; }
      return restoreSession().then(function (restored) {
        if (restored) { toast(T('restored')); go('query'); }
      });
    });

    /* A share link pasted into a tab that already has the app open only changes
       the fragment, so the page never reloads. Read it here too. */
    window.addEventListener('hashchange', function () {
      if ((location.hash || '').indexOf('s=') >= 0) loadFromHash();
    });

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  /* exposed for the test harness only */
  window.__sqlforge = {
    state: S, runQuery: runQuery, handleFiles: handleFiles, buildShare: buildShare, formatSQL: formatSQL
  };
})();
