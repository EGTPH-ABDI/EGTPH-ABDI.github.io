/* EGTPH — «المساعد الذكي» المشترك في كل البرامج.
   فقاعة عائمة (مثل فقاعات ماسنجر) تفتح محادثة: سؤال حر عن الصفحة، تلخيص، كشف الأخطاء والتناقضات، قراءة وثيقة مصوّرة.
   • المكان: يرتفع وحده فوق أزرار البرنامج الثابتة (شريط التنقل، زر +)، وتُسحب بالإصبع إلى أي مكان (تلتصق بأقرب حافة ويُحفظ مكانها)،
     وسحبها إلى × أسفل الشاشة يخفيها حتى فتح البرنامج من جديد.
   • اللون: لون البرنامج نفسه (يُقرأ من متغيراته، فيتبع تغيير المظهر)، ونافذة داكنة في البرامج الداكنة.
   • قراءة فقط: لا يغيّر أي بيانات في البرنامج، يقترح فقط.
   • السرية: الطلبات تمر بخادم «المستشار» بوضع private (ذكاء Cloudflare وحده، لا Gemini ولا غيره)،
     والخادم يحجب البريد وأرقام الحسابات والهواتف قبل الإرسال. لا مفتاح هنا.
   • يحتاج جلسة المالك (نفس الدخول). حساب العرض لا يرى الزر.
   • إيقاف: localStorage.egtph_ai="0" */
