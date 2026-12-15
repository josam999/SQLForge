/* SQLForge — share links.
   A share link carries the whole job inside the URL fragment: the tables, the
   query and the chart choice. Deflate + base64url keeps a normal file small
   enough for a chat message, and the fragment never reaches a server, so the
   data still never leaves the device. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SFShare = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var nodeZlib = null;
  try { if (typeof require === 'function' && typeof CompressionStream === 'undefined') nodeZlib = require('zlib'); } catch (e) { nodeZlib = null; }

  var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  var B64_LOOKUP = (function () {
    var m = {};
    for (var i = 0; i < B64.length; i++) m[B64[i]] = i;
    return m;
  })();

  function bytesToB64url(bytes) {
    var out = '', i;
    for (i = 0; i + 2 < bytes.length; i += 3) {
      var n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
      out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + B64[n & 63];
    }
    var rest = bytes.length - i;
    if (rest === 1) {
      var a = bytes[i] << 16;
      out += B64[(a >> 18) & 63] + B64[(a >> 12) & 63];
    } else if (rest === 2) {
      var b = (bytes[i] << 16) | (bytes[i + 1] << 8);
      out += B64[(b >> 18) & 63] + B64[(b >> 12) & 63] + B64[(b >> 6) & 63];
    }
    return out;
  }

  function b64urlToBytes(str) {
    var clean = String(str).replace(/[^A-Za-z0-9\-_]/g, '');
    var out = new Uint8Array(Math.floor(clean.length * 3 / 4));
    var o = 0, buf = 0, bits = 0;
    for (var i = 0; i < clean.length; i++) {
      var v = B64_LOOKUP[clean[i]];
      if (v === undefined) continue;
      buf = (buf << 6) | v; bits += 6;
      if (bits >= 8) { bits -= 8; out[o++] = (buf >> bits) & 255; }
    }
    return out.subarray(0, o);
  }

  function hasCompression() {
    return typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';
  }

  function bytesToText(bytes) {
    return new TextDecoder().decode(bytes);
  }
  function textToBytes(text) {
    return new TextEncoder().encode(text);
  }

  async function streamThrough(bytes, stream) {
    var rs = new Blob([bytes]).stream().pipeThrough(stream);
    var buf = await new Response(rs).arrayBuffer();
    return new Uint8Array(buf);
  }

  /* pack -> 'z' + deflate/base64url  |  'u' + plain/base64url
     Both forms are measured and the shorter one wins: on a small payload the
     deflate header costs more than it saves, and a share link is only ever as
     good as its length. */
  async function pack(obj) {
    var json = JSON.stringify(obj);
    var raw = textToBytes(json);
    var plain = 'u' + bytesToB64url(raw);
    var deflated = null;
    if (hasCompression()) {
      deflated = 'z' + bytesToB64url(await streamThrough(raw, new CompressionStream('deflate-raw')));
    } else if (nodeZlib) {
      deflated = 'z' + bytesToB64url(new Uint8Array(nodeZlib.deflateRawSync(Buffer.from(raw))));
    }
    if (deflated && deflated.length < plain.length) return deflated;
    return plain;
  }

  async function unpack(str) {
    str = String(str || '');
    var tag = str[0], body = str.slice(1);
    if (tag !== 'z' && tag !== 'u') { tag = 'u'; body = str; }
    var bytes = b64urlToBytes(body);
    if (tag === 'u') return JSON.parse(bytesToText(bytes));
    if (hasCompression()) {
      var out = await streamThrough(bytes, new DecompressionStream('deflate-raw'));
      return JSON.parse(bytesToText(out));
    }
    if (nodeZlib) {
      return JSON.parse(Buffer.from(nodeZlib.inflateRawSync(Buffer.from(bytes))).toString('utf8'));
    }
    throw new Error('no_inflate');
  }

  return { pack: pack, unpack: unpack, b64urlToBytes: b64urlToBytes, bytesToB64url: bytesToB64url };
});
