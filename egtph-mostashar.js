// ════════════════════════════════════════════════════════════
// egtph-mostashar.js — أدوات مشتركة لبرنامجي «المحاسبة والجباية» و«المستشار القانوني»
// ════════════════════════════════════════════════════════════
// • الدخول: كلمة سر واحدة تفتح قاعدة «ملف المؤسسة» (egtph-dossier) والخادم الذكي.
// • التخزين: Firebase Realtime Database (Spark) — فرع لكل برنامج، مع قواعد إضافية عند امتلاء الأولى.
// • الذكاء: خادم Cloudflare «المستشار» (Kanonix + Gemini/OpenRouter/Workers AI مجانا).
// يحتاج قبله: ../egtph-auth.js
(function (g) {
  "use strict";
  var API = "https://egtph-mostashar.egtph.workers.dev";
  var OWNER = "abdiyoucefislam@gmail.com";
  var MAIN = { app: "dossier", url: "https://egtph-dossier-default-rtdb.europe-west1.firebasedatabase.app", key: "AIzaSyCE1nUWBtJGr-dv0PtN65pI8MtWQE12TrM" };
  var RH = { app: "rh", key: "AIzaSyA7xH8pwmEjzIM98lE6C-GmK-cSrAvs9gc" };
  var CAP_MB = 900; // حد الأمان لكل قاعدة (الحد المجاني 1 Go)

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  // 1234567.5 → 1.234.567,50 (دون مسافات)
  function money(n) {
    n = Math.round((Number(n) || 0) * 100) / 100;
    var neg = n < 0; n = Math.abs(n);
    var p = n.toFixed(2).split("."), i = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return (neg ? "-" : "") + i + "," + p[1];
  }
  function num(s) { // يقبل 1.234.567,50 أو 1234567.50 أو 1 234 567,50
    if (typeof s === "number") return s;
    s = String(s || "").replace(/[^\d,.\-]/g, "");
    if (s.indexOf(",") >= 0) s = s.replace(/\./g, "").replace(",", ".");
    else if ((s.match(/\./g) || []).length > 1) s = s.replace(/\./g, "");
    return parseFloat(s) || 0;
  }

  // ───────── الدخول ─────────
  var ready = null;
  function init() {
    if (ready) return ready;
    ready = EGTPHAuth.init({ appId: MAIN.app, apiKey: MAIN.key, email: OWNER, also: [{ appId: RH.app, apiKey: RH.key }] })
      .then(function () { return EGTPHAuth.init({ appId: RH.app, apiKey: RH.key, email: OWNER }); })
      .catch(function (e) { ready = null; throw e; });
    return ready;
  }
  function tok(app) { return init().then(function () { return EGTPHAuth.getFreshToken(app); }).then(function (t) { return t || EGTPHAuth.getToken(app); }); }
  function viewer() { return EGTPHAuth.isViewer && EGTPHAuth.isViewer(MAIN.app); }

  // ───────── الخادم الذكي ─────────
  function api(path, body) {
    return tok(RH.app).then(function (t) {
      return fetch(API + path, { method: "POST", headers: { "Content-Type": "application/json", "Authorization": "Bearer " + t }, body: JSON.stringify(body) });
    }).then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.error || ("خطأ " + r.status)); return d; }); });
  }

  // ───────── قراءة مزدوجة مع تحقق، وثالثة عند الاختلاف ─────────
  // body: طلب /ai (json:true). opts.keys: الحقول التي تُقارن (أرقام، تواريخ، مبالغ)،
  // أو opts.sig(data): بصمة نصية للقراءة كلها (مثل أسطر الكشف). يرجع {data, providers, agree, conflicts, note}.
  var READERS = ["gemini", "openrouter", "cfai"];
  function normV(v) {
    if (v == null) return "";
    if (typeof v === "number") return String(Math.round(v * 100));
    var s = String(v).trim();
    if (/^-?[\d\s.,]+$/.test(s) && /\d/.test(s)) return String(Math.round(num(s) * 100));
    return s.replace(/[\s\-\/.]/g, "").toLowerCase();
  }
  function aiVerified(body, opts) {
    opts = opts || {};
    var reads = [], tried = 0;
    function sigOf(d) { return opts.sig ? opts.sig(d || {}) : (opts.keys || []).map(function (k) { return normV((d || {})[k]); }).join("|"); }
    function next() {
      if (tried >= READERS.length) return Promise.resolve(null);
      var who = READERS[tried++];
      if (opts.onStep) opts.onStep(reads.length + 1, who);
      return api("/ai", Object.assign({}, body, { only: who })).then(function (d) {
        if (!d || !d.data) throw new Error("قراءة فارغة");
        reads.push({ data: d.data, provider: d.provider || who }); return true;
      }).catch(function () { return next(); });
    }
    return next().then(function () { return next(); }).then(function () {
      if (!reads.length) throw new Error("تعذرت القراءة بكل الخدمات");
      if (reads.length === 1) return { data: reads[0].data, providers: [reads[0].provider], agree: false, conflicts: opts.keys || [], note: "⚠️ قراءة واحدة فقط (الخدمة الثانية غير متاحة) — راجع كل الحقول" };
      if (sigOf(reads[0].data) === sigOf(reads[1].data)) return { data: reads[0].data, providers: [reads[0].provider, reads[1].provider], agree: true, conflicts: [], note: "✓ قراءتان متطابقتان" };
      // اختلاف: قراءة ثالثة
      return next().then(function () {
        var P = reads.map(function (r) { return r.provider; });
        if (reads.length < 3) return { data: reads[0].data, providers: P, agree: false, conflicts: diffKeys(reads[0].data, reads[1].data), note: "⚠️ القراءتان مختلفتان والثالثة غير متاحة — راجع الحقول المعلَّمة" };
        if (opts.sig) { // أغلبية على القراءة كاملة
          var s = reads.map(function (r) { return sigOf(r.data); });
          var w = s[0] === s[2] ? 0 : s[1] === s[2] ? 1 : -1;
          if (w >= 0) return { data: reads[w].data, providers: P, agree: true, conflicts: [], note: "✓ اختلفت قراءتان، وحسمت الثالثة (" + reads[2].provider + ")" };
          return { data: reads[0].data, providers: P, agree: false, conflicts: ["*"], note: "⚠️ القراءات الثلاث مختلفة — راجع الأسطر يدويا مع الصورة" };
        }
        // أغلبية حقلا بحقل
        var out = Object.assign({}, reads[0].data), bad = [];
        (opts.keys || []).forEach(function (k) {
          var v = reads.map(function (r) { return normV(r.data[k]); });
          if (v[0] === v[1] || v[0] === v[2]) out[k] = reads[0].data[k];
          else if (v[1] === v[2]) out[k] = reads[1].data[k];
          else bad.push(k);
        });
        return { data: out, providers: P, agree: !bad.length, conflicts: bad, note: bad.length ? "⚠️ لم تتفق القراءات الثلاث على: " + bad.join("، ") : "✓ حُسم الاختلاف بالقراءة الثالثة (" + reads[2].provider + ")" };
      });
    });
    function diffKeys(a, b) { return (opts.keys || []).filter(function (k) { return normV(a[k]) !== normV(b[k]); }); }
  }

  // ───────── Google Drive (حفظ الوثائق في Drive حسابك، صلاحية drive.file فقط) ─────────
  var GCID = "809151770096-mq6ooqqjgrs2e9rkj25hljasv85nhug2.apps.googleusercontent.com";
  var drive = (function () {
    var KEYT = "egtph_drive_tok", tokc = null, gisP = null;
    function gis() {
      if (gisP) return gisP;
      return gisP = new Promise(function (res, rej) {
        if (g.google && g.google.accounts && g.google.accounts.oauth2) return res();
        var s = document.createElement("script"); s.src = "https://accounts.google.com/gsi/client"; s.async = true;
        s.onload = function () { res(); }; s.onerror = function () { gisP = null; rej(new Error("تعذر تحميل Google")); };
        document.head.appendChild(s);
      });
    }
    function saved() { try { var t = JSON.parse(localStorage.getItem(KEYT)); return t && t.exp > Date.now() + 60000 ? t.tok : null; } catch (e) { return null; } }
    // يجب أن تُستدعى من ضغطة زر (نافذة Google)
    function connect(silent) {
      return gis().then(function () {
        return new Promise(function (res, rej) {
          tokc = g.google.accounts.oauth2.initTokenClient({
            client_id: GCID, scope: "https://www.googleapis.com/auth/drive.file",
            callback: function (r) {
              if (r.error) return rej(new Error(r.error));
              try { localStorage.setItem(KEYT, JSON.stringify({ tok: r.access_token, exp: Date.now() + (r.expires_in || 3600) * 1000 })); localStorage.setItem(KEYT + "_ok", "1"); } catch (e) {}
              res(r.access_token);
            }
          });
          tokc.requestAccessToken({ prompt: silent ? "" : "consent" });
        });
      });
    }
    function token() { var t = saved(); if (t) return Promise.resolve(t); return Promise.reject(new Error("drive-not-connected")); }
    function linked() { try { return !!localStorage.getItem(KEYT + "_ok"); } catch (e) { return false; } }
    function req(method, url, body, headers) {
      return token().then(function (t) {
        return fetch(url, { method: method, headers: Object.assign({ Authorization: "Bearer " + t }, headers || {}), body: body });
      }).then(function (r) { if (r.status === 401) { try { localStorage.removeItem(KEYT); } catch (e) {} throw new Error("drive-not-connected"); } if (!r.ok) throw new Error("Drive " + r.status); return r.json(); });
    }
    function folder(name, parent) {
      var q = "name='" + name.replace(/'/g, "\\'") + "' and mimeType='application/vnd.google-apps.folder' and trashed=false" + (parent ? " and '" + parent + "' in parents" : "");
      return req("GET", "https://www.googleapis.com/drive/v3/files?fields=files(id,name)&q=" + encodeURIComponent(q)).then(function (d) {
        if (d.files && d.files.length) return d.files[0].id;
        return req("POST", "https://www.googleapis.com/drive/v3/files?fields=id", JSON.stringify({ name: name, mimeType: "application/vnd.google-apps.folder", parents: parent ? [parent] : undefined }), { "Content-Type": "application/json" }).then(function (f) { return f.id; });
      });
    }
    function dataToBlob(dataUrl) { var p = dataUrl.split(","), mime = p[0].match(/:(.*?);/)[1], b = atob(p[1]), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new Blob([u], { type: mime }); }
    // رفع ملف (Blob أو dataURL) → {id, link}
    function upload(fileOrData, name, folderId) {
      var blob = typeof fileOrData === "string" ? dataToBlob(fileOrData) : fileOrData;
      var meta = { name: name, parents: folderId ? [folderId] : undefined };
      var fd = new FormData();
      fd.append("metadata", new Blob([JSON.stringify(meta)], { type: "application/json" }));
      fd.append("file", blob);
      return req("POST", "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink", fd).then(function (f) { return { id: f.id, link: f.webViewLink }; });
    }
    // ملف نصي ثابت الاسم داخل مجلد: إنشاء أو تحديث (للربط مع Claude)
    function saveText(name, folderId, text, mime) {
      mime = mime || "text/plain";
      var q = "name='" + name.replace(/'/g, "\\'") + "' and trashed=false and '" + folderId + "' in parents";
      return req("GET", "https://www.googleapis.com/drive/v3/files?fields=files(id)&q=" + encodeURIComponent(q)).then(function (d) {
        var blob = new Blob([text], { type: mime + ";charset=utf-8" });
        if (d.files && d.files.length) return req("PATCH", "https://www.googleapis.com/upload/drive/v3/files/" + d.files[0].id + "?uploadType=media&fields=id", blob, { "Content-Type": mime + ";charset=utf-8" });
        return upload(blob, name, folderId);
      }).then(function (f) { return f.id; });
    }
    function findText(name, folderId) {
      var q = "name='" + name.replace(/'/g, "\\'") + "' and trashed=false and '" + folderId + "' in parents";
      return req("GET", "https://www.googleapis.com/drive/v3/files?fields=files(id)&q=" + encodeURIComponent(q)).then(function (d) {
        if (!d.files || !d.files.length) return null;
        return token().then(function (t) { return fetch("https://www.googleapis.com/drive/v3/files/" + d.files[0].id + "?alt=media", { headers: { Authorization: "Bearer " + t } }); }).then(function (r) { return r.ok ? r.text() : null; });
      });
    }
    return { connect: connect, token: token, linked: linked, folder: folder, upload: upload, saveText: saveText, findText: findText, ready: function () { return !!saved(); } };
  })();
  // اسم موحد: «التاريخ — الطرف — الوثيقة — المبلغ»
  function docName(date, party, what, amount, ext) {
    return [date || new Date().toISOString().slice(0, 10), party || "—", what || "وثيقة", amount ? money(amount) : ""].filter(Boolean).join(" — ").replace(/[\\/:*?"<>|]/g, "-").slice(0, 150) + (ext || "");
  }
  // حفظ وثيقة: Drive إن كان مربوطا، وإلا Firebase (يُنقل لاحقا)
  function storeDoc(db, id, file, pages, name, folderName) {
    if (!drive.ready()) return saveFile(db, id, pages).then(function (f) { f.pendingDrive = true; return f; });
    var fkey = "/settings/driveFolders/" + String(folderName).replace(/[.#$\[\]\/]/g, "_");
    return db.get(fkey).then(function (fid) {
      return fid || drive.folder(folderName).then(function (nid) { return db.put(fkey, nid).then(function () { return nid; }); });
    }).then(function (fid) {
      var ext = file && /pdf$/i.test(file.type || file.name || "") ? ".pdf" : ".jpg";
      return drive.upload(file && ext === ".pdf" ? file : pages[0].data, name + ext, fid);
    }).then(function (r) { return { drive: r.id, link: r.link, pages: pages.length }; })
      .catch(function () { return saveFile(db, id, pages).then(function (f) { f.pendingDrive = true; return f; }); });
  }

  // ───────── قاعدة البيانات (متعددة القواعد) ─────────
  // root: فرع البرنامج، مثل "/egtph/compta". الفهرس والإعدادات في القاعدة الرئيسية.
  function DB(root) {
    var self = { root: root, bases: [MAIN], usage: {} };
    function cfg(i) { return self.bases[i] || MAIN; }
    function req(i, path, method, val) {
      var b = cfg(i);
      return tok(b.app).then(function (t) {
        var u = b.url + root + path + ".json?auth=" + encodeURIComponent(t) + (method && method !== "GET" ? "&print=silent" : "");
        var o = { method: method || "GET", cache: "no-store" };
        if (val !== undefined) { o.headers = { "Content-Type": "application/json" }; o.body = JSON.stringify(val); }
        return fetch(u, o);
      }).then(function (r) {
        if (!r.ok) throw new Error((method || "GET") + " " + r.status + (r.status === 401 ? " — صلاحيات القاعدة ترفض هذا الفرع" : ""));
        return method && method !== "GET" ? true : r.json();
      });
    }
    self.get = function (path, i) { return req(i || 0, path, "GET"); };
    self.put = function (path, val, i) { if (viewer()) return Promise.reject(new Error("حساب عرض فقط")); return req(i || 0, path, "PUT", val); };
    self.patch = function (path, val, i) { if (viewer()) return Promise.reject(new Error("حساب عرض فقط")); return req(i || 0, path, "PATCH", val); };
    self.del = function (path, i) { if (viewer()) return Promise.reject(new Error("حساب عرض فقط")); return req(i || 0, path, "DELETE"); };
    // تحميل قائمة القواعد الإضافية من الإعدادات
    self.load = function () {
      return self.get("/settings").then(function (s) {
        s = s || {};
        var extra = (s.bases || []).filter(function (b) { return b && b.url && b.key; });
        self.bases = [MAIN].concat(extra.map(function (b, i) { return { app: root.replace(/\W/g, "_") + "_b" + (i + 1), url: b.url, key: b.key, label: b.label }; }));
        self.usage = s.usage || {};
        return Promise.all(self.bases.slice(1).map(function (b) { return EGTPHAuth.init({ appId: b.app, apiKey: b.key, email: OWNER }).catch(function () {}); }));
      }).then(function () { return self; });
    };
    // القاعدة التي تُكتب فيها البيانات الجديدة: أول قاعدة لم تبلغ الحد
    self.target = function () {
      for (var i = 0; i < self.bases.length; i++) if ((self.usage[i] || 0) < CAP_MB * 1048576) return i;
      return self.bases.length - 1;
    };
    self.addUsage = function (i, bytes) {
      self.usage[i] = (self.usage[i] || 0) + bytes;
      return self.put("/settings/usage/" + i, self.usage[i]).catch(function () {});
    };
    self.addBase = function (url, key) {
      url = String(url).trim().replace(/\/+$/, "");
      return self.get("/settings").then(function (s) {
        s = s || {}; var list = s.bases || [];
        list.push({ url: url, key: String(key).trim(), label: url.replace(/^https:\/\/|-default-rtdb.*$/g, "") });
        return self.put("/settings/bases", list);
      }).then(self.load);
    };
    self.usageMB = function () { var t = 0; for (var k in self.usage) t += self.usage[k]; return t / 1048576; };
    return self;
  }

  // ───────── الملفات: ضغط صفحة بصفحة + نسخة محلية IndexedDB ─────────
  var idb = null;
  function store() {
    if (idb) return idb;
    idb = new Promise(function (res, rej) {
      var r = indexedDB.open("egtph_mostashar_files", 1);
      r.onupgradeneeded = function () { r.result.createObjectStore("f"); };
      r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); };
    });
    return idb;
  }
  function cacheGet(k) { return store().then(function (d) { return new Promise(function (res) { var q = d.transaction("f").objectStore("f").get(k); q.onsuccess = function () { res(q.result); }; q.onerror = function () { res(null); }; }); }).catch(function () { return null; }); }
  function cacheSet(k, v) { return store().then(function (d) { return new Promise(function (res) { var t = d.transaction("f", "readwrite"); t.objectStore("f").put(v, k); t.oncomplete = res; t.onerror = res; }); }).catch(function () {}); }

  function loadImage(src) { return new Promise(function (res, rej) { var im = new Image(); im.onload = function () { res(im); }; im.onerror = rej; im.src = src; }); }
  function shrink(im, max, q) {
    var k = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement("canvas");
    c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
    var x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", q);
  }
  var _pdf = null;
  function pdfjs() {
    if (_pdf) return _pdf;
    return _pdf = new Promise(function (res, rej) {
      if (g.pdfjsLib) return res(g.pdfjsLib);
      var s = document.createElement("script"); s.src = "../vendor/pdfjs/pdf.min.js";
      s.onload = function () { g.pdfjsLib.GlobalWorkerOptions.workerSrc = new URL("../vendor/pdfjs/pdf.worker.min.js", location.href).href; res(g.pdfjsLib); };
      s.onerror = function () { _pdf = null; rej(new Error("تعذر تحميل قارئ PDF")); };
      document.head.appendChild(s);
    });
  }
  // ملف (صورة أو PDF) → صفحات JPEG مضغوطة [{data:"data:image/jpeg;base64,…"}]
  function filePages(file, maxPages) {
    maxPages = maxPages || 6;
    if (/pdf$/i.test(file.type) || /\.pdf$/i.test(file.name)) {
      return file.arrayBuffer().then(function (buf) { return pdfjs().then(function (L) { return L.getDocument({ data: buf }).promise; }); })
        .then(function (doc) {
          var out = [], n = Math.min(doc.numPages, maxPages), p = Promise.resolve();
          for (var i = 1; i <= n; i++) (function (i) {
            p = p.then(function () { return doc.getPage(i); }).then(function (pg) {
              var vp = pg.getViewport({ scale: 1 }), sc = Math.min(2, 1600 / Math.max(vp.width, vp.height)), v = pg.getViewport({ scale: sc });
              var c = document.createElement("canvas"); c.width = v.width; c.height = v.height;
              return pg.render({ canvasContext: c.getContext("2d"), viewport: v }).promise.then(function () { out.push({ data: c.toDataURL("image/jpeg", 0.78) }); });
            });
          })(i);
          return p.then(function () { return out; });
        });
    }
    return new Promise(function (res, rej) { var fr = new FileReader(); fr.onload = function () { res(fr.result); }; fr.onerror = rej; fr.readAsDataURL(file); })
      .then(loadImage).then(function (im) { return [{ data: shrink(im, 1600, 0.78) }]; });
  }
  function thumbOf(dataUrl) { return loadImage(dataUrl).then(function (im) { return shrink(im, 220, 0.6); }); }
  // حفظ صفحات ملف في Firebase (صفحة بصفحة) + نسخة محلية
  function saveFile(db, id, pages) {
    var i = db.target(), bytes = 0;
    var p = Promise.resolve();
    pages.forEach(function (pg, n) {
      bytes += pg.data.length;
      p = p.then(function () { return db.put("/files/" + id + "/p" + n, pg.data, i); }).then(function () { return cacheSet(db.root + id + "/" + n, pg.data); });
    });
    return p.then(function () { return db.addUsage(i, bytes); }).then(function () { return { base: i, pages: pages.length }; });
  }
  function loadFile(db, id, meta) {
    var n = (meta && meta.pages) || 1, base = (meta && meta.base) || 0, out = [], p = Promise.resolve();
    for (var k = 0; k < n; k++) (function (k) {
      p = p.then(function () { return cacheGet(db.root + id + "/" + k); }).then(function (c) {
        if (c) return out.push(c);
        return db.get("/files/" + id + "/p" + k, base).then(function (d) { if (d) { out.push(d); cacheSet(db.root + id + "/" + k, d); } });
      });
    })(k);
    return p.then(function () { return out; });
  }

  // ───────── ماركداون آمن ─────────
  function md(t) {
    var lines = esc(t).split("\n"), out = [], list = null, quote = [];
    function inl(s) { return s.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`([^`]+)`/g, "<code>$1</code>"); }
    function flushQ() { if (quote.length) { out.push("<blockquote>" + quote.join("\n") + "</blockquote>"); quote = []; } }
    function close() { if (list) { out.push("</" + list + ">"); list = null; } flushQ(); }
    lines.forEach(function (l) {
      var m;
      if (/^\|.*\|\s*$/.test(l)) { // جدول
        if (/^\|[\s:\-|]+\|\s*$/.test(l)) return;
        if (list !== "table") { close(); out.push("<table>"); list = "table"; }
        out.push("<tr>" + l.trim().slice(1, -1).split("|").map(function (c) { return "<td>" + inl(c.trim()) + "</td>"; }).join("") + "</tr>"); return;
      }
      if (list === "table") { out.push("</table>"); list = null; }
      if (/^&gt;\s?/.test(l)) { if (list) { out.push("</" + list + ">"); list = null; } quote.push(l.replace(/^&gt;\s?/, "")); return; }
      flushQ();
      if ((m = l.match(/^#{1,6}\s+(.*)/))) { close(); out.push("<h3>" + inl(m[1]) + "</h3>"); return; }
      if ((m = l.match(/^\s*[-*•]\s+(.*)/))) { if (list !== "ul") { close(); out.push("<ul>"); list = "ul"; } out.push("<li>" + inl(m[1]) + "</li>"); return; }
      if ((m = l.match(/^\s*\d+[.)]\s+(.*)/))) { if (list !== "ol") { close(); out.push("<ol>"); list = "ol"; } out.push("<li>" + inl(m[1]) + "</li>"); return; }
      if (!l.trim()) { close(); out.push("<br>"); return; }
      close(); out.push(inl(l) + "<br>");
    });
    close(); return out.join("");
  }

  // ───────── واجهة الدردشة (تُركّب داخل عنصر) ─────────
  // opts: {mode:"law"|"compta", key:"…", examples:[…], title, intro}
  function chat(el, opts) {
    var KEY = "egtph_chat_" + opts.key, S, busy = false, img = null, pendingFiles = [], waitText = "";
    try { S = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { S = {}; }
    S.convs = S.convs || [];
    el.classList.add("egm-chat");
    el.innerHTML = '<div class="egm-bar"><button data-a="new">+ محادثة جديدة</button><select data-a="pick"></select></div><div class="egm-log"></div>' +
      '<div class="egm-att"><img alt=""><span>صورة مرفقة</span><button data-a="x">حذف</button></div>' +
      '<div class="egm-row"><button class="egm-i" data-a="cam" title="صورة">📷</button><textarea rows="1" placeholder="اكتب سؤالك…"></textarea><button class="egm-i egm-send" data-a="send">↑</button></div><input type="file" accept="image/*,application/pdf" hidden>';
    var log = el.querySelector(".egm-log"), ta = el.querySelector("textarea"), file = el.querySelector("input[type=file]"), att = el.querySelector(".egm-att"), pick = el.querySelector("select");
    var dirty = {}, timer = null;
    function save(cid) {
      try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { S.convs = S.convs.slice(0, 10); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (_) {} }
      // المزامنة مع Firebase (نفس قاعدة البرنامج)
      if (!opts.db) return;
      var c = cid ? S.convs.find(function (x) { return x.id === cid; }) : S.convs.find(function (x) { return x.id === S.cur; });
      if (c) dirty[c.id] = 1;
      clearTimeout(timer);
      timer = setTimeout(function () {
        Object.keys(dirty).forEach(function (id) {
          var cv = S.convs.find(function (x) { return x.id === id; }); delete dirty[id]; if (!cv || !cv.msgs.length) return;
          var clean = { id: cv.id, title: cv.title, at: cv.at || Date.now(), msgs: cv.msgs.map(function (m) { var o = { role: m.role, content: m.content }; if (m.thumb) o.thumb = m.thumb; if (m.provider) o.provider = m.provider; if (m.sources) o.sources = m.sources; if (m.error) o.error = true; if (m.html) o.html = m.html; if (m.acts) o.acts = m.acts; return o; }) };
          opts.db.put("/chats/" + id, clean).catch(function () { dirty[id] = 1; });
        });
      }, 800);
    }
    function sync() {
      if (!opts.db) return;
      opts.db.get("/chats").then(function (r) {
        if (!r) { S.convs.forEach(function (c) { if (c.msgs.length) save(c.id); }); return; }
        Object.keys(r).forEach(function (k) {
          var rc = r[k], lc = S.convs.find(function (x) { return x.id === k; });
          if (!lc) S.convs.push(rc); else if ((rc.at || 0) > (lc.at || 0) || rc.msgs.length > lc.msgs.length) Object.assign(lc, rc);
        });
        S.convs.forEach(function (c) { if (!r[c.id] && c.msgs.length) save(c.id); });
        S.convs.sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
        try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {}
        if (!busy) { scrollMode = "keep"; render(); }
      }).catch(function () {});
    }
    function cur() { var c = S.convs.find(function (x) { return x.id === S.cur; }); if (!c) { c = { id: uid(), title: "محادثة جديدة", msgs: [], at: Date.now() }; S.convs.unshift(c); S.cur = c.id; } return c; }
    var scrollMode = "bottom";
    function render() {
      var prevTop = log.scrollTop, mode = scrollMode; scrollMode = "bottom";
      pick.innerHTML = '<option value="">— المحادثات السابقة (' + S.convs.length + ') —</option>' + S.convs.map(function (c) { return '<option value="' + c.id + '"' + (c.id === S.cur ? " selected" : "") + '>' + esc(c.title) + '</option>'; }).join("");
      var c = S.convs.find(function (x) { return x.id === S.cur; });
      if (!c || !c.msgs.length) {
        log.innerHTML = '<div class="egm-empty"><b>' + esc(opts.title) + '</b><div>' + esc(opts.intro || "") + '</div>' + (opts.examples || []).map(function (e) { return '<button class="egm-ex">' + esc(e) + '</button>'; }).join("") + '</div>';
        log.querySelectorAll(".egm-ex").forEach(function (b) { b.onclick = function () { ta.value = b.textContent; send(); }; });
        return;
      }
      log.innerHTML = c.msgs.map(function (m, i) {
        if (m.role === "user") return '<div class="egm-m egm-me">' + (m.thumb ? '<img src="' + m.thumb + '" alt="">' : "") + esc(m.content).replace(/\n/g, "<br>") + '</div>';
        var meta = "";
        if (m.sources && m.sources.length) meta += '<div class="egm-meta"><b>المصادر:</b><br>' + m.sources.map(function (s) { return '[' + s.n + '] <a href="' + esc(s.url || "#") + '" target="_blank" rel="noopener">' + esc(s.title) + ' — المادة ' + esc(s.article) + '</a>'; }).join("<br>") + '</div>';
        if (m.provider) meta += '<div class="egm-meta">أجاب: ' + esc(m.provider) + '</div>';
        var acts = (m.acts || []).map(function (a) { return '<button data-act="' + esc(a.a) + '" data-arg="' + esc(a.arg || "") + '">' + esc(a.t) + "</button>"; }).join("");
        return '<div class="egm-m egm-bot">' + (m.error ? '<b>⚠️ ' + esc(m.content) + '</b>' : (m.html || md(m.content))) + meta + '<div class="egm-tools">' + acts + '<button data-c="' + i + '">نسخ</button>' + (m.error ? '<button data-r="1">إعادة</button>' : "") + '</div></div>';
      }).join("") + (busy ? '<div class="egm-wait">' + esc(waitText || "● ● ● أبحث في الجريدة الرسمية وأحضّر الإجابة…") + '</div>' : "");
      log.querySelectorAll("[data-c]").forEach(function (b) { b.onclick = function () { var t = c.msgs[+b.dataset.c].content; (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { b.textContent = "✓"; }, function () { prompt("انسخ:", t); }); }; });
      log.querySelectorAll("[data-act]").forEach(function (b) { b.onclick = function () { if (opts.onAction) opts.onAction(b.dataset.act, b.dataset.arg); }; });
      log.querySelectorAll("[data-r]").forEach(function (b) { b.onclick = function () { c.msgs.pop(); go(c); }; });
      // التمرير: أثناء الانتظار ← الأسفل؛ عند وصول الجواب ← بداية سؤالي ثم الجواب تحته (لا قفز إلى الأعلى)
      if (mode === "keep") log.scrollTop = prevTop;
      else if (mode === "answer") { var me = log.querySelectorAll(".egm-me"), q = me[me.length - 1]; log.scrollTop = q ? log.scrollTop + q.getBoundingClientRect().top - log.getBoundingClientRect().top - 8 : log.scrollHeight; }
      else log.scrollTop = log.scrollHeight;
      if (window.scrollY) window.scrollTo(0, 0);
    }
    function go(c) {
      busy = true; save(); render();
      var last = c.msgs[c.msgs.length - 1];
      var body = { mode: opts.mode, messages: c.msgs.filter(function (m) { return !m.error; }).map(function (m) { return { role: m.role, content: m.content }; }) };
      if (opts.context) { try { var ctx = opts.context(); if (ctx) { var lm = body.messages[body.messages.length - 1]; lm.content = "【معطيات برنامج EGTPH الحالية — استعملها للإجابة عن أسئلتي حول بياناتي، ولا تقل إنك لا تصل إليها】\n" + ctx + "\n【نهاية المعطيات】\n\nسؤالي: " + lm.content; } } catch (e) {} }
      if (last && last.image) body.image = last.image;
      var files = pendingFiles; pendingFiles = [];
      var step = function (t) { waitText = t; render(); };
      (opts.handler ? Promise.resolve(opts.handler(last ? last.content : "", files, c, step)) : Promise.resolve(null)).then(function (h) {
        if (h) return h;
        step("● ● ● أبحث وأحضّر الإجابة…");
        return api("/chat", body).then(function (d) { return { content: d.answer, provider: d.provider, sources: d.sources }; });
      }).then(function (d) {
        c.msgs.forEach(function (x) { delete x.image; });
        c.msgs.push({ role: "assistant", content: d.content, html: d.html, provider: d.provider, sources: d.sources, acts: d.acts });
      }).catch(function (e) { c.msgs.push({ role: "assistant", content: e.message || "تعذر الاتصال", error: true }); })
        .then(function () { busy = false; waitText = ""; c.at = Date.now(); save(c.id); scrollMode = "answer"; render(); });
    }
    function send(text) {
      text = (text != null ? text : ta.value).trim();
      if (busy || (!text && !img && !pendingFiles.length)) return;
      var c = cur(), m = { role: "user", content: text || (opts.handler ? "📎 " + pendingFiles.map(function (f) { return f.name; }).join("، ") : "اقرأ هذه الوثيقة وأعطني التحليل.") };
      if (opts.handler && pendingFiles.length) { m.thumb = img && img.thumb; img = null; }
      if (img) { m.image = { mime: "image/jpeg", data: img.data }; m.thumb = img.thumb; }
      c.msgs.push(m); if (c.title === "محادثة جديدة") c.title = m.content.slice(0, 50); c.at = Date.now();
      ta.value = ""; img = null; att.style.display = "none"; go(c);
    }
    el.querySelector("[data-a=send]").onclick = function () { send(); };
    el.querySelector("[data-a=new]").onclick = function () { S.cur = null; save(); render(); };
    el.querySelector("[data-a=cam]").onclick = function () { file.click(); };
    el.querySelector("[data-a=x]").onclick = function () { img = null; pendingFiles = []; att.style.display = "none"; };
    pick.onchange = function () { if (pick.value) { S.cur = pick.value; save(); render(); } };
    ta.addEventListener("input", function () { ta.style.height = "auto"; ta.style.height = Math.min(150, ta.scrollHeight) + "px"; });
    if (opts.handler) file.multiple = true;
    file.onchange = function () {
      if (opts.handler) {
        pendingFiles = [].slice.call(file.files); file.value = ""; if (!pendingFiles.length) return;
        att.querySelector("span").textContent = pendingFiles.length + " ملف مرفق";
        filePages(pendingFiles[0], 1).then(function (pg) { return thumbOf(pg[0].data); }).then(function (t) { img = { thumb: t }; att.querySelector("img").src = t; att.style.display = "flex"; }).catch(function () { att.style.display = "flex"; });
        return;
      }
      var f = file.files[0]; file.value = ""; if (!f) return;
      filePages(f, 1).then(function (pages) { return thumbOf(pages[0].data).then(function (t) { img = { data: pages[0].data.split(",")[1], thumb: t }; att.querySelector("img").src = t; att.style.display = "flex"; }); })
        .catch(function (e) { alert(e.message); });
    };
    render(); sync();
    return { ask: function (text, image) { if (image) img = image; send(text); }, say: function (html, acts) { var c = cur(); c.msgs.push({ role: "assistant", content: html.replace(/<[^>]+>/g, " "), html: html, acts: acts }); c.at = Date.now(); save(c.id); render(); }, render: render };
  }

  var CSS = '.egm-chat{display:flex;flex-direction:column;height:100%;min-height:0}.egm-bar{display:flex;gap:6px;padding:6px 0}.egm-bar button,.egm-bar select{border:1px solid #111;background:#fff;border-radius:10px;padding:6px 8px;font:inherit;font-size:13px}.egm-bar select{flex:1;min-width:0}' +
    '.egm-log{flex:1;overflow-y:auto;display:flex;flex-direction:column;gap:10px;padding:6px 2px}.egm-m{max-width:94%;padding:9px 12px;border-radius:14px;line-height:1.75;font-size:15px;word-wrap:break-word}.egm-me{align-self:flex-start;background:#111;color:#fff}.egm-me img{max-width:140px;border-radius:8px;display:block;margin-bottom:6px}' +
    '.egm-bot{align-self:flex-end;background:#fff;border:1px solid #ccc}.egm-bot h3{font-size:16px;margin:8px 0 4px}.egm-bot ul,.egm-bot ol{margin:4px 0;padding-right:20px}.egm-bot blockquote{margin:6px 0;padding:6px 10px;border-right:4px solid #111;background:#f4f4f4;white-space:pre-wrap}.egm-bot table{border-collapse:collapse;margin:6px 0;font-size:13px}.egm-bot td{border:1px solid #999;padding:3px 6px}' +
    '.egm-meta{font-size:12px;color:#444;margin-top:6px;border-top:1px dashed #bbb;padding-top:5px}.egm-meta a{color:#111}.egm-tools{margin-top:5px}.egm-tools button{border:1px solid #111;background:#fff;border-radius:8px;padding:2px 9px;font:inherit;font-size:12px;margin-left:4px}' +
    '.egm-wait{align-self:flex-end;font-size:13px;color:#444}.egm-empty{margin:auto;text-align:center;max-width:430px;color:#333;line-height:1.7}.egm-empty b{display:block;font-size:18px;margin-bottom:4px}.egm-ex{display:block;width:100%;margin-top:6px;border:1px solid #111;background:#fff;border-radius:10px;padding:8px;font:inherit;font-size:14px;text-align:right}' +
    '.egm-att{display:none;align-items:center;gap:8px;font-size:13px;padding:4px 0}.egm-att img{height:44px;border:1px solid #111;border-radius:6px}.egm-att button{border:1px solid #111;background:#fff;border-radius:8px;font:inherit;font-size:12px}' +
    '.egm-row{display:flex;gap:6px;align-items:flex-end;padding-top:6px}.egm-row textarea{flex:1;resize:none;border:2px solid #111;border-radius:12px;padding:8px 10px;font:inherit;font-size:16px;min-height:44px;max-height:150px}.egm-i{width:44px;height:44px;border:2px solid #111;border-radius:12px;background:#fff;font-size:18px;flex:none}.egm-send{background:#111;color:#fff}';
  var st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
  (function () { var me = document.currentScript && document.currentScript.src; var l = document.createElement("link"); l.rel = "stylesheet"; l.href = (me ? new URL("egtph-pro.css?v=20261201b", me) : new URL("../egtph-pro.css", location.href)).href; document.head.appendChild(l); var m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = "#111111"; var u = document.createElement("script"); u.src = (me ? new URL("egtph-ui.js?v=20261201b", me) : new URL("../egtph-ui.js", location.href)).href; document.head.appendChild(u); if (window.top !== window) document.documentElement.classList.add("inframe"); })();

  g.EGM = { API: API, init: init, tok: tok, api: api, DB: DB, viewer: viewer, esc: esc, uid: uid, money: money, num: num, md: md, chat: chat, aiVerified: aiVerified, drive: drive, docName: docName, storeDoc: storeDoc, filePages: filePages, thumbOf: thumbOf, saveFile: saveFile, loadFile: loadFile };
})(window);
