// ════════════════════════════════════════════════════════════
// compta/agent.js — المحاسبة على شكل محادثة: ترسل الوثيقة فيتعرّف عليها ويسجّلها وحده.
// يعمل فوق index.html و bank.js (نفس البيانات في Firebase). الجداول تبقى تحت «📂 السجلات».
// ════════════════════════════════════════════════════════════
(function () {
  "use strict";
  var E = EGM, $ = function (id) { return document.getElementById(id); };
  var c2 = function (c) { return E.money((+c || 0) / 100); }, toC = function (v) { return Math.round(E.num(v) * 100); };
  var esc = E.esc;
  function d2(s) { if (!s) return "—"; var p = String(s).split("-"); return p.length === 3 ? p[2] + "/" + p[1] + "/" + p[0] : s; }
  function today() { return new Date().toISOString().slice(0, 10); }
  // مجلد Drive حسب السنة المالية للوثيقة
  function FY(date) { return "EGTPH — وثائق المحاسبة " + (/^\d{4}/.test(date || "") ? String(date).slice(0, 4) : new Date().getFullYear()); }

  // ───── الواجهة: المحادثة أولا ─────
  var css = document.createElement("style");
  css.textContent = "#agent{display:flex;flex-direction:column;height:calc(100vh - 56px);padding:8px;max-width:900px;margin:auto}#agent .egm-chat{flex:1;min-height:0}" +
    "body.reg #agent{display:none}body:not(.reg) nav,body:not(.reg) main{display:none}" +
    ".hb{background:#2a2a2a;color:#fff;border:0;border-radius:10px;padding:7px 10px;font:inherit;font-size:13px;cursor:pointer}" +
    ".card2{border:2px solid #111;border-radius:12px;padding:8px 10px;margin:4px 0;background:#fff}.card2 h4{margin:0 0 4px;font-size:15px}.card2 table{font-size:13px}.card2 .w{font-weight:700}";
  document.head.appendChild(css);
  var hdr = document.querySelector("header");
  hdr.insertAdjacentHTML("beforeend", '<button class="hb" id="drvBtn">🔗 Drive</button><button class="hb" id="regBtn">📂 السجلات</button>');
  document.querySelector("main").insertAdjacentHTML("beforebegin", '<div id="agent"></div>');
  $("regBtn").onclick = function () { var on = document.body.classList.toggle("reg"); this.textContent = on ? "💬 المحادثة" : "📂 السجلات"; if (on && window.renderAll) renderAll(); };
  function drvLabel() { $("drvBtn").textContent = E.drive.ready() ? "✓ Drive" : (E.drive.linked() ? "🔗 Drive (تجديد)" : "🔗 ربط Drive"); }
  $("drvBtn").onclick = function () { E.drive.connect(E.drive.linked()).then(function () { drvLabel(); return syncDrive(); }).catch(function (e) { alert("تعذر الربط بـ Drive: " + e.message); }); };
  drvLabel(); setInterval(drvLabel, 60000);

  // ───── أدوات ─────
  var INVOICE_PROMPT = 'استخرج من صورة الفاتورة هذا JSON فقط: {"type":"vente إذا كانت الفاتورة صادرة من EGTPH ABDI YOUSSOUF ISLAM، وإلا achat","num":"","date":"YYYY-MM-DD","party":"اسم الطرف الآخر (الزبون إذا كانت vente، المورد إذا كانت achat)","nif":"NIF الطرف الآخر إن وجد","client_name":"اسم الزبون كما هو مكتوب في الفاتورة","client_address":"عنوان الزبون كما هو مكتوب","obj":"موضوع مختصر","proj":"الصفقة أو المشروع إن ذُكر","ht":0,"rate":19,"tva":0,"timbre":0,"ttc":0,"cash":false,"category":"أحد: travaux, services, materiaux, carburant, location, entretien, soustraitance, transport, telecom, banque, assurance, materiel, autre"} المبالغ أرقام عشرية (نقطة للكسور) دون فواصل آلاف. النسبة تؤخذ من الفاتورة نفسها ولا تُفترض. إذا لم يظهر حقل اتركه فارغا أو 0.';
  var CHEQUE_PROMPT = 'هذه صورة شيك بنكي جزائري. أعد JSON فقط: {"num":"رقم الشيك","montant":0,"date":"YYYY-MM-DD أو فارغ إذا لم يكتب","benef":"المستفيد المكتوب أو فارغ","bank":""} المبلغ عدد عشري بنقطة. لا تخمّن: الحقل غير المكتوب يبقى فارغا.';
  var RELEVE_PROMPT = 'هذه صفحة من كشف بنكي جزائري (relevé). أعد JSON فقط: {"bank":"AGB أو BNA أو Al Salam Bank أو BDL…","period_from":"YYYY-MM-DD","period_to":"YYYY-MM-DD","solde_initial":null,"solde_final":null,"lines":[{"date":"YYYY-MM-DD","ref":"رقم الشيك أو المرجع","lib":"البيان كما هو","debit":0,"credit":0}]} — debit = خروج، credit = دخول. المبالغ أرقام عشرية بنقطة دون فواصل آلاف. لا تحذف سطرا ولا تضف سطر رصيد أو مجموع كعملية.';
  var RECU_PROMPT = 'هذه وثيقة محاسبية جزائرية (وصل دفع CNAS/CASNOS/CACOBATPH، وصل ضريبي، إشعار بنكي، سند…). أعد JSON فقط: {"kind":"نوع الوثيقة باختصار","org":"الجهة","date":"YYYY-MM-DD","periode":"الفترة إن وجدت","montant":0,"ref":"رقم الوصل أو المرجع","note":"ملخص سطر واحد"}';
  function img64(p) { return { mime: "image/jpeg", data: p.data.split(",")[1] }; }
  function sum(L, f) { return L.reduce(function (s, x) { return s + (+x[f] || 0); }, 0); }
  function comptes() { return Object.keys(BANK.data.comptes).map(function (k) { var c = BANK.data.comptes[k]; c.id = k; return c; }); }
  function defaultAcc(bank) {
    var A = comptes(), b = String(bank || "").toLowerCase();
    var f = A.find(function (c) { return b && b.indexOf(c.bank.toLowerCase().split(" ")[0]) >= 0 && c.type === "com"; }) || A.find(function (c) { return c.bank === "AGB" && c.type === "com"; }) || A[0];
    return f ? f.id : "";
  }
  function cname(id) { var c = BANK.data.comptes[id]; return c ? c.bank + " " + (c.type === "perso" ? "شخصي" : "تجاري") : "—"; }
  function noteLine(v) { return '<div class="muted">' + esc(v.note) + " — " + esc(v.providers.join(" + ")) + "</div>"; }
  function bput(coll, id, val) { var key = coll === "ops" ? "operations" : coll; return db.put("/" + key + "/" + id, val).then(function () { BANK.data[coll][id] = val; }); }

  // ───── التعرف على نوع الوثيقة ─────
  function classify(page) {
    return E.api("/ai", { json: true, max: 200, temperature: 0, raw: true, image: img64(page),
      prompt: 'ما نوع هذه الوثيقة؟ أعد JSON فقط: {"doc":"facture | cheque | releve | recu | lettre | autre"} — facture: فاتورة أو فاتورة شكلية؛ cheque: صورة شيك؛ releve: كشف حساب بنكي فيه أسطر عمليات؛ recu: وصل دفع أو إشعار (CNAS، ضرائب، بنك…)؛ lettre: مراسلة إدارية.' })
      .then(function (d) { var t = (d.data && d.data.doc || "autre").trim(); return /facture|cheque|releve|recu|lettre/.test(t) ? t.match(/facture|cheque|releve|recu|lettre/)[0] : "autre"; })
      .catch(function () { return "autre"; });
  }

  // ───── الفاتورة ─────
  function doFacture(file, pages, step) {
    step("🧾 فاتورة — أقرأ وأتحقق (قراءة 1)…");
    return E.aiVerified({ json: true, max: 1500, temperature: 0, image: img64(pages[0]), system: "أنت محاسب جزائري. تستخرج بيانات الفاتورة بدقة كما هي مكتوبة، دون تخمين. المؤسسة: EGTPH ABDI YOUSSOUF ISLAM.", prompt: INVOICE_PROMPT },
      { keys: ["type", "num", "date", "ht", "rate", "tva", "timbre", "ttc"], onStep: function (n) { step("🧾 فاتورة — القراءة " + n + "…"); } })
      .then(function (v) {
        var x = v.data || {};
        var catAcc = { materiaux: "601", carburant: "607", location: "613", entretien: "615", soustraitance: "611", transport: "624", telecom: "626", banque: "627", assurance: "616", materiel: "215", services: "604", autre: "602" };
        var r = { type: x.type === "vente" ? "vente" : "achat", num: x.num || "", date: /^\d{4}-\d\d-\d\d$/.test(x.date || "") ? x.date : today(), party: x.party || "", nif: x.nif || "", obj: x.obj || "", proj: x.proj || "",
          ht: E.num(x.ht), rate: [19, 9, 0].indexOf(+x.rate) >= 0 ? +x.rate : 19, tva: E.num(x.tva), timbre: E.num(x.timbre), ttc: E.num(x.ttc), paid: x.cash ? 1 : 0, mode: x.cash ? "53" : "512", at: Date.now() };
        r.acc = r.type === "vente" ? (x.category === "services" ? "706" : "704") : (catAcc[x.category] || "602");
        if (!r.ttc && r.ht) r.ttc = r.ht + r.tva + r.timbre;
        if (r.paid) r.pdate = r.date;
        var warn = [];
        if (Math.abs(Math.round(r.ht * r.rate) / 100 - r.tva) > 1) warn.push("الرسم لا يساوي " + r.rate + "% من خارج الرسم (" + E.money(Math.round(r.ht * r.rate) / 100) + ")");
        if (Math.abs(r.ht + r.tva + r.timbre - r.ttc) > 1) warn.push("المجموع لا يساوي خ.ر + الرسم + الطابع (" + E.money(r.ht + r.tva + r.timbre) + ")");
        if (r.type === "achat" && /youssef/i.test(x.client_name || "")) warn.push("الاسم مكتوب Youssef بدل YOUSSOUF — اطلب إعادة طبع الفاتورة");
        if (r.type === "achat" && x.client_address && !/zmala|chorfa|زمالة|شرفة/i.test(x.client_address)) warn.push("العنوان في الفاتورة ليس العنوان التجاري (Ancien Zmala / Ancien Chorfa N°B1)");
        // تكرار
        var dup = Object.keys(INV).find(function (k) { var y = INV[k]; return y.num && y.num === r.num && Math.abs((+y.ttc || 0) - r.ttc) < 1; });
        if (dup) warn.push("فاتورة بنفس الرقم والمبلغ مسجلة سابقا — قد تكون مكررة");
        var id = E.uid();
        step("🧾 أحفظ الفاتورة" + (E.drive.ready() ? " وصورتها في Drive…" : "…"));
        return E.thumbOf(pages[0].data).then(function (t) { r.thumb = t; return E.storeDoc(db, id, file, pages, E.docName(r.date, r.party, "فاتورة " + (r.num || ""), r.ttc), FY(r.date)); })
          .then(function (f) { r.file = f; r.warn = warn; return db.put("/invoices/" + id, r); })
          .then(function () { r.id = id; INV[id] = r; if (v.conflicts.length) warn.unshift("لم تتفق القراءات على: " + v.conflicts.join("، ") + " — راجع"); return card(); });
        function card() {
          return { html: '<div class="card2"><h4>✓ سجّلت فاتورة ' + (r.type === "vente" ? "مبيعات" : "مشتريات") + "</h4>" +
            "<table><tr><td>" + (r.type === "vente" ? "الزبون" : "المورد") + "</td><td><b>" + esc(r.party || "—") + "</b></td></tr><tr><td>الرقم / التاريخ</td><td>" + esc(r.num || "—") + " — " + d2(r.date) + "</td></tr>" +
            '<tr><td>خ.ر / الرسم ' + r.rate + '%</td><td class="n">' + E.money(r.ht) + " / " + E.money(r.tva) + '</td></tr><tr><td>المجموع</td><td class="n"><b>' + E.money(r.ttc) + "</b></td></tr>" +
            (r.proj ? "<tr><td>الصفقة</td><td>" + esc(r.proj) + "</td></tr>" : "") + "<tr><td>الحفظ</td><td>" + (r.file && r.file.link ? '<a href="' + esc(r.file.link) + '" target="_blank">Drive ↗</a>' : "في البرنامج" + (r.file && r.file.pendingDrive ? " (يُنقل لـ Drive عند الربط)" : "")) + "</td></tr></table>" +
            (warn.length ? warn.map(function (w) { return '<div class="w">⚠️ ' + esc(w) + "</div>"; }).join("") : "") + noteLine(v) + "</div>",
            acts: [{ t: "✏️ تعديل", a: "inv", arg: id }, { t: "🗑 حذف", a: "delinv", arg: id }] };
        }
      });
  }

  // ───── الشيك ─────
  function doCheque(file, pages, step, text) {
    step("🧾 شيك — أقرأ وأتحقق…");
    return E.aiVerified({ json: true, max: 600, temperature: 0, raw: true, image: img64(pages[0]), prompt: CHEQUE_PROMPT }, { keys: ["num", "montant", "date"], onStep: function (n) { step("🧾 شيك — القراءة " + n + "…"); } })
      .then(function (v) {
        var j = v.data || {}, t = String(text || "");
        var c = { kind: "cheque", num: j.num || "", compte: defaultAcc(j.bank), montant: toC(j.montant), date: /^\d{4}-\d\d-\d\d$/.test(j.date || "") ? j.date : "", benef: j.benef || "", inter: "", fourn: "", attendu: "فاتورة المورد", statut: "pending", remis: today(), at: Date.now() };
        var m = t.match(/وسيط\s*[:：]?\s*([^\n،,]+)/); if (m) c.inter = m[1].trim();
        var id = E.uid();
        step("🧾 أحفظ الشيك…");
        return E.storeDoc(db, "chq_" + id, file, pages, E.docName(today(), c.benef || c.inter, "شيك " + c.num, c.montant / 100), FY(c.date || today()))
          .then(function (f) { c.file = f; return bput("cheques", id, c); })
          .then(function () {
            var warn = []; if (!c.date) warn.push("الشيك بدون تاريخ"); if (!c.benef) warn.push("الشيك بدون مستفيد مكتوب");
            if (v.conflicts.length) warn.unshift("لم تتفق القراءات على: " + v.conflicts.join("، "));
            return { html: '<div class="card2"><h4>✓ سجّلت شيكا معلقا</h4><table><tr><td>الرقم</td><td><b>' + esc(c.num || "—") + "</b></td></tr><tr><td>المبلغ</td><td class=\"n\"><b>" + c2(c.montant) + "</b></td></tr><tr><td>التاريخ</td><td>" + (c.date ? d2(c.date) : "بدون") + "</td></tr><tr><td>المستفيد</td><td>" + esc(c.benef || "بدون") + (c.inter ? " — وسيط: " + esc(c.inter) : "") + "</td></tr><tr><td>الحساب</td><td>" + esc(cname(c.compte)) + "</td></tr></table>" +
              warn.map(function (w) { return '<div class="w">⚠️ ' + esc(w) + "</div>"; }).join("") + '<div class="muted">إن كان لوسيط اكتب: «الشيك ' + esc(c.num) + ' وسيط: الاسم، المورد: الاسم»</div>' + noteLine(v) + "</div>",
              acts: [{ t: "✏️ تعديل", a: "chq", arg: id }] };
          });
      });
  }

  // ───── الكشف البنكي ─────
  function pageSig(j) { return (j.lines || []).map(function (l) { return (l.date || "") + "|" + toC(l.debit) + "|" + toC(l.credit); }).sort().join(";") + "#" + (j.solde_final == null ? "" : toC(j.solde_final)); }
  function doReleve(file, pages, step) {
    var lines = [], info = {}, notes = [], doubt = false, p = Promise.resolve();
    pages.forEach(function (pg, i) {
      p = p.then(function () {
        return E.aiVerified({ json: true, max: 8000, temperature: 0, raw: true, image: img64(pg), system: "أنت محاسب جزائري دقيق. تنسخ أسطر الكشف البنكي كما هي.", prompt: RELEVE_PROMPT },
          { sig: pageSig, onStep: function (n) { step("🏦 كشف — الصفحة " + (i + 1) + "/" + pages.length + " — القراءة " + n + "…"); } })
          .then(function (v) {
            var j = v.data || {}; if (!v.agree) doubt = true; notes.push("ص" + (i + 1) + ": " + v.note);
            if (j.bank && !info.bank) info.bank = j.bank; if (j.period_from && !info.from) info.from = j.period_from; if (j.period_to) info.to = j.period_to;
            if (j.solde_final != null) info.solde = toC(j.solde_final); if (i === 0 && j.solde_initial != null) info.start = toC(j.solde_initial);
            (j.lines || []).forEach(function (l) { if (!/^\d{4}-\d\d-\d\d$/.test(l.date || "")) return; var o = { date: l.date, ref: String(l.ref || "").trim(), lib: String(l.lib || "").trim(), debit: toC(l.debit), credit: toC(l.credit) }; if (o.debit || o.credit) lines.push(o); });
          });
      });
    });
    return p.then(function () {
      if (!lines.length) return { content: "⚠️ لم أجد أسطر عمليات في هذا الكشف. تأكد من وضوح الصورة." };
      var acc = defaultAcc(info.bank), compte = BANK.data.comptes[acc];
      var pend = Object.keys(BANK.data.cheques).map(function (k) { var c = BANK.data.cheques[k]; c.id = k; return c; }).filter(function (c) { return c.statut === "pending"; });
      var exist = Object.keys(BANK.data.ops).map(function (k) { return BANK.data.ops[k]; }).filter(function (o) { return o.compte === acc; });
      var matched = [], dups = 0, n = 0;
      lines.forEach(function (o) {
        o.n = ++n; o.cat = BANK.guess(o, compte);
        if (o.debit) {
          var txt = (o.ref + " " + o.lib).replace(/\s/g, "");
          var m = pend.filter(function (c) { var dg = String(c.num || "").replace(/\D/g, ""); return dg.length >= 5 && txt.indexOf(dg.slice(-7)) >= 0; });
          if (!m.length) m = pend.filter(function (c) { return +c.montant === o.debit && (!c.compte || c.compte === acc); });
          if (m.length === 1) { o.cheque = m[0].id; o.facture = m[0].facture || ""; if (m[0].kind === "cib") o.cat = "out_cotis"; else if (m[0].inter) o.cat = "out_intermed"; pend = pend.filter(function (c) { return c.id !== m[0].id; }); matched.push(m[0]); }
        }
        o.dup = exist.some(function (x) { return x.date === o.date && (+x.debit || 0) === o.debit && (+x.credit || 0) === o.credit && (x.ref || "") === o.ref; });
        if (o.dup) dups++;
      });
      var keep = lines.filter(function (o) { return !o.dup; });
      // التحقق من الرصيد
      var mv = sum(keep, "credit") - sum(keep, "debit"), start = info.start != null ? info.start : BANK.balance(acc).solde, check = "";
      if (info.solde != null) { var diff = start + mv - info.solde; check = Math.abs(diff) <= 1 ? "✓ الرصيد متطابق مع الكشف (" + c2(info.solde) + ")" : "⚠️ فرق في الرصيد: " + c2(diff) + " — راجع الأسطر"; }
      var rid = E.uid(), rel = { compte: acc, from: info.from || keep[0] && keep[0].date || "", to: info.to || keep.length && keep[keep.length - 1].date || "", solde_fin: info.solde != null ? info.solde : null, at: Date.now(), n: keep.length };
      step("🏦 أحفظ " + keep.length + " عملية…");
      return E.storeDoc(db, "rel_" + rid, file, pages, E.docName(rel.to, cname(acc), "كشف " + (rel.from || "") + " إلى " + (rel.to || "")), FY(rel.to))
        .then(function (f) { rel.file = f; return bput("releves", rid, rel); })
        .then(function () {
          return Promise.all(keep.map(function (o) {
            var id = E.uid(), x = { compte: acc, releve: rid, date: o.date, ref: o.ref, lib: o.lib, debit: o.debit, credit: o.credit, cat: o.cat, facture: o.facture || "", marche: "", note: "", cheque: o.cheque || "", n: o.n };
            var P = [bput("ops", id, x)];
            if (o.cheque && BANK.data.cheques[o.cheque]) { var c = Object.assign({}, BANK.data.cheques[o.cheque]); delete c.id; c.statut = "cashed"; c.sortie = o.date; c.op = id; P.push(bput("cheques", o.cheque, c)); }
            return Promise.all(P);
          }));
        }).then(function () {
          var nj = keep.filter(function (o) { return !BANK.justified({ cat: o.cat, facture: o.facture, note: "", marche: "" }); }).length;
          return { html: '<div class="card2"><h4>✓ سجّلت كشف ' + esc(cname(acc)) + "</h4><table>" +
            "<tr><td>الفترة</td><td>" + d2(rel.from) + " ← " + d2(rel.to) + "</td></tr><tr><td>العمليات</td><td>" + keep.length + (dups ? " (تجاهلت " + dups + " مسجلة سابقا)" : "") + '</td></tr><tr><td>الخروج / الدخول</td><td class="n">' + c2(sum(keep, "debit")) + " / " + c2(sum(keep, "credit")) + "</td></tr>" +
            "<tr><td>شيكات معلقة سُحبت</td><td>" + (matched.length ? matched.map(function (c) { return esc(c.num) + " (" + c2(c.montant) + ")"; }).join("، ") : "لا شيء") + "</td></tr><tr><td>تحتاج تبريرا</td><td><b>" + nj + "</b> عملية</td></tr></table>" +
            (check ? '<div class="w">' + esc(check) + "</div>" : "") + (doubt ? '<div class="w">⚠️ في بعض الصفحات اختلاف بين القراءات — راجع المبالغ</div>' : "") + '<div class="muted">' + esc(notes.join(" · ")) + "</div></div>",
            acts: [{ t: "📂 مراجعة العمليات", a: "bank", arg: acc }] };
        });
    });
  }

  // ───── الوصولات والوثائق الأخرى ─────
  function doRecu(file, pages, step, kind) {
    step("📄 أقرأ الوثيقة…");
    return E.aiVerified({ json: true, max: 700, temperature: 0, raw: true, image: img64(pages[0]), prompt: RECU_PROMPT }, { keys: ["date", "montant", "ref"] }).then(function (v) {
      var j = v.data || {}, id = E.uid(), r = { kind: j.kind || kind, org: j.org || "", date: /^\d{4}-\d\d-\d\d$/.test(j.date || "") ? j.date : today(), periode: j.periode || "", montant: toC(j.montant), ref: j.ref || "", note: j.note || "", at: Date.now() };
      return E.storeDoc(db, "doc_" + id, file, pages, E.docName(r.date, r.org, r.kind, r.montant / 100), FY(r.date)).then(function (f) { r.file = f; return db.put("/docs/" + id, r); }).then(function () {
        return { html: '<div class="card2"><h4>✓ حفظت الوثيقة: ' + esc(r.kind) + "</h4><table><tr><td>الجهة</td><td>" + esc(r.org || "—") + "</td></tr><tr><td>التاريخ</td><td>" + d2(r.date) + (r.periode ? " — الفترة " + esc(r.periode) : "") + '</td></tr><tr><td>المبلغ</td><td class="n">' + c2(r.montant) + "</td></tr><tr><td>المرجع</td><td>" + esc(r.ref || "—") + "</td></tr></table><div>" + esc(r.note) + "</div>" + noteLine(v) + "</div>" };
      });
    });
  }

  // ───── أوامر مكتوبة: «الشيك 6980427 سُحب اليوم»، «فاتورة DJEBBOUR مدفوعة» ─────
  function doText(text, step) {
    if (/سل(ّ)?مت|أعطيت|اعطيت|وصلت/.test(text) && /المحاسب/.test(text) && /فاتور/.test(text) && window.ACCT) {
      var ids = ACCT.invs().filter(function (x) { return x.type === "achat" && ACCT.isRecu(x) && !ACCT.isLivre(x); }).map(function (x) { return x.id; });
      if (!ids.length) return Promise.resolve({ html: '<div class="card2">✓ لا توجد فواتير غير مسلّمة.</div>' });
      return ACCT.deliver(ids).then(function (n) { return { html: '<div class="card2"><h4>✓ علّمت ' + n + " فاتورة «مسلّمة للمحاسب» بتاريخ اليوم</h4></div>" }; });
    }
    if (/ملف المحاسب|صدّر|صدر للمحاسب|excel|إكسل|اكسل/i.test(text)) return Promise.resolve({ html: '<div class="card2"><h4>📤 ملف المحاسب</h4><div>اضغط الزر لتنزيله (Excel: الفواتير المستلمة، غير المسلّمة، الناقصة، الشيكات المعلقة، عمليات كل حساب، وضعية TVA).</div></div>', acts: [{ t: "📤 تنزيل ملف المحاسب", a: "export" }] });
    if (!/شيك|فاتور|سحب|سُحب|مدفوع|دفعت|خلصت|وسيط|المورد|cheque|facture/i.test(text)) return Promise.resolve(null);
    var ch = Object.keys(BANK.data.cheques).map(function (k) { var c = BANK.data.cheques[k]; return { id: k, num: c.num, montant: c2(c.montant), benef: c.benef, inter: c.inter, statut: c.statut }; });
    var inv = Object.keys(INV).map(function (k) { var x = INV[k]; return { id: k, num: x.num, party: x.party, ttc: E.money(x.ttc), type: x.type, paid: x.paid }; });
    step("⚙️ أنفذ طلبك…");
    return E.api("/ai", { json: true, max: 500, temperature: 0, raw: true, prompt: "اليوم " + today() + ". المستخدم كتب: «" + text + "»\nالشيكات: " + JSON.stringify(ch) + "\nالفواتير: " + JSON.stringify(inv.slice(0, 200)) +
      '\nإذا كان يطلب تعديل بيانات أعد JSON: {"action":"cheque_cashed | cheque_update | invoice_paid | link","cheque_id":"","invoice_id":"","date":"YYYY-MM-DD","mode":"512 أو 53","inter":"","fourn":"","benef":""} — cheque_cashed: الشيك سُحب؛ cheque_update: تحديث الوسيط/المورد/المستفيد؛ invoice_paid: الفاتورة دُفعت؛ link: ربط الشيك بالفاتورة. وإذا كان سؤالا وليس أمرا أعد {"action":"none"}. لا تخمّن المعرّف: إن لم يتطابق بوضوح أعد none.' })
      .then(function (d) {
        var a = d.data || {}, done = [];
        var cid = a.cheque_id && BANK.data.cheques[a.cheque_id] ? a.cheque_id : null, iid = a.invoice_id && INV[a.invoice_id] ? a.invoice_id : null;
        var P = Promise.resolve();
        if (a.action === "cheque_cashed" && cid) { var c = Object.assign({}, BANK.data.cheques[cid]); delete c.id; c.statut = "cashed"; c.sortie = a.date || today(); if (iid) c.facture = iid; P = bput("cheques", cid, c); done.push("الشيك " + c.num + " صار «مسحوبا» بتاريخ " + d2(c.sortie)); }
        else if (a.action === "cheque_update" && cid) { var u = Object.assign({}, BANK.data.cheques[cid]); delete u.id; if (a.inter) u.inter = a.inter; if (a.fourn) u.fourn = a.fourn; if (a.benef) u.benef = a.benef; P = bput("cheques", cid, u); done.push("حدّثت الشيك " + u.num + (a.inter ? " — الوسيط: " + a.inter : "") + (a.fourn ? " — المورد: " + a.fourn : "")); }
        else if (a.action === "invoice_paid" && iid) { var x = Object.assign({}, INV[iid]); delete x.id; x.paid = 1; x.pdate = a.date || today(); x.mode = a.mode === "53" ? "53" : "512"; P = db.put("/invoices/" + iid, x).then(function () { x.id = iid; INV[iid] = x; }); done.push("الفاتورة " + (x.num || "") + " (" + (x.party || "") + ") صارت مدفوعة " + (x.mode === "53" ? "نقدا" : "بالبنك") + " بتاريخ " + d2(x.pdate)); }
        else if (a.action === "link" && cid && iid) { var l = Object.assign({}, BANK.data.cheques[cid]); delete l.id; l.facture = iid; P = bput("cheques", cid, l); done.push("ربطت الشيك " + l.num + " بالفاتورة " + (INV[iid].num || "") + " — " + (INV[iid].party || "")); }
        if (!done.length) return null;
        return P.then(function () { return { html: '<div class="card2"><h4>✓ تم</h4>' + done.map(function (t) { return "<div>" + esc(t) + "</div>"; }).join("") + "</div>" }; });
      }).catch(function () { return null; });
  }

  // ───── المعالج الرئيسي للمحادثة ─────
  function handler(text, files, conv, step) {
    if (!files.length) return doText(text, step);
    var cards = [], acts = [], p = Promise.resolve();
    files.forEach(function (f, i) {
      p = p.then(function () {
        step("📎 أجهّز الملف " + (i + 1) + "/" + files.length + "…");
        return E.filePages(f, 10).then(function (pages) {
          step("🔎 أتعرّف على نوع الوثيقة…");
          return classify(pages[0]).then(function (t) {
            if (/شيك|cheque|chèque/i.test(text) && t === "autre") t = "cheque";
            if (t === "facture") return doFacture(f, pages, step);
            if (t === "cheque") return doCheque(f, pages, step, text);
            if (t === "releve") return doReleve(f, pages, step);
            if (t === "lettre") return { html: '<div class="card2"><h4>📨 هذه مراسلة إدارية</h4><div>أرسلها في برنامج «المستشار القانوني» ليسجّلها بأجلها ويحضّر الرد بالترويسة.</div></div>', acts: [{ t: "⚖️ فتح المستشار القانوني", a: "qanun" }] };
            return doRecu(f, pages, step, t === "recu" ? "وصل" : "وثيقة");
          });
        }).then(function (r) { if (r.html) cards.push(r.html); else cards.push("<div>" + esc(r.content) + "</div>"); (r.acts || []).forEach(function (a) { acts.push(a); }); })
          .catch(function (e) { cards.push('<div class="card2 w">⚠️ ' + esc(f.name) + ": " + esc(e.message) + "</div>"); });
      });
    });
    return p.then(function () {
      if (window.renderAll) try { renderAll(); } catch (e) {}
      var pendingDrive = !E.drive.ready() && E.drive.linked() !== true;
      return { html: cards.join("") + (pendingDrive ? '<div class="muted">💡 اضغط «🔗 ربط Drive» في الأعلى لتُحفظ الصور في Drive حسابك.</div>' : ""), acts: acts, provider: "EGTPH" };
    });
  }

  function onAction(a, arg) {
    if (a === "qanun") { location.href = "../qanun/"; return; }
    if (a === "export") { var x = document.getElementById("acExport"); if (x) x.click(); return; }
    document.body.classList.add("reg"); $("regBtn").textContent = "💬 المحادثة";
    var tab = function (t) { var b = document.querySelector('nav button[data-t="' + t + '"]'); if (b) b.click(); };
    if (a === "inv" && INV[arg]) { tab("inv"); openInv(INV[arg]); }
    else if (a === "delinv" && INV[arg]) { tab("inv"); openInv(INV[arg]); }
    else if (a === "chq") tab("chq");
    else if (a === "bank") { tab("bank"); var s = $("bkAcc"); if (s) { s.value = arg; s.dispatchEvent(new Event("change")); } }
  }

  // ───── نقل ما حُفظ في البرنامج إلى Drive بعد الربط ─────
  function syncDrive() {
    if (!E.drive.ready()) return Promise.resolve();
    var jobs = [];
    Object.keys(INV).forEach(function (k) { var x = INV[k]; if (x.file && x.file.pendingDrive) jobs.push({ coll: "invoices", id: k, fid: k, rec: x, name: E.docName(x.date, x.party, "فاتورة " + (x.num || ""), x.ttc) }); });
    ["cheques", "releves"].forEach(function (coll) { Object.keys(BANK.data[coll]).forEach(function (k) { var x = BANK.data[coll][k]; if (x.file && x.file.pendingDrive) jobs.push({ coll: coll, id: k, fid: (coll === "cheques" ? "chq_" : "rel_") + k, rec: x, name: coll === "cheques" ? E.docName(x.remis, x.benef || x.inter, "شيك " + x.num, x.montant / 100) : E.docName(x.to, cname(x.compte), "كشف") }); }); });
    if (!jobs.length) return Promise.resolve();
    var p = Promise.resolve(), ok = 0;
    jobs.forEach(function (j) {
      p = p.then(function () { return E.loadFile(db, j.fid, j.rec.file); }).then(function (pages) {
        if (!pages.length) return;
        return E.storeDoc(db, j.fid, null, pages.map(function (d) { return { data: d }; }), j.name, FY(j.rec.date || j.rec.to || j.rec.remis)).then(function (f) {
          if (f.pendingDrive) return;
          var r = Object.assign({}, j.rec); delete r.id; r.file = f;
          return db.put("/" + (j.coll === "cheques" || j.coll === "releves" ? j.coll : "invoices") + "/" + j.id, r).then(function () {
            if (j.coll === "invoices") { r.id = j.id; INV[j.id] = r; } else BANK.data[j.coll][j.id] = r;
            var base = (j.rec.file && j.rec.file.base) || 0; ok++; return db.del("/files/" + j.fid, base).catch(function () {});
          });
        });
      }).catch(function () {});
    });
    return p.then(function () { if (ok && chat) chat.say('<div class="card2"><h4>✓ نقلت ' + ok + " وثيقة إلى Drive</h4><div>في مجلدات السنوات المالية في Drive</div></div>"); });
  }

  // ───── التركيب ─────
  var chat = null;
  function mount() {
    if (chat) return;
    chat = E.chat($("agent"), {
      mode: "compta", key: "compta_agent", db: db, context: window.comptaContext, handler: handler, onAction: onAction,
      title: "🧾 محاسب EGTPH", intro: "أرسل صورة شيك أو فاتورة أو كشف بنكي أو وصل، فأتعرّف عليها وأسجّلها وحدي. أو اكتب: «الشيك 6980427 سُحب اليوم»، «فاتورة DJEBBOUR مدفوعة»، أو اسألني: «كم الشيكات المعلقة؟»",
      examples: ["ما الفواتير التي لم أسلّمها للمحاسب؟", "ما الفواتير الناقصة (شيكات بدون فاتورة)؟", "كم الشيكات المعلقة ومن المستفيدون؟", "حضّر ملف المحاسب"]
    });
  }
  // ينتظر تحميل البيانات (boot في index.html)
  var wait = setInterval(function () { if (window.BANK && typeof INV !== "undefined" && db && db.bases) { clearInterval(wait); mount(); setTimeout(syncDrive, 3000); } }, 400);
})();
