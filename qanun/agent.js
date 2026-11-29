// ════════════════════════════════════════════════════════════
// qanun/agent.js — المستشار القانوني على شكل محادثة:
// • ترسل رسالة الإدارة ← يقرؤها، يسجّلها بأجلها في ملف المشروع/البلدية، ويحلّلها.
// • تطلب «حرّر الرد» أو «اكتب طلبا…» ← مراسلة رسمية بالشكل الموحد (الترويسة، الرقم، التاريخ، الإطار، المتن، الختم)،
//   تُرقَّم آليا في سجل الصادر، وتُحفظ PDF في Drive داخل مجلد المشروع.
// ════════════════════════════════════════════════════════════
(function () {
  "use strict";
  var E = EGM, $ = function (id) { return document.getElementById(id); }, esc = E.esc;
  function d2(s) { if (!s) return ""; var p = String(s).split("-"); return p.length === 3 ? p[2] + "/" + p[1] + "/" + p[0] : s; }
  function ymd(s) { return String(s || "").replace(/-/g, "/"); }
  function today() { return new Date().toISOString().slice(0, 10); }
  var ROOT = "EGTPH — المراسلات";
  var OUT = {}; // سجل الصادر

  // ───── الواجهة ─────
  var css = document.createElement("style");
  css.textContent = "#agent{display:flex;flex-direction:column;height:calc(100vh - 56px);padding:8px;max-width:900px;margin:auto}#agent .egm-chat{flex:1;min-height:0}" +
    "body.reg #agent{display:none}body:not(.reg) nav,body:not(.reg) main{display:none}" +
    ".hb{background:#2a2a2a;color:#fff;border:0;border-radius:10px;padding:7px 10px;font:inherit;font-size:13px;cursor:pointer}" +
    ".card2{border:2px solid #111;border-radius:12px;padding:8px 10px;margin:4px 0;background:#fff}.card2 h4{margin:0 0 4px;font-size:15px}.card2 table{font-size:13px}.card2 .w{font-weight:700}" +
    ".lt-prev{background:#fff;border-radius:10px;overflow:hidden;margin:8px 0;max-height:420px;overflow-y:auto}.lt-sheet{width:200mm;zoom:.4;padding:10mm;box-sizing:border-box;color:#000;background:#fff}.lt-sheet .egl{width:auto}.lt-mini{border:1px solid #999;border-radius:8px;padding:8px;background:#fafafa;font-size:13px;max-height:220px;overflow:auto}" +
    "#ltDlg{position:fixed;inset:0;background:rgba(0,0,0,.5);display:none;z-index:30;overflow:auto;padding:10px}#ltDlg .p{background:#fff;border-radius:14px;max-width:760px;margin:16px auto;padding:14px}" +
    "#ltDlg textarea{width:100%;min-height:260px;font:inherit;font-size:15px;line-height:1.8}.grp h4{margin:12px 0 4px;border-bottom:2px solid #111}";
  document.head.appendChild(css);
  var hdr = document.querySelector("header");
  hdr.insertAdjacentHTML("beforeend", '<button class="hb" id="drvBtn">🔗 Drive</button><button class="hb" id="regBtn">📂 الأرشيف</button>');
  document.querySelector("main").insertAdjacentHTML("beforebegin", '<div id="agent"></div>');
  document.querySelector("nav").insertAdjacentHTML("beforeend", '<button data-t="out">📤 الصادر</button>');
  document.querySelector("main").insertAdjacentHTML("beforeend", '<section id="t-out"><div class="card" id="outList"></div></section>');
  // التبويب الجديد يستعمل نفس آلية الصفحة
  document.querySelector('nav button[data-t="out"]').onclick = function () {
    document.querySelectorAll("nav button").forEach(function (x) { x.classList.toggle("on", x.dataset.t === "out"); });
    document.querySelectorAll("section").forEach(function (s) { s.classList.toggle("on", s.id === "t-out"); });
    renderOut();
  };
  document.body.insertAdjacentHTML("beforeend",
    '<div id="ltDlg"><div class="p"><h3 style="margin-top:0">المراسلة الصادرة</h3>' +
    '<div class="row"><label>الرقم<input id="lt_num"></label><label>التاريخ<input type="date" id="lt_date"></label></div>' +
    '<div class="row"><label>المرسل إليه<input id="lt_to"></label></div><div class="row"><label>عنوان الوثيقة (مثل: طعن، طلب، إعذار…) — اختياري<input id="lt_title"></label></div>' +
    '<div class="row"><label>الموضوع<input id="lt_subject"></label></div><div class="row"><label>المرجع<input id="lt_ref"></label></div><div class="row"><label>المشروع<input id="lt_proj"></label><label>البلدية / الجهة (للتصنيف)<input id="lt_commune"></label></div>' +
    '<div class="row"><label>المخاطَب (سيدي الرئيس، سيدي المدير…)<input id="lt_sir"></label></div>' +
    '<label>المتن (فقرة في كل سطر)<textarea id="lt_body"></textarea></label>' +
    '<div class="row" style="margin-top:10px"><button class="btn k" id="ltSave">💾 حفظ</button><button class="btn" id="ltPrint">🖨️ طباعة / PDF</button><button class="btn" id="ltClose">إغلاق</button></div></div></div>');
  $("regBtn").onclick = function () { var on = document.body.classList.toggle("reg"); this.textContent = on ? "💬 المحادثة" : "📂 الأرشيف"; if (on) renderList(); };
  function drvLabel() { $("drvBtn").textContent = E.drive.ready() ? "✓ Drive" : (E.drive.linked() ? "🔗 Drive (تجديد)" : "🔗 ربط Drive"); }
  $("drvBtn").onclick = function () { E.drive.connect(E.drive.linked()).then(drvLabel).catch(function (e) { alert("تعذر الربط: " + e.message); }); };
  drvLabel(); setInterval(drvLabel, 60000);

  // ───── الترويسة والقالب الموحد لمراسلات EGTPH ─────
  function useStamp(o) { if (o && o.stamp != null) return !!o.stamp; try { return localStorage.getItem("qanun.stamp") === "1"; } catch (e) { return false; } }
  (function () { var b = document.createElement("button"); b.className = $("drvBtn").className; function lb() { b.textContent = useStamp() ? "✓ الختم" : "بدون ختم"; } lb(); b.title = "إضافة الختم والإمضاء للمراسلات"; b.onclick = function () { try { localStorage.setItem("qanun.stamp", useStamp() ? "0" : "1"); } catch (e) {} lb(); }; $("drvBtn").parentNode.insertBefore(b, $("drvBtn")); })();
  function letterHTML(o) {
    var paras = String(o.body || "").replace(/\s*\[\d+(?:[,،]\s*\d+)*\]/g, "").split(/\n+/).map(function (t) { return t.trim(); }).filter(Boolean);
    var sir = o.sir || "سيدي،";
    var closing = "وتقبلوا منا، " + sir.replace(/[،,]\s*$/, "") + "، فائق عبارات التقدير والاحترام.";
    return '<div class="egl" dir="rtl">' +
      '<div class="egl-rep">الجمهورية الجزائرية الديمقراطية الشعبية</div>' +
      '<table class="egl-hd"><tr>' +
      '<td class="r"><b>مؤسسة الأشغال العمومية الكبرى و الري<br>(عبدي يوسف إسلام)</b><br>حي السعادة رقم 9 وادي سلي – الشلف<br>العنوان التجاري: ضواحي الزمالة القديمة، حاليا حي الشرفة القديمة رقم B1 – الشلف<br>البريد الإلكتروني: Abdiyetph@gmail.com</td>' +
      '<td class="c"><img src="' + new URL("../icons/logo-egtph.png", location.href).href + '" alt="EGTPH"></td>' +
      '<td class="l" dir="ltr"><b>Entreprise des Grands Travaux Publics et Hydrauliques<br>ABDI YOUSSOUF ISLAM</b><br>Cité Saada N°9 - Oued Sly - Chlef<br>Siège : Ancien Zmala, act. Ancien Chorfa N°B1 - Chlef<br>Email : Abdiyetph@gmail.com</td>' +
      '</tr></table><div class="egl-line"></div>' +
      '<table class="egl-nd"><tr><td>الرقم: ' + esc(o.num || "…/2026") + '</td><td class="l">الشلف في: ' + esc(ymd(o.date)) + "</td></tr></table>" +
      '<div class="egl-to">' + esc(o.to || "") + "</div>" +
      (o.title ? '<div class="egl-title">' + esc(o.title) + "</div>" : "") +
      '<div class="egl-box">' + (o.subject ? "<div><b>الموضوع:</b> " + esc(o.subject) + "</div>" : "") + (o.ref ? "<div><b>المرجع:</b> " + esc(o.ref) + "</div>" : "") + (o.proj ? "<div><b>المشروع:</b> " + esc(o.proj) + "</div>" : "") + "</div>" +
      '<div class="egl-body"><p>' + esc(sir) + "</p>" + paras.map(function (p) { return "<p>" + esc(p) + "</p>"; }).join("") + "<p>" + esc(closing) + "</p></div>" +
      '<div class="egl-sign"><b>عبدي يوسف إسلام</b><br>' + (useStamp(o) ? '<img src="' + new URL("../facture/cachet.png", location.href).href + '" alt="">' : '<div style="height:30mm"></div>') + '</div></div>';
  }
  var LCSS = '@page{size:A4;margin:14mm 16mm}body{margin:0;font-family:"Amiri","Traditional Arabic","Times New Roman",serif;color:#000;background:#fff}' +
    '.egl{width:178mm;margin:auto;font-size:14.5px;line-height:1.75}.egl-rep{text-align:center;font-weight:700;font-size:16px;margin-bottom:6px}' +
    '.egl-hd{width:100%;border-collapse:collapse}.egl-hd td{vertical-align:top;font-size:11.5px;line-height:1.5;border:0;padding:0}.egl-hd .r{width:40%;text-align:right}.egl-hd .l{width:40%;text-align:left;font-family:"Times New Roman",serif}.egl-hd .c{width:20%;text-align:center}.egl-hd img{width:34mm}' +
    '.egl-line{border-top:3px solid #000;margin:6px 0 10px}.egl-nd{width:100%}.egl-nd td{border:0;padding:0;font-weight:700}.egl-nd .l{text-align:left}' +
    '.egl-to{text-align:center;font-weight:700;font-size:16px;margin:14px 0 8px}.egl-title{text-align:center;font-weight:700;font-size:19px;text-decoration:underline;margin:6px 0 10px}' +
    '.egl-box{border:1.5px solid #000;padding:6px 10px;margin:8px 0 12px}.egl-body p{text-align:justify;margin:0 0 8px}' +
    '.egl-sign{width:45%;margin-right:auto;text-align:center;margin-top:18px}.egl-sign img{max-height:34mm;max-width:60mm;margin-top:4px}';
  (function () { var st = document.createElement("style"); st.textContent = LCSS_INLINE().replace(/(^|\})\s*\./g, "$1.lt-sheet ."); document.head.appendChild(st); })();
  function LCSS_INLINE() { return LCSS.replace(/@page\{[^}]*\}/, "").replace(/body\{[^}]*\}/, ""); }
  function wordLetter(o) {
    var css = LCSS.replace(/@page\{[^}]*\}/, "@page{size:21cm 29.7cm;margin:1.4cm 1.6cm}").replace(/\.egl\{width:178mm;/, ".egl{");
    var html = '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" lang="ar" dir="rtl"><head><meta charset="utf-8"><style>' + css + '</style></head><body dir="rtl">' + letterHTML(o) + "</body></html>";
    var b = new Blob(["\ufeff" + html], { type: "application/msword" }), a = document.createElement("a");
    a.href = URL.createObjectURL(b); a.download = (o.num || "مراسلة").replace(/\//g, "-") + " — " + String(o.subject || "").slice(0, 40) + ".doc"; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }
  function printLetter(o) {
    var w = window.open("", "_blank");
    if (!w) { alert("اسمح بالنوافذ المنبثقة للطباعة"); return; }
    w.document.write('<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>' + esc((o.num || "") + " — " + (o.subject || "")) + '</title><link href="https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&display=swap" rel="stylesheet"><style>' + LCSS + '</style></head><body>' + letterHTML(o) + '<script>window.onload=function(){setTimeout(function(){print()},600)}<\/script></body></html>');
    w.document.close();
  }
  // PDF للحفظ في Drive (html2canvas + jsPDF الموجودان في vendor)
  var libs = null;
  function loadLibs() {
    if (libs) return libs;
    function s(src) { return new Promise(function (res, rej) { var x = document.createElement("script"); x.src = src; x.onload = res; x.onerror = rej; document.head.appendChild(x); }); }
    return libs = s("../vendor/html2canvas.min.js").then(function () { return s("../vendor/jspdf.umd.min.js"); });
  }
  function letterPDF(o) {
    return loadLibs().then(function () {
      var box = document.createElement("div");
      box.style.cssText = "position:fixed;left:-10000px;top:0;width:210mm;background:#fff;padding:14mm 16mm;box-sizing:border-box";
      box.innerHTML = "<style>" + LCSS.replace("@page{size:A4;margin:14mm 16mm}", "") + "</style>" + letterHTML(o);
      document.body.appendChild(box);
      var imgs = [].slice.call(box.querySelectorAll("img")).map(function (im) { return im.complete ? Promise.resolve() : new Promise(function (r) { im.onload = im.onerror = r; }); });
      return Promise.all(imgs).then(function () { return html2canvas(box, { scale: 2, backgroundColor: "#fff" }); }).then(function (cv) {
        document.body.removeChild(box);
        var pdf = new window.jspdf.jsPDF({ unit: "mm", format: "a4" }), w = 210, h = cv.height * w / cv.width;
        pdf.addImage(cv.toDataURL("image/jpeg", 0.9), "JPEG", 0, 0, w, Math.min(h, 297));
        return pdf.output("blob");
      });
    });
  }
  // مجلد Drive للمشروع أو الجهة
  function folderFor(proj, commune) {
    var key = (commune || proj || "عام").replace(/[\\/:*?"<>|]/g, "-").slice(0, 80), yr = String(new Date().getFullYear());
    return db.get("/settings/driveRoot").then(function (rid) {
      return rid || E.drive.folder(ROOT).then(function (n) { return db.put("/settings/driveRoot", n).then(function () { return n; }); });
    }).then(function (rid) { return E.drive.folder(yr, rid); }).then(function (yid) { return E.drive.folder(key, yid); });
  }

  // ───── الترقيم الآلي لسجل الصادر ─────
  function nextNum() {
    var y = new Date().getFullYear();
    return db.get("/settings/numero").then(function (s) { s = s && s.y === y ? s : { y: y, last: 0 }; s.last++; return db.put("/settings/numero", s).then(function () { return String(s.last).padStart(3, "0") + "/" + y; }); });
  }
  function loadOut() { return db.get("/sorties").then(function (d) { OUT = d || {}; }).catch(function () {}); }
  function renderOut() {
    var A = Object.keys(OUT).map(function (k) { var x = OUT[k]; x.id = k; return x; }).sort(function (a, b) { return (b.date || "").localeCompare(a.date || "") || (b.num || "").localeCompare(a.num || ""); });
    var G = {}; A.forEach(function (x) { var g = x.commune || x.proj || "عام"; (G[g] = G[g] || []).push(x); });
    $("outList").innerHTML = '<h3 style="margin-top:0">سجل المراسلات الصادرة (' + A.length + ")</h3>" + (A.length ? Object.keys(G).sort().map(function (g) {
      return '<div class="grp"><h4>📁 ' + esc(g) + " (" + G[g].length + ")</h4><table><tr><th>الرقم</th><th>التاريخ</th><th>إلى</th><th>الموضوع</th><th></th></tr>" + G[g].map(function (x) {
        return "<tr><td><b>" + esc(x.num) + "</b></td><td>" + d2(x.date) + "</td><td>" + esc(x.to) + "</td><td>" + esc(x.subject) + "</td><td style=\"white-space:nowrap\"><button class=\"btn\" data-ed=\"" + x.id + "\">✏️</button> <button class=\"btn\" data-pr=\"" + x.id + "\">🖨️</button>" + (x.link ? ' <a href="' + esc(x.link) + '" target="_blank">Drive</a>' : "") + "</td></tr>";
      }).join("") + "</table></div>";
    }).join("") : '<div class="muted">لا توجد مراسلات صادرة بعد.</div>');
    $("outList").querySelectorAll("[data-ed]").forEach(function (b) { b.onclick = function () { editOut(b.dataset.ed); }; });
    $("outList").querySelectorAll("[data-pr]").forEach(function (b) { b.onclick = function () { printLetter(OUT[b.dataset.pr]); }; });
  }
  var LF = ["num", "date", "to", "title", "subject", "ref", "proj", "commune", "sir", "body"], edId = null;
  function editOut(id) { edId = id; var o = OUT[id]; LF.forEach(function (f) { $("lt_" + f).value = o[f] || ""; }); $("ltDlg").style.display = "block"; }
  function collectOut() { var o = Object.assign({}, OUT[edId]); LF.forEach(function (f) { o[f] = $("lt_" + f).value.trim(); }); return o; }
  $("ltClose").onclick = function () { $("ltDlg").style.display = "none"; };
  $("ltPrint").onclick = function () { printLetter(collectOut()); };
  $("ltSave").onclick = function () { var o = collectOut(); delete o.id; saveOut(edId, o).then(function () { $("ltDlg").style.display = "none"; renderOut(); if (chat) chat.say('<div class="card2"><h4>✓ حُفظت المراسلة ' + esc(o.num) + "</h4></div>"); }).catch(function (e) { alert(e.message); }); };
  function saveOut(id, o) {
    o.at = Date.now();
    var p = Promise.resolve();
    if (E.drive.ready()) p = letterPDF(o).then(function (blob) { return folderFor(o.proj, o.commune).then(function (fid) { return E.drive.upload(blob, E.docName(o.date, o.to, "صادر " + o.num.replace("/", "-") + " " + (o.subject || "")) + ".pdf", fid); }); }).then(function (r) { o.drive = r.id; o.link = r.link; }).catch(function () {});
    return p.then(function () { return db.put("/sorties/" + id, o); }).then(function () { o.id = id; OUT[id] = o; });
  }

  // ───── تحرير مراسلة ─────
  function draftLetter(request, letter, step) {
    step("⚖️ أبحث في الجريدة الرسمية وأحرّر المراسلة…");
    var ctxL = letter ? "\n\nالرسالة الواردة التي نرد عليها: من " + (letter.from || "") + " بتاريخ " + d2(letter.date) + " رقم " + (letter.num || "") + " — الموضوع: " + (letter.subject || "") + "\n" + String(letter.text || "").slice(0, 8000) : "";
    return E.api("/chat", { mode: "law", messages: [{ role: "user", content: request + ctxL + "\n\nحرّر نص المراسلة الرسمية كاملا باسم مؤسسة EGTPH ABDI YOUSSOUF ISLAM، مع الاستشهاد بالمواد القانونية الدقيقة من المصادر. اذكر بوضوح: المرسل إليه، الموضوع، المرجع، المشروع، ثم المتن." }] })
      .then(function (d) {
        step("📝 أضع المراسلة في الشكل الموحد…");
        return E.api("/ai", { json: true, max: 3500, temperature: 0.1, raw: true, prompt: "حوّل هذه المسودة إلى JSON لمراسلة رسمية جزائرية. أعد JSON فقط:\n" +
          '{"to":"إلى السيد … (الجهة كاملة)","title":"عنوان الوثيقة إن كان (طعن، طلب، رد على إعذار…) أو فارغ","subject":"","ref":"المراجع بأرقامها وتواريخها","proj":"الصفقة رقم … المؤرخة في … — تسمية المشروع","commune":"البلدية أو الجهة باختصار للتصنيف","sir":"سيدي الرئيس، أو سيدي المدير، … حسب الجهة","body":"فقرات المتن مفصولة بسطر جديد، دون التحية الافتتاحية ودون عبارة الختام ودون التوقيع"}\n' +
          "لا تضف معلومات غير موجودة في المسودة أو الرسالة الأصلية؛ ما لا تعرفه اتركه فارغا.\n\nالمسودة:\n" + d.answer + ctxL.slice(0, 3000) })
          .then(function (j) { return { o: j.data || {}, sources: d.sources, provider: d.provider }; });
      }).then(function (r) {
        var o = r.o; o.date = today(); o.letterId = letter ? letter.id : ""; if (letter && !o.proj && letter.proj) o.proj = letter.proj;
        if (letter && !o.ref && letter.num) o.ref = "مراسلتكم رقم " + letter.num + " المؤرخة في " + ymd(letter.date);
        return nextNum().then(function (n) { o.num = n; var id = E.uid(); step("💾 أحفظ المراسلة " + n + (E.drive.ready() ? " في Drive…" : "…")); return saveOut(id, o).then(function () {
          if (letter && L[letter.id]) { var x = Object.assign({}, L[letter.id]); delete x.id; x.replies = (x.replies || []).concat([id]); db.put("/letters/" + letter.id, x).then(function () { x.id = letter.id; L[letter.id] = x; }); }
          return { html: '<div class="card2"><h4>📄 المراسلة الصادرة رقم ' + esc(o.num) + " — " + esc(ymd(o.date)) + "</h4><div><b>إلى:</b> " + esc(o.to || "") + "</div><div><b>الموضوع:</b> " + esc(o.subject || "") + "</div>" + (o.proj ? "<div><b>المشروع:</b> " + esc(o.proj) + "</div>" : "") +
            '<div class="lt-prev"><div class="lt-sheet">' + letterHTML(o) + "</div></div><div class=\"muted\">📁 " + esc(o.commune || o.proj || "عام") + (o.link ? ' — <a href="' + esc(o.link) + '" target="_blank">PDF في Drive ↗</a>' : "") + "</div></div>",
            sources: r.sources, provider: r.provider, acts: [{ t: "📄 PDF", a: "print", arg: id }, { t: "📝 Word", a: "word", arg: id }, { t: "✏️ تعديل", a: "edit", arg: id }] };
        }); });
      });
  }

  // ───── رسالة واردة ─────
  function doLetter(file, pages, step) {
    var texts = [], p = Promise.resolve();
    pages.slice(0, 4).forEach(function (pg, i) { p = p.then(function () { step("📨 أقرأ الرسالة — الصفحة " + (i + 1) + "…"); return E.api("/ocr", { image: { mime: "image/jpeg", data: pg.data.split(",")[1] }, hint: "رسالة إدارية جزائرية لمؤسسة أشغال عمومية" }).then(function (d) { texts.push(d.text); }); }); });
    return p.then(function () {
      var text = texts.join("\n\n— صفحة —\n\n");
      step("📨 أستخرج الجهة والرقم والأجل (قراءة مزدوجة)…");
      return E.aiVerified({ json: true, max: 800, temperature: 0, raw: true, prompt: 'اليوم ' + today() + '. من نص هذه الرسالة الإدارية استخرج JSON فقط: {"from":"الجهة المرسلة","num":"رقم الرسالة","date":"YYYY-MM-DD","subject":"الموضوع","kind":"إعذار، طلب وثائق أو توضيحات، استدعاء، أمر بالخدمة، فسخ أو إنذار بالفسخ، غرامات أو عقوبات، رفض أو إلغاء، إشعار، أخرى","proj":"المشروع أو الصفقة","commune":"البلدية أو الجهة باختصار (مثل: بلدية وادي سلي، مديرية الموارد المائية)","deadline_days":null,"deadline":"YYYY-MM-DD أو فارغ"}\n\nالنص:\n' + text.slice(0, 12000) },
        { keys: ["num", "date", "deadline", "deadline_days"] }).then(function (v) {
          var j = v.data || {}, x = { from: j.from || "", num: j.num || "", date: /^\d{4}-\d\d-\d\d$/.test(j.date || "") ? j.date : today(), subject: j.subject || "", kind: j.kind || "أخرى", proj: j.proj || "", commune: j.commune || j.from || "", deadline: /^\d{4}-\d\d-\d\d$/.test(j.deadline || "") ? j.deadline : "", status: "open", text: text, at: Date.now() };
          if (!x.deadline && j.deadline_days && x.date) { var dd = new Date(x.date); dd.setDate(dd.getDate() + (+j.deadline_days)); x.deadline = dd.toISOString().slice(0, 10); }
          var id = E.uid();
          step("💾 أحفظها في ملف " + (x.commune || x.proj || "عام") + "…");
          var save = E.drive.ready()
            ? folderFor(x.proj, x.commune).then(function (fid) { var ext = /pdf/i.test(file.type || file.name) ? ".pdf" : ".jpg"; return E.drive.upload(ext === ".pdf" ? file : pages[0].data, E.docName(x.date, x.from, "وارد " + (x.num || "") + " " + x.subject) + ext, fid); }).then(function (r) { x.file = { drive: r.id, link: r.link, pages: pages.length }; }).catch(function () { return E.saveFile(db, id, pages).then(function (f) { x.file = f; }); })
            : E.saveFile(db, id, pages).then(function (f) { x.file = f; });
          return save.then(function () { return E.thumbOf(pages[0].data); }).then(function (t) { x.thumb = t; return db.put("/letters/" + id, x); }).then(function () {
            x.id = id; L[id] = x;
            var dl = x.deadline ? Math.ceil((new Date(x.deadline + "T23:59:59") - new Date()) / 864e5) : null;
            return { html: '<div class="card2"><h4>📨 سجّلت رسالة واردة: ' + esc(x.kind) + "</h4><table><tr><td>من</td><td><b>" + esc(x.from) + "</b></td></tr><tr><td>الرقم / التاريخ</td><td>" + esc(x.num || "—") + " — " + esc(ymd(x.date)) + "</td></tr><tr><td>الموضوع</td><td>" + esc(x.subject) + "</td></tr>" + (x.proj ? "<tr><td>المشروع</td><td>" + esc(x.proj) + "</td></tr>" : "") +
              "<tr><td>آخر أجل</td><td><b>" + (x.deadline ? esc(ymd(x.deadline)) + (dl != null ? (dl < 0 ? " — فات الأجل" : " — باقي " + dl + " يوم") : "") : "غير محدد") + "</b></td></tr><tr><td>الملف</td><td>📁 " + esc(x.commune || x.proj || "عام") + (x.file && x.file.link ? ' — <a href="' + esc(x.file.link) + '" target="_blank">Drive ↗</a>' : "") + "</td></tr></table>" +
              '<div class="muted">' + esc(v.note) + "</div></div>", acts: [{ t: "⚖️ التحليل القانوني", a: "analyse", arg: id }, { t: "📄 حرّر الرد", a: "reply", arg: id }] };
          });
        });
    });
  }

  // ───── المعالج ─────
  var lastLetter = null;
  function handler(text, files, conv, step) {
    if (files.length) {
      var cards = [], acts = [], p = Promise.resolve();
      files.forEach(function (f) { p = p.then(function () { step("📎 أجهّز الملف…"); return E.filePages(f, 6); }).then(function (pages) { return doLetter(f, pages, step); }).then(function (r) { lastLetter = r.acts && r.acts[0] ? r.acts[0].arg : lastLetter; cards.push(r.html); acts = acts.concat(r.acts || []); }).catch(function (e) { cards.push('<div class="card2 w">⚠️ ' + esc(e.message) + "</div>"); }); });
      return p.then(function () { return { html: cards.join(""), acts: acts, provider: "EGTPH" }; });
    }
    if (/حرر|حرّر|اكتب|أكتب|صغ|صياغة|رد على|الرد|مراسلة|طلب|إعذار|طعن|شكوى|تظلم|التماس/.test(text) && !/^(ما|هل|كيف|متى|لماذا|كم)\b/.test(text.trim())) {
      var lt = null;
      Object.keys(L).forEach(function (k) { var x = L[k]; if ((x.subject && text.indexOf(x.subject.slice(0, 15)) >= 0) || (x.num && text.indexOf(x.num) >= 0)) lt = x; });
      if (!lt && /الرد|رد على|ردا/.test(text) && lastLetter && L[lastLetter]) lt = L[lastLetter];
      if (lt) lt.id = lt.id || Object.keys(L).find(function (k) { return L[k] === lt; });
      return draftLetter(text, lt, step);
    }
    return Promise.resolve(null); // سؤال: يجيب المستشار مع معطيات المراسلات
  }
  function onAction(a, arg) {
    if (a === "print" && OUT[arg]) return printLetter(OUT[arg]);
    if (a === "word" && OUT[arg]) return wordLetter(OUT[arg]);
    if (a === "edit" && OUT[arg]) return editOut(arg);
    if (a === "analyse" && L[arg]) { var x = L[arg]; lastLetter = arg; return chat.ask("أعطني التحليل القانوني الكامل لرسالة " + (x.from || "") + " رقم " + (x.num || "") + " المؤرخة في " + ymd(x.date) + " (الموضوع: " + (x.subject || "") + "): التكييف، المواد المنطبقة، حقوقنا، الآجال.\n\nالنص:\n" + String(x.text || "").slice(0, 6000)); }
    if (a === "reply" && L[arg]) { lastLetter = arg; return chat.ask("حرّر الرد على رسالة " + (L[arg].from || "") + " رقم " + (L[arg].num || "") + " — الموضوع: " + (L[arg].subject || "")); }
  }
  function context() {
    var A = Object.keys(L).map(function (k) { return L[k]; }), O = Object.keys(OUT).map(function (k) { return OUT[k]; });
    return "اليوم " + today() + "\nالمراسلات الواردة (" + A.length + "):\n" + A.slice(0, 40).map(function (x) { return "- " + (x.from || "") + " | رقم " + (x.num || "") + " | " + (x.date || "") + " | " + (x.kind || "") + " | " + (x.subject || "") + " | آخر أجل " + (x.deadline || "—") + " | " + (x.status === "done" ? "تم الرد" : "بانتظار الرد") + " | ملف: " + (x.commune || x.proj || ""); }).join("\n") +
      "\nالمراسلات الصادرة (" + O.length + "):\n" + O.slice(0, 40).map(function (x) { return "- رقم " + x.num + " | " + x.date + " | إلى " + (x.to || "") + " | " + (x.subject || "") + " | ملف: " + (x.commune || x.proj || ""); }).join("\n");
  }

  // ───── الربط مع Claude عبر Drive ─────
  var SUMN = "EGTPH — ملخص البرنامج (المراسلات).md", INBN = "EGTPH — وارد من Claude (المراسلات).json", bT = null;
  var TPL = { "اقرأني": "يقرؤه برنامج المستشار القانوني EGTPH عند فتحه. أضف في items كل مراسلة صادرة حرّرتها مع Claude بمعرّف id فريد، فتدخل سجل الصادر برقمها وتاريخها، ويضبط البرنامج الترقيم بعدها. لا تحذف العناصر القديمة.",
    "مثال": { id: "q-2026-11-28-012", type: "sortie", num: "012/2026", date: "2026-11-28", to: "إلى السيد رئيس المجلس الشعبي البلدي لبلدية وادي سلي", title: "طلب تمديد آجال الإنجاز", subject: "", ref: "", proj: "", commune: "بلدية وادي سلي", sir: "سيدي الرئيس،", body: "فقرات المتن، فقرة في كل سطر" }, items: [] };
  function bFolder() { return E.drive.folder(ROOT).then(function (r) { return E.drive.folder(String(new Date().getFullYear()), r); }); }
  function bSummary() {
    if (!E.drive.ready()) return Promise.resolve();
    var A = Object.keys(L).map(function (k) { return L[k]; }), O = Object.keys(OUT).map(function (k) { return OUT[k]; }).sort(function (a, b) { return String(a.num).localeCompare(String(b.num)); });
    var md = "# ملخص برنامج المراسلات EGTPH — " + new Date().getFullYear() + "\n\n> يكتبه البرنامج وحده (آخر تحديث: " + new Date().toLocaleString("fr-DZ") + "). لإضافة مراسلة صادرة اكتب في «" + INBN + "».\n\n## المراسلات الصادرة (" + O.length + ")\n" +
      O.map(function (x) { return "- **" + x.num + "** | " + d2(x.date) + " | " + (x.to || "") + " | " + (x.title || x.subject || "") + " | ملف: " + (x.commune || x.proj || "عام") + (x.link ? " | " + x.link : ""); }).join("\n") +
      "\n\n## المراسلات الواردة (" + A.length + ")\n" + A.map(function (x) { return "- " + (x.from || "") + " | رقم " + (x.num || "") + " | " + d2(x.date) + " | " + (x.kind || "") + " | " + (x.subject || "") + " | آخر أجل " + (x.deadline ? d2(x.deadline) : "—") + " | " + (x.status === "done" ? "تم الرد" : "بانتظار الرد"); }).join("\n") + "\n";
    return bFolder().then(function (f) { return E.drive.saveText(SUMN, f, md, "text/markdown"); }).catch(function () {});
  }
  function bInbox() {
    if (!E.drive.ready()) return Promise.resolve();
    var fid;
    return bFolder().then(function (f) { fid = f; return E.drive.findText(INBN, f); }).then(function (txt) {
      if (txt == null) return E.drive.saveText(INBN, fid, JSON.stringify(TPL, null, 2), "application/json");
      var d; try { d = JSON.parse(txt); } catch (e) { return; }
      var items = ((d && d.items) || []).filter(function (it) { return it && it.id && it.type === "sortie" && it.num; });
      return db.get("/settings/claudeDone").then(function (done) {
        done = done || {}; var key = function (it) { return String(it.id).replace(/[.#$\[\]\/]/g, "_"); };
        var todo = items.filter(function (it) { return !done[key(it)]; }), ok = 0, p = Promise.resolve();
        todo.forEach(function (it) { p = p.then(function () {
          var exists = Object.keys(OUT).some(function (k) { return OUT[k].num === it.num; });
          var o = { num: it.num, date: it.date || today(), to: it.to || "", title: it.title || "", subject: it.subject || "", ref: it.ref || "", proj: it.proj || "", commune: it.commune || "", sir: it.sir || "سيدي،", body: it.body || "", src: "claude" };
          return (exists ? Promise.resolve() : saveOut(E.uid(), o).then(function () { ok++; })).then(function () { return db.put("/settings/claudeDone/" + key(it), Date.now()); });
        }).catch(function () {}); });
        return p.then(function () {
          // الترقيم يستمر بعد أكبر رقم مسجل هذه السنة
          var y = new Date().getFullYear(), mx = 0; Object.keys(OUT).forEach(function (k) { var m = String(OUT[k].num || "").match(/^(\d+)\/(\d{4})$/); if (m && +m[2] === y) mx = Math.max(mx, +m[1]); });
          return db.get("/settings/numero").then(function (s) { if (!s || s.y !== y || s.last < mx) return db.put("/settings/numero", { y: y, last: mx }); });
        }).then(function () { if (ok && chat) chat.say('<div class="card2"><h4>✓ أضفت ' + ok + " مراسلة صادرة من محادثاتك مع Claude إلى السجل</h4></div>"); });
      });
    }).catch(function () {});
  }
  var _put = db.put; db.put = function () { var r = _put.apply(db, arguments); clearTimeout(bT); bT = setTimeout(bSummary, 15000); return r; };
  setTimeout(function () { bInbox().then(bSummary); }, 5000);
  document.addEventListener("visibilitychange", function () { if (!document.hidden) bInbox(); });

  window.QANUN = { letterHTML: letterHTML, printLetter: printLetter, LCSS: LCSS, bInbox: bInbox, bSummary: bSummary };
  var chat = null;
  var wait = setInterval(function () {
    if (typeof L === "undefined" || !db || !db.bases) return;
    clearInterval(wait);
    loadOut().then(function () {
      chat = E.chat($("agent"), { mode: "law", key: "qanun", db: db, handler: handler, onAction: onAction, context: context,
        title: "⚖️ مستشار الصفقات والقوانين", intro: "أرسل صورة رسالة الإدارة فأسجّلها بأجلها في ملف المشروع وأحلّلها. اكتب «حرّر الرد» أو «اكتب طعنا ضد…» فأحرّر المراسلة بالترويسة والرقم والتاريخ، وأحفظها في سجل الصادر.",
        examples: ["ما هي المراسلات التي اقترب أجل الرد عليها؟", "اكتب طلب تمديد آجال إنجاز مشروع سنجاس بسبب سوء الأحوال الجوية", "ما هي آجال الطعن في المنح المؤقت حسب القانون 23-12؟"] });
    });
  }, 400);
})();
