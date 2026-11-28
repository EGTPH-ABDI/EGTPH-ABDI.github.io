// ════════════════════════════════════════════════════════════
// compta/accountant.js — خانة «📒 المحاسب»:
// الفواتير المستلمة وغير المسلّمة للمحاسب، الفواتير الناقصة (غير المستلمة + شيكات بلا فاتورة)،
// استيراد سجل Excel الحالي، وتصدير ملف المحاسب (Excel) بنفس البنية.
// ════════════════════════════════════════════════════════════
(function () {
  "use strict";
  var E = EGM, $ = function (id) { return document.getElementById(id); }, esc = E.esc, m = E.money;
  var c2 = function (c) { return m((+c || 0) / 100); };
  function d2(s) { if (!s) return "—"; var p = String(s).split("-"); return p.length === 3 ? p[2] + "/" + p[1] + "/" + p[0] : s; }
  function today() { return new Date().toISOString().slice(0, 10); }
  var XLSX_URL = "https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js", xl = null;
  function xlsx() { if (xl) return xl; return xl = new Promise(function (res, rej) { if (window.XLSX) return res(window.XLSX); var s = document.createElement("script"); s.src = XLSX_URL; s.onload = function () { res(window.XLSX); }; s.onerror = function () { xl = null; rej(new Error("تعذر تحميل مكتبة Excel")); }; document.head.appendChild(s); }); }

  // ───── الواجهة ─────
  document.querySelector("nav").insertAdjacentHTML("afterbegin", '<button data-t="acct">📒 المحاسب</button>');
  document.querySelector("main").insertAdjacentHTML("afterbegin", '<section id="t-acct"><div class="card np"><div class="row">' +
    '<button class="btn k" id="acExport">📤 ملف المحاسب (Excel)</button><button class="btn" id="acImport">📥 استيراد سجل Excel</button><input type="file" id="acFile" accept=".xlsx,.xls" hidden>' +
    '<button class="btn" onclick="print()">🖨️</button></div><div class="muted" id="acMsg"></div></div><div id="acBox"></div></section>');
  var btn = document.querySelector('nav button[data-t="acct"]');

  function invs() { return Object.keys(INV).map(function (k) { var x = INV[k]; x.id = k; return x; }); }
  function isRecu(x) { return x.recu !== 0 && x.recu !== "0"; }
  function isLivre(x) { return x.livre === 1 || x.livre === "1"; }
  function payTxt(x) { return x.payref || (x.paid == 1 ? (x.mode === "53" ? "نقدا" : "بنك") + " (" + d2(x.pdate) + ")" : "—"); }

  function render() {
    var A = invs().filter(function (x) { return x.type === "achat"; }).sort(function (a, b) { return (a.date || "9").localeCompare(b.date || "9"); });
    var notLiv = A.filter(function (x) { return isRecu(x) && !isLivre(x); }), awaited = A.filter(function (x) { return !isRecu(x); });
    var chq = window.BANK ? Object.keys(BANK.data.cheques).map(function (k) { var c = BANK.data.cheques[k]; c.id = k; return c; }) : [];
    var noInv = chq.filter(function (c) { return c.statut === "cashed" && !c.facture && c.kind === "cheque" && !/cnas|casnos|cacobat/i.test((c.benef || "") + (c.attendu || "")); });
    var T = function (L, f) { return L.reduce(function (s, x) { return s + (+x[f] || 0); }, 0); };
    var h = '<div class="card kpi"><div><span>فواتير مستلمة غير مسلّمة للمحاسب</span><b>' + notLiv.length + '</b><span>' + m(T(notLiv, "ttc")) + ' دج</span></div>' +
      '<div><span>فواتير منتظرة من الموردين</span><b>' + awaited.length + '</b><span>' + m(T(awaited, "ttc")) + ' دج</span></div>' +
      '<div><span>شيكات مسحوبة بدون فاتورة</span><b>' + noInv.length + '</b><span>' + c2(noInv.reduce(function (s, c) { return s + (+c.montant || 0); }, 0)) + ' دج</span></div>' +
      '<div><span>كل فواتير الشراء</span><b>' + A.length + '</b><span>TVA ' + m(T(A, "tva")) + '</span></div></div>';
    h += '<div class="card"><h3 style="margin-top:0">🟦 مستلمة — لم تُسلَّم للمحاسب (' + notLiv.length + ')</h3>' + (notLiv.length ? tbl(notLiv, true) + '<div class="row np" style="margin-top:8px"><button class="btn k" id="acDeliver">✓ سلّمت المحدَّد للمحاسب</button><label style="flex-direction:row;align-items:center;gap:6px;font-weight:400"><input type="checkbox" id="acAll"> تحديد الكل</label></div>' : '<div class="muted">✓ كل الفواتير المستلمة سُلّمت للمحاسب.</div>') + "</div>";
    h += '<div class="card"><h3 style="margin-top:0">⏳ فواتير ناقصة — لم أستلمها بعد (' + (awaited.length + noInv.length) + ')</h3>' + (awaited.length ? tbl(awaited, false) : "") +
      (noInv.length ? '<h4 style="margin:10px 0 4px">شيكات مسحوبة بدون فاتورة مربوطة</h4><table><tr><th>الشيك</th><th>المستفيد / الوسيط</th><th>المورد</th><th class="n">المبلغ</th><th>سُحب</th><th>المنتظر</th></tr>' + noInv.map(function (c) { return "<tr><td>" + esc(c.num) + "</td><td>" + esc(c.benef || "") + (c.inter ? " / " + esc(c.inter) : "") + "</td><td>" + esc(c.fourn || "") + '</td><td class="n">' + c2(c.montant) + "</td><td>" + d2(c.sortie) + "</td><td>" + esc(c.attendu || "") + "</td></tr>"; }).join("") + "</table>" : "") +
      (!awaited.length && !noInv.length ? '<div class="muted">✓ لا توجد فواتير ناقصة.</div>' : "") + "</div>";
    h += '<div class="card"><h3 style="margin-top:0">✓ مسلّمة للمحاسب (' + A.filter(isLivre).length + ')</h3><details><summary class="muted">عرض</summary>' + tbl(A.filter(isLivre), false) + "</details></div>";
    $("acBox").innerHTML = h;
    var all = $("acAll"); if (all) all.onchange = function () { document.querySelectorAll("[data-liv]").forEach(function (c) { c.checked = all.checked; }); };
    var dv = $("acDeliver"); if (dv) dv.onclick = function () { var ids = [].slice.call(document.querySelectorAll("[data-liv]:checked")).map(function (c) { return c.dataset.liv; }); deliver(ids).then(render); };
    $("acBox").querySelectorAll("tr[data-inv]").forEach(function (tr) { tr.ondblclick = function () { if (window.openInv) openInv(INV[tr.dataset.inv]); }; });
  }
  function tbl(L, chk) {
    return '<div class="tw"><table><tr>' + (chk ? "<th></th>" : "") + '<th>المورد</th><th>رقم الفاتورة</th><th>التاريخ</th><th class="n">HT</th><th>TVA%</th><th class="n">TVA</th><th class="n">TTC</th><th>الدفع</th><th>ملاحظة</th></tr>' +
      L.map(function (x) { return '<tr data-inv="' + x.id + '">' + (chk ? '<td><input type="checkbox" data-liv="' + x.id + '"></td>' : "") + "<td>" + esc(x.party || "—") + "</td><td>" + esc(x.num || "—") + "</td><td>" + d2(x.date) + '</td><td class="n">' + m(x.ht) + "</td><td>" + (x.rate != null ? x.rate + "%" : "") + '</td><td class="n">' + m(x.tva) + '</td><td class="n">' + m(x.ttc) + "</td><td>" + esc(payTxt(x)) + "</td><td>" + esc(x.note || "") + (x.warn && x.warn.length ? " ⚠️ " + esc(x.warn.join("؛ ")) : "") + "</td></tr>"; }).join("") +
      '<tr class="tot"><td colspan="' + (chk ? 4 : 3) + '">المجموع (' + L.length + ')</td><td class="n">' + m(L.reduce(function (s, x) { return s + (+x.ht || 0); }, 0)) + '</td><td></td><td class="n">' + m(L.reduce(function (s, x) { return s + (+x.tva || 0); }, 0)) + '</td><td class="n">' + m(L.reduce(function (s, x) { return s + (+x.ttc || 0); }, 0)) + "</td><td colspan=\"2\"></td></tr></table></div>";
  }
  function deliver(ids) {
    return Promise.all(ids.map(function (id) { var x = Object.assign({}, INV[id]); delete x.id; x.livre = 1; x.livreDate = today(); return db.put("/invoices/" + id, x).then(function () { x.id = id; INV[id] = x; }); }))
      .then(function () { return ids.length; });
  }

  // ───── استيراد سجل Excel (بنية «الفواتير المستلمة») ─────
  $("acImport").onclick = function () { $("acFile").click(); };
  $("acFile").onchange = function () {
    var f = this.files[0]; this.value = ""; if (!f) return;
    $("acMsg").textContent = "⏳ أقرأ الملف…";
    Promise.all([xlsx(), f.arrayBuffer()]).then(function (r) {
      var X = r[0], wb = X.read(r[1]), ws = wb.Sheets[wb.SheetNames[0]], rows = X.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });
      var hi = rows.findIndex(function (r) { return r && r.some(function (c) { return /المورد/.test(String(c || "")); }) && r.some(function (c) { return /TTC/.test(String(c || "")); }); });
      if (hi < 0) throw new Error("لم أجد سطر العناوين (المورد، TTC…)");
      var H = rows[hi].map(function (c) { return String(c || ""); }), col = function (re) { return H.findIndex(function (h) { return re.test(h); }); };
      var C = { party: col(/المورد/), num: col(/رقم الفاتورة/), date: col(/تاريخ/), ht: col(/^HT/), rate: col(/نسبة/), tva: col(/^TVA/), tb: col(/طابع|رسوم/), ttc: col(/TTC/), pay: col(/الدفع/), note: col(/ملاحظة/), liv: col(/مسل/) };
      var out = [], skip = 0;
      rows.slice(hi + 1).forEach(function (r) {
        if (!r || typeof r[0] !== "number" || !r[C.party]) return;
        var dt = String(r[C.date] || ""), dm = dt.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/), num = String(r[C.num] || "").trim(), note = String(r[C.note] || "").trim();
        var pay = String(r[C.pay] || "").trim(), pd = pay.match(/\((\d{1,2})\/(\d{1,2})\/(\d{4})\)/);
        var x = { type: "achat", party: String(r[C.party]).trim(), num: /لدى المحاسب|—/.test(num) ? "" : num, date: dm ? dm[3] + "-" + dm[2].padStart(2, "0") + "-" + dm[1].padStart(2, "0") : "",
          ht: E.num(r[C.ht]), rate: parseInt(String(r[C.rate] || "19"), 10) || 0, tva: E.num(r[C.tva]), timbre: E.num(r[C.tb]), ttc: E.num(r[C.ttc]),
          payref: /^[—\s()-]*$/.test(pay) ? "" : pay, note: note + (/لدى المحاسب/.test(num) ? (note ? " — " : "") + "الفاتورة لدى المحاسب" : ""), livre: /نعم/.test(String(r[C.liv] || "")) ? 1 : 0,
          recu: /لم تُستلم|لم تستلم|غير مستلمة/.test(note) ? 0 : 1, acc: "602", mode: /نقد|سحب/.test(pay) ? "53" : "512", src: "excel", at: Date.now() };
        x.paid = x.payref ? 1 : 0; if (pd) x.pdate = pd[3] + "-" + pd[2].padStart(2, "0") + "-" + pd[1].padStart(2, "0");
        if (/mesnoua/i.test(x.party)) x.acc = "607";
        var dup = invs().some(function (y) { return y.party === x.party && Math.abs((+y.ttc || 0) - x.ttc) < 1 && (y.num || "") === x.num && (y.date || "") === x.date; });
        if (dup) skip++; else out.push(x);
      });
      if (!out.length) { $("acMsg").textContent = "لا جديد: كل الأسطر موجودة (" + skip + ")."; return; }
      if (!confirm("استيراد " + out.length + " فاتورة" + (skip ? " (وتجاهل " + skip + " موجودة)" : "") + "؟")) { $("acMsg").textContent = ""; return; }
      $("acMsg").textContent = "⏳ أحفظ " + out.length + " فاتورة…";
      return Promise.all(out.map(function (x) { var id = E.uid(); return db.put("/invoices/" + id, x).then(function () { x.id = id; INV[id] = x; }); }))
        .then(function () { $("acMsg").textContent = "✓ استوردت " + out.length + " فاتورة من الملف."; if (window.renderAll) renderAll(); else render(); });
    }).catch(function (e) { $("acMsg").textContent = "⚠️ " + e.message; });
  };

  // ───── ملف المحاسب (Excel) ─────
  $("acExport").onclick = function () {
    $("acMsg").textContent = "⏳ أجهّز الملف…";
    xlsx().then(function (X) {
      var wb = X.utils.book_new(), A = invs().filter(function (x) { return x.type === "achat"; }).sort(function (a, b) { return (a.date || "9").localeCompare(b.date || "9"); });
      var V = invs().filter(function (x) { return x.type === "vente"; }).sort(function (a, b) { return (a.date || "").localeCompare(b.date || ""); });
      var head = ["رقم", "المورد", "رقم الفاتورة", "تاريخ الفاتورة", "HT (دج)", "نسبة TVA", "TVA (دج)", "طابع / رسوم / تخفيض (دج)", "TTC (دج)", "الدفع (البنك — المرجع — التاريخ)", "ملاحظة", "مسلّمة للمحاسب؟"];
      function rowsOf(L) { return L.map(function (x, i) { return [i + 1, x.party || "", x.num || (isLivre(x) ? "لدى المحاسب" : "—"), x.date ? d2(x.date) : "—", +x.ht || 0, (x.rate != null ? x.rate : 19) + "%", +x.tva || 0, +x.timbre || 0, +x.ttc || 0, payTxt(x), x.note || "", isLivre(x) ? "نعم" : "لا"]; }); }
      function r2(v) { return Math.round(v * 100) / 100; } function sumRow(L, label) { var S = function (f) { return r2(L.reduce(function (s, x) { return s + Math.round((+x[f] || 0) * 100); }, 0) / 100); }; return ["", label, "", "", S("ht"), "", S("tva"), S("timbre"), S("ttc")]; }
      function sheet(name, title, H, R, widths) {
        var ws = X.utils.aoa_to_sheet([[title], H].concat(R));
        ws["!cols"] = (widths || H.map(function () { return 16; })).map(function (w) { return { wch: w }; });
        ws["!views"] = [{ RTL: true }];
        Object.keys(ws).forEach(function (k) { var c = ws[k]; if (k[0] !== "!" && c && c.t === "n" && Math.abs(c.v) >= 1 && !/^A/.test(k)) c.z = "#,##0.00"; });
        X.utils.book_append_sheet(wb, ws, name.slice(0, 31));
      }
      var period = "إلى " + d2(today()), W = [5, 26, 16, 12, 15, 8, 14, 12, 15, 30, 34, 10];
      var rec = A.filter(isRecu);
      sheet("الفواتير المستلمة", "الفواتير المستلمة 2026 — EGTPH ABDI YOUSSOUF ISLAM — " + period, head, rowsOf(rec).concat([sumRow(rec, "المجموع")]), W);
      var nl = rec.filter(function (x) { return !isLivre(x); });
      sheet("غير مسلّمة للمحاسب", "فواتير مستلمة لم تُسلَّم للمحاسب — " + period, head, rowsOf(nl).concat([sumRow(nl, "المجموع")]), W);
      var aw = A.filter(function (x) { return !isRecu(x); });
      var chq = Object.keys(BANK.data.cheques).map(function (k) { return BANK.data.cheques[k]; });
      var noInv = chq.filter(function (c) { return c.statut === "cashed" && !c.facture && c.kind === "cheque"; });
      sheet("فواتير ناقصة", "فواتير لم تُستلم بعد + شيكات مسحوبة بدون فاتورة — " + period, ["النوع", "المورد / المستفيد", "المرجع", "التاريخ", "المبلغ (دج)", "ملاحظة"],
        aw.map(function (x) { return ["فاتورة منتظرة", x.party, x.num || "—", d2(x.date), +x.ttc || 0, x.note || ""]; }).concat(noInv.map(function (c) { return ["شيك بدون فاتورة", (c.fourn || c.benef || "") + (c.inter ? " (وسيط: " + c.inter + ")" : ""), c.num, d2(c.sortie), (+c.montant || 0) / 100, c.attendu || ""]; })), [16, 34, 16, 12, 16, 40]);
      var pend = chq.filter(function (c) { return c.statut === "pending"; });
      sheet("الشيكات المعلقة", "الشيكات والمدفوعات المعلقة — " + period, ["النوع", "الرقم", "المبلغ (دج)", "التاريخ", "المستفيد", "الوسيط", "المنتظر"], pend.map(function (c) { return [c.kind === "cib" ? "بطاقة" : "شيك", c.num, (+c.montant || 0) / 100, c.date ? d2(c.date) : "بدون", c.benef || "بدون", c.inter || "", c.attendu || ""]; }).concat([["المجموع", "", pend.reduce(function (s, c) { return s + (+c.montant || 0); }, 0) / 100]]), [8, 18, 15, 12, 24, 18, 44]);
      // عمليات كل حساب في ورقة منفصلة
      Object.keys(BANK.data.comptes).forEach(function (k) {
        var a = BANK.data.comptes[k], ops = Object.keys(BANK.data.ops).map(function (i) { return BANK.data.ops[i]; }).filter(function (o) { return o.compte === k; }).sort(function (x, y) { return (x.date || "").localeCompare(y.date || "") || (x.n || 0) - (y.n || 0); });
        if (!ops.length) return;
        var bal = BANK.balance(k);
        sheet(a.bank + (a.type === "perso" ? " شخصي" : ""), "عمليات " + a.bank + (a.type === "perso" ? " (شخصي)" : "") + " — الرصيد " + m(bal.solde / 100) + " مراجَع حتى " + d2(bal.at), ["التاريخ", "المرجع", "البيان", "مدين (دج)", "دائن (دج)", "الصنف", "التبرير", "مبررة؟"],
          ops.map(function (o) { var inv = o.facture && INV[o.facture]; return [d2(o.date), o.ref || "", o.lib || "", (+o.debit || 0) / 100 || "", (+o.credit || 0) / 100 || "", (BANK.CAT[o.cat || ""] || {}).t || "", inv ? "فاتورة " + (inv.party || "") + " " + (inv.num || "") : (o.marche || o.note || ""), BANK.justified(o) ? "نعم" : "لا"]; }), [11, 16, 38, 15, 15, 30, 32, 8]);
      });
      // وضعية TVA
      var tvaV = V.reduce(function (s, x) { return s + (+x.tva || 0); }, 0), tvaA = A.reduce(function (s, x) { return s + (+x.tva || 0); }, 0);
      sheet("وضعية TVA", "وضعية TVA من 01/01/2026 " + period + " (تقديرية — للمراجعة مع المحاسب)", ["البند", "المبلغ (دج)"], [["TVA على المبيعات / المداخيل (" + V.length + " فاتورة)", r2(tvaV)], ["ناقص: TVA فواتير الشراء (" + A.length + ")", -r2(tvaA)], ["TVA المستحقة (موجب = علينا، سالب = لنا)", r2(tvaV - tvaA)]], [60, 18]);
      X.writeFile(wb, "ملف_المحاسب_EGTPH_" + today() + ".xlsx");
      $("acMsg").textContent = "✓ نُزّل ملف المحاسب. بعد تسليمه حدّد الفواتير في «غير مسلّمة» واضغط «سلّمت المحدَّد».";
    }).catch(function (e) { $("acMsg").textContent = "⚠️ " + e.message; });
  };

  // ربط التبويب والعرض
  var hook = setInterval(function () { if (typeof window.renderAll !== "function" || window.renderAll._acct) return; clearInterval(hook); var old = window.renderAll; window.renderAll = function () { old(); try { render(); } catch (e) {} }; window.renderAll._acct = 1; }, 300);
  btn.addEventListener("click", function () { setTimeout(render, 0); });
  window.ACCT = { render: render, deliver: deliver, invs: invs, isLivre: isLivre, isRecu: isRecu };
})();
