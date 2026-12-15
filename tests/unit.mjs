/* Unit tests for the parser, the type inference and the share codec.
   Run: node tests/unit.mjs */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const P = require('../csv.js');
const SH = require('../share.js');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; }
  else { fail++; console.log('FAIL:', name, extra === undefined ? '' : JSON.stringify(extra)); }
}
function eq(name, a, b) { ok(name, JSON.stringify(a) === JSON.stringify(b), { got: a, want: b }); }

eq('plain rows', P.parseDelimited('a,b\n1,2\n', ','), [['a', 'b'], ['1', '2']]);
eq('quoted comma', P.parseDelimited('name,note\n"Smith, John",ok\n', ','), [['name', 'note'], ['Smith, John', 'ok']]);
eq('escaped quote', P.parseDelimited('a\n"say ""hi"""\n', ','), [['a'], ['say "hi"']]);
eq('crlf', P.parseDelimited('a,b\r\n1,2\r\n', ','), [['a', 'b'], ['1', '2']]);
eq('newline inside quotes', P.parseDelimited('a\n"line1\nline2"\n', ','), [['a'], ['line1\nline2']]);
eq('bom stripped', P.parseDelimited('\ufeffa,b\n1,2', ','), [['a', 'b'], ['1', '2']]);
eq('trailing blank rows dropped', P.parseDelimited('a,b\n1,2\n\n\n', ','), [['a', 'b'], ['1', '2']]);
eq('empty fields kept', P.parseDelimited('a,b,c\n1,,3', ','), [['a', 'b', 'c'], ['1', '', '3']]);

eq('detect comma', P.detectDelimiter('a,b,c\n1,2,3'), ',');
eq('detect semicolon', P.detectDelimiter('a;b;c\n1;2;3'), ';');
eq('detect tab', P.detectDelimiter('a\tb\tc\n1\t2\t3'), '\t');
eq('detect pipe', P.detectDelimiter('a|b|c\n1|2|3'), '|');

eq('integer column', P.inferType(['1', '2', '-3']), 'INTEGER');
eq('real column', P.inferType(['1.5', '2', '3.25']), 'REAL');
eq('thousands column', P.inferType(['1,234', '12,000']), 'REAL');
eq('iso date column', P.inferType(['2025-01-02', '2025-12-31']), 'DATE');
eq('text column', P.inferType(['القاهرة', 'الجيزة']), 'TEXT');
eq('ambiguous d/m stays text', P.inferType(['03/04/2025', '05/06/2025']), 'TEXT');
eq('day over 12 makes it a date', P.inferType(['13/04/2025', '01/05/2025']), 'DATE');
eq('month-first detected', P.inferType(['04/13/2025', '05/01/2025']), 'DATE');
eq('boolean-ish stays text', P.inferType(['true', 'false']), 'TEXT');

const built = P.buildTable([
  ['الاسم', 'العمر', 'الراتب', 'التاريخ'],
  ['أحمد', '30', '12500.50', '2025-03-01'],
  ['منى', '28', '', '2025-04-15']
]);
eq('arabic header kept as label', built.columns.map(c => c.label), ['الاسم', 'العمر', 'الراتب', 'التاريخ']);
eq('arabic header sanitized name', built.columns.map(c => c.name), ['الاسم', 'العمر', 'الراتب', 'التاريخ']);
eq('types inferred', built.columns.map(c => c.type), ['TEXT', 'INTEGER', 'REAL', 'DATE']);
eq('empty cell becomes null', built.rows[1][2], null);
eq('number coerced', built.rows[0][1], 30);
ok('float coerced', Math.abs(built.rows[0][2] - 12500.5) < 1e-9, built.rows[0][2]);

const noHeader = P.buildTable([['1', '2'], ['3', '4']]);
eq('numeric first row is data', noHeader.header, false);
eq('generated column names', noHeader.columns.map(c => c.name), ['col_1', 'col_2']);

const dupCols = P.buildTable([['a', 'a', 'a'], ['1', '2', '3']]);
eq('duplicate headers made unique', dupCols.columns.map(c => c.name), ['a', 'a_2', 'a_3']);

const spaces = P.buildTable([['First Name', 'Order Date', '2nd'], ['x', '2025-01-01', '1']]);
eq('space in header becomes underscore', spaces.columns.map(c => c.name), ['First_Name', 'Order_Date', 'c_2nd']);

eq('sanitize keeps arabic', P.sanitizeIdent('مدينة العميل'), 'مدينة_العميل');
eq('sanitize strips punctuation', P.sanitizeIdent('price ($)'), 'price');
eq('sanitize fallback', P.sanitizeIdent('***', 'col_1'), 'col_1');

eq('csv quotes commas', P.toCSV([{ name: 'a', label: 'a' }], [['x,y']]), 'a\r\n"x,y"');
eq('csv null to empty', P.toCSV([{ name: 'a', label: 'a' }], [[null]]), 'a\r\n');

const payload = {
  v: 1, l: 'ar', q: 'SELECT * FROM t;', ch: { type: 'bar', x: 'a', y: 'b' },
  t: [{ n: 't', c: [['a', 'a', 'TEXT'], ['b', 'b', 'INTEGER']], r: [['القاهرة', 12], ['الجيزة', 7]] }]
};
const packed = await SH.pack(payload);
const back = await SH.unpack(packed);
eq('share roundtrip', back, payload);
const plainLen = 'u'.length + SH.bytesToB64url(new TextEncoder().encode(JSON.stringify(payload))).length;
ok('share never longer than plain base64', packed.length <= plainLen, { packed: packed.length, plain: plainLen });
ok('pack picks the shorter form', packed[0] === 'z' || packed[0] === 'u', packed[0]);

const bigRows = [];
for (let i = 0; i < 400; i++) bigRows.push(['القاهرة', 'منتج ' + (i % 12), i * 3, '2025-0' + (1 + (i % 9)) + '-1' + (i % 9)]);
const big = { v: 1, t: [{ n: 'orders', c: [['city', 'city', 'TEXT'], ['product', 'product', 'TEXT'], ['qty', 'qty', 'INTEGER'], ['d', 'd', 'DATE']], r: bigRows }] };
const bigPacked = await SH.pack(big);
eq('big payload roundtrip', await SH.unpack(bigPacked), big);
const bigPlain = 'u'.length + SH.bytesToB64url(new TextEncoder().encode(JSON.stringify(big))).length;
ok('big payload actually compresses', bigPacked.length < bigPlain * 0.6, { packed: bigPacked.length, plain: bigPlain, tag: bigPacked[0] });

let threw = false;
try { await SH.unpack('znotvalid!!'); } catch (e) { threw = true; }
ok('bad payload rejects', threw);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
