// تحويل النسخ القديمة الكاملة إلى الطريقة الجديدة دون فقدان أي يوم. لا تُحذف نسخة قديمة إلا بعد أن:
// 1) تُحفظ كل أجزائها ويُعاد قراءة كل جزء وتُطابق بصمته، 2) يُقرأ فهرسها الجديد من القاعدة ويُعاد تركيبه ويطابق الأصل حرفياً.
import { APPS, hasSecret, home, keysOf, pool, canon, split, refs, join, MB, readBlob, writeChunk, writeIndex, usage } from "./lib.mjs";
if (!hasSecret) process.exit(0);
const have = new Set(keysOf(await home("chunks", "GET", undefined, "&shallow=true"))), days = JSON.parse(await home("days")), n0 = Object.keys(days).length; let bad = 0;
const order = ["rh", "parc_document", "lapayeparmois", "gestion", "facture", "caution", "commande", "semaine", "service", "apps", "company", "dossier"];
if (APPS.some((a) => !order.includes(a.id))) throw new Error("برنامج غير معروف");
for (const id of order) {
  const olds = [...new Set(Object.values(days).map((d) => d[id]).filter((b) => b && !/_v2/.test(b)))];
  for (const b of olds) {
    try {
      const meta = JSON.parse(await home(`blobs/${b}/meta`)), o = await readBlob(b, meta), orig = canon(o.data), store = new Map(), skel = split(orig, store);
      const add = [...store.keys()].filter((h) => !have.has(h)); let up = 0;
      await pool(add, 4, async (h) => { const z = await writeChunk(h, store.get(h)); up += z; have.add(h); });
      const w = await writeIndex(id, o.db, skel, o.at, meta.first);
      const back = (await readBlob(w.id)).data; for (const h of refs(back)) if (!have.has(h)) throw new Error("جزء غير محفوظ");
      const A = join(back, store); let same = true; const cmp = (x, y) => { if (!same) return; if (x && typeof x === "object") { const kx = Object.keys(x), ky = y && typeof y === "object" ? Object.keys(y) : []; if (kx.length !== ky.length) { same = false; return; } for (const k of kx) cmp(x[k], y[k]); } else if (x !== y) same = false; }; cmp(orig, A);
      if (!same) throw new Error("لا تطابق الأصل");
      let n = 0; for (const d of Object.keys(days)) if (days[d][id] === b) { await home(`days/${d}/${id}`, "PUT", w.id); days[d][id] = w.id; n++; }
      const chk = JSON.parse(await home("days")); if (Object.values(chk).some((d) => d[id] === b)) throw new Error("يوم ما زال مرتبطاً بالقديمة");
      await home(`blobs/${b}`, "DELETE"); console.log(`✓ ${id} ${meta.first}: ${n} يوم، ${add.length} جزء جديد ${MB(up)} (بدل ${MB(meta.enc * 4 / 3)})`);
    } catch (e) { bad++; console.log(`✗ ${b}: ${e.message} — بقيت القديمة`); }
  }
}
const u = await usage(), n1 = Object.keys(JSON.parse(await home("days"))).length;
console.log(`أيام: ${n0} → ${n1} — المساحة الآن: ${MB(u.bytes)} من 1024MB — مشاكل: ${bad}`); if (bad || n0 !== n1) process.exitCode = 1;
