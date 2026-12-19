// EGTPH — نسخة احتياطية يومية مشفّرة لقواعد بيانات البرامج (تعمل على GitHub Actions، من المستودع الخاص)
// • المكان 1: Firebase egtph-apps/_backup — آخر 30 يوماً؛ كل صورة تُخزَّن مرة واحدة (انظر lib.mjs)
// • المكان 2: ملفات مشفّرة كاملة في GitHub: ./out يومياً، و./full (ملف المؤسسة) مرة في الأسبوع
// قراءة فقط من بيانات البرامج. FULL=1 يفرض القراءة الكاملة.
import fs from "node:fs";
import { APPS, hasSecret, req, login, home, keysOf, pool, canon, split, refs, join, hash, pack, MB, readBlob, readChunk, writeChunk, writeIndex, usage } from "./lib.mjs";
if (!hasSecret) { console.log("لا يوجد السر EGTPH_PUSH"); process.exit(0); }
const KEEP_DAYS = 30, LIMIT = 700 * 1048576; // الحد المجاني للقاعدة 1024MB، ننبّه قبله
const dz = new Date(Date.now() + 3600 * 1000), today = dz.toISOString().slice(0, 10), weekly = process.env.FULL === "1" || dz.getUTCDay() === 0;
fs.mkdirSync("out", { recursive: true }); fs.mkdirSync("full", { recursive: true });
const day = {}, report = []; let bad = 0;
const have = new Set(keysOf(await home("chunks", "GET", undefined, "&shallow=true")));
const days = JSON.parse(await home("days")) || {}, prevDay = Object.keys(days).sort().at(-1);

for (const a of APPS) {
  try {
    const tok = await login(a.key), store = new Map(), prevId = prevDay && days[prevDay][a.id];
    const prev = a.once && !weekly && prevId && /_v2/.test(prevId) ? (await readBlob(prevId)).data : null; let partial = false, fresh = 0;
    const dig = (p) => { for (const r of a.paths) if (p === r || p.startsWith(r + "/")) { let o = prev[r]; for (const k of p.slice(r.length + 1).split("/").filter(Boolean)) o = o && o[k]; return o; } };
    const read = async (p) => { // يقرأ عقدة؛ وفي عقد once ينزّل الجديد فقط
      if (prev && a.once.some((o) => o.startsWith(p + "/"))) { const ks = keysOf(await req(a.db, tok, p, "GET", undefined, "&shallow=true")), o = {}; for (const k of ks) o[k] = await read(p + "/" + k); return ks.length ? o : null; }
      if (prev && a.once.includes(p)) {
        const ks = keysOf(await req(a.db, tok, p, "GET", undefined, "&shallow=true")), old = dig(p) || {}, o = {}; partial = true;
        await pool(ks, 4, async (k) => { if (old[k] !== undefined && [...refs(old[k])].every((h) => have.has(h))) o[k] = old[k]; else { o[k] = split(JSON.parse(await req(a.db, tok, p + "/" + k)), store); fresh++; } });
        return ks.length ? o : null;
      }
      return split(JSON.parse(await req(a.db, tok, p)), store);
    };
    const skel = {}; for (const p of a.paths) skel[p] = canon(await read(p));
    if (Object.values(skel).every((v) => v === null)) throw new Error("لا توجد بيانات في المصدر");
    const add = [...store.keys()].filter((h) => !have.has(h)); let up = 0;
    await pool(add, 4, async (h) => { const z = await writeChunk(h, store.get(h)); up += z; have.add(h); });
    for (const h of refs(skel)) if (!have.has(h)) throw new Error("مؤشر إلى جزء غير محفوظ");
    const { id, isNew } = await writeIndex(a.id, a.db, skel, Date.now(), today);
    if (!partial) { const f = `${a.once ? "full" : "out"}/${today}_${a.id}.egtph.bin`; if (!a.once || weekly) fs.writeFileSync(f, pack(JSON.stringify({ app: a.id, db: a.db, at: Date.now(), data: join(skel, store) }))); }
    if (a.verify) { const st = new Map(); for (const h of refs(skel)) st.set(h, await readChunk(h)); if (JSON.stringify(join((await readBlob(id)).data, st)) !== JSON.stringify(join(skel, store))) throw new Error("النسخة لا تطابق الأصل"); report.push(`${a.id}: فُكّت النسخة وطابقت الأصل ✓ — ${Object.keys(skel[a.paths[0]] || {}).join("، ")}`); }
    report.push(`${a.id}: ${isNew ? "تغيّر" : "لم يتغيّر"}${add.length ? ` — ${add.length} جزء جديد ${MB(up)}` : ""}${partial ? ` (قراءة الجديد فقط: ${fresh})` : ""}`);
    day[a.id] = id;
  } catch (e) { bad++; if (prevDay && days[prevDay][a.id]) day[a.id] = days[prevDay][a.id]; report.push(`${a.id}: خطأ ${e.message}`); } // عند الخطأ يبقى اليوم مرتبطاً بآخر نسخة سليمة
}
if (bad === APPS.length) { console.error(report.join("\n") + "\nلم تُؤخذ أي نسخة"); process.exit(1); }
await home(`days/${today}`, "PUT", { ...day, at: Date.now() }); days[today] = day;

// الإبقاء على آخر 30 يوماً، وحذف ما لم يعد يشير إليه أي يوم (لا حذف إذا وقع أي خطأ)
if (!bad) {
  const limit = new Date(dz.getTime() - KEEP_DAYS * 864e5).toISOString().slice(0, 10);
  for (const d of Object.keys(days)) if (d < limit) { await home(`days/${d}`, "DELETE"); delete days[d]; }
  const used = new Set(); Object.values(days).forEach((m) => Object.entries(m).forEach(([k, v]) => { if (k !== "at") used.add(v); }));
  const ch = new Set(); let sure = true;
  for (const b of used) { try { const m = JSON.parse(await home(`blobs/${b}/meta`)); if (!m) throw new Error("مفقودة"); if (m.v === 2) refs((await readBlob(b, m)).data, ch); } catch (e) { sure = false; bad++; report.push(`نسخة ${b}: ${e.message}`); } }
  if (sure) {
    for (const b of keysOf(await home("blobs", "GET", undefined, "&shallow=true"))) if (!used.has(b)) await home(`blobs/${b}`, "DELETE");
    const drop = [...have].filter((h) => !ch.has(h)); await pool(drop, 4, async (h) => { await home(`chunks/${h}`, "DELETE"); await home(`sizes/${h}`, "DELETE"); });
  }
}
const u = await usage(); if (u.bytes > LIMIT) { bad++; report.push("تنبيه: مساحة النسخ اقتربت من الحد المجاني"); }
console.log(`نسخة ${today}${weekly ? " (كاملة)" : ""}\n${report.join("\n")}\nأيام محفوظة: ${Object.keys(days).length} — المساحة: ${MB(u.bytes)} من 1024MB`);
if (bad) process.exitCode = 1;
