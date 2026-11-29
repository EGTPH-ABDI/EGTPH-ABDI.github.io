// compta/bridge.js — الربط مع Claude عبر Drive (مجلد السنة المالية)
// 1) البرنامج ← Claude: ملف «EGTPH — ملخص البرنامج (المحاسبة).md» يُحدَّث بعد كل تغيير
// 2) Claude ← البرنامج: ملف «EGTPH — وارد من Claude (المحاسبة).json» ينشئه البرنامج، يكتب فيه Claude، ويستورده البرنامج عند الفتح
(function () {
  "use strict";
  var E = window.EGM, SUM = "EGTPH — ملخص البرنامج (المحاسبة).md", INBOX = "EGTPH — وارد من Claude (المحاسبة).json";
  function year() { return String(new Date().getFullYear()); }
  function folderId() { return E.drive.folder("EGTPH — وثائق المحاسبة " + year()); }
  var TEMPLATE = {
    "اقرأني": "هذا الملف يقرؤه برنامج المحاسبة EGTPH عند فتحه. أضف العناصر الجديدة في items بمعرّف id فريد (مثل c-2026-11-29-01). لا تحذف العناصر القديمة: البرنامج يتذكر ما استورده ولا يكرره. المبالغ بالدينار (أرقام عشرية بنقطة)، والتواريخ YYYY-MM-DD.",
    "أنواع": {
      "facture": "فاتورة شراء أو بيع: {id,type:'facture',kind:'achat|vente',party,num,date,ht,rate,tva,timbre,ttc,paid:0|1,payref,pdate,recu:0|1,livre:0|1,proj,note}",
      "cheque": "شيك أو دفع بالبطاقة صادر لم يُسحب بعد: {id,type:'cheque',kind:'cheque|cib',bank:'AGB|BNA',num,montant,date,benef,inter,fourn,attendu}",
      "cheque_sorti": "شيك سُحب: {id,type:'cheque_sorti',num,date}",
      "livre": "فواتير سُلّمت للمحاسب: {id,type:'livre',party,num} أو {id,type:'livre',all:true}",
      "suivi": "متابعة أو تنبيه: {id,type:'suivi',t}"
    },
    items: []
  };
  var timer = null, busy = false;
  function writeSummary() {
    if (!E.drive.ready() || busy || typeof window.comptaContext !== "function") return Promise.resolve();
    busy = true;
    var md = "# ملخص برنامج المحاسبة EGTPH — " + year() + "\n\n" +
      "> يكتبه البرنامج وحده بعد كل تغيير (آخر تحديث: " + new Date().toLocaleString("fr-DZ") + "). للقراءة فقط.\n" +
      "> لإضافة شيء للبرنامج اكتب في الملف «" + INBOX + "» في نفس المجلد.\n\n" + window.comptaContext(true) + "\n";
    return folderId().then(function (fid) { return E.drive.saveText(SUM, fid, md, "text/markdown"); })
      .catch(function () {}).then(function () { busy = false; });
  }
  function schedule() { clearTimeout(timer); timer = setTimeout(writeSummary, 15000); }

  function cid(bank) { var B = BANK.data; return Object.keys(B.comptes).find(function (k) { return B.comptes[k].bank === (bank || "AGB") && B.comptes[k].type === "com"; }) || ""; }
  function apply(it) {
    var B = BANK.data, n = function (v) { return +v || 0; };
    if (it.type === "facture") {
      var x = { type: it.kind === "vente" ? "vente" : "achat", party: it.party || "", num: it.num || "", date: it.date || "", ht: n(it.ht), rate: it.rate != null ? n(it.rate) : 19, tva: n(it.tva), timbre: n(it.timbre), ttc: n(it.ttc), paid: it.paid ? 1 : 0, payref: it.payref || "", pdate: it.pdate || "", recu: it.recu === 0 ? 0 : 1, livre: it.livre ? 1 : 0, proj: it.proj || "", note: (it.note || "") + " — من Claude", acc: it.kind === "vente" ? "704" : "602", mode: "512", src: "claude", at: Date.now() };
      if (!x.ht && x.ttc) { x.ht = Math.round((x.ttc - x.timbre) / (1 + x.rate / 100) * 100) / 100; x.tva = Math.round((x.ttc - x.timbre - x.ht) * 100) / 100; }
      var dup = Object.keys(INV).some(function (k) { var y = INV[k]; return y.party === x.party && (y.num || "") === x.num && Math.abs((+y.ttc || 0) - x.ttc) < 1; });
      if (dup) return Promise.resolve(0);
      var id = E.uid(); return db.put("/invoices/" + id, x).then(function () { x.id = id; INV[id] = x; return 1; });
    }
    if (it.type === "cheque") {
      var c = { kind: it.kind === "cib" ? "cib" : "cheque", num: String(it.num || ""), compte: cid(it.bank), montant: Math.round(n(it.montant) * 100), date: it.date || "", benef: it.benef || "", inter: it.inter || "", fourn: it.fourn || "", attendu: it.attendu || "", statut: "pending", remis: it.date || new Date().toISOString().slice(0, 10) };
      if (Object.keys(B.cheques).some(function (k) { return String(B.cheques[k].num).replace(/\D/g, "") === c.num.replace(/\D/g, "") && c.num; })) return Promise.resolve(0);
      var k = E.uid(); return db.put("/cheques/" + k, c).then(function () { B.cheques[k] = c; return 1; });
    }
    if (it.type === "cheque_sorti") {
      var d = String(it.num || "").replace(/\D/g, ""), key = Object.keys(B.cheques).find(function (k) { return d && String(B.cheques[k].num).replace(/\D/g, "").slice(-7) === d.slice(-7); });
      if (!key) return Promise.resolve(0);
      var ch = Object.assign({}, B.cheques[key]); delete ch.id; ch.statut = "cashed"; ch.sortie = it.date || new Date().toISOString().slice(0, 10);
      return db.put("/cheques/" + key, ch).then(function () { B.cheques[key] = ch; return 1; });
    }
    if (it.type === "livre") {
      var ks = Object.keys(INV).filter(function (k) { var y = INV[k]; return y.type === "achat" && y.recu != 0 && !(+y.livre) && (it.all || (y.party === it.party && (!it.num || y.num === it.num))); });
      return Promise.all(ks.map(function (k) { var y = Object.assign({}, INV[k]); delete y.id; y.livre = 1; y.ldate = new Date().toISOString().slice(0, 10); return db.put("/invoices/" + k, y).then(function () { y.id = k; INV[k] = y; }); })).then(function () { return ks.length; });
    }
    if (it.type === "suivi" && it.t) { var s = E.uid(), v = { t: it.t + " (من Claude)", done: false, at: Date.now() }; return db.put("/suivis/" + s, v).then(function () { B.suivis[s] = v; return 1; }); }
    return Promise.resolve(0);
  }
  function readInbox() {
    if (!E.drive.ready()) return Promise.resolve();
    var fid;
    return folderId().then(function (f) { fid = f; return E.drive.findText(INBOX, fid); }).then(function (txt) {
      if (txt == null) return E.drive.saveText(INBOX, fid, JSON.stringify(TEMPLATE, null, 2), "application/json");
      var data; try { data = JSON.parse(txt); } catch (e) { return; }
      var items = (data && data.items) || []; if (!items.length) return;
      return db.get("/settings/claudeDone").then(function (done) {
        done = done || {}; var todo = items.filter(function (it) { return it && it.id && !done[String(it.id).replace(/[.#$\[\]\/]/g, "_")]; });
        if (!todo.length) return;
        var p = Promise.resolve(), ok = 0;
        todo.forEach(function (it) { p = p.then(function () { return apply(it); }).then(function (r) { ok += r || 0; return db.put("/settings/claudeDone/" + String(it.id).replace(/[.#$\[\]\/]/g, "_"), Date.now()); }).catch(function () {}); });
        return p.then(function () { if (window.renderAll) renderAll(); if (ok) { var m = document.createElement("div"); m.className = "card"; m.style.cssText = "position:fixed;bottom:90px;right:12px;left:12px;z-index:30;text-align:center"; m.textContent = "✓ أضفت " + ok + " عنصرا من محادثاتك مع Claude"; document.body.appendChild(m); setTimeout(function () { m.remove(); }, 5000); } });
      });
    }).catch(function () {});
  }
  // يتتبع كل حفظ في القاعدة لتحديث الملخص
  var wait = setInterval(function () {
    if (!(window.BANK && typeof INV !== "undefined" && window.db && db.put)) return;
    clearInterval(wait);
    var put = db.put, del = db.del;
    db.put = function () { var r = put.apply(db, arguments); schedule(); return r; };
    db.del = function () { var r = del.apply(db, arguments); schedule(); return r; };
    setTimeout(function () { readInbox().then(writeSummary); }, 4000);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) readInbox(); });
  }, 500);
  window.CLAUDE_BRIDGE = { writeSummary: writeSummary, readInbox: readInbox };
})();
