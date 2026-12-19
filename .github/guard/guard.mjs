// EGTPH — حارس الكود العام: يفشل إن ظهرت في الملفات المنشورة معطيات شخصية أو أسرار.
// لا يحتوي أي رقم حقيقي: يبحث عن الأشكال (NIN 18 رقماً، RIB 20 رقماً، NIF 15 رقماً، رقم ضمان اجتماعي، مفاتيح، صور ختم مضمّنة).
import fs from "node:fs"; import path from "node:path";
const SKIP = new Set([".git", "vendor", "node_modules", "media", "icons"]);
const RULES = [
  ["NIN (18 رقماً)", /(?<![\d.])\d{18}(?![\d.])/g],
  ["RIB (20 رقماً)", /(?<![\d.])\d{20}(?![\d.])/g],
  ["NIF (15 رقماً)", /(?<![\d.])\d{15}(?![\d.])/g],
  ["رقم ضمان اجتماعي", /(?<!\d)\d{10}\/\d{2}(?!\d)/g],
  ["RC جزائري", /\b\d{2}\/00[-.]\d{7}\s?[A-Z]\s?\d{2}\b/g],
  ["مفتاح خاص", /-----BEGIN [A-Z ]*PRIVATE KEY-----/g],
  ["مفتاح ذكاء اصطناعي", /\b(sk-[A-Za-z0-9_-]{20,}|sk-or-v1-[a-f0-9]{20,}|gsk_[A-Za-z0-9]{20,}|hf_[A-Za-z0-9]{30,}|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|xox[abp]-[A-Za-z0-9-]{20,})\b/g],
  ["حساب خدمة Google", /"type"\s*:\s*"service_account"/g],
  ["ملف ختم", /cachet\.png/g],
];
// أرقام عامة معروفة ليست معطيات شخصية (مثل ثوابت تقنية) — تُضاف هنا عند الحاجة
const ALLOW = [/^0+$/, /^1234567890/, /^9007199254740991$/];
const hits = [];
(function walk(d) {
  for (const n of fs.readdirSync(d)) {
    if (SKIP.has(n)) continue;
    const f = path.join(d, n), st = fs.statSync(f);
    if (st.isDirectory()) { walk(f); continue; }
    if (/^cachet/i.test(n)) { hits.push([f, "ملف ختم"]); continue; }
    if (!/\.(html?|js|mjs|json|md|txt|css|webmanifest|ya?ml|py)$/i.test(n) || /^\.github\/(guard|attack)\//.test(f)) continue;
    const t = fs.readFileSync(f, "utf8").replace(/data:[a-z]+\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+/g, "");
    for (const [name, re] of RULES) for (const m of t.matchAll(re)) if (!ALLOW.some((a) => a.test(m[0]))) hits.push([f, name, m.index]);
  }
})(".");
if (hits.length) {
  for (const [f, n, i] of hits) console.log(`::error file=${f}::${n}${i != null ? " (موضع " + i + ")" : ""}`);
  const app = (f) => { const d = f.split("/")[0]; return /\./.test(d) ? "site" : d.toLowerCase(); };
  fs.writeFileSync("guard-findings.txt", hits.map(([f, n]) => app(f) + "\t" + n + " في " + f).join("\n") + "\n");
  console.log(`وُجدت ${hits.length} معلومة حساسة في الكود العام — أزِلها وضعها في Firebase.`);
  process.exit(1);
}
console.log("الحارس: لا معطيات شخصية ولا أسرار في الكود العام.");
