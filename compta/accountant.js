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
    '<button class="btn k" id="acExport">📤 ملف المحاسب (Excel)</button><button class="btn k" id="acDrive">☁️ استيراد من Drive</button><button class="btn" id="acImport">📥 استيراد ملف Excel</button><input type="file" id="acFile" accept=".xlsx,.xls" hidden>' +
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
  $("acFile").onchange = function () { var f = this.files[0]; this.value = ""; if (f) f.arrayBuffer().then(importBuf); };
  // من Drive مباشرة (Google Picker)
  $("acDrive").onclick = function () {
    $("acMsg").textContent = "⏳ أفتح Drive…";
    E.drive.token().catch(function () { return E.drive.connect(false).then(function () { return E.drive.token(); }); }).then(function (tok) {
      return new Promise(function (res, rej) {
        function go() { gapi.load("picker", function () {
          var view = new google.picker.DocsView(google.picker.ViewId.SPREADSHEETS).setIncludeFolders(true).setMimeTypes("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel").setMode(google.picker.DocsViewMode.LIST);
          new google.picker.PickerBuilder().setAppId("809151770096").setOAuthToken(tok).addView(view).setLocale("ar").setTitle("اختر ملف المحاسبة (Excel)")
            .setCallback(function (d) { if (d.action === "picked") res(d.docs[0].id); else if (d.action === "cancel") rej(new Error("أُلغي")); }).build().setVisible(true);
        }); }
        if (window.gapi) go(); else { var sc = document.createElement("script"); sc.src = "https://apis.google.com/js/api.js"; sc.onload = go; sc.onerror = function () { rej(new Error("تعذر تحميل Drive")); }; document.head.appendChild(sc); }
      }).then(function (id) { $("acMsg").textContent = "⏳ أنزّل الملف…"; return fetch("https://www.googleapis.com/drive/v3/files/" + id + "?alt=media", { headers: { Authorization: "Bearer " + tok } }); })
        .then(function (r) { if (!r.ok) throw new Error("Drive " + r.status); return r.arrayBuffer(); }).then(importBuf);
    }).catch(function (e) { $("acMsg").textContent = "⚠️ " + e.message; });
  };
  function ymdOf(v) { if (v instanceof Date) return v.toISOString().slice(0, 10); if (typeof v === "number" && v > 30000 && v < 80000) return new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10); var m = String(v || "").match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? m[3] + "-" + m[2].padStart(2, "0") + "-" + m[1].padStart(2, "0") : ""; }
  function grid(X, ws) { return X.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null }); }
  function headAt(rows, need) { return rows.findIndex(function (r) { return r && need.every(function (re) { return r.some(function (c) { return re.test(String(c || "")); }); }); }); }
  function importBuf(buf) {
    $("acMsg").textContent = "⏳ أقرأ الملف…";
    return xlsx().then(function (X) {
      var wb = X.read(buf, { cellDates: true }), out = [], skip = 0;
      function same(y, x) { if (y.type !== x.type || y.party !== x.party || Math.abs((+y.ttc || 0) - x.ttc) >= 1) return false; if (x.num) return (y.num || "") === x.num; return (y.date || "") === (x.date || "") && (y.payref || "") === (x.payref || "") && (y.pdate || "") === (x.pdate || ""); }
      function add(x) { var dup = invs().some(function (y) { return same(y, x); }) || out.some(function (y) { return same(y, x); }); if (dup) skip++; else out.push(x); }
      // 1) الفواتير المستلمة: أولوية لورقة «للمحاسب — الفواتير المستلمة» ثم أي ورقة فيها المورد + TTC
      var names = wb.SheetNames.slice().sort(function (a, b) { return (/للمحاسب.*الفواتير المستلمة/.test(b) ? 1 : 0) - (/للمحاسب.*الفواتير المستلمة/.test(a) ? 1 : 0); });
      var invSheet = names.find(function (n) { var R = grid(X, wb.Sheets[n]); return !/غير مستلمة|قبل/.test(n) && headAt(R, [/المورد/, /TTC/]) >= 0; });
      [invSheet].concat(names.filter(function (n) { return /قبل/.test(n); })).filter(Boolean).forEach(function (n) {
        var rows = grid(X, wb.Sheets[n]), hi = headAt(rows, [/المورد/, /TTC/]); if (hi < 0) return;
        var H = rows[hi].map(function (c) { return String(c || ""); }), col = function (re) { return H.findIndex(function (h) { return re.test(h); }); };
        var C = { party: col(/المورد/), num: col(/رقم الفاتورة/), date: col(/تاريخ الفاتورة/) >= 0 ? col(/تاريخ الفاتورة/) : col(/تاريخ/), ht: col(/^HT/), rate: col(/نسبة/), tva: col(/^TVA/), tb: col(/طابع|رسوم/), ttc: col(/فاتورة TTC|^TTC/), pay: col(/^الدفع|طريقة الدفع/), ref: col(/مرجع الدفع|رقم الشيك/), pdate: col(/تاريخ الدفع|تاريخ الشيك/), bank: col(/^البنك/), note: col(/ملاحظة/), liv: col(/مسل/) };
        rows.slice(hi + 1).forEach(function (r) {
          if (!r || !r[C.party] || /المجموع|الإجمالي/.test(String(r[C.party]))) return;
          var ttc = E.num(r[C.ttc]); if (!ttc) return;
          var num = String(r[C.num] == null ? "" : r[C.num]).trim(), note = C.note >= 0 ? String(r[C.note] || "").trim() : "";
          var pay = [C.bank >= 0 ? r[C.bank] : "", C.pay >= 0 ? r[C.pay] : "", C.ref >= 0 ? r[C.ref] : ""].filter(function (v) { return v && !/^[—\s()-]*$/.test(String(v)); }).join(" — ");
          var x = { type: "achat", party: String(r[C.party]).trim(), num: /لدى المحاسب|^—$/.test(num) ? "" : num, date: ymdOf(r[C.date]), ht: E.num(r[C.ht]), rate: C.rate >= 0 ? (parseInt(String(r[C.rate] == null ? "19" : r[C.rate]).replace(/0\.(\d+)/, function (m, d) { return String(Math.round(+m * 100)); }), 10) || 0) : 19, tva: E.num(r[C.tva]), timbre: C.tb >= 0 ? E.num(r[C.tb]) : 0, ttc: ttc,
            payref: pay, note: note + (/لدى المحاسب/.test(num) ? (note ? " — " : "") + "الفاتورة لدى المحاسب" : ""), livre: C.liv >= 0 ? (/نعم/.test(String(r[C.liv] || "")) ? 1 : 0) : 1, recu: /لم تُستلم|لم تستلم|غير مستلمة/.test(note) ? 0 : 1, acc: /mesnoua|naftal|وقود/i.test(String(r[C.party])) ? "607" : "602", mode: /نقد|سحب/.test(pay) ? "53" : "512", src: "excel", at: Date.now() };
          if (!x.ht && x.ttc) { x.ht = Math.round((x.ttc - x.timbre) / (1 + x.rate / 100) * 100) / 100; x.tva = Math.round((x.ttc - x.timbre - x.ht) * 100) / 100; }
          x.paid = pay ? 1 : 0; var pd = C.pdate >= 0 ? ymdOf(r[C.pdate]) : ""; if (pd) x.pdate = pd;
          add(x);
        });
      });
      // 2) الفواتير غير المستلمة (موردون دُفعوا بدون فاتورة)
      wb.SheetNames.filter(function (n) { return /غير مستلمة/.test(n); }).forEach(function (n) {
        var rows = grid(X, wb.Sheets[n]), hi = headAt(rows, [/المورد/, /المبلغ/]); if (hi < 0) return;
        var H = rows[hi].map(String), col = function (re) { return H.findIndex(function (h) { return re.test(h); }); }, cP = col(/المورد/), cD = col(/التاريخ/), cR = col(/الشيك|المرجع/), cA = col(/المبلغ/), cN = col(/ملاحظة/);
        rows.slice(hi + 1).forEach(function (r) { var a = r && E.num(r[cA]); if (!a || !r[cP] || /المجموع/.test(String(r[cP]))) return;
          add({ type: "achat", party: String(r[cP]).trim(), num: "", date: ymdOf(r[cD]), ttc: a, ht: 0, tva: 0, rate: 19, timbre: 0, recu: 0, livre: 0, paid: 1, payref: String(r[cR] || ""), pdate: ymdOf(r[cD]), note: "فاتورة لم تُستلم بعد" + (cN >= 0 && r[cN] ? " — " + r[cN] : ""), acc: "602", mode: "512", src: "excel", at: Date.now() }); });
      });
      // 3) المداخيل (رقم الأعمال)
      wb.SheetNames.filter(function (n) { return /للمحاسب.*المداخيل/.test(n); }).forEach(function (n) {
        var rows = grid(X, wb.Sheets[n]), hi = headAt(rows, [/الجهة الدافعة/, /TTC/]); if (hi < 0) return;
        var H = rows[hi].map(String), col = function (re) { return H.findIndex(function (h) { return re.test(h); }); }, C = { p: col(/الجهة الدافعة/), d: col(/^التاريخ/), m: col(/الصفقة/), s: col(/الوضعية/), r: col(/نسبة/), ht: col(/^HT/), tva: col(/^TVA/), ttc: col(/TTC/), n: col(/ملاحظة/), b: col(/^البنك/) };
        var stop = false; rows.slice(hi + 1).forEach(function (r) { if (stop || !r) return; if (r.some(function (c) { return /تمويل/.test(String(c || "")) && /المسير/.test(String(c || "")); }) && !E.num(r[C.ttc])) { stop = true; return; } var t = E.num(r[C.ttc]); if (!t || !r[C.p] || /المجموع/.test(String(r[C.p]))) return;
          add({ type: "vente", party: String(r[C.p]).trim(), num: String(r[C.s] || ""), date: ymdOf(r[C.d]), ht: E.num(r[C.ht]), tva: E.num(r[C.tva]), ttc: t, rate: parseInt(String(r[C.r] || "19"), 10) || 19, timbre: 0, recu: 1, livre: 1, paid: 1, pdate: ymdOf(r[C.d]), payref: String(r[C.b] || ""), proj: String(r[C.m] || ""), note: String(r[C.n] || ""), acc: "704", mode: "512", src: "excel", at: Date.now() }); });
      });
      // 4) كشوف البنك المبررة (AGB / BNA) → عمليات البنك
      var OPS = [], CPT = {}, bk = window.BANK && BANK.data;
      function natCat(nat, lib, cr) { var t = (nat + " " + lib).toLowerCase();
        if (cr) return /تمويل|apport|versement/.test(t) ? "in_apport" : /كفالة|caution/.test(t) ? "in_autre" : /benzamia/.test(t) ? "in_benzamia" : /bdl|rcom/.test(t) ? "in_bdl" : "in_marche";
        if (/عمول|commission|frais|tva sur|extrait|perception/.test(t)) return "out_frais";
        if (/وقود|mesnoua/.test(t)) return "out_sans_tva";
        if (/cnas|casnos|cacobat/.test(t)) return "out_cotis";
        if (/caash|تأمين/.test(t)) return "out_assur";
        if (/جمارك|ضرائب|quittance|g50|impot/.test(t)) return "out_impots";
        if (/credoc|remdoc|استيراد/.test(t)) return "out_import";
        if (/سحب|retrait/.test(t)) return "out_retrait";
        if (/شخصي|المسير/.test(t)) return "out_perso";
        if (/guelmam|المحاسب/.test(t)) return "out_compta";
        if (/وسيط/.test(t)) return "out_intermed";
        if (/غير معروف|للتحديد|؟/.test(t)) return "";
        return "out_facture"; }
      if (bk) wb.SheetNames.forEach(function (n) {
        var m = n.match(/^(AGB|BNA)\s*[-—]\s*(الكشف المبرر|01-01)/); if (!m) return;
        var bank = m[1], rows = grid(X, wb.Sheets[n]), hi = headAt(rows, [/البيان/, /رقم/]); if (hi < 0) return;
        var H = rows[hi].map(function (c) { return String(c || ""); }), col = function (re) { return H.findIndex(function (h) { return re.test(h); }); };
        var C = { d: col(/^تاريخ العملية|^التاريخ$/), ref: col(/المرجع/), lib: col(/البيان/), de: col(/^مدين \(دج\)/), cr: col(/^دائن/), sg: col(/مدين \(\+\)/), bal: col(/الرصيد/), nat: col(/طبيعة|نوع العملية/), who: col(/المستفيد/), doc: col(/المستند|التبرير/), st: col(/الحالة/) };
        if (!CPT[bank]) { var ex = Object.keys(bk.comptes).find(function (k) { return bk.comptes[k].bank === bank && bk.comptes[k].type === "com"; }); CPT[bank] = { id: ex || E.uid(), isNew: !ex, last: null }; }
        var cp = CPT[bank];
        rows.slice(hi + 1).forEach(function (r) {
          if (!r || typeof r[0] !== "number") return; var date = ymdOf(r[C.d]); if (!date) return;
          var de = 0, cr = 0; if (C.sg >= 0) { var v = E.num(r[C.sg]); if (v >= 0) de = v; else cr = -v; } else { de = E.num(r[C.de]); cr = E.num(r[C.cr]); }
          if (!de && !cr) return;
          var lib = String(r[C.lib] || "").trim(), ref = C.ref >= 0 && r[C.ref] && r[C.ref] !== "—" ? String(r[C.ref]).trim() : "", nat = String(r[C.nat] || ""), who = String(r[C.who] || ""), doc = String(r[C.doc] || ""), st = C.st >= 0 ? String(r[C.st] || "") : (/للتحديد/.test(doc) ? "للتحديد" : "مبررة");
          var o = { compte: cp.id, date: date, ref: ref, lib: lib, debit: Math.round(de * 100), credit: Math.round(cr * 100), cat: natCat(nat, lib + " " + who, cr > 0), facture: /مبرر/.test(st) && /فاتورة/.test(doc) ? doc : "", marche: cr > 0 && /وضعية|صفقة/.test(nat + doc) ? doc : "", note: [who && who !== "؟" ? who : "", nat, /مبرر/.test(st) ? doc : (st + (doc ? " — " + doc : ""))].filter(Boolean).join(" — "), cheque: "", src: "excel" };
          if (!/مبرر/.test(st)) { o.facture = ""; if (o.cat !== "out_frais") o.note = ""; o.todo = (st || "للتحديد") + (who ? " — " + who : "") + (doc ? " — " + doc : ""); }
          var dupe = Object.keys(bk.ops).some(function (k) { var x = bk.ops[k]; return x.compte === o.compte && x.date === o.date && (+x.debit || 0) === o.debit && (+x.credit || 0) === o.credit && (x.ref || "") === o.ref && (x.lib || "") === o.lib; }) || OPS.some(function (x) { return x.compte === o.compte && x.date === o.date && x.debit === o.debit && x.credit === o.credit && x.ref === o.ref && x.lib === o.lib; });
          if (dupe) skip++; else OPS.push(o);
          var bal = C.bal >= 0 ? E.num(r[C.bal]) : 0; if (bal && /الكشف المبرر/.test(n) && (!cp.last || date >= cp.last.date)) cp.last = { date: date, solde: Math.round(bal * 100) };
        });
      });
      if (!out.length && !OPS.length) { $("acMsg").textContent = "لا جديد: كل الأسطر موجودة (" + skip + ")."; return; }
      var na = out.filter(function (x) { return x.type === "achat"; }).length, nv = out.length - na;
      if (!confirm("استيراد " + na + " فاتورة شراء" + (nv ? " و" + nv + " مدخول" : "") + (OPS.length ? " و" + OPS.length + " عملية بنكية" : "") + (skip ? " (وتجاهل " + skip + " موجودة)" : "") + "؟")) { $("acMsg").textContent = ""; return; }
      $("acMsg").textContent = "⏳ أحفظ " + out.length + " سطرا…";
      return Promise.all(out.map(function (x) { var id = E.uid(); return db.put("/invoices/" + id, x).then(function () { x.id = id; INV[id] = x; }); }))
        .then(function () {
          var P = [];
          Object.keys(CPT).forEach(function (b) { var cp = CPT[b], c = bk.comptes[cp.id] ? Object.assign({}, bk.comptes[cp.id]) : { bank: b, type: "com", agence: b === "AGB" ? "Chlef" : "", last4: "" }; delete c.id;
            if (cp.last && (!c.date0 || c.date0 <= cp.last.date)) { c.solde0 = cp.last.solde; c.date0 = cp.last.date; }
            if (cp.isNew || cp.last) P.push(db.put("/comptes/" + cp.id, c).then(function () { bk.comptes[cp.id] = c; })); });
          OPS.forEach(function (o) { var id = E.uid(); P.push(db.put("/operations/" + id, o).then(function () { bk.ops[id] = o; })); });
          return Promise.all(P);
        }).then(function () { $("acMsg").textContent = "✓ استوردت " + na + " فاتورة" + (nv ? " و" + nv + " مدخول" : "") + (OPS.length ? " و" + OPS.length + " عملية بنكية" : "") + "."; if (window.renderAll) renderAll(); else render(); if (window.BANK) BANK.render(); });
    }).catch(function (e) { $("acMsg").textContent = "⚠️ " + e.message; });
  }
  window.ACCT_IMPORT = importBuf;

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
