/* Regenerate the PNG icons and the link-preview card from icon.svg.
   Needs a Chrome binary; run from the repo root:
     node scripts/assets.mjs
   (puppeteer-core is a dev-only dependency, not shipped with the site.) */
import puppeteer from '/tmp/harness/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome';
const root = resolve(process.cwd());
const svg = readFileSync(resolve(root, 'icon.svg'), 'utf8');

const browser = await puppeteer.launch({
  executablePath: CHROME,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'],
  headless: 'new'
});

async function icon(size, out, maskable = false) {
  const page = await browser.newPage();
  await page.setViewport({ width: size, height: size, deviceScaleFactor: 1 });
  const pad = maskable ? Math.round(size * 0.12) : 0;
  await page.setContent(`<html><body style="margin:0;background:transparent">
    <div style="width:${size}px;height:${size}px;display:grid;place-items:center;background:${maskable ? '#1457c0' : 'transparent'}">
      <div style="width:${size - pad * 2}px;height:${size - pad * 2}px">${svg.replace('<svg ', `<svg width="${size - pad * 2}" height="${size - pad * 2}" `)}</div>
    </div></body></html>`, { waitUntil: 'load' });
  await page.screenshot({ path: resolve(root, out), omitBackground: !maskable });
  await page.close();
  console.log('wrote', out);
}

await icon(192, 'icon-192.png');
await icon(512, 'icon-512.png');
await icon(512, 'icon-maskable-512.png', true);

const page = await browser.newPage();
await page.setViewport({ width: 1200, height: 630, deviceScaleFactor: 1 });
const card = `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8">
<style>
  body{margin:0;width:1200px;height:630px;box-sizing:border-box;
    font-family:"Noto Sans Arabic","DejaVu Sans",sans-serif;
    background:radial-gradient(900px 420px at 100% -10%, #e6efff 0%, rgba(230,239,255,0) 60%),
      radial-gradient(700px 380px at 0% 110%, #eef4ff 0%, rgba(238,244,255,0) 55%), #f4f7fc;
    color:#0b1b33;display:flex;flex-direction:column;justify-content:space-between;padding:44px 56px}
  .top{display:flex;align-items:center;gap:20px}
  .logo{width:78px;height:78px;border-radius:22px;background:linear-gradient(150deg,#1e6bef,#0f3f86);
    display:grid;place-items:center;box-shadow:0 14px 32px rgba(20,87,192,.3);flex:none}
  .logo svg{width:48px;height:48px}
  h1{font-size:50px;margin:0;font-weight:800;letter-spacing:-.5px;color:#08203f;line-height:1.1}
  .sub{font-size:21px;color:#3d4f6d;margin-top:2px}
  .mock{background:#fff;border:1px solid #dde6f4;border-radius:22px;box-shadow:0 16px 36px rgba(12,40,90,.1);
    padding:22px 26px}
  .q{font-family:monospace;direction:ltr;text-align:left;background:#eef4ff;border:1px solid #dbe8ff;
    border-radius:12px;padding:13px 16px;color:#0f3f86;font-size:19px;margin-bottom:16px;white-space:nowrap;overflow:hidden}
  .row{display:flex;align-items:center;gap:16px;margin-bottom:11px}
  .row:last-child{margin-bottom:0}
  .lbl{width:150px;font-size:19px;color:#3d4f6d;text-align:right;flex:none}
  .track{flex:1;height:20px;background:#f0f4fb;border-radius:10px;overflow:hidden}
  .fill{height:100%;border-radius:10px;background:linear-gradient(90deg,#5b95f7,#1457c0)}
  .val{width:110px;font-size:19px;color:#0b1b33;font-variant-numeric:tabular-nums;direction:ltr;text-align:left;flex:none}
  .foot{display:flex;gap:10px;align-items:center;font-size:19px;color:#7b8aa5}
  .tag{background:#fff;border:1px solid #dbe8ff;border-radius:999px;padding:7px 16px;color:#1457c0;font-weight:700;font-size:18px}
</style></head><body>
  <div class="top">
    <div class="logo">${svg.replace('<svg ', '<svg width="48" height="48" ')}</div>
    <div>
      <h1>SQLForge</h1>
      <div class="sub">SQL على ملفات CSV وExcel — في المتصفح</div>
    </div>
  </div>
  <div class="mock">
    <div class="q">SELECT city, SUM(total) AS sales FROM orders GROUP BY city ORDER BY sales DESC;</div>
    <div class="row"><span class="lbl">القاهرة</span><span class="track"><i class="fill" style="display:block;width:92%"></i></span><span class="val">182,400</span></div>
    <div class="row"><span class="lbl">الإسكندرية</span><span class="track"><i class="fill" style="display:block;width:62%"></i></span><span class="val">121,750</span></div>
    <div class="row"><span class="lbl">الجيزة</span><span class="track"><i class="fill" style="display:block;width:44%"></i></span><span class="val">86,300</span></div>
    <div class="row"><span class="lbl">المنصورة</span><span class="track"><i class="fill" style="display:block;width:31%"></i></span><span class="val">61,050</span></div>
  </div>
  <div class="foot">
    <span class="tag">مفيش سيرفر</span><span class="tag">مفيش تنزيل</span><span class="tag">يشتغل أوفلاين</span>
    <span style="margin-inline-start:auto">josam999.github.io/SQLForge</span>
  </div>
</body></html>`;
await page.setContent(card, { waitUntil: 'load' });
await page.screenshot({ path: resolve(root, 'og.png') });
await page.close();
console.log('wrote og.png');
await browser.close();
