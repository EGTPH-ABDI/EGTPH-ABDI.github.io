// يفتح أو يحدّث Issue واحدة لكل وسم guard:<برنامج> عند فشل الحارس أو الهجمة. لا يغيّر أي كود ولا يدمج شيئاً:
// النتائج تُراجَع أولاً من Claude ثم من المسير.
// المدخل: ملف نتائج سطر لكل مشكلة: "<برنامج>\t<وصف>" ، ومسار السجل.
import fs from "node:fs";
const [, , file, title] = process.argv;
const T = process.env.GITHUB_TOKEN, R = process.env.GITHUB_REPOSITORY, RUN = `${process.env.GITHUB_SERVER_URL}/${R}/actions/runs/${process.env.GITHUB_RUN_ID}`;
const api = (p, o = {}) => fetch(`https://api.github.com/repos/${R}${p}`, { ...o, headers: { Authorization: "Bearer " + T, Accept: "application/vnd.github+json", "Content-Type": "application/json" } });
const lines = fs.existsSync(file) ? fs.readFileSync(file, "utf8").split("\n").filter(Boolean) : [];
const by = {};
for (const l of lines) { const [app, ...rest] = l.split("\t"); (by[app] = by[app] || []).push(rest.join("\t")); }
for (const [app, items] of Object.entries(by)) {
  const label = "guard:" + app;
  await api("/labels", { method: "POST", body: JSON.stringify({ name: label, color: "b60205", description: "الحارس الآلي — يراجعه Claude قبل أي إصلاح" }) });
  const body = `${title}\n\n${items.map((x) => "- " + x).join("\n")}\n\nالسجل: ${RUN}\n\n> لا يُصلح الحارس أي شيء وحده: Claude يراجع ويقترح الإصلاح، والمسير يوافق.`;
  const open = await (await api(`/issues?state=open&labels=${encodeURIComponent(label)}&per_page=1`)).json();
  if (Array.isArray(open) && open.length) { await api(`/issues/${open[0].number}/comments`, { method: "POST", body: JSON.stringify({ body }) }); console.log(label, "→ تعليق على #" + open[0].number); }
  else { const r = await (await api("/issues", { method: "POST", body: JSON.stringify({ title: `[${label}] ${title}`, body, labels: [label, "guard"] }) })).json(); console.log(label, "→ Issue #" + r.number); }
}
