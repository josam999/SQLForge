/* Stamp the build into every place that carries it.
   The service worker serves stamped assets cache-first, so a file whose URL did
   not change is a file his phone will never re-download. One command, one
   value, everywhere:
     node scripts/stamp.mjs            # stamp = now, UTC, second precision
     node scripts/stamp.mjs 2026-...   # or an explicit value
*/
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const stamp = process.argv[2] || new Date().toISOString().replace(/\.\d+Z$/, 'Z');
const files = ['index.html', 'sw.js'];
const idxPath = resolve(process.cwd(), 'index.html');
const previous = (/name="sqlforge-build" content="([^"]+)"/.exec(readFileSync(idxPath, 'utf8')) || [])[1];
for (const f of files) {
  const p = resolve(process.cwd(), f);
  const before = readFileSync(p, 'utf8');
  let after = before.replace(/__BUILD__/g, stamp);
  if (previous && previous !== stamp) after = after.split(previous).join(stamp);
  if (before !== after) writeFileSync(p, after);
}
const idx = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
const sw = readFileSync(resolve(process.cwd(), 'sw.js'), 'utf8');
const left = (idx.match(/__BUILD__/g) || []).length + (sw.match(/__BUILD__/g) || []).length;
console.log(JSON.stringify({
  stamp,
  meta: /name="sqlforge-build" content="([^"]+)"/.exec(idx)?.[1],
  cssQuery: /app\.css\?v=([^"]+)"/.exec(idx)?.[1],
  appQuery: /app\.js\?v=([^"]+)"/.exec(idx)?.[1],
  swBuild: /const BUILD = '([^']+)'/.exec(sw)?.[1],
  unstamped: left
}, null, 2));
