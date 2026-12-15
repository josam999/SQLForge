/* SQLForge — the SQL engine, in a worker.
   SQLite compiled to WebAssembly (sql.js) runs here, off the UI thread, so a
   heavy query never freezes the page and the page can kill a runaway one by
   restarting the worker. Nothing is sent anywhere: the worker, the database and
   the data all live inside the tab. */
/* global initSqlJs */
'use strict';

importScripts('sql-wasm.js');

var SQL = null;
var db = null;
var MAX_RETURN_ROWS = 20000;
var readyPromise = null;

function ready() {
  if (!readyPromise) {
    readyPromise = initSqlJs({ locateFile: function (f) { return f; } }).then(function (mod) {
      SQL = mod;
      return true;
    });
  }
  return readyPromise;
}

function q(name) { return '"' + String(name).replace(/"/g, '""') + '"'; }

function sqlType(t) {
  if (t === 'INTEGER') return 'INTEGER';
  if (t === 'REAL') return 'REAL';
  return 'TEXT';
}

function buildDatabase(tables) {
  if (db) { try { db.close(); } catch (e) { /* ignore */ } }
  db = new SQL.Database();
  var counts = [];
  for (var t = 0; t < tables.length; t++) {
    var table = tables[t];
    var cols = table.columns.map(function (c) { return q(c.name) + ' ' + sqlType(c.type); });
    db.run('CREATE TABLE ' + q(table.name) + ' (' + cols.join(', ') + ')');
    if (table.rows.length) {
      var placeholders = table.columns.map(function () { return '?'; }).join(',');
      var stmt = db.prepare('INSERT INTO ' + q(table.name) + ' VALUES (' + placeholders + ')');
      db.run('BEGIN');
      try {
        for (var r = 0; r < table.rows.length; r++) stmt.run(table.rows[r]);
        db.run('COMMIT');
      } catch (e) {
        db.run('ROLLBACK');
        stmt.free();
        throw e;
      }
      stmt.free();
    }
    counts.push({ name: table.name, rows: table.rows.length, columns: table.columns.length });
  }
  try { db.run('ANALYZE'); } catch (e) { /* ANALYZE is optional */ }
  return counts;
}

function runQuery(sql) {
  var t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  var sets = db.exec(sql);
  var ms = ((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()) - t0;
  if (!sets.length) {
    return { columns: [], rows: [], ms: Math.round(ms), changes: db.getRowsModified(), empty: true };
  }
  var last = sets[sets.length - 1];
  var rows = last.values;
  var truncated = false;
  if (rows.length > MAX_RETURN_ROWS) { rows = rows.slice(0, MAX_RETURN_ROWS); truncated = true; }
  return {
    columns: last.columns.map(function (c) { return { name: c, label: c, type: 'TEXT' }; }),
    rows: rows,
    ms: Math.round(ms),
    truncated: truncated,
    sets: sets.length
  };
}

self.onmessage = function (e) {
  var msg = e.data || {};
  var id = msg.id;
  function post(obj) { obj.id = id; self.postMessage(obj); }

  if (msg.type === 'ping') {
    ready().then(function () { post({ ok: true, pong: true }); }, function (err) { post({ ok: false, error: String(err && err.message || err) }); });
    return;
  }

  if (msg.type === 'load') {
    ready().then(function () {
      var t0 = Date.now();
      var counts = buildDatabase(msg.tables || []);
      post({ ok: true, counts: counts, ms: Date.now() - t0 });
    }).catch(function (err) {
      post({ ok: false, error: String(err && err.message || err) });
    });
    return;
  }

  if (msg.type === 'query') {
    ready().then(function () {
      if (!db) db = new SQL.Database();
      var out = runQuery(msg.sql);
      out.ok = true;
      post(out);
    }).catch(function (err) {
      post({ ok: false, error: String(err && err.message || err), name: err && err.name });
    });
    return;
  }

  if (msg.type === 'schema') {
    ready().then(function () {
      if (!db) { post({ ok: true, tables: [] }); return; }
      var res = db.exec("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name");
      var names = res.length ? res[0].values.map(function (r) { return r[0]; }) : [];
      var tables = names.map(function (n) {
        var info = db.exec('PRAGMA table_info(' + q(n) + ')');
        var cols = info.length ? info[0].values.map(function (r) { return { name: r[1], type: r[2] }; }) : [];
        var cnt = db.exec('SELECT COUNT(*) FROM ' + q(n));
        return { name: n, columns: cols, rows: cnt.length ? cnt[0].values[0][0] : 0 };
      });
      post({ ok: true, tables: tables });
    }).catch(function (err) {
      post({ ok: false, error: String(err && err.message || err) });
    });
  }
};
