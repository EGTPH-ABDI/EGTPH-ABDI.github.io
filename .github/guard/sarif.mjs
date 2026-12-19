// يلخّص نتائج CodeQL (SARIF) إلى ملف نتائج للحارس: سطر لكل مشكلة "<برنامج>\t<القاعدة> في <ملف:سطر>"
import fs from "node:fs"; import path from "node:path";
const dir = process.argv[2] || "sarif", out = [];
for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
  if (!f.endsWith(".sarif")) continue;
  const s = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
  for (const run of s.runs || []) {
    const rules = Object.fromEntries(((run.tool && run.tool.driver && run.tool.driver.rules) || []).map((r) => [r.id, r]));
    for (const r of run.results || []) {
      const rule = rules[r.ruleId] || {}, sev = Number((rule.properties || {})["security-severity"] || 0);
      if (r.level !== "error" && sev < 7) continue;
      const loc = (((r.locations || [])[0] || {}).physicalLocation) || {}, file = (loc.artifactLocation || {}).uri || "?", line = (loc.region || {}).startLine || "?";
      if (/^vendor\//.test(file)) continue;
      const d = file.split("/")[0], app = /\./.test(d) ? "site" : d.toLowerCase();
      out.push(`${app}\t${rule.shortDescription ? rule.shortDescription.text : r.ruleId} (خطورة ${sev || r.level}) في ${file}:${line}`);
    }
  }
}
fs.writeFileSync("codeql-findings.txt", out.join("\n") + (out.length ? "\n" : ""));
console.log("نتائج CodeQL الخطيرة:", out.length);