(function () {
  "use strict";
  if (window.EGTPHAssistant) return;
  var BASE = (function () { try { return new URL(".", document.currentScript.src).href; } catch (e) { return "../"; } })();
  var SK = "egtph_auth_rh", PK = "egtph_assist_pos", OWNER = "abdiyoucefislam@gmail.com";
  var TOUCH = (function () { try { return matchMedia("(pointer:coarse)").matches; } catch (e) { return false; } })();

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
      var s = document.createElement("script"); s.src = BASE + "egtph-ai.js?v=20261219c";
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
      "- إذا كانت الرسالة تحية أو كلاما عاديا، رد بجملة ودية قصيرة واعرض المساعدة، دون تلخيص الصفحة.\n" +
      "- في أي سؤال عن معطيات البرنامج اعتمد فقط على «بيانات الصفحة» المرفقة. إذا لم تجد المعلومة فيها قل ذلك صراحة. لا تخترع أرقاما ولا أسماء.\n" +
      "- اكتب المبالغ بصيغة 1.234.567,00 دون مسافات بين الأرقام.\n" +
      "- استعمل جملا أو قوائم قصيرة، ولا تستعمل الجداول.\n" +
      "- أنت تقترح فقط: لا تقل إنك عدّلت شيئا، فالتعديل يقوم به صاحب البرنامج بنفسه.";
  };
  var ACTIONS = {
    sum: ["لخّص هذه الصفحة", "لخّص هذه الصفحة في نقاط قصيرة: ما الذي فيها، الأرقام المهمة، وما الذي ينتظر عملا."],
    err: ["ابحث عن الأخطاء", "افحص بيانات هذه الصفحة وابحث عن الأخطاء والتناقضات: مجموع لا يطابق تفاصيله، تاريخ غير منطقي، رقم تعريف بطول خاطئ (NIF 15 رقما، NIS 15، RIB 20)، اسم مكتوب بطريقتين، خانة ضرورية فارغة، تكرار. " +
      "اذكر كل خطأ في سطر مع مكانه وسببه، وقدّر ثقتك (مؤكد / محتمل). إذا لم تجد شيئا قل ذلك."]
  };

  // ── عرض الجواب: عريض، عناوين، قوائم. النص يُهرَّب أولاً فلا يُنفَّذ أي HTML قادم من الخادم ──
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  // المبالغ بمسافات تظهر معكوسة داخل النص العربي ← نقاط
  function money(s) { return String(s).replace(/(^|[^\d.,])(\d{1,3}(?:[ \u00a0\u202f]\d{3})+,\d{2})(?!\d)/g, function (m, a, n) { return a + n.replace(/[ \u00a0\u202f]/g, "."); }); }
  function md(t) {
    var out = "", list = "";
    function close() { if (list) { out += "</" + list + ">"; list = ""; } }
    function inl(s) { return esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`([^`]+)`/g, "$1"); }
    String(t).split(/\r?\n/).forEach(function (l) {
      var m;
      if (!l.trim()) return close();
      if ((m = /^\s*(?:[-*•])\s+(.*)/.exec(l))) { if (list !== "ul") { close(); out += "<ul>"; list = "ul"; } out += "<li>" + inl(m[1]) + "</li>"; return; }
      if ((m = /^\s*(\d{1,2})[.)-]\s+(.*)/.exec(l))) { if (list !== "ol") { close(); out += '<ol start="' + m[1] + '">'; list = "ol"; } out += "<li>" + inl(m[2]) + "</li>"; return; }
      close();
      if ((m = /^\s*#{1,6}\s+(.*)/.exec(l))) out += "<p><b>" + inl(m[1].replace(/\*\*/g, "")) + "</b></p>";
      else out += "<p>" + inl(l) + "</p>";
    });
    close();
    return out;
  }

  var I = function (d) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + "</svg>"; };
  var IC = {
    bot: I('<path d="M20 11.5a7.5 7.5 0 0 1-11 6.6L4 19.5l1.4-4.6A7.5 7.5 0 1 1 20 11.5Z"/><path d="M12.5 8c.3 2.2 1.300 3.200 3.500 3.500-2.200.3-3.200 1.300-3.500 3.500-.3-2.200-1.300-3.200-3.500-3.500 2.200-.3 3.200-1.300 3.500-3.500Z" fill="currentColor" stroke="none"/>'),
    x: I('<path d="M6 6l12 12M18 6 6 18"/>'),
    neu: I('<path d="M4 12a8 8 0 1 0 2.600-5.900"/><path d="M4 4v4.500h4.500"/>'),
    sum: I('<path d="M5 6h14M5 11h14M5 16h8"/>'),
    err: I('<circle cx="10.500" cy="10.500" r="6"/><path d="m15 15 4.500 4.500M10.500 8v3M10.500 13.200v.1"/>'),
    doc: I('<path d="M4 8.500A1.500 1.500 0 0 1 5.500 7H8l1.500-2h5L16 7h2.500A1.500 1.500 0 0 1 20 8.500v9a1.500 1.500 0 0 1-1.500 1.500h-13A1.500 1.500 0 0 1 4 17.500Z"/><circle cx="12" cy="12.800" r="3.200"/>'),
    up: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21.300 3.300a.8.8 0 0 0-.85-.18L3.200 10.100a.8.8 0 0 0 .04 1.500l6.560 2.250 2.600 6.900a.8.8 0 0 0 1.490.020L21.500 4.150a.8.8 0 0 0-.2-.85ZM10.600 12.600 6.300 11.100l11-4.450Z"/></svg>'
  };

  // ── لون كل برنامج: [متغير CSS في البرنامج، لون احتياطي] ──
  var TINT = { gestion: ["--gold", "#d4a843"], facture: ["", "#0f766e"], caution: ["--gold", "#b08d4f"], commande: ["--blue", "#1a3a5c"], "egtph-rh": ["", "#c8960c"],
    lapayeparmois: ["--v213-petrol2", "#0b5f56"], Semaine: ["--primary", "#0e7a6e"], parc_document: ["--gold", "#b08d4f"], service: ["", "#0f3d3e"], dossier: ["", "#0f766e"], compta: ["--gd", "#111111"], qanun: ["--gd", "#111111"] };
  function rgb(v) { // أي صيغة لون → [r,g,b]
    var m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v = String(v || "").trim());
    if (m) { var h = m[1].length === 3 ? m[1].replace(/./g, "$&$&") : m[1]; return [0, 2, 4].map(function (i) { return parseInt(h.substr(i, 2), 16); }); }
    return /^rgb/.test(v) && (m = v.match(/[\d.]+/g)) && m.length >= 3 ? m.slice(0, 3).map(Number) : null;
  }
  function lum(c) { var a = c.map(function (x) { x /= 255; return x <= .03928 ? x / 12.92 : Math.pow((x + .055) / 1.055, 2.4); }); return .2126 * a[0] + .7152 * a[1] + .0722 * a[2]; }
  function con(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); }
  function tone(c, bg, to) { for (var i = 0; i < 24 && con(c, bg) < 4.6; i++) c = c.map(function (x, j) { return Math.round(x + (to[j] - x) * .07); }); return c; } // حتى يصبح النص مقروءاً
  function palette() {
    var cs = getComputedStyle(document.body), t = TINT[location.pathname.split("/").filter(function (x) { return x && !/\.html$/.test(x); }).pop()] || ["", "#1560d4"];
    var c = t[0] && rgb(cs.getPropertyValue(t[0])) || rgb(t[1]), W = [255, 255, 255], K = [20, 18, 12], dk = lum(rgb(cs.color) || K) > .5, bg = dk ? [23, 26, 36] : W;
    var ink = con(c, W) < 3, ac = ink ? c : tone(c, W, [0, 0, 0]), tx = tone(c, dk ? [38, 43, 58] : [240, 241, 243], dk ? W : [0, 0, 0]);
    var f = function (x, a) { return a ? "rgba(" + x + "," + a + ")" : "rgb(" + x + ")"; };
    return "--fab:" + f(c) + ";--ac:" + f(ac) + ";--on:" + f(ink ? K : W) + ";--tx:" + f(tx) + ";--t1:" + f(c, dk ? .14 : .09) + ";--t2:" + f(c, .42) + ";--bg:" + f(bg) +
      (dk ? ";--ink:#eceef4;--mut:#a9b0c0;--ln:#2d3344;--soft:#262b3a;--er:#43262a;color-scheme:dark" : ";--ink:#16181c;--mut:#5f646d;--ln:#e6e8ec;--soft:#eff1f4;--er:#fdeceb;color-scheme:light");
  }

  var CSS =
    ":host{all:initial}*{box-sizing:border-box}" +
    ".w{direction:rtl;color:var(--ink);font:400 15px/1.6 'EG Plex',system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif;-webkit-text-size-adjust:100%}" +
    "button{font:inherit;color:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation}button:focus-visible{outline:2px solid var(--tx);outline-offset:2px}svg{width:22px;height:22px;display:block;flex:none}[hidden]{display:none!important}" +
    /* الفقاعة */
    ".fab{position:fixed;z-index:45;width:56px;height:56px;padding:0;border-radius:50%;border:2px solid #fff;background:var(--fab);color:var(--on);display:grid;place-items:center;box-shadow:0 2px 4px rgba(16,24,40,.16),0 8px 22px rgba(16,24,40,.26);touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;transition:bottom .3s cubic-bezier(.2,1.1,.4,1),left .3s cubic-bezier(.2,1.1,.4,1),opacity .2s,transform .15s}" +
    ".fab svg{width:30px;height:30px}.fab:active{transform:scale(.94)}.fab.drag{transition:transform .15s;transform:scale(1.06);z-index:2147482999}.fab.scr{opacity:.45}.fab.hid{opacity:0;pointer-events:none;transform:scale(.6)}" +
    ".bd{position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;border-radius:10px;background:#d92d20;color:#fff;border:2px solid #fff;font-size:11px;line-height:16px;font-weight:600;text-align:center}" +
    ".kill{position:fixed;z-index:2147482998;left:50%;bottom:26px;width:60px;height:60px;margin-left:-30px;border-radius:50%;background:rgba(22,24,28,.72);color:#fff;display:grid;place-items:center;opacity:0;transform:translateY(40px);pointer-events:none;transition:opacity .2s,transform .2s}.kill.sh{opacity:1;transform:none}.kill.ov{transform:scale(1.2);background:#d92d20}" +
    /* المحادثة */
    ".bk{position:fixed;inset:0;z-index:2147483000;background:rgba(16,18,22,.38);opacity:0;pointer-events:none;transition:opacity .2s}" +
    ".pn{position:fixed;z-index:2147483001;left:0;right:0;bottom:0;height:88%;display:flex;flex-direction:column;background:var(--bg);color:var(--ink);border-radius:18px 18px 0 0;box-shadow:0 -8px 40px rgba(16,18,22,.2);transform:translateY(102%);visibility:hidden;transition:transform .28s cubic-bezier(.2,.7,.2,1),visibility 0s .28s}" +
    ".on .bk{opacity:1;pointer-events:auto}.on .pn{transform:none;visibility:visible;transition:transform .28s cubic-bezier(.2,.7,.2,1)}" +
    ".gr{height:16px;flex:none;display:grid;place-items:center;touch-action:none}.gr i{width:38px;height:4px;border-radius:4px;background:var(--mut);opacity:.4}" +
    ".hd{flex:none;display:flex;align-items:center;gap:4px;padding:0 14px 8px 6px;border-bottom:1px solid var(--ln)}.av{width:38px;height:38px;border-radius:50%;background:var(--fab);color:var(--on);display:grid;place-items:center;flex:none}.tt{flex:1;min-width:0;padding-inline-start:8px}.tt b{display:block;font-weight:600;font-size:16px;line-height:1.45}.tt span{display:block;font-size:12.5px;line-height:1.45;color:var(--mut);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    ".ib{width:44px;height:44px;padding:0;border:0;border-radius:50%;background:none;color:var(--tx);display:grid;place-items:center;flex:none}.ib:active{background:var(--soft)}.ib:disabled{opacity:.4}" +
    ".th{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:14px 12px;display:flex;flex-direction:column;gap:3px}.th>:first-child{margin-top:auto}" +
    ".row{display:flex;align-items:flex-end;gap:8px;max-width:92%;align-self:flex-start;margin-top:9px}.row .av{width:28px;height:28px}.row .av svg{width:16px;height:16px}" +
    ".me,.ai{border-radius:20px;padding:9px 14px;overflow-wrap:anywhere;min-width:0}.me{align-self:flex-end;max-width:80%;margin-top:9px;background:var(--ac);color:var(--on);border-end-end-radius:6px;white-space:pre-wrap}" +
    ".ai{background:var(--soft);border-end-start-radius:6px}.ai p{margin:0 0 6px}.ai ul,.ai ol{margin:0 0 6px;padding:0 18px 0 0}.ai li{margin:0 0 4px}.ai>:last-child{margin-bottom:0}.ai b{font-weight:600}.ai.pre{white-space:pre-wrap}" +
    ".ft{display:flex;align-items:center;flex-wrap:wrap;padding-inline-start:36px;color:var(--mut);font-size:12px}.ft button{min-height:36px;padding:0 10px;border:0;background:none;font-size:13px;font-weight:600;color:var(--tx)}" +
    ".ai.er{background:var(--er)}.er p{margin:0}.er button{margin-top:8px;min-height:44px;padding:0 20px;border:0;border-radius:22px;background:var(--ac);color:var(--on);font-weight:600}" +
    ".wt i{display:flex;align-items:center;gap:4px;height:24px}.wt u{width:8px;height:8px;border-radius:50%;background:var(--mut);animation:b 1s infinite}.wt u:nth-child(2){animation-delay:.15s}.wt u:nth-child(3){animation-delay:.3s}@keyframes b{0%,60%,100%{transform:none}30%{transform:translateY(-5px)}}" +
    ".qs{flex:none;display:flex;gap:8px;overflow-x:auto;padding:8px 12px 0;scrollbar-width:none}.qs::-webkit-scrollbar{display:none}.qs button{flex:none;min-height:44px;padding:0 14px;border:1px solid var(--t2);border-radius:22px;background:var(--t1);color:var(--tx);font-weight:600;font-size:14px;white-space:nowrap}.qs button:disabled{opacity:.5}" +
    ".cm{flex:none;padding:8px 6px calc(6px + env(safe-area-inset-bottom,0px))}.bx{display:flex;align-items:flex-end}" +
    /* 16px: أصغر من ذلك يجعل الآيفون يكبّر الصفحة كلها عند الكتابة */
    "textarea{flex:1;min-width:0;margin:0 2px;border:1px solid transparent;border-radius:22px;outline:0;background:var(--soft);color:var(--ink);font:400 16px/24px 'EG Plex',system-ui,-apple-system,sans-serif;padding:9px 16px;height:44px;max-height:116px;resize:none;direction:rtl}textarea:focus{border-color:var(--tx)}textarea::placeholder{color:var(--mut);opacity:1}" +
    ".nt{margin:4px 8px 0;font-size:12px;line-height:1.5;color:var(--mut);text-align:center}" +
    "@media(min-width:760px){.bk{display:none}.pn{left:20px;right:auto;bottom:20px;width:380px;height:min(620px,calc(100% - 40px));border-radius:16px;border:1px solid var(--ln);box-shadow:0 12px 48px rgba(16,18,22,.24);transform:translateY(16px);opacity:0;transition:transform .2s,opacity .2s,visibility 0s .2s}.on .pn{opacity:1;transition:transform .2s,opacity .2s}.gr{height:8px}.gr i{display:none}.r .pn{left:auto;right:20px}}" +
    "@media(hover:hover){.ib:hover{background:var(--soft)}}" +
    "@media(prefers-reduced-motion:reduce){.fab,.pn,.bk,.kill,.on .pn{transition:none}.wt u{animation:none}}";

  function fonts() {
    var f = function (n, w, r) { return "@font-face{font-family:'EG Plex';src:url(" + BASE + "vendor/fonts/ibm-plex-sans-arabic-" + n + "-normal.woff2) format('woff2');font-weight:" + w + ";font-display:swap;unicode-range:" + r + "}"; };
    var A = "U+0600-06FF,U+0750-077F,U+FB50-FDFF,U+FE70-FEFF", L = "U+0000-00FF,U+0152-0153,U+2000-206F,U+20AC";
    return f("arabic-400", "400 500", A) + f("arabic-600", "600 900", A) + f("latin-400", "400 500", L) + f("latin-600", "600 900", L);
  }

  function build() {
    var host = document.createElement("div");
    host.id = "egtph-assistant";
    host.setAttribute("data-noprint", "");
    var st = document.createElement("style");
    st.textContent = fonts() + "@media print{#egtph-assistant{display:none!important}}";
    document.head.appendChild(st);
    var root = host.attachShadow({ mode: "open" });
    root.innerHTML = "<style>" + CSS + '</style><div class="w">' +
      '<button class="fab" type="button" title="المساعد الذكي" aria-label="المساعد الذكي" aria-expanded="false">' + IC.bot + '<span class="bd" hidden>1</span></button><div class="kill">' + IC.x + "</div>" +
      '<div class="bk"></div><div class="pn" role="dialog" aria-modal="true" aria-label="المساعد الذكي">' +
      '<div class="gr"><i></i></div>' +
      '<div class="hd"><span class="av">' + IC.bot + '</span><div class="tt"><b>المساعد الذكي</b><span></span></div>' +
      '<button class="ib nw" type="button" title="محادثة جديدة" aria-label="محادثة جديدة" hidden>' + IC.neu + "</button>" +
      '<button class="ib x" type="button" title="إغلاق" aria-label="إغلاق">' + IC.x + "</button></div>" +
      '<div class="th" aria-live="polite"></div>' +
      '<div class="qs"><button type="button" data-a="sum">لخّص الصفحة</button><button type="button" data-a="err">اكتشف الأخطاء</button><button type="button" data-a="ocr">اقرأ وثيقة</button></div>' +
      '<div class="cm"><div class="bx"><button class="ib dc" type="button" title="اقرأ وثيقة من صورة" aria-label="اقرأ وثيقة من صورة">' + IC.doc + "</button>" +
      '<textarea rows="1" aria-label="اكتب سؤالك" placeholder="اكتب رسالة…" enterkeyhint="send"></textarea>' +
      '<button class="ib go" type="button" title="إرسال" aria-label="إرسال" disabled>' + IC.up + "</button></div>" +
      '<p class="nt">يقترح فقط ولا يغيّر بياناتك. الإرسال سري عبر Cloudflare.</p></div>' +
      '<input type="file" accept="image/*" hidden></div></div>';
    document.body.appendChild(host);

    var $ = function (s) { return root.querySelector(s); };
    var w = $(".w"), fab = $(".fab"), pn = $(".pn"), th = $(".th"), ta = $("textarea"), go = $(".go"), nw = $(".nw"), file = $("input[type=file]");
    var busy = false, hist = [], gen = 0;

    // ── المحادثة ──
    var log = [], LK = "egtph_assist_log:" + location.pathname;
    function add(cls, html) { var d = document.createElement("div"); d.className = cls; d.innerHTML = html || ""; th.appendChild(d); return d; }
    function bot(cls, html) { var d = add("row", '<span class="av">' + IC.bot + '</span><div class="' + cls + '">' + html + "</div>"); d.b = d.lastChild; return d; } // رسالة من المساعد: صورة صغيرة + فقاعة
    function hello() { bot("ai", "<p>مرحباً 👋 اسألني عن أي شيء في هذه الصفحة، أو اختر من الأزرار في الأسفل.</p>"); }
    function keep(x) { log.push(x); log = log.slice(-30); nw.hidden = false; try { sessionStorage.setItem(LK, JSON.stringify(log)); } catch (e) {} } // تبقى المحادثة حتى إغلاق التطبيق، على هذا الهاتف فقط
    function bottom(el) { th.scrollTop = el ? Math.max(0, el.offsetTop - th.offsetTop - 12) : th.scrollHeight; }
    function badge(v) { $(".bd").hidden = !v; }
    function state() { go.disabled = busy || !ta.value.trim(); root.querySelectorAll(".qs button,.dc").forEach(function (b) { b.disabled = busy; }); }
    function grow() { ta.style.height = "44px"; ta.style.height = Math.min(116, Math.max(44, ta.scrollHeight)) + "px"; }
    function answer(text, note, raw) {
      var t = money(text), d = bot(raw ? "ai pre" : "ai", raw ? esc(t) : md(t));
      var f = add("ft", '<button type="button">نسخ</button>' + (note ? "<span>" + esc(note) + "</span>" : "")), b = f.querySelector("button");
      b.onclick = function () {
        var s = t.replace(/\*\*/g, "");
        (navigator.clipboard ? navigator.clipboard.writeText(s) : Promise.reject()).then(function () { b.textContent = "نُسخ ✓"; }, function () { b.textContent = "تعذّر النسخ"; })
          .then(function () { setTimeout(function () { b.textContent = "نسخ"; }, 1500); });
      };
      return d;
    }
    function fail(e, retry) {
      var m = String(e && e.message || e), auth = m === "auth";
      var t = auth ? "انتهت جلسة المساعد. ادخل مرة واحدة ويُرسل طلبك وحده."
        : m === "load" || (e && (e.name === "AbortError" || e.name === "TypeError")) || /Failed to fetch|Load failed|NetworkError|abort/i.test(m) ? "تعذّر الاتصال بالخادم. تحقق من الإنترنت ثم أعد المحاولة."
        : m === "pdf" ? "ملف PDF غير مقبول هنا، صوّر الوثيقة أو اختر صورة." : m;
      var d = bot("ai er", "<p>" + esc(t) + "</p>" + (m === "pdf" ? "" : '<button type="button">' + (auth ? "دخول" : "إعادة المحاولة") + "</button>")), b = d.querySelector("button");
      if (b) b.onclick = function () {
        if (busy) return;
        if (!auth) { d.remove(); return retry(); }
        b.disabled = true; signIn().then(function () { open(true); d.remove(); retry(); }, function () { open(true); b.disabled = false; });
      };
      bottom();
    }
    // الدخول: نفس شاشة البرامج (اللوحة تُدخل وحدها إن كانت كلمة السر محفوظة بـ Face ID)
    function signIn() {
      var A = window.EGTPHAuth, K = window.EGTPHAI && window.EGTPHAI.key;
      if (!A || !K) return Promise.reject(new Error("auth"));
      try { localStorage.removeItem(SK); } catch (e) {}
      open(false);
      return A.init({ appId: "rh", apiKey: K, email: OWNER });
    }
    function work(label, job, done, retry) {
      if (busy) return;
      busy = true; state();
      var my = ++gen, wt = bot("ai wt", '<i role="status" aria-label="' + label + '"><u></u><u></u><u></u></i>'); bottom();
      loadAI().then(function (A) { if (navigator.onLine === false) throw new Error("load"); if (!A.ready()) throw new Error("auth"); return job(A); })
        .then(function (r) { if (my !== gen) return; wt.remove(); busy = false; done(r || {}); if (!w.classList.contains("on")) badge(true); }, function (e) { if (my !== gen) return; wt.remove(); busy = false; fail(e, retry); if (!w.classList.contains("on")) badge(true); })
        .then(function () { if (my === gen) state(); });
    }
    function ask(shown, prompt, again) {
      prompt = prompt || shown;
      if (busy || !prompt) return;
      var mine = again || add("me", esc(shown));
      work("يفكّر…", function (A) {
        var h = hist.slice(-6).map(function (x) { return (x[0] ? "المستخدم: " : "المساعد: ") + x[1].slice(0, 800); }).join("\n");
        return A.ask("بيانات الصفحة:\n" + pageText(host) + (h ? "\n\nالمحادثة السابقة:\n" + h : "") + "\n\nالطلب:\n" + prompt, { system: SYS(), max: 2048, timeout: 90000 });
      }, function (r) {
        var t = (r.text || "").trim();
        answer(t || "لم يصل جواب."); bottom(mine);
        if (t) { hist.push([1, shown], [0, t]); keep(["me", shown]); keep(["ai", t]); }
      }, function () { ask(shown, prompt, mine); });
    }
    function readDoc(f, again) {
      if (busy || !f) return;
      var mine = again || add("me", "📄 " + esc(f.name || "صورة وثيقة"));
      work("يقرأ الوثيقة…", function (A) { return A.ocr(f, { timeout: 150000 }); }, function (r) {
        var t = (r.text || "").trim();
        var note = [r.check, r.poor ? "الصورة رديئة، يُستحسن إعادة التصوير" : ""].filter(Boolean).join(" · ");
        answer(t || "لم يُقرأ أي نص.", note, !!t); bottom(mine);
        if (t) { hist.push([1, "نص وثيقة مصوّرة"], [0, t]); keep(["me", "📄 " + (f.name || "صورة وثيقة")]); keep(["ai", t, note, 1]); }
      }, function () { readDoc(f, mine); });
    }
    function send() { var v = ta.value.trim(); if (!v || busy) return; ta.value = ""; grow(); state(); ask(v); }

    // ── الفتح والإغلاق ──
    function open(v) {
      w.classList.toggle("on", v); fab.setAttribute("aria-expanded", v ? "true" : "false");
      fab.classList.toggle("hid", v);
      if (v) { badge(false); setTimeout(bottom, 0); $(".tt span").textContent = appName(); if (!TOUCH) ta.focus(); } // على الهاتف: لا تُفتح لوحة المفاتيح إلا بلمس الحقل
      else { ta.blur(); place(); }
    }
    $(".x").onclick = $(".bk").onclick = function () { open(false); };
    nw.onclick = function () { gen++; busy = false; hist = []; log = []; try { sessionStorage.removeItem(LK); } catch (e) {} th.textContent = ""; nw.hidden = true; hello(); state(); };
    go.onclick = send;
    ta.oninput = function () { grow(); state(); };
    ta.onkeydown = function (e) { e.stopPropagation(); if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } else if (e.key === "Escape") open(false); };
    pn.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.stopPropagation(); open(false); fab.focus(); } });
    root.querySelectorAll(".qs button").forEach(function (b) {
      b.onclick = function () { var a = b.getAttribute("data-a"); if (a === "ocr") file.click(); else ask(ACTIONS[a][0], ACTIONS[a][1]); };
    });
    $(".dc").onclick = function () { file.click(); };
    file.onchange = function () { var f = file.files && file.files[0]; file.value = ""; readDoc(f); };
    (function () { // سحب المقبض إلى الأسفل يغلق النافذة
      var g = $(".gr"), y = null;
      g.onpointerdown = function (e) { y = e.clientY; try { g.setPointerCapture(e.pointerId); } catch (x) {} pn.style.transition = "none"; };
      g.onpointermove = function (e) { if (y !== null) pn.style.transform = "translateY(" + Math.max(0, e.clientY - y) + "px)"; };
      g.onpointerup = g.onpointercancel = function (e) { if (y === null) return; var d = e.clientY - y; y = null; pn.style.transition = pn.style.transform = ""; if (e.type === "pointerup" && d > 70) open(false); };
    })();

    // ── مكان الزر: يبقى حيث وضعه صاحبه، ويرتفع فوق أي زر أو شريط ثابت في البرنامج ──
    var S = 56, M = 12, pos = { r: 0, b: M };
    try { var sv = JSON.parse(localStorage.getItem(PK)); if (sv && isFinite(sv.b)) pos = { r: sv.r ? 1 : 0, b: Math.max(M, +sv.b) }; } catch (e) {}
    function scrolls(n) { for (n = n.parentElement; n && n !== document.body; n = n.parentElement) if (n.scrollHeight > n.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(n).overflowY)) return true; return false; }
    function barOf(n) { var r = n.getBoundingClientRect(), ok = /TEXTAREA|INPUT/.test(n.tagName), q; while ((n = n.parentElement) && n !== document.body) { q = n.getBoundingClientRect(); if (q.height > innerHeight * .25) break; r = q; if (n.querySelector("textarea,input:not([type=file])")) ok = 1; } return ok ? r : null; }
    function blocker(x, y) { // العنصر الثابت الصغير الموجود تحت مكان الزر
      var W = innerWidth, H = innerHeight, still = document.documentElement.scrollHeight <= H + 4, pts = [[x, y], [x + S / 2, y], [x + S, y], [x, y + S / 2], [x + S / 2, y + S / 2], [x + S, y + S / 2], [x, y + S], [x + S / 2, y + S], [x + S, y + S]];
      for (var i = 0; i < pts.length; i++) {
        var l = document.elementsFromPoint(Math.min(W - 1, Math.max(0, pts[i][0])), Math.min(H - 1, Math.max(0, pts[i][1])));
        for (var j = 0; j < l.length; j++) {
          if (l[j] === host) continue;
          for (var n = l[j]; n && n !== document.body && n.nodeType === 1; n = n.parentElement) {
            var p = getComputedStyle(n).position;
            var r = n.getBoundingClientRect();
            // شريط أسفل صفحة لا تتحرك (خانة الكتابة في المستشار والمحاسبة) يُعامل كشريط ثابت
            if (p !== "fixed" && p !== "sticky" && !(still && /^(BUTTON|INPUT|TEXTAREA|SELECT)$/.test(n.tagName) && !scrolls(n) && (r = barOf(n)))) continue;
            if (r.height < H * .4 && r.top > H * .4) return r;
            if (r.height > H * .6 && r.width < W * .3) return { side: 1, left: r.left, right: r.right }; // شريط جانبي: الفقاعة بجانبه لا فوقه
            break;
          }
        }
      }
      return null;
    }
    function place() {
      if (fab.classList.contains("drag") || !innerHeight) return;
      var W = innerWidth, H = innerHeight, x = pos.r ? W - S - 8 : 8, b = Math.min(pos.b, Math.max(M, H - S - 70));
      for (var i = 0; i < 6; i++) {
        var r = blocker(x, H - b - S); if (!r) break;
        if (r.side) { x = r.left < W / 2 ? r.right + 8 : r.left - S - 8; continue; }
        b = Math.round(H - r.top + 10);
        if (r.width < 100) x = Math.min(W - S - 8, Math.max(8, Math.round(r.left + r.width / 2 - S / 2))); // فوق زر دائري: على نفس المحور
      }
      if (b > H - S - 8) b = pos.b;
      fab.style.left = x + "px"; fab.style.bottom = b + "px"; w.classList.toggle("r", !!pos.r);
    }
    (function () { // لمسة = فتح، سحب = نقل
      var s = null, kill = $(".kill");
      function over() { var a = fab.getBoundingClientRect(), k = kill.getBoundingClientRect(); return Math.hypot(a.left + S / 2 - k.left - k.width / 2, a.top + S / 2 - k.top - k.height / 2) < 56; }
      fab.onpointerdown = function (e) { if (e.button) return; var r = fab.getBoundingClientRect(); s = { x: e.clientX, y: e.clientY, l: r.left, t: r.top, m: false }; try { fab.setPointerCapture(e.pointerId); } catch (x) {} };
      fab.onpointermove = function (e) {
        if (!s) return; var dx = e.clientX - s.x, dy = e.clientY - s.y;
        if (!s.m && Math.hypot(dx, dy) < 8) return;
        s.m = true; fab.classList.add("drag"); kill.classList.add("sh");
        fab.style.left = Math.min(innerWidth - S, Math.max(0, s.l + dx)) + "px"; fab.style.bottom = Math.min(innerHeight - S, Math.max(0, innerHeight - S - s.t - dy)) + "px";
        kill.classList.toggle("ov", over());
      };
      fab.onpointerup = fab.onpointercancel = function (e) {
        if (!s) return; var m = s.m, k = m && e.type === "pointerup" && over(); s = null; fab.classList.remove("drag"); kill.className = "kill";
        if (k) { gone = true; host.style.display = "none"; return; }
        if (m) { var r = fab.getBoundingClientRect(); pos = { r: r.left + S / 2 > innerWidth / 2 ? 1 : 0, b: Math.max(M, Math.round(innerHeight - r.bottom)) }; try { localStorage.setItem(PK, JSON.stringify(pos)); } catch (e) {} fab._m = Date.now(); place(); }
      };
      fab.onclick = function () { if (Date.now() - (fab._m || 0) < 350) return; open(true); };
    })();
    var tm = 0; // أثناء التمرير يصبح شفافاً حتى لا يحجب ما تقرؤه
    document.addEventListener("scroll", function () { fab.classList.add("scr"); clearTimeout(tm); tm = setTimeout(function () { fab.classList.remove("scr"); }, 500); }, { capture: true, passive: true });
    window.addEventListener("resize", place);
    (function () { // استرجاع محادثة هذه الصفحة
      try { log = JSON.parse(sessionStorage.getItem(LK)) || []; } catch (e) { log = []; }
      if (!log.length) return hello();
      log.forEach(function (x) { if (x[0] === "me") add("me", esc(x[1])); else answer(x[1], x[2], x[3]); hist.push([x[0] === "me" ? 1 : 0, x[1]]); }); nw.hidden = false;
    })();
    var last = "";
    host.paint = function () { var p = palette(); if (p !== last) w.setAttribute("style", last = p); };
    host.paint(); host.place = place; place();
    return host;
  }

  var host = null, gone = false; // gone: أخفاها صاحبها بالسحب إلى ×
  function sync() {
    var s = sess(), want = !off() && !isViewer() && !!(s && (s.idToken || s.refreshToken));
    if (want && !host) host = build();
    // بعد أول ظهور يبقى حتى لو انتهت الجلسة: زر «دخول» داخله يجددها
    if (host) { host.style.display = gone || off() || isViewer() ? "none" : ""; if (!document.hidden) { host.paint(); host.place(); } }
  }
  window.EGTPHAssistant = { sync: sync };
  function start() { sync(); setTimeout(sync, 1200); setInterval(sync, 3000); window.addEventListener("storage", sync); document.addEventListener("click", function () { if (host) setTimeout(host.place, 350); }, true); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
