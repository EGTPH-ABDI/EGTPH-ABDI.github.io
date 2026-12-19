// هجمة تجريبية غير مؤذية على برامج EGTPH (لا بيانات حقيقية، لا كتابة ناجحة متوقعة، حساب تجريبي يُحذف فوراً)
const P = [["egtph-apps","AIzaSyC-jLXkEWlwjQpeg1Yk4TMraXeWYOe6PBA"],["egtph-abdi-youssouf-islam","AIzaSyBqMfhLqRm-GWR4HgPkLH-erCFg8EsrLcA"],["egtph-reception","AIzaSyDBUQZn_jiHWQrbiQrdZDIne2OlhdrhS7E"],["egtph-commande","AIzaSyA471hWJkoUr3__sWGwFB0DeNOSvoDcPKk"],["egtph-rh","AIzaSyA7xH8pwmEjzIM98lE6C-GmK-cSrAvs9gc"],["egtph-pay","AIzaSyD6Up-mmyDwqhr0UMBmV3aI5Xv-TjvoMDA"],["egtph-semaine","AIzaSyAnRqmYvW3g9b7ysQJQ9stVsdoEVgKFcxM"],["egtph-parc","AIzaSyBf7NU7QPvS824duUE78uaXZuCzGdX6Grg"],["egtph-service","AIzaSyA5fS3IgHJdrZIR3rJ97OJJvDQdT0XlKf4"],["egtph-dossier","AIzaSyCE1nUWBtJGr-dv0PtN65pI8MtWQE12TrM"]];
import fs from "node:fs";
const F = [];
const flag = (app, msg) => F.push(app + "\t" + msg);
const st = async (u, o) => { try { return (await fetch(u, o)).status; } catch (e) { return "err"; } };
let bad = 0;
for (const [p, k] of P) {
  const db = `https://${p}-default-rtdb.europe-west1.firebasedatabase.app`;
  const r = await st(`${db}/.json?shallow=true`), w = await st(`${db}/__probe_anon.json`, { method: "PUT", body: '"x"' });
  const su = await (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${k}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: `probe.${Date.now()}@example.invalid`, password: "Pr0be-" + Math.random().toString(36).slice(2) + "!", returnSecureToken: true }) })).json();
  const an = await (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${k}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ returnSecureToken: true }) })).json();
  for (const x of [su, an]) if (x.idToken) await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${k}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken: x.idToken }) });
  const ok = r === 401 && w === 401 && !su.idToken && !an.idToken; if (!ok) { bad++; flag("firebase", `${p}: قراءة ${r} كتابة ${w} تسجيل ${su.idToken ? "مفتوح" : "مرفوض"}`); }
  console.log(`${ok ? "✓" : "✗"} ${p}: قراءة ${r} · كتابة ${w} · تسجيل ${su.idToken ? "مفتوح" : "مرفوض"} · مجهول ${an.idToken ? "مفتوح" : "مرفوض"}`);
}
const W = "https://egtph-mostashar.egtph.workers.dev";
const a1 = await st(W + "/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"prompt":"x","max":5}' });
const a2 = await st(W + "/ai", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer eyJhbGciOiJSUzI1NiJ9.e30.x" }, body: '{"prompt":"x","max":5}' });
const a3 = await st(W + "/diag", { method: "POST", headers: { "Content-Type": "application/json", "X-Diag": "0".repeat(48) }, body: "{}" });
const cors = (await fetch(W + "/ai", { method: "OPTIONS", headers: { Origin: "https://evil.example", "Access-Control-Request-Method": "POST" } })).headers.get("access-control-allow-origin");
if (!(a1 === 401 && a2 === 401 && a3 === 401) || cors !== "https://egtph-abdi.github.io") { bad++; flag("worker", `خادم الذكاء قبل طلباً غير مصرّح: ${a1}/${a2}/${a3} CORS ${cors}`); }
console.log(`${a1 === 401 && a2 === 401 && a3 === 401 ? "✓" : "✗"} خادم الذكاء: بلا رمز ${a1} · رمز مزوّر ${a2} · مفتاح فحص مزوّر ${a3} · CORS لموقع غريب: ${cors}`);
console.log("حالة الخادم:", await (await fetch(W + "/health")).text());
const codes = []; for (let i = 0; i < 120; i++) codes.push(await st(W + "/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }));
const n429 = codes.filter((c) => c === 429).length;
if (!n429) flag("worker", "حدّ الطلبات لم يرفض أي طلب من 120");
console.log(`${n429 ? "✓" : "✗"} إغراق 120 طلباً متتالياً: رُفض ${n429} بـ 429 (البقية ${codes.length - n429} بـ 401)`);
const S = "https://egtph-abdi.github.io";
const c1 = await st(S + "/facture/cachet.png"), c2 = await st(S + "/index-ancien.html"), c3 = await st(S + "/docs/FIREBASE_HANDOFF.md");
if (!(c1 === 404 && c2 === 404 && c3 === 404)) { bad++; flag("site", `ملف حساس منشور: ختم ${c1} صفحة قديمة ${c2} إعدادات ${c3}`); }
console.log(`${c1 === 404 && c2 === 404 && c3 === 404 ? "✓" : "✗"} الموقع: الختم ${c1} · صفحة قديمة ${c2} · ملف الإعدادات ${c3}`);
const leak = [];
for (const pg of ["/", "/apps.html", "/facture/", "/commande/", "/gestion/", "/egtph-rh/", "/dossier/", "/Semaine/", "/parc_document/", "/service/", "/lapayeparmois/", "/caution/", "/qanun/", "/compta/"]) {
  const t = (await (await fetch(S + pg)).text()).replace(/data:[a-z]+\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+/g, "");
  if (/(?<![\d.])\d{18}(?![\d.])|(?<![\d.])\d{20}(?![\d.])|(?<![\d.])\d{15}(?![\d.])|(?<!\d)\d{10}\/\d{2}(?!\d)|cachet\.png/.test(t)) leak.push(pg);
}
if (leak.length) { bad++; flag("site", "أرقام حساسة في " + leak.join(", ")); }
console.log(`${leak.length ? "✗" : "✓"} صفحات الموقع المنشورة: ${leak.length ? "أرقام حساسة في " + leak.join(", ") : "لا NIN/NIF/RIB/ضمان/ختم"}`);
const fr = (await fetch(S + "/apps.html")).headers;
console.log("رؤوس GitHub Pages: X-Frame-Options", fr.get("x-frame-options") || "—", "· (المنع داخل الصفحات بالسكريبت)");
fs.writeFileSync("attack-findings.txt", F.join("\n") + (F.length ? "\n" : ""));
if (bad) process.exit(1);
