const fs = require("fs");

const NEWS_FILE = "news.json";
const AVAILABILITY_FILE = "availability.json";
const REVIEW_FILE = "availability-review.json";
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

const INJURY = /\b(injured|injury|ruled out|will miss|sidelined|fitness test|not available due to injury|out with|hamstring|calf injury|knee injury|muscle injury|illness)\b|إصاب|مصاب|سيغيب بسبب|غير متاح بسبب الإصابة|وعكة صحية/i;
const SUSPENSION = /\b(suspended|suspension|serving a ban|one-match ban|two-match ban|three-match ban|banned for)\b|موقوف بسبب|إيقاف لمدة|ينفذ عقوبة الإيقاف/i;
const clean = (v, max=1200) => String(v || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0,max);
const escapeRegex = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const validUrl = value => { try { return ["https:", "http:"].includes(new URL(value).protocol); } catch { return false; } };

function contextFor(article, name) {
  const match = new RegExp(escapeRegex(name), "i").exec(article);
  if (!match) return "";
  return article.slice(Math.max(0, match.index - 180), Math.min(article.length, match.index + match[0].length + 260));
}

async function main() {
  for (const file of [NEWS_FILE, AVAILABILITY_FILE, SQUAD_FILE]) {
    if (!fs.existsSync(file)) throw new Error("ملف مطلوب غير موجود: " + file);
  }
  const news = JSON.parse(fs.readFileSync(NEWS_FILE, "utf8"));
  const availability = JSON.parse(fs.readFileSync(AVAILABILITY_FILE, "utf8"));
  const squad = JSON.parse(fs.readFileSync(SQUAD_FILE, "utf8"));
  if (!Array.isArray(news) || !Array.isArray(availability.players) || !Array.isArray(squad.squad)) {
    throw new Error("صيغة أحد ملفات البيانات غير صحيحة");
  }

  const aliases = {...ARABIC_NAMES};
  for (const player of squad.squad) {
    if (player.name && !aliases[player.name]) aliases[player.name] = player.name;
  }

  const trustedOfficial = new Set(["SAFC Official"]);
  const trustedPress = new Set(["Sunderland Echo", "Roker Report"]);
  const recent = news.filter(item => item && validUrl(item.url))
    .sort((a,b) => new Date(b.publishedAt || b.date || 0) - new Date(a.publishedAt || a.date || 0))
    .slice(0, 60);

  const current = new Map(availability.players.map(player => [player.name, {...player}]));
  const reviewMap = new Map();
  let published = 0;

  for (const item of recent) {
    if (!trustedOfficial.has(item.source) && !trustedPress.has(item.source)) continue;
    const article = [
      item.title, item.titleAr, item.summary, item.summaryAr,
      ...(Array.isArray(item.paragraphs) ? item.paragraphs : [])
    ].map(value => clean(value)).join(" ");
    if (!article) continue;

    for (const [englishName, arabicName] of Object.entries(aliases)) {
      const context = contextFor(article, englishName);
      if (!context) continue;

      // "injury time" describes match time, not a player injury.
      const injuryContext = context.replace(/\binjury\s+time\b/gi, "");
      const type = SUSPENSION.test(context) ? "suspension" : INJURY.test(injuryContext) ? "injury" : "";
      if (!type) continue;

      const candidate = {
        name: arabicName,
        type,
        source: item.source,
        title: clean(item.title, 220),
        sourceUrl: item.url,
        sourceDate: item.publishedAt || item.date || "",
        excerpt: clean(context, 420)
      };

      if (!trustedOfficial.has(item.source)) {
        const key = arabicName + "|" + type;
        if (!reviewMap.has(key)) reviewMap.set(key, candidate);
        continue;
      }

      const playerInfo = squad.squad.find(player => player.name === englishName);
      const existing = current.get(arabicName) || {};
      const status = type === "suspension" ? "إيقاف — وفق إعلان النادي" : "إصابة — وفق إعلان النادي";
      const record = {
        name: arabicName,
        role: playerInfo?.role || existing.role || "لاعب",
        type,
        status,
        reason: clean(context, 180),
        returnDate: "غير محدد — لم يعلن النادي موعدًا مؤكدًا",
        note: "حالة مستخرجة من خبر رسمي للنادي. راجع المصدر لأي تحديث لاحق.",
        sourceUrl: item.url,
        sourceDate: item.publishedAt || item.date || ""
      };
      const old = current.get(arabicName);
      if (!old || old.sourceUrl !== record.sourceUrl || old.type !== record.type || old.status !== record.status) {
        current.set(arabicName, record);
        published++;
      }
    }
  }

  const now = new Date();
  const label = new Intl.DateTimeFormat("ar-SA", {
    timeZone: "Asia/Riyadh", day: "numeric", month: "long", year: "numeric"
  }).format(now);

  availability.players = [...current.values()];
  availability.note = "تُنشر الحالات تلقائيًا فقط عند ورود ذكر واضح في خبر رسمي من نادي سندرلاند. أخبار الصحف والمصادر الأخرى تُحوّل إلى قائمة مراجعة ولا تُنشر قبل التحقق.";
  if (published > 0) {
    availability.updatedAt = now.toISOString();
    availability.updatedLabel = label;
    fs.writeFileSync(AVAILABILITY_FILE, JSON.stringify(availability, null, 2) + "\n", "utf8");
  }

  const review = {
    updatedAt: now.toISOString(),
    updatedLabel: label,
    note: "هذه مرشحات من مصادر صحفية وليست حالات معتمدة. راجع الرابط قبل إضافتها إلى مركز الغيابات.",
    candidates: [...reviewMap.values()]
  };
  fs.writeFileSync(REVIEW_FILE, JSON.stringify(review, null, 2) + "\n", "utf8");

  console.log("حالات أضيفت أو حُدثت من أخبار النادي الرسمية:", published);
  console.log("مرشحات صحفية بانتظار المراجعة:", review.candidates.length);
  console.log("لم تُحذف أي حالة تلقائيًا، ولم يُعتمد أي إيقاف من مجرد ذكر بطاقة حمراء.");
}

main().catch(error => { console.error(error); process.exit(1); });
