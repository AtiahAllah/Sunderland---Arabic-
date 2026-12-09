const fs = require("fs");

const NEWS_FILE = "news.json";
const SQUAD_FILE = "squad.json";
const ARABIC_NAMES = {
  "Romaine Mundle":"رومين ماندل",
  "Dan Ballard":"دان بالارد",
  "Enzo Le Fée":"إنزو لو في",
  "Enzo Le Fee":"إنزو لو في",
  "Granit Xhaka":"غرانيت تشاكا",
  "Omar Alderete":"عمر ألديريتي",
  "Habib Diarra":"حبيب ديارا",
  "Brian Brobbey":"برايان بروبي",
  "Thomas Meunier":"توماس مونييه",
  "Nordi Mukiele":"نوردي موكييلي",
  "Robin Roefs":"روبن روفس",
  "Luke O'Nien":"لوك أونين",
  "Trai Hume":"تراي هيوم",
  "Chris Rigg":"كريس ريغ",
  "Reinildo Mandava":"رينيلدو",
  "Chemsdine Talbi":"شمس الدين طالبي",
  "Noah Sadiki":"نواه صديقي",
  "Jobe Bellingham":"جوب بيلينغهام"
};

const INJURY = /(injur|injured|ruled out|hamstring|calf|knee|thigh|muscle|illness|sick|إصاب|مصاب|وعكة|مرض|أوتار|ربلة|ركبة|فخذ|عضل)/i;
const SUSPENSION = /(suspend|suspension|ban|red card|sent off|إيقاف|موقوف|بطاقة حمراء|طرد)/i;
const clean = v => String(v || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

async function main() {
  if (![NEWS_FILE, SQUAD_FILE].every(fs.existsSync)) throw new Error("ملفات البيانات المطلوبة غير موجودة");
  const news = JSON.parse(fs.readFileSync(NEWS_FILE, "utf8"));
  const squad = JSON.parse(fs.readFileSync(SQUAD_FILE, "utf8"));
  if (!Array.isArray(news) || !Array.isArray(squad.squad)) throw new Error("صيغة البيانات غير صحيحة");

  const aliases = {...ARABIC_NAMES};
  for (const p of squad.squad) if (p.name && !aliases[p.name]) aliases[p.name] = p.name;
  const trustedSources = new Set(["Sunderland AFC", "Sunderland Echo"]);
  const latest = news
    .filter(n => n && trustedSources.has(n.source) && /^https?:\/\//i.test(n.url || ""))
    .sort((a,b) => new Date(b.publishedAt || b.date || 0) - new Date(a.publishedAt || a.date || 0))
    .slice(0, 40);

  let candidates = 0;
  for (const item of latest) {
    const article = [item.title, item.titleAr, item.summary, item.summaryAr,
      ...(Array.isArray(item.paragraphs) ? item.paragraphs : [])].map(clean).join(" ");
    for (const [english, arabic] of Object.entries(aliases)) {
      const escaped = english.replace(/[.*+?^\$\{\}()|[\]\\]/g, "\\$&");
      const match = new RegExp(escaped, "i").exec(article);
      if (!match) continue;
      const context = article.slice(Math.max(0, match.index - 180), Math.min(article.length, match.index + match[0].length + 220));
      const type = SUSPENSION.test(context) ? "احتمال إيقاف" : INJURY.test(context) ? "احتمال إصابة" : "";
      if (!type) continue;
      candidates++;
      console.log(JSON.stringify({
        review: "يتطلب تحققًا بشريًا — لم يتم تعديل المركز",
        player: arabic,
        candidate: type,
        source: item.source,
        title: clean(item.title),
        url: item.url,
        date: item.publishedAt || item.date || ""
      }));
    }
  }
  console.log("انتهى الفحص اليومي. مرشحات للمراجعة:", candidates);
  console.log("وضع آمن: هذا الفحص لا يضيف أو يحذف أو يغيّر أي لاعب في availability.json.");
}

main().catch(error => { console.error(error); process.exit(1); });
