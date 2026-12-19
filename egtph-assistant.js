/* EGTPH — «المساعد الذكي» المشترك في كل البرامج.
   زر صغير أسفل الصفحة يفتح نافذة: سؤال حر عن الصفحة، تلخيص، كشف الأخطاء والتناقضات، قراءة وثيقة مصوّرة.
   • قراءة فقط: لا يغيّر أي بيانات في البرنامج، يقترح فقط.
   • السرية: الطلبات تمر بخادم «المستشار» بوضع private (ذكاء Cloudflare وحده، لا Gemini ولا غيره)،
     والخادم يحجب البريد وأرقام الحسابات والهواتف قبل الإرسال. لا مفتاح هنا.
   • يحتاج جلسة المالك (نفس الدخول). حساب العرض لا يرى الزر.
   • إيقاف: localStorage.egtph_ai="0" */
(function () {
  "use strict";
  if (window.EGTPHAssistant) return;
  var BASE = (function () { try { return new URL(".", document.currentScript.src).href; } catch (e) { return "../"; } })();
  var SK = "egtph_auth_rh";

  function sess() { try { return JSON.parse(localStorage.getItem(SK)); } catch (e) { return null; } }
  function off() { try { return localStorage.getItem("egtph_ai") === "0"; } catch (e) { return false; } }
  function isViewer() {
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (/^egtph_auth_/.test(k)) { var s = JSON.parse(localStorage.getItem(k)); if (s && s.role === "viewer") return true; }
      }
    } catch (e) {}
    return false;
  }

  var aiP = null;
  function loadAI() {
    if (window.EGTPHAI) return Promise.resolve(window.EGTPHAI);
    if (!aiP) aiP = new Promise(function (res, rej) {
      var s = document.createElement("script"); s.src = BASE + "egtph-ai.js";
      s.onload = function () { window.EGTPHAI ? res(window.EGTPHAI) : rej(new Error("load")); };
      s.onerror = function () { aiP = null; rej(new Error("load")); };
      document.head.appendChild(s);
    });
    return aiP;
  }

  // نص الصفحة كما يراه المستخدم + قيم الحقول الظاهرة (دون كلمات السر)
  function pageText(host) {
    var t = (document.body.innerText || "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n");
    var f = [], els = document.querySelectorAll("input,textarea,select");
    for (var i = 0; i < els.length && f.length < 400; i++) {
      var e = els[i], ty = (e.type || "").toLowerCase();
      if (/password|hidden|file|checkbox|radio|submit|button/.test(ty) || !e.offsetParent || host.contains(e)) continue;
      var v = e.tagName === "SELECT" ? (e.options[e.selectedIndex] || {}).text : e.value;
      if (!v || String(v).length > 500) continue;
      var lb = e.getAttribute("aria-label") || e.placeholder || e.name || e.id || "حقل";
      f.push(lb + ": " + v);
    }
    var out = t + (f.length ? "\n\n[قيم الحقول]\n" + f.join("\n") : "");
    return out.length > 12000 ? out.slice(0, 12000) + "\n…[بقية الصفحة مقطوعة]" : out;
  }

  function appName() {
    var h = document.querySelector("h1,.title,header");
    return (document.title || (h && h.textContent) || location.pathname).trim().slice(0, 80);
  }

  var SYS = function () {
    return "أنت «مساعد EGTPH» داخل برنامج «" + appName() + "» لمؤسسة EGTPH ABDI YOUSSOUF ISLAM (أشغال عمومية وري، الشلف).\n" +
      "- أجب بالعربية، باختصار ووضوح، والدارجة الجزائرية مقبولة إن كتب بها المستخدم.\n" +
      "- اعتمد فقط على «بيانات الصفحة» المرفقة. إذا لم تجد المعلومة فيها قل ذلك صراحة. لا تخترع أرقاما ولا أسماء.\n" +
      "- اكتب المبالغ بصيغة 1.234.567,00 دون مسافات بين الأرقام.\n" +
      "- أنت تقترح فقط: لا تقل إنك عدّلت شيئا، فالتعديل يقوم به صاحب البرنامج بنفسه.";
  };
  var ACTIONS = {
    sum: "لخّص هذه الصفحة في نقاط قصيرة: ما الذي فيها، الأرقام المهمة، وما الذي ينتظر عملا.",
    err: "افحص بيانات هذه الصفحة وابحث عن الأخطاء والتناقضات: مجموع لا يطابق تفاصيله، تاريخ غير منطقي، رقم تعريف بطول خاطئ (NIF 15 رقما، NIS 15، RIB 20)، اسم مكتوب بطريقتين، خانة ضرورية فارغة، تكرار. " +
      "اذكر كل خطأ في سطر مع مكانه وسببه، وقدّر ثقتك (مؤكد / محتمل). إذا لم تجد شيئا قل ذلك."
  };

  function build() {
    var host = document.createElement("div");
    host.id = "egtph-assistant";
    host.setAttribute("data-noprint", "");
    var st = document.createElement("style");
    st.textContent = "@media print{#egtph-assistant{display:none!important}}";
    document.head.appendChild(st);
    var root = host.attachShadow({ mode: "open" });
    root.innerHTML =
      '<style>' +
      ':host{all:initial;font-family:system-ui,"Segoe UI",Tahoma,sans-serif}' +
      '.fab{position:fixed;left:14px;bottom:14px;z-index:2147483000;border:1px solid #222;background:#fff;color:#111;border-radius:22px;padding:8px 14px;font:600 14px system-ui;box-shadow:0 2px 8px rgba(0,0,0,.25);cursor:pointer}' +
      '.pn{position:fixed;left:14px;bottom:62px;z-index:2147483001;width:min(420px,calc(100vw - 28px));max-height:min(78vh,640px);display:none;flex-direction:column;background:#fff;color:#111;border:1px solid #222;border-radius:12px;box-shadow:0 6px 24px rgba(0,0,0,.3);direction:rtl;font:14px system-ui}' +
      '.pn.on{display:flex}.hd{display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-bottom:1px solid #ddd;font-weight:700}' +
      '.x{border:0;background:none;font-size:20px;cursor:pointer;line-height:1}.bd{padding:10px 12px;overflow:auto;flex:1}' +
      '.qs{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px}.qs button,.go,.cp{border:1px solid #444;background:#f4f4f4;color:#111;border-radius:16px;padding:5px 10px;font:13px system-ui;cursor:pointer}' +
      'textarea{width:100%;box-sizing:border-box;min-height:64px;border:1px solid #999;border-radius:8px;padding:8px;font:14px system-ui;direction:rtl;resize:vertical}' +
      '.row{display:flex;gap:6px;justify-content:space-between;align-items:center;margin-top:6px}.go{background:#111;color:#fff;border-color:#111}' +
      '.out{white-space:pre-wrap;line-height:1.6;margin-top:10px;border-top:1px dashed #bbb;padding-top:8px}.ms{color:#555;font-size:12px;margin-top:6px}' +
      'button:disabled{opacity:.5;cursor:wait}.ft{font-size:11px;color:#666;padding:6px 12px;border-top:1px solid #eee}' +
      '</style>' +
      '<button class="fab" type="button" title="المساعد الذكي">✦ مساعد</button>' +
      '<div class="pn" role="dialog" aria-label="المساعد الذكي">' +
      '<div class="hd"><span>✦ المساعد الذكي</span><button class="x" type="button" aria-label="إغلاق">×</button></div>' +
      '<div class="bd"><div class="qs">' +
      '<button type="button" data-a="sum">لخّص الصفحة</button>' +
      '<button type="button" data-a="err">اكتشف الأخطاء</button>' +
      '<button type="button" data-a="ocr">اقرأ وثيقة (صورة)</button>' +
      '</div><textarea placeholder="اسأل عن هذه الصفحة… مثلا: شحال المجموع؟ شكون ما خلصش؟"></textarea>' +
      '<div class="row"><button class="go" type="button">إرسال</button><button class="cp" type="button" style="display:none">نسخ الجواب</button></div>' +
      '<div class="ms"></div><div class="out"></div></div>' +
      '<div class="ft">يقترح فقط ولا يغيّر بياناتك. الإرسال سري عبر Cloudflare.</div>' +
      '<input type="file" accept="image/*" capture="environment" hidden></div>';
    document.body.appendChild(host);

    var $ = function (s) { return root.querySelector(s); };
    var pn = $(".pn"), ta = $("textarea"), out = $(".out"), ms = $(".ms"), cp = $(".cp"), file = $("input[type=file]");
    var busy = false;
    function setBusy(b, m) {
      busy = b; root.querySelectorAll(".qs button,.go").forEach(function (x) { x.disabled = b; });
      ms.textContent = m || "";
    }
    function show(t) { out.textContent = t || ""; cp.style.display = t ? "" : "none"; }
    function errMsg(e) {
      var m = String(e && e.message || e);
      if (m === "auth") return "الذكاء يحتاج دخول المالك. افتح البرامج من لوحة EGTPH بحساب المالك ثم أعد المحاولة.";
      if (m === "load" || /Failed to fetch|NetworkError|aborted/i.test(m)) return "تعذّر الاتصال بالخادم. تحقق من الإنترنت ثم أعد المحاولة.";
      if (m === "pdf") return "ملف PDF غير مقبول هنا، صوّر الوثيقة أو اختر صورة.";
      return m;
    }
    function run(prompt) {
      if (busy || !prompt) return;
      setBusy(true, "يفكّر…"); show("");
      loadAI().then(function (A) {
        if (!A.ready()) throw new Error("auth");
        return A.ask("بيانات الصفحة:\n" + pageText(host) + "\n\nالطلب:\n" + prompt, { system: SYS(), max: 2048, timeout: 90000 });
      }).then(function (r) {
        show((r && r.text || "").trim() || "لم يصل جواب.");
        setBusy(false, r && r.provider ? "أجاب: " + r.provider : "");
      }).catch(function (e) { setBusy(false, ""); show(errMsg(e)); });
    }
    function readDoc(f) {
      if (busy || !f) return;
      setBusy(true, "يقرأ الوثيقة…"); show("");
      loadAI().then(function (A) {
        if (!A.ready()) throw new Error("auth");
        return A.ocr(f, { timeout: 150000 });
      }).then(function (r) {
        var t = (r && r.text || "").trim();
        show(t || "لم يُقرأ أي نص.");
        setBusy(false, (r && r.check ? r.check : "") + (r && r.poor ? " — الصورة رديئة، يُستحسن إعادة التصوير" : ""));
      }).catch(function (e) { setBusy(false, ""); show(errMsg(e)); });
    }
    $(".fab").onclick = function () { pn.classList.toggle("on"); if (pn.classList.contains("on")) ta.focus(); };
    $(".x").onclick = function () { pn.classList.remove("on"); };
    $(".go").onclick = function () { run(ta.value.trim()); };
    ta.addEventListener("keydown", function (e) { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) run(ta.value.trim()); });
    root.querySelectorAll(".qs button").forEach(function (b) {
      b.onclick = function () { var a = b.getAttribute("data-a"); if (a === "ocr") file.click(); else run(ACTIONS[a]); };
    });
    file.onchange = function () { var f = file.files && file.files[0]; file.value = ""; readDoc(f); };
    cp.onclick = function () {
      var t = out.textContent; if (!t) return;
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { cp.textContent = "نُسخ"; setTimeout(function () { cp.textContent = "نسخ الجواب"; }, 1500); }, function () {});
    };
    return host;
  }

  var host = null;
  function sync() {
    var s = sess(), want = !off() && !isViewer() && !!(s && (s.idToken || s.refreshToken));
    if (want && !host) host = build();
    if (host) host.style.display = want ? "" : "none";
  }
  window.EGTPHAssistant = { sync: sync };
  function start() { sync(); setInterval(sync, 5000); window.addEventListener("storage", sync); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
