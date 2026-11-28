// ════════════════════════════════════════════════════════════
// compta/bank.js — المرحلة 1: الحسابات، الكشوف البنكية، تصنيف العمليات، الشيكات المعلقة، لوحة القيادة
// المبالغ تُخزَّن بالسنتيم (أعداد صحيحة). أرقام الحسابات: آخر 4 أرقام فقط.
// يُحمَّل قبل السكربت الرئيسي لصفحة compta، ويستعمل E و db و INV عند التشغيل.
// ════════════════════════════════════════════════════════════
(function (g) {
  "use strict";
  function $(id) { return document.getElementById(id); }
  function esc(s) { return EGM.esc(s); }
  function c2(c) { return EGM.money((+c || 0) / 100); }          // سنتيم ← نص 1.234,56
  function toC(v) { return Math.round(EGM.num(v) * 100); }      // نص/عدد ← سنتيم
  function d2(s) { if (!s) return "—"; var p = String(s).split("-"); return p.length === 3 ? p[2] + "/" + p[1] + "/" + p[0] : s; }
  function today() { return new Date().toISOString().slice(0, 10); }

  var B = { comptes: {}, releves: {}, ops: {}, cheques: {}, suivis: {} };

  // ───── أصناف العمليات (القسم 5 من التعليمات) ─────
  var CAT = {
    // مداخيل
    in_marche: { t: "مدخول صفقة (صاحب المشروع)", s: 1, need: "marche" },
    in_bdl: { t: "تحويل من BDL الشخصي — مدخول", s: 1, need: "marche" },
    in_cheque: { t: "شيك مودَع — مدخول", s: 1, need: "marche" },
    in_apport: { t: "إيداع من المسير — ليس مدخولا", s: 1, self: true },
    in_benzamia: { t: "مدخول Benzamia (حساب متعدد السنوات)", s: 1, need: "note" },
    in_autre: { t: "دخول آخر", s: 1, need: "note" },
    // مخارج
    out_facture: { t: "فاتورة مورد (أعباء، TVA حسب الفاتورة)", s: -1, need: "facture" },
    out_sans_tva: { t: "فاتورة بدون TVA (وقود Mesnoua…)", s: -1, need: "facture" },
    out_intermed: { t: "شيك لوسيط — يبرر بفاتورة المورد الحقيقي", s: -1, need: "facture" },
    out_retrait: { t: "سحب نقدي (أجور نقدا أو فاتورة نقدية لاحقة)", s: -1, need: "note" },
    out_cotis: { t: "اشتراكات CNAS / CASNOS / CACOBATPH", s: -1, need: "note" },
    out_avance: { t: "سلفة لعامل (تسترجع من الأجر)", s: -1, need: "note" },
    out_assur: { t: "تأمين CAASH", s: -1, self: true },
    out_echelon: { t: "قسط تسديد لفاتورة موجودة (لا تحسب مرتين)", s: -1, need: "facture" },
    out_perso: { t: "مال شخصي (تحويل EDI إلى السلام…) — ليس أعباء", s: -1, self: true },
    out_compta: { t: "أتعاب المحاسب Guelmam Youssouf", s: -1, self: true },
    out_import: { t: "استيراد عتاد تحت ANDI (credoc/remdoc)", s: -1, need: "note" },
    out_frais: { t: "مصاريف بنكية", s: -1, self: true },
    out_impots: { t: "ضرائب ورسوم (G50…)", s: -1, need: "note" },
    out_autre: { t: "خروج آخر", s: -1, need: "note" },
    "": { t: "غير مصنف", s: 0 }
  };
  // تصنيف آلي بالكلمات المفتاحية (يقترح فقط، والمستخدم يؤكد)
  function guess(op, compte) {
    var L = (" " + (op.lib || "") + " " + (op.ref || "") + " ").toLowerCase(), cr = op.credit > 0;
    var has = function (re) { return re.test(L); };
    if (cr) {
      if (has(/versement.*(moi|lui|par vous|espece)|vers(e)?ment esp|apport/)) return "in_apport";
      if (has(/bdl/)) return "in_bdl";
      if (has(/benzamia/)) return "in_benzamia";
      if (has(/remise.*ch|chq|cheque|chèque/)) return "in_cheque";
      if (has(/vir|virement|tresor|trésor|apc|direction|wilaya|commune|dre|ons|daira/)) return "in_marche";
      return "in_autre";
    }
    if (has(/cnas|casnos|cacobat/)) return "out_cotis";
    if (has(/caash|cash ass/)) return "out_assur";
    if (has(/guelmam/)) return "out_compta";
    if (has(/credoc|remdoc|domicil/)) return "out_import";
    if (has(/retrait|rtr |dab|gab/)) return "out_retrait";
    if (has(/frais|commission|agios|tenue de compte|cotisation carte|taxe sur op/)) return "out_frais";
    if (has(/\bedi\b|salam/) && compte && /bna/i.test(compte.bank)) return "out_perso";
    if (has(/mesnoua/)) return "out_sans_tva";
    if (has(/impot|impôt|g50|recette des imp|dgi/)) return "out_impots";
    if (has(/cheque|chèque|chq|ch n|paiement ch/)) return "out_facture";
    return "out_autre";
  }
  function justified(o) {
    var c = CAT[o.cat || ""];
    if (!o.cat) return false;
    if (c.self) return true;
    if (c.need === "facture") return !!(o.facture || o.note);
    if (c.need === "marche") return !!(o.marche || o.note);
    return !!o.note;
  }

  // ───── التحميل والحفظ ─────
  function load() {
    return Promise.all(["comptes", "releves", "operations", "cheques", "suivis"].map(function (k) { return db.get("/" + k).catch(function () { return null; }); }))
      .then(function (r) { B.comptes = r[0] || {}; B.releves = r[1] || {}; B.ops = r[2] || {}; B.cheques = r[3] || {}; B.suivis = r[4] || {}; });
  }
  function put(coll, id, val) { var key = coll === "ops" ? "operations" : coll; return db.put("/" + key + "/" + id, val).then(function () { B[coll][id] = val; }); }
  function del(coll, id) { var key = coll === "ops" ? "operations" : coll; return db.del("/" + key + "/" + id).then(function () { delete B[coll][id]; }); }
  function arr(coll) { return Object.keys(B[coll]).map(function (k) { var x = B[coll][k]; x.id = k; return x; }); }
  function cname(id) { var c = B.comptes[id]; return c ? (c.bank + " " + (c.type === "perso" ? "شخصي" : "تجاري") + (c.last4 ? " ••" + c.last4 : "")) : "—"; }

  // رصيد حساب: آخر رصيد مراجَع + عمليات بعده
  function balance(id) {
    var c = B.comptes[id] || {}, base = +c.solde0 || 0, from = c.date0 || "0000";
    var rel = arr("releves").filter(function (r) { return r.compte === id && r.solde_fin != null; }).sort(function (a, b) { return (b.to || "").localeCompare(a.to || ""); })[0];
    if (rel && rel.to >= from) { base = +rel.solde_fin; from = rel.to; }
    var mv = 0; arr("ops").forEach(function (o) { if (o.compte === id && o.date > from) mv += (+o.credit || 0) - (+o.debit || 0); });
    return { at: from, solde: base + mv, mv: mv };
  }

  // ───── الواجهة: أقسام جديدة تُضاف للصفحة ─────
  var HTML = {
    nav: '<button data-t="dash" class="on">🏠 اللوحة</button><button data-t="bank">🏦 البنك</button><button data-t="chq">🧾 الشيكات</button>',
    sections:
      '<section id="t-dash" class="on"><div id="dashBox"></div></section>' +
      '<section id="t-bank"><div class="card np"><div class="row">' +
        '<label>الحساب<select id="bkAcc"></select></label>' +
        '<label>الشهر<input type="month" id="bkMonth"></label>' +
        '<label>الصنف<select id="bkCat"><option value="">الكل</option><option value="!">⚠️ غير مبررة</option></select></label>' +
      '</div><div class="row" style="margin-top:8px"><button class="btn k" id="bkImport">📷 استيراد كشف (صور أو PDF)</button><button class="btn" id="bkAdd">✍️ عملية يدوية</button><button class="btn" onclick="print()">🖨️</button>' +
      '<input type="file" id="bkFile" accept="image/*,application/pdf" multiple hidden></div></div>' +
      '<div class="card"><div id="bkSum" class="muted"></div><div class="tw" id="bkList"></div></div></section>' +
      '<section id="t-chq"><div class="card np"><div class="row"><button class="btn k" id="chAdd">📷 تسجيل شيك معطى</button><label>الحالة<select id="chF"><option value="pending">⏳ معلقة</option><option value="cashed">✓ مسحوبة</option><option value="">الكل</option></select></label></div>' +
      '<input type="file" id="chFile" accept="image/*,application/pdf" hidden></div><div class="card"><div id="chSum" class="muted"></div><div class="tw" id="chList"></div></div></section>',
    dialogs:
      '<div id="bkDlg" class="bdlg"><div class="p"><h3 id="bkDT" style="margin-top:0">استيراد كشف</h3><div id="bkDMsg" class="muted"></div>' +
        '<div class="row"><label>الحساب<select id="bkDAcc"></select></label><label>من<input type="date" id="bkDFrom"></label><label>إلى<input type="date" id="bkDTo"></label><label>الرصيد النهائي في الكشف<input id="bkDSolde" inputmode="decimal"></label></div>' +
        '<div id="bkDCheck" class="muted" style="margin:6px 0"></div><div class="tw" id="bkDLines"></div>' +
        '<div class="row" style="margin-top:10px"><button class="btn k" id="bkDSave">💾 حفظ الكشف والعمليات</button><button class="btn" id="bkDClose">إلغاء</button></div></div></div>' +
      '<div id="opDlg" class="bdlg"><div class="p"><h3 style="margin-top:0">عملية بنكية</h3>' +
        '<div class="row"><label>الحساب<select id="o_compte"></select></label><label>التاريخ<input type="date" id="o_date"></label><label>المرجع<input id="o_ref"></label></div>' +
        '<div class="row"><label>البيان<input id="o_lib"></label></div>' +
        '<div class="row"><label>مدين (خروج)<input id="o_debit" inputmode="decimal"></label><label>دائن (دخول)<input id="o_credit" inputmode="decimal"></label></div>' +
        '<div class="row"><label>الصنف<select id="o_cat"></select></label></div>' +
        '<div class="row"><label>الفاتورة المرتبطة<select id="o_facture"></select></label><label>الصفقة / الوضعية<input id="o_marche" placeholder="مثال: سنجاس — وضعية 3"></label></div>' +
        '<div class="row"><label>ملاحظة / تبرير<input id="o_note"></label></div><div class="row"><label>الشيك المرتبط<select id="o_cheque"></select></label></div>' +
        '<div class="row" style="justify-content:space-between;margin-top:10px"><div class="row"><button class="btn k" id="oSave">💾 حفظ</button><button class="btn" id="oClose">إلغاء</button></div><button class="btn" id="oDel" style="border-color:#900;color:#900">🗑</button></div></div></div>' +
      '<div id="chDlg" class="bdlg"><div class="p"><h3 style="margin-top:0">شيك / دفع معلق</h3><div id="chDMsg" class="muted"></div><div id="chPv" style="display:flex;gap:6px;overflow-x:auto"></div>' +
        '<div class="row"><label>النوع<select id="h_kind"><option value="cheque">شيك</option><option value="cib">دفع بالبطاقة CIB</option><option value="virement">تحويل</option></select></label><label>الرقم / المرجع<input id="h_num"></label><label>الحساب<select id="h_compte"></select></label></div>' +
        '<div class="row"><label>المبلغ<input id="h_montant" inputmode="decimal"></label><label>تاريخ الشيك<input type="date" id="h_date"></label><label>تاريخ التسليم<input type="date" id="h_remis"></label></div>' +
        '<div class="row"><label>المستفيد المكتوب على الشيك<input id="h_benef"></label><label>الوسيط (إن وجد)<input id="h_inter"></label></div>' +
        '<div class="row"><label>المورد الحقيقي<input id="h_fourn"></label><label>المنتظر (فاتورة، وصل…)<input id="h_attendu"></label></div>' +
        '<div class="row"><label>الفاتورة المرتبطة<select id="h_facture"></select></label><label>الحالة<select id="h_statut"><option value="pending">⏳ معلق</option><option value="cashed">✓ مسحوب</option></select></label><label>تاريخ السحب<input type="date" id="h_sortie"></label></div>' +
        '<div class="row" style="justify-content:space-between;margin-top:10px"><div class="row"><button class="btn k" id="hSave">💾 حفظ</button><button class="btn" id="hClose">إلغاء</button></div><button class="btn" id="hDel" style="border-color:#900;color:#900">🗑</button></div></div></div>' +
      '<div id="acDlg" class="bdlg"><div class="p"><h3 style="margin-top:0">حساب بنكي</h3>' +
        '<div class="row"><label>البنك<select id="a_bank"><option>AGB</option><option>BNA</option><option>Al Salam Bank</option><option>BDL</option><option>CPA</option><option>BEA</option><option>BADR</option><option>CCP</option></select></label><label>الوكالة<input id="a_agence"></label><label>النوع<select id="a_type"><option value="com">تجاري (بالختم)</option><option value="perso">شخصي (بالتوقيع)</option></select></label></div>' +
        '<div class="row"><label>آخر 4 أرقام فقط<input id="a_last4" maxlength="4" inputmode="numeric"></label><label>الرصيد المراجَع<input id="a_solde0" inputmode="decimal"></label><label>بتاريخ<input type="date" id="a_date0"></label></div>' +
        '<p class="muted">لا يُحفظ رقم الحساب الكامل، تطبيقا للقانون 18-07.</p>' +
        '<div class="row" style="justify-content:space-between"><div class="row"><button class="btn k" id="aSave">💾 حفظ</button><button class="btn" id="aClose">إلغاء</button></div><button class="btn" id="aDel" style="border-color:#900;color:#900">🗑</button></div></div></div>',
    css: '.bdlg{position:fixed;inset:0;background:rgba(0,0,0,.5);display:none;z-index:20;overflow-y:auto;padding:10px}.bdlg .p{background:#fff;border-radius:14px;max-width:900px;margin:20px auto;padding:14px}' +
      '.kpi{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px}.kpi div{border:2px solid #111;border-radius:12px;padding:8px;background:#fff}.kpi b{display:block;font-size:18px;direction:ltr;text-align:left}.kpi span{font-size:12.5px}' +
      '.al{border-right:4px solid #111;padding:6px 10px;margin:6px 0;background:#fafafa;font-size:14px}.al.hi{border-right-width:8px;font-weight:700}' +
      'td.ok{white-space:nowrap}tr.nj td{background:#f2f2f2}td select{max-width:220px;font-size:13px}.chq img{height:120px;border:1px solid #999}'
  };
  (function inject() {
    var nav = document.querySelector("nav");
    nav.querySelectorAll("button").forEach(function (b) { b.classList.remove("on"); });
    nav.insertAdjacentHTML("afterbegin", HTML.nav);
    var main = document.querySelector("main");
    main.querySelectorAll("section").forEach(function (s) { s.classList.remove("on"); });
    main.insertAdjacentHTML("afterbegin", HTML.sections);
    document.body.insertAdjacentHTML("beforeend", HTML.dialogs);
    var st = document.createElement("style"); st.textContent = HTML.css; document.head.appendChild(st);
  })();

  function accOptions(sel, all) {
    var A = arr("comptes").sort(function (a, b) { return (a.bank + a.type).localeCompare(b.bank + b.type); });
    return (all ? '<option value="">كل الحسابات</option>' : "") + A.map(function (c) { return '<option value="' + c.id + '"' + (c.id === sel ? " selected" : "") + ">" + esc(cname(c.id)) + "</option>"; }).join("");
  }
  function catOptions(sel, sign) {
    return Object.keys(CAT).filter(function (k) { return !sign || !k || CAT[k].s === sign; }).map(function (k) { return '<option value="' + k + '"' + (k === sel ? " selected" : "") + ">" + esc(CAT[k].t) + "</option>"; }).join("");
  }
  function invOptions(sel) {
    var L = Object.keys(INV).map(function (k) { var x = INV[k]; x.id = k; return x; }).filter(function (x) { return x.type === "achat"; }).sort(function (a, b) { return (b.date || "").localeCompare(a.date || ""); });
    return '<option value="">—</option>' + L.map(function (x) { return '<option value="' + x.id + '"' + (x.id === sel ? " selected" : "") + ">" + esc((x.party || "") + " — " + (x.num || "") + " — " + EGM.money(x.ttc)) + "</option>"; }).join("");
  }

  // ───── لوحة القيادة والتنبيهات ─────
  function alerts() {
    var A = [], ops = arr("ops"), ch = arr("cheques");
    ch.forEach(function (c) {
      if (c.statut === "cashed" && !c.facture && c.kind === "cheque" && !/cnas|casnos|cacobat/i.test(c.benef + " " + c.attendu)) A.push({ hi: 1, t: "شيك مسحوب بدون فاتورة: رقم " + c.num + " — " + c2(c.montant) + " دج — " + (c.fourn || c.inter || c.benef || "") + " (سُحب " + d2(c.sortie) + ")" });
      if (c.statut === "pending" && c.kind === "cheque" && !c.date) A.push({ t: "شيك بدون تاريخ: " + c.num + " — " + c2(c.montant) + " دج" });
      if (c.statut === "pending" && c.kind === "cheque" && !c.benef) A.push({ t: "شيك بدون مستفيد مكتوب: " + c.num + " — " + c2(c.montant) + " دج" });
    });
    var nj = ops.filter(function (o) { return !justified(o); });
    if (nj.length) A.push({ hi: 1, t: nj.length + " عملية بنكية غير مبررة (فاتورة أو صفقة أو سبب ناقص) — افتح «البنك» واختر «غير مبررة»" });
    arr("suivis").filter(function (s) { return !s.done; }).forEach(function (s) { A.push({ t: "متابعة: " + s.t }); });
    // المواعيد الجبائية
    var d = new Date(), day = d.getDate(), mo = d.getMonth() + 1;
    if (day <= 20) A.push({ t: "⏳ التصريح G50 ودفع IRG الأجور قبل 20/" + String(mo).padStart(2, "0") + " (عن شهر " + (mo === 1 ? 12 : mo - 1) + ")" });
    if ([1, 4, 7, 10].indexOf(mo) >= 0 && day <= 30) A.push({ t: "⏳ تصريح CNAS الفصلي خلال 30 يوما بعد نهاية الفصل (أقل من 10 عمال)" });
    if (mo === 1) A.push({ t: "⏳ التصريح السنوي بالأجور DAS خلال 30 يوما بعد نهاية السنة" });
    // تكرار محتمل
    var seen = {};
    ops.forEach(function (o) { var k = o.compte + o.date + (o.debit || 0) + "/" + (o.credit || 0); if (seen[k]) A.push({ t: "عملية مكررة محتملة: " + d2(o.date) + " — " + c2(o.debit || o.credit) + " دج" }); seen[k] = 1; });
    return A;
  }
  function renderDash() {
    var acc = arr("comptes"), ch = arr("cheques").filter(function (c) { return c.statut === "pending"; });
    var pc = 0, pcib = 0; ch.forEach(function (c) { if (c.kind === "cib") pcib += +c.montant || 0; else pc += +c.montant || 0; });
    var h = '<div class="card"><h3 style="margin-top:0">الحسابات</h3>';
    if (!acc.length) h += '<p class="muted">لا توجد حسابات بعد.</p><div class="row"><button class="btn k" id="seedBtn">إدخال المعطيات الأولية (28/11/2026)</button><button class="btn" id="accNew0">+ حساب</button></div>';
    else h += '<div class="kpi">' + acc.map(function (c) { var b = balance(c.id); return '<div data-acc="' + c.id + '"><span>' + esc(cname(c.id)) + '</span><b>' + c2(b.solde) + '</b><span>مراجَع حتى ' + d2(b.at) + (b.mv ? " + حركات بعده" : "") + '</span></div>'; }).join("") + '</div><div class="row" style="margin-top:8px"><button class="btn" id="accNew">+ حساب</button><span class="muted">اضغط على حساب لتعديله</span></div>';
    h += '</div><div class="card kpi"><div><span>⏳ شيكات معلقة (' + ch.filter(function (c) { return c.kind !== "cib"; }).length + ')</span><b>' + c2(pc) + '</b></div><div><span>⏳ مدفوعات بطاقة معلقة</span><b>' + c2(pcib) + '</b></div><div><span>الرصيد بعد سحب المعلقات (AGB + BNA)</span><b>' + c2(acc.filter(function (c) { return /AGB|BNA/.test(c.bank) && c.type === "com"; }).reduce(function (s, c) { return s + balance(c.id).solde; }, 0) - pc - pcib) + '</b></div></div>';
    var A = alerts();
    h += '<div class="card"><h3 style="margin-top:0">التنبيهات (' + A.length + ')</h3>' + (A.length ? A.map(function (a) { return '<div class="al' + (a.hi ? " hi" : "") + '">' + esc(a.t) + "</div>"; }).join("") : '<div class="muted">✓ لا توجد تنبيهات</div>') +
      '<div class="row np" style="margin-top:8px"><input id="suNew" placeholder="أضف متابعة (مثال: فاتورة ناقصة…)" style="flex:1"><button class="btn" id="suAdd">+ متابعة</button></div>' +
      (arr("suivis").length ? '<details style="margin-top:6px"><summary class="muted">المتابعات</summary>' + arr("suivis").map(function (s) { return '<div class="row" style="padding:3px 0"><label style="flex-direction:row;align-items:center;gap:6px;font-weight:400"><input type="checkbox" data-su="' + s.id + '"' + (s.done ? " checked" : "") + "> " + esc(s.t) + "</label></div>"; }).join("") + "</details>" : "") + "</div>";
    $("dashBox").innerHTML = h;
    var sb = $("seedBtn"); if (sb) sb.onclick = seed;
    ["accNew", "accNew0"].forEach(function (i) { if ($(i)) $(i).onclick = function () { openAcc(); }; });
    $("dashBox").querySelectorAll("[data-acc]").forEach(function (el) { el.onclick = function () { openAcc(el.dataset.acc); }; });
    $("suAdd").onclick = function () { var t = $("suNew").value.trim(); if (!t) return; put("suivis", EGM.uid(), { t: t, done: false, at: Date.now() }).then(renderDash).catch(err); };
    $("dashBox").querySelectorAll("[data-su]").forEach(function (el) { el.onchange = function () { var s = B.suivis[el.dataset.su]; s.done = el.checked; var c = Object.assign({}, s); delete c.id; put("suivis", el.dataset.su, c).then(renderDash).catch(err); }; });
  }
  function err(e) { alert("تعذر الحفظ: " + (e && e.message || e)); }

  // ───── الحسابات ─────
  var accEdit = null;
  function openAcc(id) {
    accEdit = id || null; var c = id ? B.comptes[id] : { bank: "AGB", type: "com" };
    $("a_bank").value = c.bank || "AGB"; $("a_agence").value = c.agence || ""; $("a_type").value = c.type || "com"; $("a_last4").value = c.last4 || "";
    $("a_solde0").value = c.solde0 != null ? c2(c.solde0) : ""; $("a_date0").value = c.date0 || ""; $("aDel").style.display = id ? "" : "none";
    $("acDlg").style.display = "block";
  }
  $("aClose").onclick = function () { $("acDlg").style.display = "none"; };
  $("aSave").onclick = function () {
    var l4 = $("a_last4").value.replace(/\D/g, "").slice(-4);
    var c = { bank: $("a_bank").value, agence: $("a_agence").value.trim(), type: $("a_type").value, last4: l4, solde0: toC($("a_solde0").value), date0: $("a_date0").value };
    put("comptes", accEdit || EGM.uid(), c).then(function () { $("acDlg").style.display = "none"; render(); }).catch(err);
  };
  $("aDel").onclick = function () { if (accEdit && confirm("حذف الحساب؟ (العمليات تبقى)")) del("comptes", accEdit).then(function () { $("acDlg").style.display = "none"; render(); }).catch(err); };

  // ───── المعطيات الأولية (القسم 10) ─────
  function seed() {
    if (!confirm("إدخال الحسابات والشيكات المعلقة والمتابعات كما هي في التعليمات (28/11/2026)؟")) return;
    var id = {}, P = [];
    [["AGB", "com", "Chlef", 1922029165, "2026-11-19"], ["AGB", "perso", "Chlef", null, ""], ["BNA", "com", "", 62631690, "2026-10-28"], ["Al Salam Bank", "com", "", null, ""], ["Al Salam Bank", "perso", "", null, ""], ["BDL", "perso", "Chlef", null, ""]]
      .forEach(function (a) { var k = EGM.uid(); id[a[0] + a[1]] = k; P.push(put("comptes", k, { bank: a[0], type: a[1], agence: a[2], last4: "", solde0: a[3], date0: a[4] })); });
    var agb = id.AGBcom;
    [
      ["cheque", "AD-6980433", 252682860, "2026-11-26", "DJEBBOUR RAFIK", "", "DJEBBOUR RAFIK (زيوت TotalEnergies)", "فاتورة 00238/2026 (TVA 379.316,00) — إعادة طبع بالاسم YOUSSOUF"],
      ["cheque", "AD-6980432", 311778132, "2026-11-26", "DJEBBOUR RAFIK", "", "DJEBBOUR RAFIK", "فاتورة 00237/2026 (TVA 477.052,00) — إعادة طبع بالاسم YOUSSOUF"],
      ["cheque", "AD-6980430", 90000000, "", "Bouhdjer Ahmed", "Bouhdjer Ahmed", "", "فاتورة المورد الحقيقي — سُلّم 25/11/2026"],
      ["cheque", "AD-6980431", 168000000, "", "Bouhdjer Ahmed", "Bouhdjer Ahmed", "", "فاتورة المورد الحقيقي — سُلّم 25/11/2026"],
      ["cheque", "AD-6980428", 58760000, "2026-11-24", "CASNOS الشلف", "", "CASNOS", "سلفة لعبدي محمد أمين، 36 شهرا (12/2026 – 11/2029)"],
      ["cheque", "AD-6980427", 126530000, "2026-11-23", "", "Ben Chaa", "", "فاتورة المورد الحقيقي"],
      ["cib", "CNAS DAC 24C194QOA", 10960560, "2026-11-26", "CNAS", "", "CNAS", "فترة 10/2026 — الوصل مستلم، بدون TVA"],
      ["cib", "CACOBATPH", 4043520, "2026-11-25", "CACOBATPH", "", "CACOBATPH", "فترة 10/2026 — الوصل مستلم، بدون TVA"]
    ].forEach(function (c) { P.push(put("cheques", EGM.uid(), { kind: c[0], num: c[1], compte: agb, montant: c[2], date: c[3], benef: c[4], inter: c[5], fourn: c[6], attendu: c[7], statut: "pending", remis: c[3] || "2026-11-25" })); });
    P.push(put("cheques", EGM.uid(), { kind: "cheque", num: "6980472", compte: agb, montant: 150000000, date: "", benef: "Zemiri Pipe", inter: "Zemiri Pipe", fourn: "", attendu: "فاتورة ناقصة", statut: "cashed", sortie: "2026-11-05" }));
    P.push(put("cheques", EGM.uid(), { kind: "cheque", num: "6980470", compte: agb, montant: 200000000, date: "", benef: "ENTPL Trefilor Oran", inter: "", fourn: "ENTPL Trefilor Oran", attendu: "فاتورة F0780A26 (TTC 2.563.022,00)", statut: "cashed", sortie: "", facture: "" }));
    ["دين ENTPL Trefilor Oran: باقٍ 563.022,00 دج من الفاتورة F0780A26 (TTC 2.563.022,00 − الشيك 6980470 بـ 2.000.000,00)",
     "إدخال فاتورتي DJEBBOUR 00237 و00238 بعد تصحيح الاسم إلى YOUSSOUF",
     "فاتورة شيك AGB 6980472 Zemiri Pipe 1.500.000,00 (سُحب 05/11/2026) — ناقصة"].forEach(function (t) { P.push(put("suivis", EGM.uid(), { t: t, done: false, at: Date.now() })); });
    Promise.all(P).then(render).catch(err);
  }

  // ───── العمليات البنكية ─────
  function renderBank() {
    var acc = $("bkAcc").value, mo = $("bkMonth").value, cat = $("bkCat").value;
    var L = arr("ops").filter(function (o) { return (!acc || o.compte === acc) && (!mo || (o.date || "").slice(0, 7) === mo) && (!cat || (cat === "!" ? !justified(o) : o.cat === cat)); })
      .sort(function (a, b) { return (a.date || "").localeCompare(b.date || "") || (a.n || 0) - (b.n || 0); });
    var D = 0, C = 0, nj = 0;
    $("bkList").innerHTML = L.length ? '<table><tr><th>التاريخ</th><th>البيان</th><th class="n">مدين</th><th class="n">دائن</th><th>الصنف</th><th>التبرير</th></tr>' + L.map(function (o) {
      D += +o.debit || 0; C += +o.credit || 0; var j = justified(o); if (!j) nj++;
      var link = o.facture && INV[o.facture] ? "فاتورة: " + (INV[o.facture].party || "") + " " + (INV[o.facture].num || "") : (o.marche || o.note || "");
      return '<tr class="' + (j ? "" : "nj") + '" data-op="' + o.id + '"><td>' + d2(o.date) + '</td><td>' + esc(o.lib) + (o.ref ? '<br><span class="muted">' + esc(o.ref) + "</span>" : "") + (acc ? "" : '<br><span class="muted">' + esc(cname(o.compte)) + "</span>") + '</td><td class="n">' + (o.debit ? c2(o.debit) : "") + '</td><td class="n">' + (o.credit ? c2(o.credit) : "") + '</td><td>' + esc(CAT[o.cat || ""].t) + '</td><td class="ok">' + (j ? "✓ " : "✗ ") + esc(link) + "</td></tr>";
    }).join("") + '<tr class="tot"><td colspan="2">المجموع (' + L.length + " عملية، " + nj + ' غير مبررة)</td><td class="n">' + c2(D) + '</td><td class="n">' + c2(C) + '</td><td colspan="2"></td></tr></table>' : '<div class="muted">لا توجد عمليات. استورد كشفا بزر 📷.</div>';
    $("bkSum").innerHTML = acc ? "رصيد " + esc(cname(acc)) + ": <b>" + c2(balance(acc).solde) + "</b> دج" : "";
    $("bkList").querySelectorAll("[data-op]").forEach(function (tr) { tr.onclick = function () { openOp(tr.dataset.op); }; });
  }
  ["bkAcc", "bkMonth", "bkCat"].forEach(function (i) { $(i).addEventListener("change", renderBank); });

  var opEdit = null;
  function openOp(id, preset) {
    opEdit = id || null; var o = id ? B.ops[id] : (preset || { compte: $("bkAcc").value, date: today() });
    $("o_compte").innerHTML = accOptions(o.compte); $("o_date").value = o.date || ""; $("o_ref").value = o.ref || ""; $("o_lib").value = o.lib || "";
    $("o_debit").value = o.debit ? c2(o.debit) : ""; $("o_credit").value = o.credit ? c2(o.credit) : "";
    $("o_cat").innerHTML = catOptions(o.cat || ""); $("o_facture").innerHTML = invOptions(o.facture); $("o_marche").value = o.marche || ""; $("o_note").value = o.note || "";
    $("o_cheque").innerHTML = '<option value="">—</option>' + arr("cheques").map(function (c) { return '<option value="' + c.id + '"' + (c.id === o.cheque ? " selected" : "") + ">" + esc(c.num + " — " + c2(c.montant) + " — " + (c.benef || c.inter || "")) + "</option>"; }).join("");
    $("oDel").style.display = id ? "" : "none"; $("opDlg").style.display = "block";
  }
  $("bkAdd").onclick = function () { openOp(); };
  $("oClose").onclick = function () { $("opDlg").style.display = "none"; };
  $("oSave").onclick = function () {
    var o = { compte: $("o_compte").value, date: $("o_date").value, ref: $("o_ref").value.trim(), lib: $("o_lib").value.trim(), debit: toC($("o_debit").value), credit: toC($("o_credit").value), cat: $("o_cat").value, facture: $("o_facture").value, marche: $("o_marche").value.trim(), note: $("o_note").value.trim(), cheque: $("o_cheque").value };
    if (!o.compte || !o.date || (!o.debit && !o.credit)) { alert("الحساب والتاريخ والمبلغ ضرورية"); return; }
    var old = opEdit ? B.ops[opEdit] : {}; o.releve = old.releve || ""; o.n = old.n || 0;
    var id = opEdit || EGM.uid(), P = [put("ops", id, o)];
    if (o.cheque && B.cheques[o.cheque]) { var c = Object.assign({}, B.cheques[o.cheque]); delete c.id; c.statut = "cashed"; c.sortie = o.date; c.op = id; if (o.facture && !c.facture) c.facture = o.facture; P.push(put("cheques", o.cheque, c)); }
    Promise.all(P).then(function () { $("opDlg").style.display = "none"; render(); }).catch(err);
  };
  $("oDel").onclick = function () { if (opEdit && confirm("حذف العملية؟")) del("ops", opEdit).then(function () { $("opDlg").style.display = "none"; render(); }).catch(err); };

  // ───── استيراد كشف بنكي ─────
  var IMP = null;
  $("bkImport").onclick = function () { if (!arr("comptes").length) { alert("أضف الحسابات أولا من «اللوحة»"); return; } $("bkFile").click(); };
  $("bkFile").onchange = function () {
    var files = [].slice.call(this.files); this.value = ""; if (!files.length) return;
    IMP = { lines: [], pages: [] };
    $("bkDAcc").innerHTML = accOptions($("bkAcc").value || ""); $("bkDFrom").value = ""; $("bkDTo").value = ""; $("bkDSolde").value = "";
    $("bkDLines").innerHTML = ""; $("bkDCheck").textContent = ""; $("bkDMsg").textContent = "⏳ تجهيز الصفحات…"; $("bkDlg").style.display = "block";
    var p = Promise.resolve();
    files.forEach(function (f) { p = p.then(function () { return EGM.filePages(f, 8); }).then(function (ps) { IMP.pages = IMP.pages.concat(ps); }); });
    p.then(function () {
      var q = Promise.resolve(), n = 0;
      IMP.pages.forEach(function (pg, i) {
        q = q.then(function () {
          $("bkDMsg").textContent = "⏳ أقرأ الصفحة " + (i + 1) + " من " + IMP.pages.length + "…";
          return EGM.aiVerified({ json: true, max: 8000, temperature: 0, raw: true, image: { mime: "image/jpeg", data: pg.data.split(",")[1] },
            system: "أنت محاسب جزائري دقيق. تنسخ أسطر الكشف البنكي كما هي دون تخمين أو تجميع.",
            prompt: 'هذه صفحة من كشف بنكي جزائري (relevé). أعد JSON فقط: {"bank":"","period_from":"YYYY-MM-DD","period_to":"YYYY-MM-DD","solde_initial":null,"solde_final":null,"lines":[{"date":"YYYY-MM-DD","ref":"رقم الشيك أو المرجع","lib":"البيان كما هو","debit":0,"credit":0}]} — debit = خروج من الحساب، credit = دخول. المبالغ أرقام عشرية بنقطة دون فواصل آلاف. لا تحذف أي سطر ولا تضف سطر «رصيد» أو «مجموع» كعملية. إذا لم يظهر الرصيد اتركه null.' }, { sig: pageSig, onStep: function (n, who) { $("bkDMsg").textContent = "⏳ الصفحة " + (i + 1) + " من " + IMP.pages.length + " — القراءة " + n + "…"; } })
            .then(function (d) {
              IMP.notes = (IMP.notes || []).concat(["ص" + (i + 1) + ": " + d.note]); if (!d.agree) IMP.doubt = true;
              var j = d.data || {};
              (j.lines || []).forEach(function (l) { if (!/^\d{4}-\d\d-\d\d$/.test(l.date || "")) return; var o = { date: l.date, ref: String(l.ref || "").trim(), lib: String(l.lib || "").trim(), debit: toC(l.debit), credit: toC(l.credit), n: ++n }; if (o.debit || o.credit) IMP.lines.push(o); });
              if (j.period_from && !$("bkDFrom").value) $("bkDFrom").value = j.period_from;
              if (j.period_to) $("bkDTo").value = j.period_to;
              if (j.solde_final != null) $("bkDSolde").value = c2(toC(j.solde_final));
              if (j.solde_initial != null && i === 0) IMP.solde_initial = toC(j.solde_initial);
              IMP.provider = d.providers.join(" + ");
            }).catch(function (e) { IMP.err = (IMP.err || "") + " ص" + (i + 1) + ": " + e.message; });
        });
      });
      return q;
    }).then(function () {
      prepLines(); $("bkDMsg").innerHTML = (IMP.doubt ? "<b>⚠️ في بعض الصفحات اختلاف بين القراءات — راجع المبالغ مع الصورة.</b><br>" : "✓ ") + "قُرئت " + IMP.lines.length + " عملية. " + EGM.esc((IMP.notes || []).join(" · ")) + (IMP.err ? " — ⚠️" + EGM.esc(IMP.err) : "");
    }).catch(function (e) { $("bkDMsg").textContent = "⚠️ " + e.message; });
  };
  // بصمة صفحة الكشف: الأسطر (التاريخ والمبلغ) + الرصيد النهائي، بغض النظر عن كتابة البيان
  function pageSig(j) {
    var L = (j.lines || []).map(function (l) { return (l.date || "") + "|" + toC(l.debit) + "|" + toC(l.credit); }).sort();
    return L.join(";") + "#" + (j.solde_final == null ? "" : toC(j.solde_final));
  }
  function prepLines() {
    var acc = $("bkDAcc").value, compte = B.comptes[acc];
    var pend = arr("cheques").filter(function (c) { return c.statut === "pending"; });
    var existing = arr("ops").filter(function (o) { return o.compte === acc; });
    IMP.lines.forEach(function (o) {
      o.cat = o.cat || guess(o, compte);
      // مطابقة الشيكات المعلقة: الرقم في المرجع/البيان أو نفس المبلغ والمستفيد
      if (o.debit && !o.cheque) {
        var txt = (o.ref + " " + o.lib).replace(/\s/g, "");
        var m = pend.filter(function (c) { var dg = String(c.num || "").replace(/\D/g, ""); return dg.length >= 5 && txt.indexOf(dg.slice(-7)) >= 0; });
        if (!m.length) m = pend.filter(function (c) { return +c.montant === o.debit && (!c.compte || c.compte === acc); });
        if (m.length === 1) { o.cheque = m[0].id; o.facture = o.facture || m[0].facture || ""; if (m[0].kind === "cib") o.cat = "out_cotis"; else if (m[0].inter) o.cat = "out_intermed"; }
      }
      o.dup = existing.some(function (x) { return x.date === o.date && (+x.debit || 0) === o.debit && (+x.credit || 0) === o.credit && (x.ref || "") === o.ref; });
    });
    drawLines();
  }
  function drawLines() {
    var D = 0, C = 0;
    $("bkDLines").innerHTML = '<table><tr><th>✓</th><th>التاريخ</th><th>المرجع / البيان</th><th class="n">مدين</th><th class="n">دائن</th><th>الصنف</th><th>شيك معلق</th></tr>' + IMP.lines.map(function (o, i) {
      if (!o.skip) { D += o.debit; C += o.credit; }
      return '<tr><td><input type="checkbox" data-k="' + i + '"' + (o.skip ? "" : " checked") + '></td><td><input type="date" data-f="date" data-i="' + i + '" value="' + o.date + '" style="width:130px"></td><td><input data-f="lib" data-i="' + i + '" value="' + esc(o.lib) + '" style="width:100%;min-width:160px">' + (o.ref ? '<br><span class="muted">' + esc(o.ref) + "</span>" : "") + (o.dup ? '<br><b>⚠️ موجودة سابقا</b>' : "") + '</td><td><input data-f="debit" data-i="' + i + '" value="' + (o.debit ? c2(o.debit) : "") + '" style="width:110px;direction:ltr"></td><td><input data-f="credit" data-i="' + i + '" value="' + (o.credit ? c2(o.credit) : "") + '" style="width:110px;direction:ltr"></td><td><select data-f="cat" data-i="' + i + '">' + catOptions(o.cat, o.credit ? 1 : -1) + '</select></td><td>' + (o.cheque && B.cheques[o.cheque] ? "✓ " + esc(B.cheques[o.cheque].num) : "—") + "</td></tr>";
    }).join("") + '<tr class="tot"><td colspan="3">المجموع</td><td class="n">' + c2(D) + '</td><td class="n">' + c2(C) + '</td><td colspan="2"></td></tr></table>';
    $("bkDLines").querySelectorAll("[data-k]").forEach(function (el) { el.onchange = function () { IMP.lines[+el.dataset.k].skip = !el.checked; drawLines(); }; });
    $("bkDLines").querySelectorAll("[data-f]").forEach(function (el) { el.onchange = function () { var o = IMP.lines[+el.dataset.i], f = el.dataset.f; o[f] = (f === "debit" || f === "credit") ? toC(el.value) : el.value; if (f === "debit" || f === "credit") drawLines(); else checkSolde(); }; });
    checkSolde();
  }
  function checkSolde() {
    var acc = $("bkDAcc").value, sf = $("bkDSolde").value ? toC($("bkDSolde").value) : null, from = $("bkDFrom").value;
    var mv = IMP.lines.filter(function (o) { return !o.skip; }).reduce(function (s, o) { return s + o.credit - o.debit; }, 0);
    var start = IMP.solde_initial != null ? IMP.solde_initial : null, src = "الرصيد الأول في الكشف";
    if (start == null && acc) { var b = balance(acc); if (!from || b.at <= from) { start = b.solde; src = "الرصيد المراجَع في البرنامج (" + d2(b.at) + ")"; } }
    if (sf == null || start == null) { $("bkDCheck").textContent = "صافي الحركة: " + c2(mv) + " دج"; return; }
    var diff = start + mv - sf;
    $("bkDCheck").innerHTML = "انطلاقا من " + src + ": " + c2(start) + " + الحركة " + c2(mv) + " = " + c2(start + mv) + " — الكشف يقول " + c2(sf) + (Math.abs(diff) <= 1 ? " ✓ متطابق" : " <b>⚠️ فرق " + c2(diff) + " — تحقق من الأسطر</b>");
  }
  $("bkDAcc").onchange = prepLines; $("bkDSolde").onchange = checkSolde; $("bkDFrom").onchange = checkSolde;
  $("bkDClose").onclick = function () { $("bkDlg").style.display = "none"; IMP = null; };
  $("bkDSave").onclick = function () {
    var acc = $("bkDAcc").value; if (!acc) { alert("اختر الحساب"); return; }
    var lines = IMP.lines.filter(function (o) { return !o.skip; }); if (!lines.length) { alert("لا توجد أسطر محددة"); return; }
    var btn = this; btn.disabled = true;
    var rid = EGM.uid(), rel = { compte: acc, from: $("bkDFrom").value, to: $("bkDTo").value || lines[lines.length - 1].date, solde_fin: $("bkDSolde").value ? toC($("bkDSolde").value) : null, at: Date.now(), n: lines.length };
    EGM.saveFile(db, "rel_" + rid, IMP.pages).then(function (f) { rel.file = f; return put("releves", rid, rel); }).then(function () {
      return Promise.all(lines.map(function (o) {
        var id = EGM.uid(), x = { compte: acc, releve: rid, date: o.date, ref: o.ref, lib: o.lib, debit: o.debit, credit: o.credit, cat: o.cat, facture: o.facture || "", marche: "", note: "", cheque: o.cheque || "", n: o.n };
        var P = [put("ops", id, x)];
        if (o.cheque && B.cheques[o.cheque]) { var c = Object.assign({}, B.cheques[o.cheque]); delete c.id; c.statut = "cashed"; c.sortie = o.date; c.op = id; P.push(put("cheques", o.cheque, c)); }
        return Promise.all(P);
      }));
    }).then(function () { $("bkDlg").style.display = "none"; IMP = null; $("bkAcc").value = acc; render(); alert("✓ حُفظ الكشف: " + lines.length + " عملية"); })
      .catch(err).then(function () { btn.disabled = false; });
  };

  // ───── الشيكات ─────
  function renderChq() {
    var f = $("chF").value, L = arr("cheques").filter(function (c) { return !f || c.statut === f; }).sort(function (a, b) { return (b.remis || b.date || "").localeCompare(a.remis || a.date || ""); });
    var T = L.reduce(function (s, c) { return s + (+c.montant || 0); }, 0);
    $("chSum").innerHTML = L.length + " — المجموع <b>" + c2(T) + "</b> دج";
    $("chList").innerHTML = L.length ? '<table><tr><th>النوع / الرقم</th><th>الحساب</th><th>التاريخ</th><th>المستفيد / الوسيط</th><th class="n">المبلغ</th><th>المنتظر</th><th>الحالة</th></tr>' + L.map(function (c) {
      return '<tr data-ch="' + c.id + '"><td>' + (c.kind === "cib" ? "بطاقة" : c.kind === "virement" ? "تحويل" : "شيك") + "<br><b>" + esc(c.num) + "</b></td><td>" + esc(cname(c.compte)) + "</td><td>" + (c.date ? d2(c.date) : "<b>بدون تاريخ</b>") + "</td><td>" + (esc(c.benef) || "<b>بدون مستفيد</b>") + (c.inter ? '<br><span class="muted">وسيط: ' + esc(c.inter) + "</span>" : "") + (c.fourn && c.fourn !== c.benef ? '<br><span class="muted">المورد: ' + esc(c.fourn) + "</span>" : "") + '</td><td class="n">' + c2(c.montant) + "</td><td>" + esc(c.attendu) + (c.facture && INV[c.facture] ? "<br>✓ فاتورة " + esc(INV[c.facture].num || "") : "") + "</td><td>" + (c.statut === "cashed" ? "✓ مسحوب " + d2(c.sortie) : "⏳ معلق") + "</td></tr>";
    }).join("") + "</table>" : '<div class="muted">لا توجد شيكات.</div>';
    $("chList").querySelectorAll("[data-ch]").forEach(function (tr) { tr.onclick = function () { openCh(tr.dataset.ch); }; });
  }
  $("chF").onchange = renderChq;
  var chEdit = null, chPages = null;
  var HF = ["kind", "num", "compte", "date", "remis", "benef", "inter", "fourn", "attendu", "facture", "statut", "sortie"];
  function openCh(id, preset, pages) {
    chEdit = id || null; chPages = pages || null; var c = id ? B.cheques[id] : (preset || { kind: "cheque", statut: "pending", remis: today() });
    $("h_compte").innerHTML = accOptions(c.compte); $("h_facture").innerHTML = invOptions(c.facture);
    HF.forEach(function (f) { if (f !== "compte" && f !== "facture") $("h_" + f).value = c[f] || (f === "kind" ? "cheque" : f === "statut" ? "pending" : ""); });
    $("h_montant").value = c.montant ? c2(c.montant) : ""; $("hDel").style.display = id ? "" : "none"; $("chDMsg").textContent = "";
    $("chPv").innerHTML = pages ? pages.map(function (p) { return '<img src="' + p.data + '" style="height:120px">'; }).join("") : "";
    if (id && c.file) EGM.loadFile(db, "chq_" + id, c.file).then(function (ps) { $("chPv").innerHTML = ps.map(function (p) { return '<img src="' + p + '" style="height:120px">'; }).join(""); });
    $("chDlg").style.display = "block";
  }
  $("chAdd").onclick = function () { $("chFile").click(); };
  $("chFile").onchange = function () {
    var f = this.files[0]; this.value = ""; if (!f) return;
    EGM.filePages(f, 1).then(function (pages) {
      openCh(null, { kind: "cheque", statut: "pending", remis: today(), compte: (arr("comptes").find(function (c) { return c.bank === "AGB" && c.type === "com"; }) || {}).id }, pages);
      $("chDMsg").textContent = "⏳ أقرأ الشيك…";
      return EGM.aiVerified({ json: true, max: 600, temperature: 0, raw: true, image: { mime: "image/jpeg", data: pages[0].data.split(",")[1] }, prompt: 'هذه صورة شيك بنكي جزائري. أعد JSON فقط: {"num":"رقم الشيك","montant":0,"date":"YYYY-MM-DD أو فارغ إذا لم يكتب","benef":"المستفيد المكتوب أو فارغ","bank":""} المبلغ عدد عشري بنقطة. لا تخمّن: الحقل غير المكتوب يبقى فارغا.' }, { keys: ["num", "montant", "date"], onStep: function (n) { $("chDMsg").textContent = "⏳ القراءة " + n + "…"; } })
        .then(function (d) { var j = d.data || {}; if (j.num) $("h_num").value = j.num; if (j.montant) $("h_montant").value = c2(toC(j.montant)); if (/^\d{4}-\d\d-\d\d$/.test(j.date || "")) $("h_date").value = j.date; if (j.benef) $("h_benef").value = j.benef; $("chDMsg").textContent = d.note + " — " + d.providers.join(" + ") + ". راجع الحقول."; });
    }).catch(function (e) { $("chDMsg").textContent = "⚠️ تعذرت القراءة: " + e.message; });
  };
  $("hClose").onclick = function () { $("chDlg").style.display = "none"; };
  $("hSave").onclick = function () {
    var c = {}; HF.forEach(function (f) { c[f] = $("h_" + f).value; }); c.montant = toC($("h_montant").value);
    if (!c.num || !c.montant) { alert("الرقم والمبلغ ضروريان"); return; }
    if (c.statut === "cashed" && !c.sortie) c.sortie = today();
    var id = chEdit || EGM.uid(), old = chEdit ? B.cheques[chEdit] : {}; c.file = old.file || null; c.op = old.op || ""; c.at = Date.now();
    var p = chPages ? EGM.saveFile(db, "chq_" + id, chPages).then(function (f) { c.file = f; }) : Promise.resolve();
    p.then(function () { return put("cheques", id, c); }).then(function () { $("chDlg").style.display = "none"; render(); }).catch(err);
  };
  $("hDel").onclick = function () { if (chEdit && confirm("حذف الشيك؟")) del("cheques", chEdit).then(function () { $("chDlg").style.display = "none"; render(); }).catch(err); };

  function render() {
    var a = $("bkAcc").value; $("bkAcc").innerHTML = accOptions(a, true);
    renderDash(); renderBank(); renderChq();
  }

  g.BANK = { load: load, render: render, data: B, CAT: CAT, guess: guess, justified: justified, balance: balance };
})(window);
