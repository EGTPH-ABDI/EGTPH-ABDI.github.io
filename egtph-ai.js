/* EGTPH — الذكاء الاصطناعي المشترك لكل البرامج (عبر خادم «المستشار» على Cloudflare).
   المفاتيح (Gemini، GitHub Models، OpenRouter، Meta، Cloudflare) محفوظة في الخادم فقط — لا شيء منها هنا.
   الدخول: جلسة المالك في egtph-rh (نفس تسجيل الدخول الموجود). حساب العرض فقط لا يستعمل الذكاء.
   API : EGTPHAI.ready() → true/false
         EGTPHAI.ocr(صورة|canvas|Blob|dataURL, {hint}) → {text, provider}
         EGTPHAI.ask(نص, {system, json, image, max}) → {text, data, provider}
   إيقاف: localStorage.egtph_ai="0" */
(function(){
  if(window.EGTPHAI)return;
  const API="https://egtph-mostashar.egtph.workers.dev";
  const RH_KEY="AIzaSyA7xH8pwmEjzIM98lE6C-GmK-cSrAvs9gc",SK="egtph_auth_rh",MAX_SESSION=10*24*3600e3;
  // Face ID مفعّل على هذا الهاتف: الجلسة لا تنتهي بعد 10 أيام (نفس قاعدة egtph-auth.js)
  const faceOn=()=>{try{return !!(JSON.parse(localStorage.getItem("egtph_apps_lock_v1"))||{}).face;}catch(e){return false;}};
  const tooOld=s=>!faceOn()&&!!s.loginAt&&Date.now()-s.loginAt>=MAX_SESSION;
  const sess=()=>{try{return JSON.parse(localStorage.getItem(SK));}catch(e){return null;}};
  function ready(){
    try{if(localStorage.getItem("egtph_ai")==="0")return false;}catch(e){}
    const s=sess();
    return !!(navigator.onLine!==false&&s&&(s.idToken||s.refreshToken)&&s.role!=="viewer"&&!tooOld(s));
  }
  let pend=null;
  async function token(force){
    const s=sess();if(!s||s.role==="viewer")return null;
    if(!force&&s.idToken&&Date.now()<s.expiresAt)return s.idToken;
    if(!s.refreshToken||tooOld(s))return null;
    if(!pend)pend=(async()=>{
      const r=await fetch("https://securetoken.googleapis.com/v1/token?key="+RH_KEY,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},
        body:"grant_type=refresh_token&refresh_token="+encodeURIComponent(s.refreshToken)});
      if(!r.ok)return null;const d=await r.json(),c=sess()||s;
      c.idToken=d.id_token;c.refreshToken=d.refresh_token||c.refreshToken;c.expiresAt=Date.now()+(parseInt(d.expires_in||"3600",10)*1000)-60000;
      try{localStorage.setItem(SK,JSON.stringify(c));}catch(e){}
      return c.idToken;
    })().finally(()=>{setTimeout(()=>{pend=null;},0);});
    return pend;
  }
  // صورة → JPEG base64 (أطول ضلع 2200 بكسل: دقة كافية للقراءة وحجم معقول)
  async function toJpeg(src,maxL){
    maxL=maxL||2200;let img=src;
    if(typeof src==="string"){img=await new Promise((res,rej)=>{const im=new Image();im.onload=()=>res(im);im.onerror=rej;im.src=src;});}
    else if(src instanceof Blob){
      if(src.type==="application/pdf")throw new Error("pdf");
      try{img=await createImageBitmap(src);}catch(e){img=await new Promise((res,rej)=>{const u=URL.createObjectURL(src),im=new Image();im.onload=()=>{URL.revokeObjectURL(u);res(im);};im.onerror=rej;im.src=u;});}
    }
    const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height,k=Math.min(1,maxL/Math.max(w,h));
    const c=document.createElement("canvas");c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));
    const x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);x.imageSmoothingQuality="high";x.drawImage(img,0,0,c.width,c.height);
    let q=0.88,u=c.toDataURL("image/jpeg",q);
    while(u.length>5e6&&q>0.5){q-=0.12;u=c.toDataURL("image/jpeg",q);}
    return {mime:"image/jpeg",data:u.slice(u.indexOf(",")+1)};
  }
  // تحسين صورة رديئة: رمادي، تكبير، إزالة الظل (قسمة على الخلفية)، تمديد التباين 1%-99%
  async function enhance(src){
    const j=await toJpeg(src,2600);const im=await new Promise((res,rej)=>{const x=new Image();x.onload=()=>res(x);x.onerror=rej;x.src="data:image/jpeg;base64,"+j.data;});
    let w=im.width,h=im.height;const k=Math.max(1,2200/Math.max(w,h));w=Math.round(w*k);h=Math.round(h*k);
    const c=document.createElement("canvas");c.width=w;c.height=h;const x=c.getContext("2d");x.imageSmoothingQuality="high";x.drawImage(im,0,0,w,h);
    const sw=Math.max(1,Math.round(w/24)),sh=Math.max(1,Math.round(h/24)),b=document.createElement("canvas");b.width=sw;b.height=sh;
    const bx=b.getContext("2d");bx.filter="blur(1px)";bx.drawImage(c,0,0,sw,sh);
    const B=document.createElement("canvas");B.width=w;B.height=h;const Bx=B.getContext("2d");Bx.imageSmoothingQuality="high";Bx.drawImage(b,0,0,w,h);
    const d=x.getImageData(0,0,w,h),bg=Bx.getImageData(0,0,w,h).data,p=d.data,g=new Uint8ClampedArray(w*h),hist=new Uint32Array(256);
    for(let i=0,j=0;i<p.length;i+=4,j++){const v=.299*p[i]+.587*p[i+1]+.114*p[i+2],bv=Math.max(1,.299*bg[i]+.587*bg[i+1]+.114*bg[i+2]);const n=Math.min(255,v*255/bv);g[j]=n;hist[n|0]++;}
    let lo=0,hi=255,acc=0;const cut=w*h*.01;for(;lo<255&&(acc+=hist[lo])<cut;lo++);acc=0;for(;hi>0&&(acc+=hist[hi])<cut;hi--);const sc=255/Math.max(1,hi-lo);
    for(let i=0,j=0;i<p.length;i+=4,j++){const v=Math.max(0,Math.min(255,(g[j]-lo)*sc));p[i]=p[i+1]=p[i+2]=v;}
    x.putImageData(d,0,0);return c;
  }
  async function call(path,body,ms){
    let t=await token();if(!t)throw new Error("auth");
    const ac=new AbortController(),tm=setTimeout(()=>ac.abort(),ms||120000);
    try{
      const send=()=>fetch(API+path,{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+t},body:JSON.stringify(body),signal:ac.signal});
      let r=await send();
      if(r.status===401){t=await token(true);if(!t)throw new Error("auth");r=await send();if(r.status===401)throw new Error("auth");} // رمز قديم: يُجدَّد مرة واحدة ثم يُعاد الطلب
      const d=await r.json().catch(()=>({}));
      if(!r.ok)throw new Error(d.error||("AI "+r.status));
      return d;
    }finally{clearTimeout(tm);}
  }
  async function ocr(src,opts){
    opts=opts||{};
    const image=await toJpeg(src,opts.maxL);
    return call("/ocr",{image,hint:opts.hint||"",prefer:opts.prefer,private:opts.private!==false},opts.timeout||120000);
  }
  async function ask(prompt,opts){
    opts=opts||{};
    const body={private:opts.private!==false,prompt:String(prompt||""),system:opts.system||"",json:!!opts.json,max:opts.max||4096,raw:!!opts.raw};
    if(opts.image)body.image=await toJpeg(opts.image,opts.maxL);
    return call("/ai",body,opts.timeout||120000);
  }
  window.EGTPHAI={ready,key:RH_KEY,ocr,ask,toJpeg,enhance,api:API};
})();
