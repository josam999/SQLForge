/* SQLForge — CSV parsing, type inference and CSV export.
   Runs in the browser and in Node (the test harness imports it), so the same
   code that reads his file is the code under test. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SFParse = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MAX_ROWS = 200000;
  var MAX_COLS = 200;

  /* ---------- small helpers ---------- */

  function stripBOM(text) {
    if (text && text.charCodeAt(0) === 0xfeff) return text.slice(1);
    return text;
  }

  function isEmpty(v) { return v === null || v === undefined || v === ''; }

  var RE_INT = /^[+-]?\d+$/;
  var RE_REAL = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
  var RE_THOUSANDS = /^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/;
  var RE_ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
  var RE_ISO_DT = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/;
  var RE_DMY = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/;

  function isInt(s) {
    if (!RE_INT.test(s)) return false;
    var n = Number(s);
    return Number.isFinite(n) && Math.abs(n) <= 9007199254740991;
  }
  function isReal(s) {
    if (!RE_REAL.test(s)) return false;
    var n = Number(s);
    return Number.isFinite(n);
  }
  function isThousandsNumber(s) { return RE_THOUSANDS.test(s); }

  function validYMD(y, m, d) {
    y = +y; m = +m; d = +d;
    if (m < 1 || m > 12 || d < 1 || d > 31) return false;
    var dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }
  function pad(n) { n = String(n); return n.length < 2 ? '0' + n : n; }

  /* Date normalising. Returns {iso} for a value this column can read as a date,
     or null. A DMY/MDY column where every row is ambiguous (day and month both
     <= 12) is NOT guessed: guessing there silently swaps days and months, so it
     stays text and the app says so. */
  function readDate(v, order) {
    var m = RE_ISO_DATE.exec(v);
    if (m && validYMD(m[1], m[2], m[3])) return { iso: m[1] + '-' + m[2] + '-' + m[3] };
    m = RE_ISO_DT.exec(v);
    if (m && validYMD(m[1], m[2], m[3])) {
      return { iso: m[1] + '-' + m[2] + '-' + m[3] + ' ' + pad(m[4]) + ':' + pad(m[5]) + (m[6] ? ':' + pad(m[6]) : '') };
    }
    m = RE_DMY.exec(v);
    if (m) {
      var a = +m[1], b = +m[2], y = m[3];
      if (order === 'dmy' && validYMD(y, b, a)) return { iso: y + '-' + pad(b) + '-' + pad(a) };
      if (order === 'mdy' && validYMD(y, a, b)) return { iso: y + '-' + pad(a) + '-' + pad(b) };
    }
    return null;
  }

  /* Decide the day/month order for a set of values, or 'ambiguous'. */
  function dateOrder(values) {
    var dmy = false, mdy = false, ambiguous = 0, seen = 0;
    for (var i = 0; i < values.length; i++) {
      var v = values[i];
      if (isEmpty(v)) continue;
      if (RE_ISO_DATE.test(v) || RE_ISO_DT.test(v)) return 'iso';
      var m = RE_DMY.exec(v);
      if (!m) return null;
      seen++;
      var a = +m[1], b = +m[2];
      if (a > 12 && b <= 12) dmy = true;
      else if (b > 12 && a <= 12) mdy = true;
      else ambiguous++;
    }
    if (!seen) return null;
    if (dmy && mdy) return null;
    if (dmy) return 'dmy';
    if (mdy) return 'mdy';
    return ambiguous ? 'ambiguous' : null;
  }

  /* ---------- delimiter detection ---------- */

  function countFields(line, delim) {
    var n = 1, q = false;
    for (var i = 0; i < line.length; i++) {
      var c = line[i];
      if (c === '"') { q = !q; continue; }
      if (!q && c === delim) n++;
    }
    return n;
  }

  function detectDelimiter(text) {
    var candidates = [',', ';', '\t', '|'];
    var lines = text.split(/\r?\n/).filter(function (l) { return l.trim() !== ''; }).slice(0, 12);
    if (!lines.length) return ',';
    var best = ',', bestScore = -1;
    for (var c = 0; c < candidates.length; c++) {
      var d = candidates[c];
      var counts = lines.map(function (l) { return countFields(l, d); });
      var max = Math.max.apply(null, counts);
      if (max < 2) continue;
      var same = counts.filter(function (x) { return x === max; }).length;
      var score = (same / counts.length) * 100 + max;
      if (score > bestScore) { bestScore = score; best = d; }
    }
    return best;
  }

  /* ---------- the parser (RFC 4180 with a permissive tail) ---------- */

  function parseDelimited(text, delim) {
    text = stripBOM(String(text));
    var rows = [], row = [], field = '', i = 0, inQuotes = false, len = text.length;
    delim = delim || ',';
    while (i < len) {
      var ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
          inQuotes = false; i++; continue;
        }
        field += ch; i++; continue;
      }
      if (ch === '"' && field === '') { inQuotes = true; i++; continue; }
      if (ch === delim) { row.push(field); field = ''; i++; continue; }
      if (ch === '\r') { i++; continue; }
      if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; continue; }
      field += ch; i++;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    /* drop trailing empty rows a file may end with */
    while (rows.length && rows[rows.length - 1].every(function (v) { return v === ''; })) rows.pop();
    return rows;
  }

  /* ---------- identifiers ---------- */

  function sanitizeIdent(s, fallback) {
    var out = String(s == null ? '' : s).trim()
      .replace(/[\s\u00a0]+/g, '_')
      .replace(/[^\p{L}\p{N}_]+/gu, '_')
      .replace(/_{2,}/g, '_')
      .replace(/^_+|_+$/g, '');
    if (!out) out = fallback || 'col';
    if (/^\d/.test(out)) out = 'c_' + out;
    return out;
  }

  function uniqueIdent(base, used) {
    var name = base, n = 2;
    while (used[name.toLowerCase()]) { name = base + '_' + n; n++; }
    used[name.toLowerCase()] = true;
    return name;
  }

  /* ---------- header + types ---------- */

  function looksLikeHeader(first, second) {
    if (!first || !first.length) return false;
    var filled = first.filter(function (v) { return String(v).trim() !== ''; });
    if (!filled.length) return false;
    /* any number-ish value in row 0 means it is data, not a header */
    for (var i = 0; i < first.length; i++) {
      var v = String(first[i]).trim();
      if (v !== '' && (isInt(v) || isReal(v))) return false;
    }
    if (!second) return true;
    /* row 1 has a number where row 0 has text -> row 0 was labels */
    var numericBelow = second.some(function (v) { var s = String(v).trim(); return s !== '' && (isInt(s) || isReal(s)); });
    return numericBelow || true;
  }

  function inferType(values) {
    var sample = [], i, v;
    for (i = 0; i < values.length && sample.length < 5000; i++) {
      v = values[i];
      if (isEmpty(v)) continue;
      sample.push(String(v).trim());
    }
    if (!sample.length) return 'TEXT';
    var allInt = true, allReal = true, allThousands = true, allBool = true;
    for (i = 0; i < sample.length; i++) {
      v = sample[i];
      if (allInt && !isInt(v)) allInt = false;
      if (allReal && !isReal(v)) allReal = false;
      if (allThousands && !isThousandsNumber(v)) allThousands = false;
      if (allBool && !/^(true|false|yes|no)$/i.test(v)) allBool = false;
      if (!allInt && !allReal && !allThousands && !allBool) break;
    }
    if (allInt) return 'INTEGER';
    if (allReal) return 'REAL';
    if (allThousands) return 'REAL';
    var order = dateOrder(sample);
    if (order && order !== 'ambiguous') return 'DATE';
    return 'TEXT';
  }

  function coerce(v, type, order) {
    if (isEmpty(v)) return null;
    var s = String(v).trim();
    if (s === '') return null;
    if (type === 'INTEGER') { var n = Number(s); return Number.isFinite(n) ? Math.trunc(n) : null; }
    if (type === 'REAL') { var r = Number(s.replace(/,/g, '')); return Number.isFinite(r) ? r : null; }
    if (type === 'DATE') { var d = readDate(s, order); return d ? d.iso : s; }
    return String(v);
  }

  /* Turn a raw parsed matrix into {columns, rows, header, notes}. */
  function buildTable(matrix, opts) {
    opts = opts || {};
    var notes = [];
    if (!matrix.length) return { columns: [], rows: [], header: false, notes: ['empty'] };
    var width = 0;
    matrix.forEach(function (r) { if (r.length > width) width = r.length; });
    if (width > MAX_COLS) {
      notes.push('too_many_columns');
      width = MAX_COLS;
    }
    var header = opts.header;
    if (header === undefined) header = looksLikeHeader(matrix[0], matrix[1]);
    var labels = [], i;
    for (i = 0; i < width; i++) labels.push(header ? String(matrix[0][i] == null ? '' : matrix[0][i]).trim() : '');
    var used = {};
    var columns = labels.map(function (lbl, idx) {
      var base = sanitizeIdent(lbl || ('col_' + (idx + 1)), 'col_' + (idx + 1));
      return { name: uniqueIdent(base, used), label: lbl || base, type: 'TEXT' };
    });
    var body = matrix.slice(header ? 1 : 0);
    if (body.length > MAX_ROWS) { notes.push('too_many_rows'); body = body.slice(0, MAX_ROWS); }

    /* column-major sample for inference */
    var colValues = columns.map(function () { return []; });
    for (var r = 0; r < body.length; r++) {
      var row = body[r];
      for (var c = 0; c < columns.length; c++) colValues[c].push(row[c]);
    }
    columns.forEach(function (col, idx) {
      col.type = inferType(colValues[idx]);
    });
    var dateOrderByCol = columns.map(function (col, idx) {
      return col.type === 'DATE' ? dateOrder(colValues[idx].filter(function (v) { return !isEmpty(v); }).map(String)) : null;
    });
    var rows = new Array(body.length);
    for (var ri = 0; ri < body.length; ri++) {
      var src = body[ri], out = new Array(columns.length);
      for (var ci = 0; ci < columns.length; ci++) out[ci] = coerce(src[ci], columns[ci].type, dateOrderByCol[ci]);
      rows[ri] = out;
    }
    return { columns: columns, rows: rows, header: header, notes: notes };
  }

  /* ---------- file entry points ---------- */

  function tableNameFromFile(fileName) {
    var base = String(fileName || 'table').replace(/\.[^.]+$/, '');
    var name = sanitizeIdent(base, 'table');
    return name;
  }

  function parseCSVText(text, fileName) {
    var delim = detectDelimiter(text);
    var matrix = parseDelimited(text, delim);
    var built = buildTable(matrix);
    return {
      name: tableNameFromFile(fileName),
      columns: built.columns,
      rows: built.rows,
      header: built.header,
      notes: built.notes,
      delimiter: delim
    };
  }

  /* ---------- export ---------- */

  function csvCell(v) {
    if (v === null || v === undefined) return '';
    var s = String(v);
    if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function toCSV(columns, rows) {
    var head = columns.map(function (c) { return csvCell(c.label || c.name); }).join(',');
    var lines = [head];
    for (var i = 0; i < rows.length; i++) lines.push(rows[i].map(csvCell).join(','));
    return lines.join('\r\n');
  }

  return {
    MAX_ROWS: MAX_ROWS, MAX_COLS: MAX_COLS,
    stripBOM: stripBOM,
    detectDelimiter: detectDelimiter,
    parseDelimited: parseDelimited,
    parseCSVText: parseCSVText,
    buildTable: buildTable,
    inferType: inferType,
    dateOrder: dateOrder,
    sanitizeIdent: sanitizeIdent,
    tableNameFromFile: tableNameFromFile,
    toCSV: toCSV,
    isEmpty: isEmpty
  };
});
