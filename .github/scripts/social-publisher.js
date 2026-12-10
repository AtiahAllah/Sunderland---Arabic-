const fs = require("node:fs");
const crypto = require("node:crypto");
const NEWS_FILE = "news.json";
const STATE_FILE = ".github/social-publishing-state.json";
const SITE_URL = "https://sunderlandarabic.github.io/";
function readJson(path, fallback) { return fs.existsSync(path) ? JSON.parse(fs.readFileSync(path, "utf8")) : fallback; }
function isArabic(value) { return typeof value === "string" && /[\u0600-\u06FF]/.test(value); }
function validHttpUrl(value) { try { const u = new URL(value); return u.protocol === "https:" || u.protocol === "http:"; } catch { return false; } }
function articleId(item) { return crypto.createHash("sha256").update(String(item.url || "").trim().toLowerCase().replace(/\/+$/, "")).digest("hex").slice(0, 20); }
function cleanText(value) { return String(value || "").replace(/\s+/g, " ").trim(); }
function xWeight(text) { let n = 0; for (const c of text) n += c.codePointAt(0) <= 0x10ff ? 1 : 2; return n; }
function truncateForX(text, limit) { let out = "", n = 0; for (const c of text) { const w = xWeight(c); if (n + w > limit) break; out += c; n += w; } return out.trimEnd(); }
function makePostText(item, link, platform) {
  const prefix = "📰 ";
  const title = cleanText(item.titleAr);
  const summary = cleanText(item.summaryAr) || "للاطلاع على تفاصيل الخبر، اقرأ التقرير كاملًا عبر الرابط.";
  if (platform !== "x") {
    return prefix + title + "\n\n" + summary + "\n\nاقرأ التفاصيل:\n" + link;
  }

  // Short X format for unverified accounts: concise headline, summary, then link.
  const footer = "\n\nالتفاصيل:\n" + link;
  const fixedWeight = xWeight(prefix) + 23 + xWeight("\n\nالتفاصيل:\n");
  const safeTitle = truncateForX(title, 100);
  const summaryLimit = Math.max(0, 280 - fixedWeight - xWeight(safeTitle) - xWeight("\n\n"));
  const safeSummary = truncateForX(summary, summaryLimit);
  return prefix + safeTitle + (safeSummary ? "\n\n" + safeSummary : "") + footer;
}

