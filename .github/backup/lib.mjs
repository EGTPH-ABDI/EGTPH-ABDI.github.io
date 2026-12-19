// EGTPH — الجزء المشترك بين النسخ والفحص والاسترجاع
// طريقة الحفظ (منذ 19/12/2026): كل صورة أو نص كبير يُحفظ مرة واحدة باسم بصمته في _backup/chunks،
// ولكل برنامج في كل يوم فهرس صغير (_backup/blobs) يشير إليها. فلا يتكرر تخزين صفحة لم تتغيّر.
// التشفير: AES-256-GCM بمفتاح مشتق (PBKDF2) من كلمة سر حساب Claude (السر EGTPH_PUSH أو EGTPH_PASSWORD).
import crypto from "node:crypto";
import zlib from "node:zlib";
const TEST = process.env.BACKUP_TEST_BASE || ""; // للاختبار على Firebase وهمي فقط
const rdb = (p) => TEST ? `${TEST}/${p}` : `https://${p}-default-rtdb.europe-west1.firebasedatabase.app`;
// once: عقد مفاتيحها لا يُعاد استعمالها؛ في الأيام العادية يُنزَّل منها الجديد فقط، ومرة في الأسبوع كلها
export const APPS = [
  { id: "gestion", key: "AIzaSyBqMfhLqRm-GWR4HgPkLH-erCFg8EsrLcA", db: rdb("egtph-abdi-youssouf-islam"), paths: ["egtph_gp_v13_EGTPH-Chlef-2026-x7Kq94RvTzM3pWd8"] },
  { id: "facture", key: "AIzaSyBqMfhLqRm-GWR4HgPkLH-erCFg8EsrLcA", db: rdb("egtph-abdi-youssouf-islam"), paths: ["EGTPH-FACT-xB9U6PtjCLYVz8d0NdNTELtq"] },
  { id: "caution", key: "AIzaSyDBUQZn_jiHWQrbiQrdZDIne2OlhdrhS7E", db: rdb("egtph-reception"), paths: ["egtph"] },
  { id: "commande", key: "AIzaSyA471hWJkoUr3__sWGwFB0DeNOSvoDcPKk", db: rdb("egtph-commande"), paths: ["egtph"] },
  { id: "rh", key: "AIzaSyA7xH8pwmEjzIM98lE6C-GmK-cSrAvs9gc", db: rdb("egtph-rh"), paths: ["egtph-rh"] },
  { id: "lapayeparmois", key: "AIzaSyD6Up-mmyDwqhr0UMBmV3aI5Xv-TjvoMDA", db: rdb("egtph-pay"), paths: ["egtph"] },
  { id: "semaine", key: "AIzaSyAnRqmYvW3g9b7ysQJQ9stVsdoEVgKFcxM", db: rdb("egtph-semaine"), paths: ["egtph"] },
  { id: "parc_document", key: "AIzaSyBf7NU7QPvS824duUE78uaXZuCzGdX6Grg", db: rdb("egtph-parc"), paths: ["egtph"] },
  { id: "service", key: "AIzaSyA5fS3IgHJdrZIR3rJ97OJJvDQdT0XlKf4", db: rdb("egtph-service"), paths: ["egtph"] },
  { id: "dossier", key: "AIzaSyCE1nUWBtJGr-dv0PtN65pI8MtWQE12TrM", db: rdb("egtph-dossier"), paths: ["egtph"],
    once: ["egtph/_sources", "egtph/dossier/pages"] },
  { id: "apps", key: "AIzaSyC-jLXkEWlwjQpeg1Yk4TMraXeWYOe6PBA", db: rdb("egtph-apps"), paths: ["egtph-apps/apps_v1_GCLD9MRi4O6r2pYcyw5K6DR2tqb4tsH5WvmjvUdz", "egtph-apps/_push", "egtph-apps/_projets", "egtph-apps/_projets_data"] },
  // أرقام المؤسسة والختم: موجودة في القاعدة وحدها (خارج الكود)، لذلك تُحفظ نسخة مستقلة منها وتُفحص كل يوم
  { id: "company", key: "AIzaSyC-jLXkEWlwjQpeg1Yk4TMraXeWYOe6PBA", db: rdb("egtph-apps"), paths: ["egtph-apps/_company"], verify: true }
];
export const HOME = APPS.find((a) => a.id === "apps"), BK = "egtph-apps/_backup";
export const S = JSON.parse(process.env.EGTPH_PUSH || "{}");
const pw = S.password || process.env.EGTPH_PASSWORD || "", email = S.email || "claude@egtph.dz";
export const hasSecret = !!pw;
const KEY = pw ? crypto.pbkdf2Sync(pw, "egtph-backup-v1", 200000, 32, "sha256") : null;
export const enc = (buf) => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", KEY, iv); const ct = Buffer.concat([c.update(buf), c.final()]); return Buffer.concat([iv, c.getAuthTag(), ct]); };
export const dec = (b) => { const d = crypto.createDecipheriv("aes-256-gcm", KEY, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]); };
export const pack = (x) => enc(zlib.gzipSync(Buffer.from(x), { level: 9 })), unpack = (b) => zlib.gunzipSync(dec(b)).toString();
export const hash = (x, n = 40) => crypto.createHash("sha256").update(x).digest("hex").slice(0, n);
export const MB = (n) => (n / 1048576).toFixed(1) + "MB";
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), toks = {};
export async function login(key) {
  if (toks[key]) return toks[key];
  const r = await fetch(`${TEST || "https://identitytoolkit.googleapis.com"}/v1/accounts:signInWithPassword?key=${key}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: pw, returnSecureToken: true }) });
  const j = await r.json(); if (!j.idToken) throw new Error("login " + JSON.stringify(j.error || j).slice(0, 120)); return (toks[key] = j.idToken);
}
export async function req(db, tok, path, method = "GET", body, query = "") {
  // حماية مطلقة: أي كتابة أو حذف خارج egtph-apps/_backup يُرفض (لا مساس ببيانات البرامج أبداً)
  if (method !== "GET" && !(db === HOME.db && path.startsWith(BK + "/"))) throw new Error("كتابة ممنوعة خارج _backup: " + path);
  const url = `${db}/${path.split("/").map(encodeURIComponent).join("/")}.json?auth=${tok}${query}${method === "GET" ? "" : "&print=silent"}`;
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
      if (!r.ok) throw new Error(method + " " + path + " → " + r.status);
      return method === "GET" ? await r.text() : null;
    } catch (e) { if (i >= 3) throw e; await wait(3000 * (i + 1)); }
  }
}
export const home = async (p, m, b, q) => req(HOME.db, await login(HOME.key), `${BK}/${p}`, m, b, q);
export const keysOf = (t) => { const v = JSON.parse(t || "null"); return v && typeof v === "object" ? Object.keys(v) : []; };
export async function pool(list, n, fn) { let i = 0; await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) { const k = i++; await fn(list[k], k); } })); }

// ترتيب ثابت للمفاتيح حتى تكون البصمة نفسها مهما كانت طريقة القراءة
export const canon = (o) => Array.isArray(o) ? o.map(canon) : o && typeof o === "object" ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, canon(o[k])])) : o;
// «$c» لا يمكن أن يكون مفتاحاً في Firebase، فلا يختلط المؤشر بالبيانات
const BIG = 4096;
export const isRef = (o) => !!o && typeof o === "object" && typeof o.$c === "string";
export function split(o, store) { // يستبدل النصوص الكبيرة بمؤشرات ويجمعها في store
  if (typeof o === "string" && o.length >= BIG) { const h = hash(o); if (!store.has(h)) store.set(h, o); return { $c: h }; }
  if (isRef(o)) return o;
  if (Array.isArray(o)) return o.map((x) => split(x, store));
  if (o && typeof o === "object") return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, split(v, store)]));
  return o;
}
export function refs(o, out = new Set()) { if (isRef(o)) out.add(o.$c); else if (o && typeof o === "object") for (const k in o) refs(o[k], out); return out; }
export function join(o, store) {
  if (isRef(o)) { const v = store.get(o.$c); if (v === undefined) throw new Error("جزء ناقص " + o.$c.slice(0, 8)); return v; }
  if (Array.isArray(o)) return o.map((x) => join(x, store));
  if (o && typeof o === "object") return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, join(v, store)]));
  return o;
}
const PART = 4 * 1024 * 1024;
export async function readChunk(h) { const v = JSON.parse(await home(`chunks/${h}/p`)); if (!v) throw new Error("جزء مفقود " + h.slice(0, 8)); const s = unpack(Buffer.from(Object.values(v).join(""), "base64")); if (hash(s) !== h) throw new Error("جزء تالف " + h.slice(0, 8)); return s; }
export async function writeChunk(h, s) { // كتابة ثم إعادة قراءة وفكّ وتحقق من البصمة
  const b = pack(s).toString("base64"), p = []; for (let i = 0; i < b.length; i += PART) p.push(b.slice(i, i + PART));
  await home(`chunks/${h}`, "PUT", { p }); await readChunk(h); await home(`sizes/${h}`, "PUT", b.length); return b.length;
}
export async function readBlob(id, meta) { // محتوى نسخة (فهرس v2 أو نسخة كاملة قديمة)
  meta = meta || JSON.parse(await home(`blobs/${id}/meta`)); if (!meta) throw new Error("نسخة مفقودة " + id);
  let s = ""; for (let i = 0; i < meta.parts; i++) s += JSON.parse(await home(`blobs/${id}/parts/${i}`));
  return JSON.parse(unpack(Buffer.from(s, "base64")));
}
export async function writeIndex(app, db, skel, at, first) { // فهرس يوم: يُكتب ثم يُقرأ ويُقارن
  const js = JSON.stringify(skel), sha = hash(js, 20), id = `${app}_v2${sha}`;
  if (JSON.parse(await home(`blobs/${id}/meta`)) !== null) return { id, isNew: false };
  const b = pack(JSON.stringify({ app, db, at, v: 2, data: skel })).toString("base64"), n = Math.ceil(b.length / PART);
  for (let i = 0; i < n; i++) await home(`blobs/${id}/parts/${i}`, "PUT", b.slice(i * PART, (i + 1) * PART));
  const meta = { app, sha, v: 2, enc: Math.round(b.length * 3 / 4), parts: n, at, first };
  if (JSON.stringify((await readBlob(id, meta)).data) !== js) throw new Error("الفهرس لا يطابق بعد الكتابة");
  await home(`blobs/${id}/meta`, "PUT", meta); return { id, isNew: true };
}
export async function usage() { // المساحة المستعملة للنسخ
  const sizes = JSON.parse(await home("sizes")) || {}, ids = keysOf(await home("blobs", "GET", undefined, "&shallow=true")); let t = 0, n = 0;
  for (const h in sizes) { t += sizes[h]; n++; }
  await pool(ids, 6, async (b) => { const m = JSON.parse(await home(`blobs/${b}/meta`)); t += (m?.enc || 0) * 4 / 3; });
  return { bytes: t, chunks: n, blobs: ids.length };
}
