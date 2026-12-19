// استرجاع نسخة احتياطية EGTPH إلى ملف JSON محلي (لا يكتب في Firebase أبداً).
//   من Firebase:  EGTPH_PASSWORD=… node restore.mjs --day 2026-12-19 dossier > نسخة.json
//   من ملف GitHub: EGTPH_PASSWORD=… node restore.mjs <ملف .bin> > نسخة.json
// الاسترجاع في Firebase يتم بعد مراجعة المحتوى ومقارنته بالبيانات الحالية.
import fs from "node:fs";
import { hasSecret, home, refs, join, pool, readBlob, readChunk, unpack } from "./lib.mjs";
if (!hasSecret) { console.error("EGTPH_PASSWORD مطلوب"); process.exit(1); }
const [x, d, app] = process.argv.slice(2); let o;
if (x === "--day") {
  const id = JSON.parse(await home(`days/${d}/${app}`)); if (!id) { console.error("لا توجد نسخة لهذا اليوم"); process.exit(1); }
  o = await readBlob(id); if (o.v === 2) { const st = new Map(); await pool([...refs(o.data)], 4, async (h) => st.set(h, await readChunk(h))); o.data = join(o.data, st); delete o.v; }
} else { const b = fs.readFileSync(x); o = JSON.parse(unpack(/\.bin$/.test(x) ? b : Buffer.from(b.toString().trim(), "base64"))); }
fs.writeSync(1, ""); process.stdout.write(JSON.stringify(o));
