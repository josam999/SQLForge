/* End-to-end test on the real app in a real Chrome, at his phone's size.
   Serves the folder, drives the UI, and checks what a user would see.

     node tests/e2e.mjs                 # every group except the heavy one
     node tests/e2e.mjs --group=core    # one group: core|files|share|misc|big
     node tests/e2e.mjs <baseUrl>       # run against a deployed site instead
*/
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import puppeteer from '/tmp/harness/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = resolve(process.cwd());
const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome';
const args = process.argv.slice(2);
const groupArg = (args.find((a) => a.startsWith('--group=')) || '').split('=')[1] || '';
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.csv': 'text/csv; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8'
};

let server = null, base = args.find((a) => !a.startsWith('--')) || '';
if (!base) {
  server = http.createServer(async (req, res) => {
    try {
      const url = decodeURIComponent(req.url.split('?')[0]);
      let p = join(ROOT, url === '/' ? 'index.html' : url);
      if (!p.startsWith(ROOT)) { res.writeHead(403).end(); return; }
      const s = await stat(p).catch(() => null);
      if (!s) { res.writeHead(404).end('not found'); return; }
      if (s.isDirectory()) p = join(p, 'index.html');
      const body = await readFile(p);
      res.writeHead(200, { 'Content-Type': MIME[extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(body);
    } catch (e) { res.writeHead(500).end(String(e)); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port + '/';
}

let pass = 0, fail = 0;
const failures = [];
async function step(name, fn) {
  try { await fn(); pass++; console.log('PASS', name); }
  catch (e) { fail++; failures.push(name + ': ' + (e && e.message)); console.log('FAIL', name, '-', e && e.message); }
}
const assert = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m || 'not equal') + ': got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b)); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: CHROME,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
  headless: 'new'
});
const consoleErrors = [];
const failedRequests = [];

async function openPage(ctx, viewport) {
  const page = await browser.newPage();
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + e.message));
  page.on('requestfailed', (r) => failedRequests.push(r.url() + ' ' + (r.failure() && r.failure().errorText)));
  await page.setViewport(viewport || { width: 360, height: 780, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  await page.goto(base, { waitUntil: 'networkidle2' });
  return page;
}

const snapshot = (page) => page.evaluate(() => {
  const s = window.__sqlforge.state;
  return {
    tables: s.tables.map((t) => ({ name: t.name, rows: t.rows.length, cols: t.columns.length, types: t.columns.map((c) => c.type), names: t.columns.map((c) => c.name) })),
    result: s.result ? { rows: s.result.rows.length, names: s.result.columns.map((c) => c.name), first: s.result.rows[0], ms: s.result.ms } : null,
    lang: s.lang, chart: s.chart
  };
});

async function runSql(page, sql) {
  await page.click('#tab-query');
  await page.evaluate((q) => {
    const ta = document.querySelector('#sql');
    ta.value = q;
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }, sql);
  await page.click('#runBtn');
  await page.waitForFunction(() => {
    const b = document.querySelector('#runBtn');
    return b && !b.disabled;
  }, { timeout: 40000 });
  await sleep(180);
}

async function upload(page, fixture) {
  const input = await page.$('#fileInput');
  await input.uploadFile(join(ROOT, 'tests/fixtures', fixture));
}

/* ================= groups ================= */

const groups = {};

groups.core = async () => {
  const ctx = await browser.createBrowserContext();
  const page = await openPage(ctx);

  await step('page loads with no console errors', async () => {
    assert((await page.title()).includes('SQLForge'), 'wrong title');
    assert(consoleErrors.length === 0, consoleErrors.join(' | '));
  });
  await step('no horizontal overflow at 360px', async () => {
    const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    assert(m.sw <= m.iw + 1, 'scrollWidth ' + m.sw + ' > ' + m.iw);
  });
  await step('service worker registers', async () => {
    const ok = await page.evaluate(async () => { const r = await navigator.serviceWorker.ready; return !!(r.active || r.installing || r.waiting); });
    assert(ok, 'no service worker');
  });
  await step('sample data loads 3 tables with inferred types', async () => {
    await page.click('#sampleChips button');
    await page.waitForFunction(() => window.__sqlforge.state.tables.length === 3, { timeout: 15000 });
    const s = await snapshot(page);
    eq(s.tables.map((t) => t.name).sort(), ['customers', 'orders', 'products']);
    const orders = s.tables.find((t) => t.name === 'orders');
    assert(orders.types.includes('DATE'), 'order_date not DATE: ' + orders.types);
    assert(orders.types.includes('INTEGER'), 'quantity not INTEGER: ' + orders.types);
  });
  await step('JOIN + GROUP BY query returns a real result', async () => {
    await runSql(page, `SELECT c.city AS city,
       COUNT(*) AS orders,
       ROUND(SUM(o.quantity * p.unit_price), 0) AS revenue
FROM orders o
JOIN customers c ON c.customer_id = o.customer_id
JOIN products p ON p.product_id = o.product_id
WHERE o.status = 'مكتمل'
GROUP BY c.city
ORDER BY revenue DESC;`);
    const s = await snapshot(page);
    assert(s.result, 'no result');
    eq(s.result.names, ['city', 'orders', 'revenue']);
    assert(s.result.rows > 3, 'expected several cities, got ' + s.result.rows);
    assert(typeof s.result.first[2] === 'number', 'revenue is not numeric');
  });
  await step('result view shows the table and a chart', async () => {
    assert(await page.evaluate(() => document.querySelector('#view-result').classList.contains('active')), 'result view not active');
    const bars = await page.evaluate(() => document.querySelectorAll('#chartWrap svg rect').length);
    assert(bars > 0, 'no chart bars');
    const stat = await page.$eval('#resStat', (el) => el.textContent);
    assert(/\d/.test(stat), 'no stats: ' + stat);
  });
  await step('chart type switch redraws', async () => {
    await page.evaluate(() => document.querySelectorAll('#chartTypes button')[1].click());
    await sleep(120);
    assert(await page.evaluate(() => document.querySelectorAll('#chartWrap svg path').length) > 0, 'line drew nothing');
    await page.evaluate(() => document.querySelectorAll('#chartTypes button')[3].click());
    await sleep(120);
    assert(await page.evaluate(() => document.querySelectorAll('#chartWrap svg path, #chartWrap svg circle').length) > 0, 'donut drew nothing');
    await page.evaluate(() => document.querySelectorAll('#chartTypes button')[0].click());
  });
  await step('window function works', async () => {
    await runSql(page, `WITH t AS (SELECT city, COUNT(*) AS n FROM customers GROUP BY city)
SELECT city, n, ROW_NUMBER() OVER (ORDER BY n DESC) AS rn FROM t ORDER BY rn;`);
    const s = await snapshot(page);
    eq(s.result.names, ['city', 'n', 'rn']);
    eq(s.result.first[2], 1);
  });
  await step('bad table name gives a friendly error naming the tables', async () => {
    await page.click('#tab-query');
    await page.evaluate(() => {
      const ta = document.querySelector('#sql');
      ta.value = 'SELECT * FROM nope;';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.click('#runBtn');
    await page.waitForFunction(() => document.querySelector('#queryMsg .msg.err'), { timeout: 20000 });
    const text = await page.$eval('#queryMsg', (el) => el.textContent);
    assert(text.includes('nope'), 'error does not name the table: ' + text);
    assert(text.includes('orders'), 'error does not list the real tables: ' + text);
  });
  await step('syntax error is reported, not swallowed', async () => {
    await runSql(page, 'SELECT FROM WHERE;');
    const text = await page.$eval('#queryMsg', (el) => el.textContent);
    assert(text.length > 0, 'no message');
  });
  await step('no console errors', async () => assert(consoleErrors.length === 0, consoleErrors.slice(0, 4).join(' | ')));
  await ctx.close();
};

groups.files = async () => {
  const ctx = await browser.createBrowserContext();
  const page = await openPage(ctx);

  await step('Arabic CSV: types, thousands separators, quoted comma', async () => {
    await upload(page, 'employees_ar.csv');
    await page.waitForFunction(() => window.__sqlforge.state.tables.length === 1, { timeout: 20000 });
    const s = await snapshot(page);
    const t = s.tables[0];
    assert(t.names.includes('الراتب'), 'arabic column missing: ' + t.names);
    eq(t.types, ['TEXT', 'TEXT', 'REAL', 'DATE', 'TEXT']);
    const row = await page.evaluate(() => window.__sqlforge.state.tables[0].rows[2]);
    eq(row[2], 9800);
    assert(String(row[4]).includes('سريع'), 'quoted comma cell lost: ' + row[4]);
  });
  await step('semicolon CSV with decimals is detected', async () => {
    await upload(page, 'sales_semicolon.csv');
    await page.waitForFunction(() => window.__sqlforge.state.tables.length === 2, { timeout: 20000 });
    const s = await snapshot(page);
    const t = s.tables[1];
    eq(t.cols, 4);
    eq(t.rows, 24);
    eq(t.types, ['TEXT', 'TEXT', 'REAL', 'INTEGER']);
  });
  await step('Excel with two sheets becomes two tables', async () => {
    await upload(page, 'store.xlsx');
    await page.waitForFunction(() => window.__sqlforge.state.tables.length === 4, { timeout: 25000 });
    const s = await snapshot(page);
    const names = s.tables.map((t) => t.name);
    assert(names.includes('store_products'), 'no store_products: ' + names);
    assert(names.includes('store_stores'), 'no store_stores: ' + names);
    const p = s.tables.find((t) => t.name === 'store_products');
    eq(p.rows, 25);
    assert(p.types.includes('DATE'), 'added_on not DATE: ' + p.types);
  });
  await step('a query across the uploaded Excel table works', async () => {
    await runSql(page, 'SELECT category, COUNT(*) AS n, ROUND(AVG(unit_price),2) AS avg_price FROM store_products GROUP BY category ORDER BY n DESC;');
    const s = await snapshot(page);
    eq(s.result.names, ['category', 'n', 'avg_price']);
    assert(s.result.rows >= 2, 'expected categories');
  });
  await step('a non-table file is refused with a message', async () => {
    const before = (await snapshot(page)).tables.length;
    await upload(page, 'binary.jpg');
    await sleep(900);
    eq((await snapshot(page)).tables.length, before, 'a .jpg was accepted');
    const msg = await page.$eval('#loadMsg', (el) => el.textContent);
    assert(msg.length > 0, 'no message about the refused file');
  });
  await step('an empty CSV is refused with a message', async () => {
    const before = (await snapshot(page)).tables.length;
    await upload(page, 'empty.csv');
    await sleep(700);
    eq((await snapshot(page)).tables.length, before, 'an empty file was accepted');
  });
  await step('a table can be deleted again', async () => {
    const before = (await snapshot(page)).tables.length;
    await page.click('#tab-data');
    await page.evaluate(() => document.querySelector('#tablesList .tcard [data-act="del"]').click());
    await sleep(300);
    eq((await snapshot(page)).tables.length, before - 1, 'delete did not remove a table');
  });
  await ctx.close();
};

groups.share = async () => {
  const ctx = await browser.createBrowserContext();
  const page = await openPage(ctx);
  let link = '';

  await step('sample + query, then a share link is produced', async () => {
    await page.click('#sampleChips button');
    await page.waitForFunction(() => window.__sqlforge.state.tables.length === 3, { timeout: 15000 });
    await runSql(page, 'SELECT city, COUNT(*) AS n FROM customers GROUP BY city ORDER BY n DESC;');
    await page.click('#shareBtn');
    await page.waitForFunction(() => document.querySelector('#shareLink'), { timeout: 20000 });
    link = await page.$eval('#shareLink', (el) => el.value);
    assert(link.includes('#s='), 'link has no payload');
    assert(link.startsWith(base.split('#')[0]), 'link does not point at the app');
  });
  await step('share link reproduces the analysis in a fresh profile', async () => {
    const ctx2 = await browser.createBrowserContext();
    const p2 = await browser.newPage();
    p2.on('pageerror', (e) => consoleErrors.push('pageerror: ' + e.message));
    await p2.setViewport({ width: 360, height: 780, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
    await p2.goto(link, { waitUntil: 'networkidle2' });
    await p2.waitForFunction(() => window.__sqlforge && window.__sqlforge.state.result, { timeout: 30000 });
    const s1 = await snapshot(page);
    const s2 = await snapshot(p2);
    eq(s2.result.names, s1.result.names, 'columns differ');
    eq(s2.result.rows, s1.result.rows, 'row count differs');
    eq(s2.result.first, s1.result.first, 'first row differs');
    if (s2.tables.length) eq(s2.tables.map((t) => t.name), s1.tables.map((t) => t.name), 'tables differ');
    assert(await p2.evaluate(() => document.querySelectorAll('#resTableWrap tbody tr').length) > 0, 'no result table');
    await p2.screenshot({ path: '/tmp/shared-view.png' });
    await ctx2.close();
  });
  await step('work survives a reload', async () => {
    const before = await snapshot(page);
    await page.reload({ waitUntil: 'networkidle2' });
    await page.waitForFunction(() => window.__sqlforge.state.tables.length > 0, { timeout: 25000 });
    const after = await snapshot(page);
    eq(after.tables.map((t) => t.name), before.tables.map((t) => t.name), 'tables not restored');
    assert((await page.$eval('#sql', (el) => el.value)).includes('SELECT'), 'query not restored');
  });
  await ctx.close();
};

groups.misc = async () => {
  const ctx = await browser.createBrowserContext();
  const page = await openPage(ctx);

  await step('language switch flips direction and words', async () => {
    await page.click('#langBtn');
    await sleep(300);
    const d = await page.evaluate(() => ({ dir: document.documentElement.dir, sub: document.querySelector('#brandSub').textContent, tab: document.querySelector('#tab-data span').textContent }));
    eq(d.dir, 'ltr');
    assert(d.sub.toLowerCase().includes('browser'), 'subtitle not translated: ' + d.sub);
    eq(d.tab, 'Data');
    await page.screenshot({ path: '/tmp/en-view.png' });
    await page.click('#langBtn');
    await sleep(300);
    eq(await page.evaluate(() => document.documentElement.dir), 'rtl');
  });
  await step('main controls are at least 44px tall', async () => {
    const measure = async (view, sel) => {
      await page.click('#tab-' + view);
      await sleep(220);
      return page.evaluate((s) => {
        const el = document.querySelector(s);
        return el ? Math.round(el.getBoundingClientRect().height) : null;
      }, sel);
    };
    /* the share button only exists once a result does */
    await page.click('#tab-data');
    await sleep(200);
    await page.click('#sampleChips button');
    await page.waitForFunction(() => window.__sqlforge.state.tables.length === 3, { timeout: 20000 });
    await runSql(page, 'SELECT city, COUNT(*) AS n FROM customers GROUP BY city;');
    const pick = await measure('data', '#pickBtn');
    const run = await measure('query', '#runBtn');
    const share = await measure('result', '#shareBtn');
    const tab = await measure('data', '.tab');
    [[pick, '#pickBtn'], [run, '#runBtn'], [share, '#shareBtn'], [tab, '.tab']].forEach(([v, k]) => {
      assert(v !== null, k + ' not measured');
      assert(v >= 44, k + ' shorter than 44: ' + v);
    });
  });
  await step('screenshots captured', async () => {
    await page.click('#tab-data');
    await sleep(300);
    await page.screenshot({ path: '/tmp/sf-data.png', fullPage: true });
    await page.click('#tab-query');
    await sleep(300);
    await page.screenshot({ path: '/tmp/sf-query.png', fullPage: true });
    await page.click('#tab-help');
    await sleep(300);
    await page.screenshot({ path: '/tmp/sf-help.png', fullPage: true });
  });
  await ctx.close();

  await step('works offline after the first visit', async () => {
    const ctx3 = await browser.createBrowserContext();
    const p3 = await openPage(ctx3);
    await p3.evaluate(() => navigator.serviceWorker.ready);
    await sleep(1200);
    await p3.setOfflineMode(true);
    await p3.reload({ waitUntil: 'domcontentloaded' });
    const ok = await p3.waitForFunction(() => !!window.__sqlforge, { timeout: 20000 }).then(() => true, () => false);
    const text = await p3.evaluate(() => document.querySelector('#brandSub') ? document.querySelector('#brandSub').textContent : '');
    await p3.setOfflineMode(false);
    await ctx3.close();
    assert(ok, 'app did not boot offline');
    assert(text.length > 0, 'offline page had no content');
  });
  await step('no failed network requests', async () => {
    const real = failedRequests.filter((u) => !u.includes('favicon') && !u.includes('ERR_INTERNET_DISCONNECTED'));
    assert(real.length === 0, real.join(' | '));
  });
};

groups.big = async () => {
  const ctx = await browser.createBrowserContext();
  const page = await openPage(ctx);
  await step('20k-row CSV loads and queries in reasonable time', async () => {
    const t0 = Date.now();
    await upload(page, 'big.csv');
    await page.waitForFunction(() => window.__sqlforge.state.tables.some((t) => t.name === 'big'), { timeout: 90000 });
    const loadMs = Date.now() - t0;
    await runSql(page, 'SELECT city, COUNT(*) AS n, ROUND(SUM(quantity*price),0) AS total FROM big GROUP BY city ORDER BY total DESC;');
    const s = await snapshot(page);
    eq(s.result.rows, 5);
    console.log('    big.csv parse+engine:', loadMs, 'ms, query:', s.result.ms, 'ms');
    assert(loadMs < 40000, 'load too slow: ' + loadMs);
    assert(s.result.ms < 5000, 'query too slow: ' + s.result.ms);
    await page.click('#tab-result');
    await sleep(400);
    await page.screenshot({ path: '/tmp/sf-big-result.png' });
  });
  await ctx.close();
};

/* ================= run ================= */
const order = groupArg ? [groupArg] : ['core', 'files', 'share', 'misc'];
for (const g of order) {
  if (!groups[g]) { console.log('unknown group', g); continue; }
  console.log('\n== ' + g + ' ==');
  await groups[g]();
}

await browser.close();
if (server) server.close();
console.log(`\n${pass} passed, ${fail} failed`);
if (failures.length) console.log(failures.join('\n'));
process.exit(fail ? 1 : 0);
