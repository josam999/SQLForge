/* SQLForge — the session survives a closed tab.
   IndexedDB holds the loaded tables, the current query and the chart choice, so
   reopening the app on his phone puts him back where he was instead of asking
   for the file again. Everything stays on the device. */
(function (root) {
  'use strict';

  var DB_NAME = 'sqlforge';
  var STORE = 'session';
  var KEY = 'current';
  var dbp = null;

  function open() {
    if (dbp) return dbp;
    dbp = new Promise(function (resolve, reject) {
      if (!root.indexedDB) { reject(new Error('no_idb')); return; }
      var req = root.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('idb_open')); };
    });
    return dbp;
  }

  function tx(mode) {
    return open().then(function (db) {
      return db.transaction(STORE, mode).objectStore(STORE);
    });
  }

  function save(value) {
    return tx('readwrite').then(function (store) {
      return new Promise(function (resolve, reject) {
        var req = store.put(value, KEY);
        req.onsuccess = function () { resolve(true); };
        req.onerror = function () { reject(req.error || new Error('idb_put')); };
      });
    }).catch(function () { return false; });
  }

  function load() {
    return tx('readonly').then(function (store) {
      return new Promise(function (resolve, reject) {
        var req = store.get(KEY);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { reject(req.error || new Error('idb_get')); };
      });
    }).catch(function () { return null; });
  }

  function clear() {
    return tx('readwrite').then(function (store) {
      return new Promise(function (resolve) {
        var req = store.delete(KEY);
        req.onsuccess = function () { resolve(true); };
        req.onerror = function () { resolve(false); };
      });
    }).catch(function () { return false; });
  }

  root.SFStore = { save: save, load: load, clear: clear };
})(typeof self !== 'undefined' ? self : this);
