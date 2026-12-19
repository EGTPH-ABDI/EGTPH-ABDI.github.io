// ════════════════════════════════════════════════════════════
// egtph-company.js — معطيات المؤسسة (RC / NIF / NIS / NIN / ART / RIB / CNAS) والختم
// ════════════════════════════════════════════════════════════
// لا يحتوي هذا الملف أي رقم: المعطيات محفوظة في Firebase (egtph-apps/_company)
// ولا تُقرأ إلا بعد الدخول من لوحة التحكم (apps.html)، ثم تبقى على هذا الجهاز فقط:
//   • الأرقام في localStorage (egtph_company_v1)
//   • صورة الختم في IndexedDB (egtph_company) حتى لا تملأ مساحة البرامج
// تُمسح عند الخروج من اللوحة.
//
//   EGTPHCompany.get()          → {rc,nif,nis,nin,art,rib_bna,cnas}
//   EGTPHCompany.cachet()       → Promise<dataURL|''>
//   EGTPHCompany.fill(root)     → يملأ كل عنصر [data-eg="nif"] … وكل <img data-eg-cachet>
//   EGTPHCompany.onChange(fn)   → عند وصول معطيات جديدة (من اللوحة أو نافذة أخرى)
//   EGTPHCompany.save(obj) / clear()   (تستعملهما اللوحة فقط)
(function (g) {
  "use strict";
  var K = "egtph_company_v1", DBN = "egtph_company", subs = [], memCachet = null;
  function get() { try { return JSON.parse(localStorage.getItem(K)) || {}; } catch (e) { return {}; } }
  function idb() {
    return new Promise(function (res, rej) {
      if (!g.indexedDB) return rej(new Error("no idb"));
      var r = indexedDB.open(DBN, 1);
      r.onupgradeneeded = function () { r.result.createObjectStore("kv"); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
  }
  function idbDo(mode, fn) {
    return idb().then(function (d) {
      return new Promise(function (res) {
        var tx = d.transaction("kv", mode), st = tx.objectStore("kv"), q = fn(st);
        tx.oncomplete = function () { d.close(); res(q && q.result); };
        tx.onerror = tx.onabort = function () { d.close(); res(null); };
      });
    }).catch(function () { return null; });
  }
  function cachet() {
    if (memCachet !== null) return Promise.resolve(memCachet);
    return idbDo("readonly", function (st) { return st.get("cachet"); }).then(function (v) { memCachet = v || ""; return memCachet; });
  }
  function notify() { var c = get(); subs.forEach(function (fn) { try { fn(c); } catch (e) {} }); fill(); }
  function save(v) {
    if (!v || typeof v !== "object") return Promise.resolve(false);
    var o = {}, keys = ["rc", "nif", "nis", "nin", "art", "rib_bna", "cnas"];
    keys.forEach(function (k) { if (v[k] != null && String(v[k]).trim()) o[k] = String(v[k]).trim(); });
    // الختم أولاً ثم الأرقام: النوافذ الأخرى تُنبَّه بتغيّر الأرقام فتجد الختم جاهزاً
    var p = v.cachet && /^data:image\//.test(v.cachet)
      ? idbDo("readwrite", function (st) { return st.put(v.cachet, "cachet"); }).then(function () { memCachet = v.cachet; })
      : Promise.resolve();
    return p.then(function () {
      var prev = get(), same = JSON.stringify(prev) === JSON.stringify(o);
      if (!same) try { localStorage.setItem(K, JSON.stringify(o)); } catch (e) {}
      notify(); return true;
    });
  }
  function clear() {
    try { localStorage.removeItem(K); } catch (e) {}
    memCachet = "";
    return idbDo("readwrite", function (st) { return st.delete("cachet"); }).then(function () { notify(); });
  }
  function fill(root) {
    root = root || g.document;
    if (!root || !root.querySelectorAll) return;
    var c = get();
    var els = root.querySelectorAll("[data-eg]");
    for (var i = 0; i < els.length; i++) {
      var k = els[i].getAttribute("data-eg"), v = c[k] || "";
      if (els[i].getAttribute("data-eg-sfx") && v) v += els[i].getAttribute("data-eg-sfx");
      if (els[i].textContent !== v) els[i].textContent = v;
    }
    var imgs = root.querySelectorAll("img[data-eg-cachet]");
    if (imgs.length) cachet().then(function (src) {
      for (var j = 0; j < imgs.length; j++) {
        if (src) { if (imgs[j].getAttribute("src") !== src) imgs[j].src = src; imgs[j].style.visibility = ""; }
        else { imgs[j].removeAttribute("src"); imgs[j].style.visibility = "hidden"; }
      }
    });
  }
  function onChange(fn) { if (typeof fn === "function") subs.push(fn); }
  // نافذة أخرى (اللوحة) حدّثت المعطيات
  try {
    g.addEventListener("storage", function (e) { if (e.key === K || e.key === null) { memCachet = null; notify(); } });
  } catch (e) {}
  if (g.document) {
    if (g.document.readyState === "loading") g.document.addEventListener("DOMContentLoaded", function () { fill(); });
    else fill();
  }
  g.EGTPHCompany = { get: get, cachet: cachet, fill: fill, onChange: onChange, save: save, clear: clear };
})(window);
