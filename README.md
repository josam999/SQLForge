# SQLForge

**Write real SQL on your own CSV and Excel files, in the browser.** Drop a file, query it with SQLite, get the table, a chart, and a link you can send. Nothing is uploaded, there is no server, and nothing needs installing.

عربي: **SQL فورج** — ارمي ملف CSV أو Excel في المتصفح، اكتب SQL حقيقي، شوف النتيجة والرسم البياني، وشارك النتيجة برابط. مفيش سيرفر ومفيش تنزيل، والملفات بتتقري على جهازك.

**[Open SQLForge](https://josam999.github.io/SQLForge/)**

## What it does

| | |
| --- | --- |
| **Files in** | CSV (comma, semicolon, tab or pipe separated, UTF-8 or Arabic Windows-1256) and Excel (xlsx/xls/xlsm). Several files at once; every sheet of a workbook becomes its own table. |
| **SQL** | SQLite compiled to WebAssembly. `SELECT`, `WHERE`, `JOIN`, `GROUP BY`, `HAVING`, subqueries, `WITH` / CTEs, window functions (`ROW_NUMBER() OVER`), `CASE`, date functions (`strftime`), `ORDER BY`, `LIMIT`. |
| **Result** | The table itself, row/column counts and query time, sortable-looking output, CSV and JSON export, copy to clipboard. |
| **Chart** | Bars, line, area and donut drawn from any numeric column, in SVG, no chart library. |
| **Share** | A link that carries the data and the query compressed inside the URL fragment, so the recipient sees the same analysis and can change the query. |
| **Offline** | Installable as a home-screen app and it keeps working with no connection. |

## Why it is built this way

- **The file never leaves the device.** Parsing and SQL both run inside the tab. There is no backend to send anything to, so "your data is private" is a property of the architecture, not a promise.
- **SQL is real.** The engine is SQLite, the same database people use on a server, so a query that works here works in most courses, interviews and jobs. It is not a `SELECT * WHERE` imitation.
- **A runaway query cannot freeze the page.** SQL runs in a Web Worker; a query that takes more than 25 seconds is stopped and the worker is restarted.
- **Types are read honestly.** Whole numbers become `INTEGER`, decimals `REAL`, ISO dates `DATE`. A date written `03/04/2025` stays text unless the day and month cannot be confused, so a day never silently becomes a month.
- **The work survives a closed tab.** Tables, query and chart choice are kept in the browser's IndexedDB.

## Limits

30 MB per file, 200,000 rows per table, 20,000 rows returned by one query (the on-screen table shows the first 300), 25 seconds per query.

## Run it locally

Any static file server works; the app needs no build step.

```bash
git clone https://github.com/josam999/SQLForge.git
cd SQLForge
python3 -m http.server 8080     # then open http://localhost:8080/
```

Development helpers:

```bash
node scripts/stamp.mjs          # bump the build stamp in index.html and sw.js
node scripts/assets.mjs         # regenerate the PNG icons and og.png (needs Chrome)
node tests/unit.mjs             # parser, type inference and share-codec tests
node tests/e2e.mjs              # end-to-end in a real Chrome at 360x780
node tests/e2e.mjs --group=big  # the 20,000-row load and query timing
```

## How the build stamp works

The service worker serves stamped assets cache-first, so a file whose URL did not change is a file the phone will never re-download. `scripts/stamp.mjs` writes one value into `index.html`'s meta tag and every asset query string, and into `sw.js`'s `BUILD`, so a new deploy always reaches the device.

## Licence

MIT. The bundled third-party code keeps its own licences: [sql.js](https://github.com/sql-js/sql.js) (MIT) and [SheetJS](https://sheetjs.com/) (Apache-2.0).

---

**Topics:** sql, sqlite, sqlite-wasm, csv, excel, xlsx, data-analysis, browser-only, offline-first, pwa, no-server, privacy, arabic, rtl, javascript, sql-playground, query-builder, charts