async function postTelegram(token, channel, message) {
  const r = await fetch("https://api.telegram.org/bot" + token + "/sendMessage", { method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify({chat_id:channel,text:message,disable_web_page_preview:false}), signal:AbortSignal.timeout(30000) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.ok !== true) throw new Error("Telegram API " + r.status + ": " + JSON.stringify(d).slice(0,400));
  return d.result && d.result.message_id ? d.result.message_id : true;
}
async function postX(token, message) {
  const r = await fetch("https://api.x.com/2/tweets", { method:"POST", headers:{authorization:"Bearer " + token,"content-type":"application/json"}, body:JSON.stringify({text:message}), signal:AbortSignal.timeout(30000) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.data || !d.data.id) throw new Error("X API " + r.status + ": " + JSON.stringify(d).slice(0,400));
  return d.data.id;
}
async function main() {
  const tg = process.env.TELEGRAM_BOT_TOKEN, channel = process.env.TELEGRAM_CHANNEL_ID, xt = process.env.X_ACCESS_TOKEN;
  if (!tg && !xt) { console.log("النشر متوقف بأمان. أضف TELEGRAM_BOT_TOKEN أو X_ACCESS_TOKEN."); return; }
  if (tg && !channel) console.log("تم تخطي تيليجرام: معرّف القناة غير مضبوط.");
  if (!tg) console.log("تم تخطي تيليجرام: TELEGRAM_BOT_TOKEN غير مضبوط.");
  if (!xt) console.log("تم تخطي X: X_ACCESS_TOKEN غير مضبوط.");
  const news = readJson(NEWS_FILE, []);
  const publishAfter = Date.parse(state.publishAfter || "");
  const firstRun = !fs.existsSync(STATE_FILE);
  const state = readJson(STATE_FILE, {version:1,articles:{}});
  if (!Array.isArray(news)) throw new Error("news.json ليس مصفوفة أخبار");
  if (!state.articles || typeof state.articles !== "object") state.articles = {};
  let changed = false, failures = 0, tgCount = 0, xCount = 0;
  // لا تنشر على المنصات إلا المقالات العربية المكتملة فعلًا، وليس العناوين أو المسودات.
  const candidates = news.filter(i =>
    i &&
    i.reportReady === true &&
    Array.isArray(i.paragraphs) &&
    i.paragraphs.length >= 2 &&
    i.paragraphs.join(" ").trim().length >= 700 &&
    isArabic(i.titleAr) &&
    isArabic(i.summaryAr) &&
    validHttpUrl(i.url) &&
    (!i.shareUrl || validHttpUrl(i.shareUrl)) &&
    (!Number.isFinite(publishAfter) || Date.parse(i.publishedAt || i.pubDate || i.date || i.published || "") > publishAfter)
  );
  if (Number.isFinite(publishAfter)) console.log("تم تصفير الأرشيف السابق؛ النشر يبدأ من: " + new Date(publishAfter).toISOString());
  console.log("الأخبار الجديدة المؤهلة للنشر: " + candidates.length);
  if (state.telegramBackfillAll) {
    for (const item of candidates) {
      const id = articleId(item);
      const rec = state.articles[id] || {url:item.url,titleAr:cleanText(item.titleAr),x:true};
      rec.telegram = false;
      rec.x = true;
      rec.backfillPending = true;
      state.articles[id] = rec;
    }
    state.telegramBackfillAll = false;
    changed = true;
    console.log("تم تجهيز " + candidates.length + " خبرًا للنشر التاريخي على تيليجرام فقط.");
  }
  if (firstRun) {
    for (const item of candidates) {
      const id = articleId(item);
      state.articles[id] = {url:item.url,titleAr:cleanText(item.titleAr),telegram:true,x:true,baseline:true,updatedAt:new Date().toISOString()};
    }
    fs.mkdirSync(".github",{recursive:true});
    fs.writeFileSync(STATE_FILE,JSON.stringify(state,null,2)+"\n","utf8");
    console.log("تم إنشاء سجل البداية للأخبار الحالية دون نشرها، لتجنب إرسال أرشيف الأخبار دفعة واحدة. ستُنشر الأخبار الجديدة في التشغيل القادم.");
    return;
  }
  for (const item of candidates) {
    const id = articleId(item), title = cleanText(item.titleAr), link = validHttpUrl(item.shareUrl) ? item.shareUrl : SITE_URL;
    const rec = state.articles[id] || {url:item.url,telegram:false,x:false};
    const tgText = makePostText(item, link, "telegram");
    if (tg && channel && !rec.telegram) {
      try { rec.telegramMessageId = await postTelegram(tg,channel,tgText); rec.telegram = true; tgCount++; changed = true; console.log("نُشر في تيليجرام: " + title); }
      catch(e) { failures++; console.error("فشل تيليجرام: " + e.message); }
    }
    if (xt && !rec.x) {
      try { rec.xPostId = await postX(xt,makePostText(item,link,"x")); rec.x = true; xCount++; changed = true; console.log("نُشر في X: " + title); }
      catch(e) { failures++; console.error("فشل X: " + e.message); }
    }
    rec.url = item.url; rec.titleAr = title; rec.backfillPending = false; rec.updatedAt = new Date().toISOString(); state.articles[id] = rec;
    await new Promise(resolve => setTimeout(resolve,350));
  }
  const keys = Object.keys(state.articles);
  if (keys.length > 500) { keys.sort((a,b) => String(state.articles[a].updatedAt || "").localeCompare(String(state.articles[b].updatedAt || ""))); for (const k of keys.slice(0,keys.length-500)) delete state.articles[k]; changed = true; }
  if (changed || !fs.existsSync(STATE_FILE)) { fs.mkdirSync(".github",{recursive:true}); fs.writeFileSync(STATE_FILE,JSON.stringify(state,null,2)+"\n","utf8"); }
  console.log("النتيجة: تيليجرام " + tgCount + " | X " + xCount + " | إخفاقات " + failures);
  if (failures) console.log("ستعاد محاولة النشر غير المكتمل في التشغيل القادم.");
}
main().catch(e => { console.error(e); process.exit(1); });
