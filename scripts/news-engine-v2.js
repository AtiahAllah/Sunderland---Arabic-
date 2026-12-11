"use strict";
const fs=require("node:fs");
const crypto=require("node:crypto");
const SITE="https://sunderlandarabic.github.io/";
const MODEL=process.env.GEMINI_MODEL||"gemini-3.5-flash-lite";
// نقطة انطلاق الإطلاق: منتصف الليل بتوقيت مكة يوم 10 ديسمبر 2026؛ لا نسحب تراكم الأخبار الأقدم.
const BOOTSTRAP_CUTOFF=Date.parse("2026-12-11T02:59:46.000Z");
const officialBodyByUrl=new Map();
const SOURCES=[
 {name:"Roker Report",url:"https://rokerreport.sbnation.com/rss/index.xml",host:"rokerreport.sbnation.com"},
 {name:"Sunderland Echo",url:"https://www.sunderlandecho.com/rss",host:"sunderlandecho.com"},
 {name:"SAFC Official",url:"https://www.safc.com/sitemap.xml",host:"safc.com",sitemap:true}
];
const decode=s=>String(s||"").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,"$1").replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(+n));
const clean=s=>decode(String(s||"").replace(/<(script|style|nav|footer|header|aside|form)\b[\s\S]*?<\/\1>/gi," ").replace(/<br\s*\/?>|<\/(p|div|li|h[1-6])>/gi,"\n").replace(/<[^>]+>/g," ")).replace(/\s+/g," ").trim();
const tag=(s,n)=>{const m=s.match(new RegExp("<"+n+"(?:\\s[^>]*)?>([\\s\\S]*?)</"+n+">","i"));return m?decode(m[1]):""};
const url=s=>{try{const u=new URL(s);if(!/^https?:$/.test(u.protocol))return"";u.hash="";u.hostname=u.hostname.toLowerCase().replace(/^www\./,"");for(const k of [...u.searchParams.keys()])if(k.startsWith("utm_"))u.searchParams.delete(k);u.pathname=u.pathname.replace(/\/$/,"")||"/";return u.href}catch{return""}};
const sourceFor=u=>{try{const h=new URL(u).hostname.replace(/^www\./,"");return SOURCES.find(s=>s.host===h)}catch{return null}};
function titleKey(s){return String(s||"").normalize("NFKD").toLowerCase().replace(/\p{M}/gu,"").replace(/[^\p{L}\p{N}]+/gu," ").trim()}
async function get(u,ms=30000){
 let last;
 for(let attempt=1;attempt<=3;attempt++){
  try{
   const r=await fetch(u,{headers:{"User-Agent":"SunderlandArabicNewsBot/2.0","Accept":"text/html,application/xml,application/rss+xml,text/plain,*/*"},signal:AbortSignal.timeout(ms)});
   if(!r.ok){
    const error=Error("HTTP "+r.status+" "+u);
    if(attempt<3&&(r.status===408||r.status===429||r.status>=500)){last=error;await new Promise(resolve=>setTimeout(resolve,900*attempt));continue}
    throw error;
   }
   return {text:await r.text(),url:r.url};
  }catch(e){
   last=e;
   const retryable=/fetch failed|network|timeout|aborted|ECONNRESET|ETIMEDOUT|EAI_AGAIN/i.test(String(e.message||e));
   if(attempt>=3||!retryable)throw e;
   await new Promise(resolve=>setTimeout(resolve,900*attempt));
  }
 }
 throw last||Error("تعذر جلب المصدر بعد ثلاث محاولات: "+u);
}
function rss(xml,src){
 const out=[];
 for(const b of xml.match(/<(item|entry)\b[\s\S]*?<\/\1>/gi)||[]){
  let link=tag(b,"link")||b.match(/<link\b[^>]*href=["']([^"']+)/i)?.[1]||"";
  link=url(link);
  const title=clean(tag(b,"title"));
  const date=Date.parse(tag(b,"pubDate")||tag(b,"published")||tag(b,"updated"));
  if(!link||!title||!Number.isFinite(date)||sourceFor(link)?.name!==src.name)continue;
  if(src.name==="Sunderland Echo"&&!new URL(link).pathname.includes("/sport/football/sunderland-afc/"))continue;
  if(src.name==="Roker Report"&&!/sunderland|black cats|safc|le bris|mackem|roker/i.test(title+" "+link))continue;
  const rawBody=tag(b,"content:encoded")||tag(b,"content")||tag(b,"description")||tag(b,"summary");
  const feedText=bodyText(rawBody);
  const p=feedText.split(/\n\n+/).filter(Boolean);
  out.push({source:src.name,title,url:link,publishedAt:new Date(date).toISOString(),...(usable(feedText,p)?{feedText}:{}),summary:clean(tag(b,"description")).slice(0,1800)});
 }
 return out;
}
function isBoilerplateText(value){
 const t=String(value||"").normalize("NFKC").toLowerCase();
 return /please be respectful when interacting|community guidelines|move to the ["']?my profile|keyboard shortcuts|report a correction|moderation@sbnation|support@sbnation|gamblinghelp|gambling problem|1[-\s]?800[-\s]?gambler|fanduel\.com|mdgamblinghelp|ccpg\.org|penske media|vm publishing|all rights reserved|privacy policy|cookie policy|terms of use|إرشادات المجتمع|ملفي الشخصي|مفتاح c للتمرير|مشكلة تتعلق بالقمار|مشكلة القمار|حقوق النشر|جميع الحقوق محفوظة|سياسة الخصوصية|شروط الاستخدام|فاندويل|فن ديويل|التنمر من أي نوع|هو صحفي متخصص|هي صحفية متخصصة|صحفي رياضي متخصص|محرر الشؤون الرياضية|بصفته صوتا موثوقا|بصفته صوتًا موثوقًا|وباعتباره صوتا موثوقا|وباعتباره صوتًا موثوقًا|تغطية صحيفة.*برعاية|تغطية سندرلاند إيكو.*برعاية|مزود خدمات التنقل|تفضل بزيارة صالة العرض|الاشتراك الرقمي|اشتراكك الرقمي|الوصول غير المحدود|مكافآت الولاء|mobility care solutions|healthcare matters|health care matters|rokerreport\.sbnation|sunderlandecho\.com|https?:\/\/|www\./i.test(t);
}
function hasEnglishResidue(value){
 const text=String(value||"");
 const words=text.match(/[A-Za-z]{3,}/g)||[];
 const total=text.match(/[\p{L}\p{N}]+/gu)||[];
 const functionWords=words.filter(w=>/^(the|and|that|this|with|from|for|was|were|are|is|has|have|had|will|would|could|should|their|they|them|into|over|under|after|before|when|where|what|who|which|while|because|than|then|but|not|his|her|its|our|you|your|also|more|most|very|just|about|against|ahead|during|between|said|says|been|being|can|may|might|must)$/i.test(w));
 return (words.length>=4&&words.length/Math.max(total.length,1)>.18)||functionWords.length>=2;
}
function needsReprocess(item){
 if(!item||item.reportReady!==true)return false;
 if(hasEnglishResidue(item.titleAr)||hasEnglishResidue(item.summaryAr))return true;
 return (Array.isArray(item.paragraphs)?item.paragraphs:[])
  .some(p=>isBoilerplateText(p)||hasEnglishResidue(p));
}
function paras(html){const out=[];for(const p of html.match(/<p\b[^>]*>[\s\S]*?<\/p>/gi)||[]){const t=clean(p);if(t.length>45&&!/cookie|subscribe|advertisement|privacy|share this/i.test(t)&&!isBoilerplateText(t)&&!out.includes(t))out.push(t)}return out}
const words=s=>s.trim().split(/\s+/).filter(Boolean).length;
function usable(s,p){return s.length>=700&&words(s)>=120&&p.length>=4&&!/read the full article|content truncated|\[\s*(…|\.{2,})\s*\]/i.test(s)}
function meta(h,k){for(const t of h.match(/<meta\b[^>]*>/gi)||[]){if((t.match(/\b(property|name)=["']([^"']+)/i)||[])[2]?.toLowerCase()===k.toLowerCase())return(t.match(/\bcontent=["']([^"']+)/i)||[])[1]||""}return""}
function bodyText(raw){
 const value=String(raw||"");
 if(/<(?:p|article|div|section)\b/i.test(value)){
  const blocks=paras(value);
  if(blocks.length>=3)return blocks.join("\n\n");
 }
 return decode(value.replace(/<(?:br|\/p|\/div|\/li|\/h[1-6]|\/section|\/article)\b[^>]*>/gi,"\n\n")
  .replace(/<(script|style|nav|footer|header|aside|form)\b[\s\S]*?<\/\1>/gi," ")
  .replace(/<[^>]+>/g," ").replace(/\r/g,""))
  .split(/\n\s*\n+|\n+/).map(x=>x.replace(/[ \t]+/g," ").trim()).filter(x=>x.length>35&&!isBoilerplateText(x)).join("\n\n");
}
function extractGamechangerText(record){
 const bodyKey=/^(?:articlebody|body|postbody|postcontent|content|contenthtml|fulltext|fullcontent|richtext|paragraphs|sections|contentblocks|postcontentblocks|storybody|text|texttovoice)$/i;
 const segments=[];
 function visit(value,key="",inside=false,depth=0){
  if(depth>12||value==null)return;
  if(typeof value==="string"){
   if(!(inside||bodyKey.test(key)))return;
   const t=bodyText(value);if(t.length>35)segments.push(t);return;
  }
  if(Array.isArray(value)){for(const child of value)visit(child,key,inside||bodyKey.test(key),depth+1);return}
  if(typeof value==="object"){for(const [k,v] of Object.entries(value))visit(v,k,inside||bodyKey.test(k),depth+1)}
 }
 visit(record);
 const combined=[...new Set(segments)].join("\n\n");
 const p=combined.split(/\n\n+/).filter(Boolean);
 return usable(combined,p)?combined:"";
}
async function article(item){
 if(item.feedText){
  const feedParagraphs=String(item.feedText).split(/\n\n+/).map(x=>x.trim()).filter(Boolean);
  if(usable(item.feedText,feedParagraphs)){
   console.log("V2 full article body from RSS: "+item.feedText.length+" chars");
   return {...item,originalText:item.feedText.slice(0,26000),originalParagraphs:feedParagraphs.length,method:"rss-full-content"};
  }
 }
 const official=officialBodyByUrl.get(url(item.url));
 if(official?.articleText){
  const p=official.articleText.split(/\n\n+/).filter(Boolean);
  if(usable(official.articleText,p)){
   console.log("V2 official article body from Gamechanger: "+official.articleText.length+" chars");
   return {...item,publishedAt:official.publishedAt||item.publishedAt,originalText:official.articleText.slice(0,26000),originalParagraphs:p.length,method:"gamechanger-api",image:official.image||item.image||""};
  }
 }
 let page=null,primaryError="",canon=item.url,date=item.publishedAt,image=item.image||"",body="",p=[],method="";
 try{
  page=await get(item.url);
  canon=url((page.text.match(/<link\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)/i)||[])[1]||page.url)||item.url;
  date=meta(page.text,"article:published_time")||meta(page.text,"datePublished")||(page.text.match(/"datePublished"\s*:\s*"([^"]+)/i)||[])[1]||item.publishedAt;
  image=meta(page.text,"og:image")||image;
  p=paras(page.text);body=p.join("\n\n");method="publisher-html";
 }catch(e){primaryError=e.message;console.log("V2 publisher fetch blocked; trying reader fallback: "+primaryError)}
 if(!usable(body,p)){
  const readerUrl="https://r.jina.ai/"+canon;
  let j;
  try{
   j=await get(readerUrl,60000);
  }catch(readerError){
   console.log("V2 reader default failed; retrying with fresh browser extraction: "+readerError.message);
   const response=await fetch(readerUrl,{headers:{"User-Agent":"SunderlandArabicNewsBot/2.1","Accept":"text/plain","x-no-cache":"true","x-engine":"browser","x-timeout":"45"},signal:AbortSignal.timeout(65000)});
   if(!response.ok)throw Error("Reader fallback failed after browser retry: HTTP "+response.status+" "+readerUrl);
   j={text:await response.text()};
  }
  let textBody=j.text.replace(/^Title:.*$/gim,"").replace(/^URL Source:.*$/gim,"").replace(/^Published Time:.*$/gim,"").replace(/^Markdown Content:\s*$/gim,"")
   .replace(/!\[[^\]]*\]\([^)]+\)/g,"").replace(/\[([^\]]+)\]\([^)]+\)/g,"$1").replace(/^#{1,6}\s*/gm,"");
  p=textBody.split(/\n\s*\n+/).map(x=>x.trim()).filter(x=>x.length>45&&!isBoilerplateText(x));
  body=p.join("\n\n");method="jina-reader";
  const published=textBody.match(/(?:Published Time|Published):\s*(.+)/i);
  if(published&&!page)date=published[1].trim();
 }
 if(!usable(body,p))throw Error("تعذر استخراج نص المقال كاملًا"+(primaryError?" (المصدر حجب الطلب: "+primaryError+")":""));
 const ts=Date.parse(date);
 if(!Number.isFinite(ts)||ts>Date.now()+86400000||(ts<BOOTSTRAP_CUTOFF&&!item.qualityReprocess))throw Error("تاريخ النشر غير صالح أو أقدم من تاريخ إطلاق الأرشيف");
 return {...item,url:canon,publishedAt:new Date(ts).toISOString(),originalText:body.slice(0,26000),originalParagraphs:p.length,method,image};
}
function ratio(s){const l=(s.match(/\p{L}/gu)||[]).length;return l?((s.match(/[\u0600-\u06FF]/g)||[]).length/l):0}
function check(x,original){
 const p=Array.isArray(x.paragraphs)?x.paragraphs.map(s=>String(s||"").trim()).filter(s=>s&&!isBoilerplateText(s)&&!hasEnglishResidue(s)):[];
 const all=p.join("\n\n");
 const sourceLength=String(original||"").length;
 const minimumLength=Math.max(500,sourceLength*0.42);
 const minimumParagraphs=sourceLength>=1500?4:3;
 const problems=[];
 if(!x.titleAr||ratio(x.titleAr)<.35||hasEnglishResidue(x.titleAr)||((String(x.titleAr).match(/سندرلاند/g)||[]).length>1))problems.push("العنوان");
 if(!x.summaryAr||ratio(x.summaryAr)<.35||hasEnglishResidue(x.summaryAr))problems.push("الملخص");
 if(p.length<minimumParagraphs)problems.push("عدد الفقرات "+p.length+"/"+minimumParagraphs);
 if(all.length<minimumLength)problems.push("طول الترجمة "+all.length+"/"+Math.ceil(minimumLength));
 if(ratio(all)<.40)problems.push("نسبة العربية "+ratio(all).toFixed(2));
 if(problems.length)throw Error("فشل فحص جودة الترجمة: "+problems.join("، "));
 return{...x,paragraphs:p};
}
async function translate(item){
 if(!process.env.GEMINI_API_KEY)throw Error("GEMINI_API_KEY غير موجود في GitHub Secrets");
 const schema={type:"OBJECT",properties:{titleAr:{type:"STRING"},summaryAr:{type:"STRING"},paragraphs:{type:"ARRAY",items:{type:"STRING"}},highlights:{type:"ARRAY",items:{type:"STRING"}}},required:["titleAr","summaryAr","paragraphs","highlights"]};
 const basePrompt="حوّل المقال الإنجليزي التالي إلى تقرير صحفي عربي متقن وسلس، بصياغة عربية طبيعية لا حرفية. انقل المعنى بدقة، ولا تترجم التعبيرات الاصطلاحية حرفيًا إذا نتج عنها كلام غريب أو غير مفهوم. استخدم الأسماء العربية الشائعة للاعبين والأندية والمدربين، ولا تترك كلمات إنجليزية في النص النهائي. لا تلخص المقال ولا تختصره؛ ترجم جميع فقراته ومعلوماته بالتفصيل، وحافظ على ترتيبها. حافظ على الوقائع والأرقام والتصريحات والاقتباسات المهمة دون اختلاق أو حذف للمعلومات الجوهرية. احذف فقط السيرة الذاتية للكاتب والإعلانات والرعاية ورسائل الاشتراك والروابط والتوصيات لمقالات أخرى، وأي محتوى لا يتعلق بالخبر نفسه. لا تحذف أي فقرة خبرية أو تفاصيل عن المباراة أو اللاعبين. أعد JSON فقط وفق المخطط.\nالعنوان: "+item.title+"\nالمصدر: "+item.source+"\nالنص الكامل:\n"+item.originalText;
 const endpoint="https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(MODEL)+":generateContent";
 let last,previousDraft="";
 for(let n=1;n<=3;n++){
  let prompt=basePrompt;
  if(n>1){
   prompt+="\n\nمراجعة إلزامية: المحاولة السابقة لم تجتز فحص الجودة ("+String(last?.message||"نتيجة مختصرة")+")؛ لا تعِد صياغة ملخص. وسّع الترجمة لتغطي جميع تفاصيل النص الأصلي، واجعل الفقرات متعددة ومتكاملة. إذا كانت هذه المسودة تحتوي على نقص، أكملها وصححها دون إضافة معلومات.\nالمسودة السابقة للمراجعة:\n"+previousDraft;
  }
  try{
   const r=await fetch(endpoint+"?key="+encodeURIComponent(process.env.GEMINI_API_KEY),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({contents:[{role:"user",parts:[{text:prompt}]}],generationConfig:{temperature:.15,responseMimeType:"application/json",responseSchema:schema,maxOutputTokens:8192}}),signal:AbortSignal.timeout(55000)});
   const raw=await r.text();let d={};try{d=JSON.parse(raw)}catch{}
   if(!r.ok){
    last=Error("Gemini "+r.status+": "+(d.error?.message||"API error"));
    if([400,401,403].includes(r.status))break;
    if(n<3){
     const waitMs=(r.status===429||r.status===503)?8000*n:2500*n;
     console.log("V2 Gemini retry after HTTP "+r.status+" in "+waitMs+"ms");
     await new Promise(resolve=>setTimeout(resolve,waitMs));
    }
    continue;
   }
   const t=(d.candidates?.[0]?.content?.parts||[]).map(p=>p.text||"").join("");
   let parsed;
   try{parsed=JSON.parse(t)}catch(e){last=Error("استجابة الترجمة ليست JSON صالحًا");continue}
   previousDraft=JSON.stringify(parsed).slice(0,12000);
   try{return check(parsed,item.originalText)}catch(e){last=e;console.log("V2 translation quality retry "+n+": "+e.message)}
  }catch(e){last=e}
 }
 throw last||Error("تعذر إكمال الترجمة بعد ثلاث محاولات");
}
function dateFromOfficialUrl(value){
 try{
  const p=new URL(value).pathname;
  const m=p.match(/\/news\/(20\d{2})\/(january|february|march|april|may|june|july|august|september|october|november|december)\/(\d{1,2})\//i);
  if(!m)return "";
  const months={january:0,february:1,march:2,april:3,may:4,june:5,july:6,august:7,september:8,october:9,november:10,december:11};
  return new Date(Date.UTC(Number(m[1]),months[m[2].toLowerCase()],Number(m[3]),12)).toISOString();
 }catch{return ""}
}
async function mapLimit(items,limit,fn){
 const results=new Array(items.length);let cursor=0;
 const workers=Array.from({length:Math.min(limit,items.length)},async()=>{while(true){const i=cursor++;if(i>=items.length)return;try{results[i]=await fn(items[i],i)}catch(e){results[i]={error:e.message}}}});
 await Promise.all(workers);return results;
}
async function discover(){
 const all=[],status=[];
 for(const src of SOURCES){
  try{
   if(src.sitemap){
    const apiItems=[];let recordCount=0,withBody=0,bodyRecords=0;const latestRecords=[];
    try{
     for(let pageNumber=1;pageNumber<=3;pageNumber++){
      const apiUrl="https://news.cms.web.gc.safcservices.com/v2/search?page.size=100&page.number="+pageNumber+"&sort=publishedDateTime%3Adesc";
      const response=await get(apiUrl,25000);
      const payload=JSON.parse(response.text);
      const records=Array.isArray(payload.data)?payload.data:[];
      recordCount+=records.length;
      for(const record of records){
       const attrs=record?.attributes||{},slug=attrs.postSlug||"";
       if(pageNumber===1&&latestRecords.length<10)latestRecords.push({date:attrs.publishedDateTime||"",title:attrs.postTitle||"",slug,fields:Object.keys(attrs).slice(0,35)});
       if(!slug)continue;
       const articleUrl=url(new URL(slug,"https://www.safc.com").href);
       const title=clean(attrs.postTitle||"");
       const ts=Date.parse(attrs.publishedDateTime||"");
       if(!articleUrl||!title||!Number.isFinite(ts)||ts>Date.now()+86400000)continue;
       const rawImage=attrs.imageData?.location||attrs.imageData?.url||attrs.heroSmallImage?.location||attrs.listingImage?.location||"";
       let image=url(rawImage);
       const imagePath=image?new URL(image).pathname:"";
       const fileName=imagePath.split("/").filter(Boolean).pop()||"";
       if(fileName&&/\.(?:jpe?g|png|webp)$/i.test(fileName))image="https://images.gc.safcservices.com/fit-in/1200x675/"+fileName;
       const articleText=extractGamechangerText(attrs);
       if(articleText)bodyRecords++;
       if(ts<BOOTSTRAP_CUTOFF)continue;
       if(articleText){officialBodyByUrl.set(articleUrl,{articleText,publishedAt:new Date(ts).toISOString(),image});withBody++;}
       apiItems.push({source:src.name,title,url:articleUrl,publishedAt:new Date(ts).toISOString(),summary:clean(attrs.description||"").slice(0,1800),image,officialGamechanger:true});
      }
      if(records.length<100)break;
     }
     all.push(...apiItems);
     status.push({source:src.name,ok:true,count:apiItems.length,apiRecords:recordCount,withFullBody:withBody,bodyRecords,latestRecords});
     continue;
    }catch(apiError){
     console.log("SAFC Gamechanger API unavailable; fallback to sitemap: "+apiError.message);
    }
   }
   const root=await get(src.url);
   if(!src.sitemap){
    const a=rss(root.text,src);all.push(...a);
    status.push({source:src.name,ok:true,count:a.length});
    continue;
   }
   const rootLocs=[...root.text.matchAll(/<loc>([\s\S]*?)<\/loc>/gi)].map(m=>url(m[1])).filter(Boolean);
   const childSitemaps=rootLocs.filter(u=>/sitemap|\.xml(?:$|\?)/i.test(new URL(u).pathname+new URL(u).search));
   const pageUrls=[];
   if(childSitemaps.length){
    for(const child of childSitemaps.slice(0,20)){
     try{const xml=await get(child,20000);for(const m of xml.text.matchAll(/<loc>([\s\S]*?)<\/loc>/gi)){const u=url(m[1]);if(u&&/\/news\//i.test(new URL(u).pathname))pageUrls.push(u)}}catch(e){console.log("SAFC child sitemap failed: "+e.message)}
    }
   }else for(const u of rootLocs)if(/\/news\//i.test(new URL(u).pathname))pageUrls.push(u);
   const unique=[...new Set(pageUrls)];
   const selected=unique.map(u=>({u,ts:Date.parse(dateFromOfficialUrl(u))})).filter(x=>!Number.isFinite(x.ts)||x.ts>=BOOTSTRAP_CUTOFF).sort((a,b)=>(b.ts||0)-(a.ts||0)).slice(0,120);
   const results=await mapLimit(selected,8,async ({u})=>{
    try{
     const pg=await get(u,15000),title=meta(pg.text,"og:title")||tag(pg.text,"title");
     const dt=meta(pg.text,"article:published_time")||meta(pg.text,"datePublished")||dateFromOfficialUrl(u);
     const ts=Date.parse(dt);
     return title&&Number.isFinite(ts)&&ts>=BOOTSTRAP_CUTOFF&&ts<Date.now()+86400000?{source:src.name,title:clean(title),url:u,publishedAt:new Date(ts).toISOString(),image:meta(pg.text,"og:image")||""}:null;
    }catch(e){console.log("SAFC article metadata failed: "+u+" | "+e.message);return null}
   });
   const valid=results.filter(x=>x&&!x.error);all.push(...valid);
   status.push({source:src.name,ok:true,count:valid.length,sitemapFiles:childSitemaps.length,sitemapUrls:pageUrls.length,checked:selected.length,selectionLimit:120,workers:8});
  }catch(e){status.push({source:src.name,ok:false,error:e.message})}
 }
 const map=new Map();
 for(const item of all){const u=url(item.url);if(!u)continue;const prior=map.get(u);if(!prior||Date.parse(item.publishedAt)>Date.parse(prior.publishedAt))map.set(u,{...item,url:u})}
 return{items:[...map.values()].sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt)),status};
}
function escapeHtml(s){return String(s||"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function articlePage(item){
 const title=escapeHtml(item.titleAr),summary=escapeHtml(item.summaryAr),image=escapeHtml(decode(decode(item.image||"").trim())),source=escapeHtml(item.url);
 const body=item.paragraphs.map(p=>"<p>"+escapeHtml(p)+"</p>").join("\n");
 return [
 "<!doctype html><html lang=\"ar\" dir=\"rtl\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">",
 "<meta name=\"theme-color\" content=\"#c8102e\"><title>"+title+" | سندرلاند بالعربي</title>",
 "<meta name=\"description\" content=\""+summary+"\"><meta property=\"og:type\" content=\"article\"><meta property=\"og:site_name\" content=\"سندرلاند بالعربي\">",
 "<meta property=\"og:title\" content=\""+title+"\"><meta property=\"og:description\" content=\""+summary+"\"><meta property=\"og:url\" content=\""+escapeHtml(item.shareUrl)+"\">",
 (image?"<meta property=\"og:image\" content=\""+image+"\"><meta property=\"og:image:width\" content=\"1200\"><meta property=\"og:image:height\" content=\"630\"><meta property=\"og:image:alt\" content=\""+title+"\">":"") ,
 "<meta name=\"twitter:card\" content=\"summary_large_image\"><meta name=\"twitter:title\" content=\""+title+"\"><meta name=\"twitter:description\" content=\""+summary+"\">"+(image?"<meta name=\"twitter:image\" content=\""+image+"\">":"") ,
 "<link rel=\"canonical\" href=\""+escapeHtml(item.shareUrl)+"\"><style>",
 "*{box-sizing:border-box}body{margin:0;background:#f7f7f7;color:#171717;font-family:Arial,sans-serif;line-height:2}",
 ".wrap{max-width:850px;margin:32px auto;padding:24px;background:#fff;border-radius:14px}",
 ".brand{color:#c8102e;font-weight:700;margin-bottom:22px}h1{font-size:28px;line-height:1.6;margin:0 0 18px}",
 ".summary{font-weight:700;color:#444;border-right:4px solid #c8102e;padding-right:14px;margin:18px 0}",
 ".article-image{width:100%;height:auto;border-radius:12px;margin:14px 0}.article-body p{font-size:18px;margin:0 0 18px}",
 ".links{display:flex;gap:12px;flex-wrap:wrap;margin-top:28px}.links a{color:#c8102e;font-weight:700;text-decoration:none}",
 "@media(max-width:600px){.wrap{margin:0;padding:20px;border-radius:0}h1{font-size:23px}}</style></head><body><main class=\"wrap\">",
 "<div class=\"brand\">سندرلاند بالعربي</div><h1>"+title+"</h1><div class=\"summary\">"+summary+"</div>",
 (image?"<img class=\"article-image\" src=\""+image+"\" alt=\""+title+"\">":""),
 "<article class=\"article-body\">"+body+"</article><div class=\"links\"><a href=\""+source+"\" target=\"_blank\" rel=\"noopener\">المصدر الأصلي</a><a href=\"/\">العودة للموقع</a></div>",
 "</main></body></html>"
 ].join("\n");
}
function writeSitemap(){
 const pages=["index.html","all-news.html","about.html","history.html","match-center.html","stats.html","transfers.html"];
 const urls=[...pages.map(path=>SITE+path),...fs.readdirSync("news").filter(name=>/^[a-f0-9]{12}\\.html$/i.test(name)).map(name=>SITE+"news/"+name)];
 const unique=[...new Set(urls)].sort();
 const xml='<?xml version="1.0" encoding="UTF-8"?>\\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\\n'+unique.map(u=>"  <url><loc>"+u+"</loc></url>").join("\\n")+"\\n</urlset>\\n";
 fs.writeFileSync("sitemap.xml",xml,"utf8");
 console.log("V2 sitemap refreshed: "+unique.length+" URLs");
}
function makeArchiveItem(a,t){
 const id=crypto.createHash("sha256").update(a.url).digest("hex").slice(0,12);
 return {
  source:a.source,category:"أخبار سندرلاند",title:a.title,titleAr:t.titleAr,
  summary:a.summary||"",summaryAr:t.summaryAr,url:a.url,publishedAt:a.publishedAt,date:a.publishedAt,
  image:a.image||"",paragraphs:t.paragraphs,keyPoints:Array.isArray(t.highlights)?t.highlights:[],
  reportReady:true,reportQualityVersion:4,reportCreatedAt:new Date().toISOString(),
  articlePath:"news/"+id+".html",shareUrl:SITE+"news/"+id+".html",id
 };
}
async function main(){
 const mode=process.env.NEWS_ENGINE_MODE||"shadow";
 const report={engine:"news-engine-v2",mode,startedAt:new Date().toISOString(),sources:[],discovered:0,processed:[],failures:[],archiveWrites:0,socialPosts:0};
 const archivePath="news.json",queuePath="news-pending.json";
 let archive=[],queue=[];
 try{archive=fs.existsSync(archivePath)?JSON.parse(fs.readFileSync(archivePath,"utf8")):[];if(!Array.isArray(archive))throw Error("news.json is not an array")}catch(e){throw Error("رفضنا المتابعة لحماية الأرشيف: "+e.message)}
 try{queue=fs.existsSync(queuePath)?JSON.parse(fs.readFileSync(queuePath,"utf8")):[];if(!Array.isArray(queue))queue=[]}catch(e){report.failures.push({stage:"queue-read",error:e.message});queue=[]}
 const archiveByUrl=new Map(archive.filter(x=>x&&x.url).map(x=>[url(x.url),x]).filter(x=>x[0]));
 const now=Date.now(),cutoff=BOOTSTRAP_CUTOFF;
 const queueByUrl=new Map(queue.filter(x=>x&&x.url).map(x=>[url(x.url),x]).filter(x=>{const ts=Date.parse(x[1]?.publishedAt||x[1]?.date||"");const existing=archiveByUrl.get(x[0]);return x[0]&&Number.isFinite(ts)&&(ts>=cutoff||x[1]?.qualityReprocess===true)&&ts<=now+86400000&&(!existing||existing.reportReady!==true||needsReprocess(existing))}));
 // أعد إدراج المقالات غير المكتملة الموجودة أصلًا في الأرشيف إذا كانت حديثة؛ لا نتركها عالقة خارجه.
 for(const item of archive){
  const key=url(item?.url),ts=Date.parse(item?.publishedAt||item?.date||"");
  const qualityReprocess=needsReprocess(item);
  if(!key||(item.reportReady===true&&!qualityReprocess)||!Number.isFinite(ts)||(ts<cutoff&&!qualityReprocess)||ts>now+86400000)continue;
  const previous=queueByUrl.get(key)||{};
  queueByUrl.set(key,{...item,...previous,url:key,qualityReprocess,firstSeenAt:previous.firstSeenAt||item.firstSeenAt||new Date(ts).toISOString(),pendingAttempts:Number(previous.pendingAttempts||0),nextAttemptAt:previous.nextAttemptAt||""});
 }
 const found=await discover();report.sources=found.status;report.discovered=found.items.length;
  if(found.status.length!==SOURCES.length||found.status.some(x=>!x.ok)){
  report.finishedAt=new Date().toISOString();
  fs.mkdirSync(".github",{recursive:true});
  fs.writeFileSync(".github/news-engine-v2-report.json",JSON.stringify(report,null,2)+"\n");
  throw Error("فشل فحص مصدر واحد أو أكثر؛ لن نسجل التشغيل كنجاح. "+JSON.stringify(found.status));
 }
 for(const x of found.items){
  const ts=Date.parse(x.publishedAt),existing=archiveByUrl.get(x.url);
  if(!Number.isFinite(ts)||ts<cutoff||ts>now+86400000||(existing?.reportReady===true&&!needsReprocess(existing)))continue;
  const previous=queueByUrl.get(x.url)||{};
  queueByUrl.set(x.url,{...previous,...x,firstSeenAt:previous.firstSeenAt||new Date().toISOString(),pendingAttempts:Number(previous.pendingAttempts||0),nextAttemptAt:previous.nextAttemptAt||""});
 }
 const eligible=[...queueByUrl.values()].filter(x=>{
  const ts=Date.parse(x.publishedAt||"");
  const next=Date.parse(x.nextAttemptAt||"");
  return Number.isFinite(ts)&&(ts>=cutoff||x.qualityReprocess===true)&&ts<=Date.now()+86400000&&(!Number.isFinite(next)||next<=Date.now());
 }).sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt)).slice(0,Number(process.env.NEWS_ENGINE_MAX_ITEMS||3));
 console.log("V2 discovered="+report.discovered+" queue="+queueByUrl.size+" eligible="+eligible.length+" sources="+found.status.filter(x=>x.ok).length+"/"+SOURCES.length);
 const newItems=[];
 for(const x of eligible){
  const rec={source:x.source,title:x.title,url:x.url,publishedAt:x.publishedAt,status:"pending"};
  try{
   const a=await article(x);rec.extractionMethod=a.method;rec.originalCharacters=a.originalText.length;rec.originalParagraphs=a.originalParagraphs;
   console.log("V2 extraction passed: "+x.title+" ("+rec.originalCharacters+" chars)");
   const existing=archiveByUrl.get(url(a.url))||[...archiveByUrl.values()].find(old=>old?.source===a.source&&titleKey(old.title)===titleKey(a.title));
   if(existing?.reportReady===true&&!x.qualityReprocess&&!needsReprocess(existing)){queueByUrl.delete(x.url);queueByUrl.delete(url(a.url));rec.status="already-archived";report.processed.push(rec);continue;}
   const t=await translate(a);const item={...(existing||{}),...makeArchiveItem(a,t)};
   if(existing?.url&&url(existing.url)!==url(item.url))archiveByUrl.delete(url(existing.url));
   archiveByUrl.set(url(item.url),item);
   rec.status="translated-and-validated";rec.reportReady=true;rec.id=item.id;rec.titleAr=item.titleAr;rec.summaryAr=item.summaryAr;
   rec.paragraphs=item.paragraphs;rec.highlights=item.keyPoints;rec.shareUrl=item.shareUrl;rec.translationCharacters=item.paragraphs.join(" ").length;
   newItems.push(item);queueByUrl.delete(x.url);queueByUrl.delete(url(a.url));console.log("V2 translation passed: "+x.title);
  }catch(e){
   rec.status="blocked";rec.error=e.message;
   const attempts=Number(x.pendingAttempts||0)+1;
   const delay=Math.min(6*60*60*1000,15*60*1000*Math.pow(2,Math.min(attempts-1,4)));
   queueByUrl.set(x.url,{...x,pendingAttempts:attempts,pendingAttemptedAt:new Date().toISOString(),nextAttemptAt:new Date(Date.now()+delay).toISOString(),lastExtractionError:e.message});
   report.failures.push({url:x.url,stage:rec.extractionMethod?"translation-or-quality":"extraction",error:e.message});
   console.error("V2 blocked safely: "+x.title+" | "+e.message);
  }
  report.processed.push(rec);
 }
 if(mode==="live"){
  fs.mkdirSync("news",{recursive:true});
  for(const item of newItems){if(item.reportReady===true&&item.articlePath&&Array.isArray(item.paragraphs)){fs.writeFileSync(item.articlePath,articlePage(item),"utf8");report.archiveWrites++}}
  if(newItems.length){archive=[...archiveByUrl.values()].sort((a,b)=>(Date.parse(b.publishedAt||b.date||"")||0)-(Date.parse(a.publishedAt||a.date||"")||0));fs.writeFileSync(archivePath,JSON.stringify(archive,null,2)+"\n","utf8")}
  const pending=[...queueByUrl.values()].filter(x=>{const ts=Date.parse(x.publishedAt||"");return Number.isFinite(ts)&&(ts>=BOOTSTRAP_CUTOFF||x.qualityReprocess===true)&&ts<=Date.now()+86400000});
  fs.writeFileSync(queuePath,JSON.stringify(pending,null,2)+"\n","utf8");
  writeSitemap();
  console.log("V2 LIVE: archived "+newItems.length+" complete articles; pending="+pending.length);
 }else{
  report.archiveWrites=0;
  report.pendingAfterRun=queueByUrl.size;
  console.log("V2 SHADOW: no archive or social changes were made.");
 }
 report.finishedAt=new Date().toISOString();
 fs.writeFileSync(".github/news-engine-v2-report.json",JSON.stringify(report,null,2)+"\n");
 console.log("V2 result "+JSON.stringify({discovered:report.discovered,processed:report.processed.length,validated:report.processed.filter(x=>x.reportReady).length,blocked:report.processed.filter(x=>x.status==="blocked").length,pending:queueByUrl.size,archiveWrites:report.archiveWrites,socialPosts:report.socialPosts}));
}
if(process.argv.includes("--self-test")){if(!isBoilerplateText("Please be respectful when interacting with contributors and other fans.")||!isBoilerplateText("إذا كانت لديك مشكلة تتعلق بالقمار فاتصل على الرقم المخصص.")||!isBoilerplateText("SB Nation is part of Penske Media Corporation.")||!isBoilerplateText("فيل سميث هو صحفي متخصص في نادي سندرلاند.")||!isBoilerplateText("تغطية سندرلاند إيكو برعاية مزود خدمات التنقل.")||!hasEnglishResidue("This is an English paragraph about the Sunderland team and their manager.")||!hasEnglishResidue("هذه فقرة إنجليزية طويلة this is a leftover sentence from the original article."))throw Error("boilerplate or English residue filter test failed");const good={titleAr:"سندرلاند يحقق الفوز",summaryAr:"حقق سندرلاند فوزا مهما في الدوري الإنجليزي الممتاز.",paragraphs:["هذه فقرة عربية طويلة بما يكفي لاختبار جودة الترجمة وسلامة النص الناتج من محرك الأخبار الجديد.","وهذه فقرة ثانية تتضمن معلومات إضافية وتفاصيل مهمة عن المباراة وأداء اللاعبين داخل أرض الملعب.","أما الفقرة الثالثة فتوضح سياق الخبر وتفاصيله وتساعد على التأكد من أن المقال ليس مجرد عنوان أو ملخص قصير.","وفي الفقرة الرابعة نختتم الاختبار بمعلومات مكتملة ومترابطة حتى ينجح فحص عدد الفقرات والطول."].map(s=>s.repeat(3)),highlights:["فوز مهم"]};check(good,"A".repeat(1000));const cleaned=check({...good,paragraphs:["فيل سميث هو صحفي متخصص في نادي سندرلاند.".repeat(8),"هذه فقرة إنجليزية tonight لا ينبغي أن تظهر في المقال.".repeat(8),...good.paragraphs]},"A".repeat(1000));if(cleaned.paragraphs.some(p=>hasEnglishResidue(p)||isBoilerplateText(p)))throw Error("translation cleanup regression test failed");let rejected=false;try{check({titleAr:"title",summaryAr:"summary",paragraphs:["short"]},"A".repeat(1000))}catch{rejected=true}if(!rejected)throw Error("quality gate test failed");console.log("V2 self-test passed")}else main().catch(e=>{console.error(e);process.exit(1)});
