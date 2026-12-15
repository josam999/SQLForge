/* SQLForge — charts drawn as SVG by hand. No chart library: the whole page has
   to work offline from a static host, and a 200 KB dependency for four chart
   types is not worth it. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SFChart = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var COLORS = ['#1457c0', '#1e6bef', '#5b95f7', '#0f3f86', '#8fb8fb', '#08203f', '#0f7a4f', '#8a5300'];
  var W = 720, H = 300;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function fmtNum(v) {
    if (v === null || v === undefined || v === '' || isNaN(v)) return '';
    var n = Number(v);
    if (!isFinite(n)) return '';
    var abs = Math.abs(n);
    if (abs >= 1e9) return trim(n / 1e9) + 'B';
    if (abs >= 1e6) return trim(n / 1e6) + 'M';
    if (abs >= 1e4) return trim(n / 1e3) + 'k';
    return trim(n);
  }
  function trim(n) {
    var r = Math.round(n * 100) / 100;
    return String(r).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function niceStep(range, ticks) {
    var rough = range / ticks;
    var pow = Math.pow(10, Math.floor(Math.log10(rough || 1)));
    var norm = rough / pow;
    var step;
    if (norm <= 1) step = 1; else if (norm <= 2) step = 2; else if (norm <= 2.5) step = 2.5;
    else if (norm <= 5) step = 5; else step = 10;
    return step * pow;
  }

  function scaleY(values, height, padTop) {
    var max = -Infinity, min = Infinity;
    values.forEach(function (v) { if (typeof v === 'number' && isFinite(v)) { if (v > max) max = v; if (v < min) min = v; } });
    if (max === -Infinity) { max = 1; min = 0; }
    var lo = Math.min(0, min);
    var hi = max === lo ? lo + 1 : max;
    var step = niceStep(hi - lo, 5);
    lo = Math.floor(lo / step) * step;
    hi = Math.ceil(hi / step) * step;
    if (hi === lo) hi = lo + step;
    var ticks = [];
    for (var t = lo; t <= hi + step / 2; t += step) ticks.push(Math.round(t * 1e6) / 1e6);
    var span = hi - lo;
    return {
      lo: lo, hi: hi, ticks: ticks,
      y: function (v) { return padTop + height - ((v - lo) / span) * height; }
    };
  }

  /* data: {labels:[string], series:[{name, values:[number|null]}], type} */
  function render(data) {
    var labels = data.labels || [];
    var series = (data.series || []).filter(function (s) { return s && s.values && s.values.length; });
    var type = data.type || 'bar';
    if (!labels.length || !series.length) {
      return '<div class="empty">' + esc(data.emptyText || '') + '</div>';
    }
    if (type === 'donut') return donut(labels, series[0]);
    if (type === 'bar') return bars(labels, series);
    return lines(labels, series, type === 'area');
  }

  /* ---------------- vertical bars (grouped when there are several series) ---------------- */
  function bars(labels, series) {
    var padL = 56, padR = 14, padT = 18, padB = 46;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var all = [];
    series.forEach(function (s) { s.values.forEach(function (v) { all.push(typeof v === 'number' ? v : null); }); });
    var sc = scaleY(all, plotH, padT);
    var groups = labels.length;
    var groupW = plotW / Math.max(groups, 1);
    var barW = Math.min(46, (groupW * 0.72) / series.length);
    var svg = ['<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(data_label(labels, series)) + '" preserveAspectRatio="xMidYMid meet">'];

    sc.ticks.forEach(function (t) {
      var y = sc.y(t);
      svg.push('<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + y + '" y2="' + y + '" stroke="#eef2f9" stroke-width="1"/>');
      svg.push('<text x="' + (padL - 8) + '" y="' + (y + 4) + '" text-anchor="end" font-size="11" fill="#7b8aa5">' + esc(fmtNum(t)) + '</text>');
    });
    svg.push('<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + sc.y(sc.lo) + '" y2="' + sc.y(sc.lo) + '" stroke="#dde6f4" stroke-width="1.2"/>');

    var rotate = labels.length > 7 || labels.some(function (l) { return String(l).length > 9; });
    labels.forEach(function (label, i) {
      var cx = padL + groupW * i + groupW / 2;
      var cluster = barW * series.length;
      series.forEach(function (s, si) {
        var v = s.values[i];
        if (typeof v !== 'number' || !isFinite(v)) return;
        var y0 = sc.y(Math.max(0, 0));
        var yv = sc.y(v);
        var top = Math.min(y0, yv), h = Math.max(1, Math.abs(y0 - yv));
        var x = cx - cluster / 2 + si * barW + barW * 0.12;
        svg.push('<rect x="' + x.toFixed(1) + '" y="' + top.toFixed(1) + '" width="' + (barW * 0.76).toFixed(1) + '" height="' + h.toFixed(1) +
          '" rx="4" fill="' + COLORS[si % COLORS.length] + '"><title>' + esc(label + ' · ' + s.name + ': ' + fmtNum(v)) + '</title></rect>');
        if (series.length === 1 && labels.length <= 10 && h > 16) {
          svg.push('<text x="' + cx.toFixed(1) + '" y="' + (top - 5).toFixed(1) + '" text-anchor="middle" font-size="10.5" font-weight="700" fill="#3d4f6d">' + esc(fmtNum(v)) + '</text>');
        }
      });
      var lx = cx, ly = H - padB + 16;
      var txt = String(label);
      if (txt.length > 16) txt = txt.slice(0, 15) + '…';
      if (rotate) {
        svg.push('<text x="' + lx.toFixed(1) + '" y="' + ly + '" text-anchor="end" font-size="10.5" fill="#3d4f6d" transform="rotate(-32 ' + lx.toFixed(1) + ' ' + ly + ')">' + esc(txt) + '<title>' + esc(label) + '</title></text>');
      } else {
        svg.push('<text x="' + lx.toFixed(1) + '" y="' + ly + '" text-anchor="middle" font-size="10.5" fill="#3d4f6d">' + esc(txt) + '<title>' + esc(label) + '</title></text>');
      }
    });
    svg.push('</svg>');
    return svg.join('');
  }

  /* ---------------- lines and areas ---------------- */
  function lines(labels, series, area) {
    var padL = 56, padR = 14, padT = 18, padB = 46;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var all = [];
    series.forEach(function (s) { s.values.forEach(function (v) { all.push(typeof v === 'number' ? v : null); }); });
    var sc = scaleY(all, plotH, padT);
    var n = labels.length;
    var xAt = function (i) { return n === 1 ? padL + plotW / 2 : padL + (plotW * i) / (n - 1); };
    var svg = ['<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(data_label(labels, series)) + '" preserveAspectRatio="xMidYMid meet">'];
    sc.ticks.forEach(function (t) {
      var y = sc.y(t);
      svg.push('<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + y + '" y2="' + y + '" stroke="#eef2f9"/>');
      svg.push('<text x="' + (padL - 8) + '" y="' + (y + 4) + '" text-anchor="end" font-size="11" fill="#7b8aa5">' + esc(fmtNum(t)) + '</text>');
    });
    series.forEach(function (s, si) {
      var color = COLORS[si % COLORS.length];
      var pts = [], segs = [];
      s.values.forEach(function (v, i) {
        if (typeof v === 'number' && isFinite(v)) { pts.push([xAt(i), sc.y(v), v, i]); }
      });
      if (!pts.length) return;
      var d = pts.map(function (p, k) { return (k ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' ');
      if (area) {
        var base = sc.y(sc.lo);
        svg.push('<path d="' + d + ' L' + pts[pts.length - 1][0].toFixed(1) + ' ' + base.toFixed(1) + ' L' + pts[0][0].toFixed(1) + ' ' + base.toFixed(1) + ' Z" fill="' + color + '" opacity=".14"/>');
      }
      svg.push('<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>');
      if (pts.length <= 60) {
        pts.forEach(function (p) {
          svg.push('<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="3.4" fill="#fff" stroke="' + color + '" stroke-width="2"><title>' +
            esc(labels[p[3]] + ' · ' + s.name + ': ' + fmtNum(p[2])) + '</title></circle>');
        });
      }
      segs = null;
    });
    var step = Math.ceil(n / 8);
    labels.forEach(function (label, i) {
      if (i % step !== 0 && i !== n - 1) return;
      var txt = String(label);
      if (txt.length > 14) txt = txt.slice(0, 13) + '…';
      svg.push('<text x="' + xAt(i).toFixed(1) + '" y="' + (H - padB + 16) + '" text-anchor="middle" font-size="10.5" fill="#3d4f6d">' + esc(txt) + '<title>' + esc(label) + '</title></text>');
    });
    svg.push('</svg>');
    return svg.join('');
  }

  /* ---------------- donut ---------------- */
  function donut(labels, series) {
    var items = labels.map(function (l, i) {
      var v = series.values[i];
      return { label: String(l), value: typeof v === 'number' && isFinite(v) ? Math.abs(v) : 0 };
    }).filter(function (it) { return it.value > 0; });
    items.sort(function (a, b) { return b.value - a.value; });
    if (items.length > 8) {
      var rest = items.slice(7).reduce(function (s, it) { return s + it.value; }, 0);
      items = items.slice(0, 7);
      items.push({ label: '…', value: rest, other: true });
    }
    var total = items.reduce(function (s, it) { return s + it.value; }, 0) || 1;
    var cx = 180, cy = H / 2, r = 96, rIn = 58;
    var svg = ['<svg viewBox="0 0 720 ' + H + '" role="img" aria-label="' + esc(series.name) + '" preserveAspectRatio="xMidYMid meet">'];
    var a0 = -Math.PI / 2;
    items.forEach(function (it, i) {
      var frac = it.value / total;
      var a1 = a0 + frac * Math.PI * 2;
      var large = a1 - a0 > Math.PI ? 1 : 0;
      var x0 = cx + r * Math.cos(a0), y0 = cy + r * Math.sin(a0);
      var x1 = cx + r * Math.cos(a1), y1 = cy + r * Math.sin(a1);
      var xi1 = cx + rIn * Math.cos(a1), yi1 = cy + rIn * Math.sin(a1);
      var xi0 = cx + rIn * Math.cos(a0), yi0 = cy + rIn * Math.sin(a0);
      var color = it.other ? '#b9c9e4' : COLORS[i % COLORS.length];
      if (frac > 0.999) {
        svg.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + ((r + rIn) / 2) + '" fill="none" stroke="' + color + '" stroke-width="' + (r - rIn) + '"/>');
      } else {
        svg.push('<path d="M' + x0.toFixed(1) + ' ' + y0.toFixed(1) + ' A' + r + ' ' + r + ' 0 ' + large + ' 1 ' + x1.toFixed(1) + ' ' + y1.toFixed(1) +
          ' L' + xi1.toFixed(1) + ' ' + yi1.toFixed(1) + ' A' + rIn + ' ' + rIn + ' 0 ' + large + ' 0 ' + xi0.toFixed(1) + ' ' + yi0.toFixed(1) +
          ' Z" fill="' + color + '"><title>' + esc(it.label + ': ' + fmtNum(it.value) + ' (' + Math.round(frac * 100) + '%)') + '</title></path>');
      }
      a0 = a1;
    });
    svg.push('<text x="' + cx + '" y="' + (cy - 2) + '" text-anchor="middle" font-size="13" fill="#7b8aa5">' + esc(series.name) + '</text>');
    svg.push('<text x="' + cx + '" y="' + (cy + 20) + '" text-anchor="middle" font-size="17" font-weight="800" fill="#0b1b33">' + esc(fmtNum(total)) + '</text>');
    /* legend on the right, as rows */
    var lx = 330, ly = 40;
    items.forEach(function (it, i) {
      var color = it.other ? '#b9c9e4' : COLORS[i % COLORS.length];
      svg.push('<rect x="' + lx + '" y="' + (ly - 9) + '" width="11" height="11" rx="3" fill="' + color + '"/>');
      var name = it.label.length > 22 ? it.label.slice(0, 21) + '…' : it.label;
      svg.push('<text x="' + (lx + 18) + '" y="' + ly + '" font-size="11.5" fill="#3d4f6d">' + esc(name) + ' · ' + esc(fmtNum(it.value)) + '</text>');
      ly += 24;
    });
    svg.push('</svg>');
    return svg.join('');
  }

  function data_label(labels, series) {
    return series.map(function (s) { return s.name; }).join(', ');
  }

  return { render: render, fmtNum: fmtNum, COLORS: COLORS };
});
