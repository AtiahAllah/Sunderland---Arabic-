const fs = require("fs");

const FILE = "availability.json";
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

const INJURY = /(injur|injured|fitness issue|ruled out|hamstring|calf|knee|thigh|muscle|illness|sick|إصاب|مصاب|وعكة|مرض|أوتار|ربلة|ركبة|فخذ|عضل)/i;
const SUSPENSION = /(suspend|suspension|ban|red card|sent off|إيقاف|موقوف|بطاقة حمراء|طرد)/i;
const RETURN = /(back in training|returned to training|available again|fit again|back from injury|return to action|returned to the squad|انضم للتدريبات|عاد للتدريبات|عاد للمشاركة|أصبح جاهز|بات جاهز|تعافى|انتهى الإيقاف|نفذ الإيقاف)/i;

const clean = (v, max = 500) => String(v || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const validUrl = v => { try { return ["https:", "http:"].includes(new URL(v).protocol); } catch { return false; } };

async function main() {
  if (![FILE, NEWS_FILE, SQUAD_FILE].every(fs.existsSync)) throw new Error("ملفات البيانات المطلوبة غير موجودة");
  const current = JSON.parse(fs.readFileSync(FILE, "utf8"));
  const news = JSON.parse(fs.readFileSync(NEWS_FILE, "utf8"));
  const squad = JSON.parse(fs.readFileSync(SQUAD_FILE, "utf8"));
  if (!Array.isArray(current.players) || !Array.isArray(news) || !Array.isArray(squad.squad)) throw new Error("صيغة البيانات غير صحيحة");

  const records = new Map(current.players.map(p => [p.name, {...p}]));
  const aliases = {...ARABIC_NAMES};
  for (const p of squad.squad) if (p.name && !aliases[p.name]) aliases[p.name] = p.name;
  const orderedNews = news.filter(n => n && validUrl(n.url))
    .sort((a,b) => new Date(b.publishedAt || b.date || 0) - new Date(a.publishedAt || a.date || 0))
    .slice(0, 40);

  let changes = 0;
  for (const item of orderedNews) {
    const text = [
      item.title, item.titleAr, item.summary, item.summaryAr,
      ...(Array.isArray(item.paragraphs) ? item.paragraphs : []),
      ...(Array.isArray(item.keyPoints) ? item.keyPoints : [])
    ].map(v => clean(v, 5000)).join(" ");
    if (!text.trim()) continue;

    for (const [english, arabic] of Object.entries(aliases)) {
      const escaped = english.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (!new RegExp(escaped, "i").test(text)) continue;
      const currentPlayer = records.get(arabic);
      const type = SUSPENSION.test(text) ? "suspension" : INJURY.test(text) ? "injury" : "";
      const isReturn = RETURN.test(text);

      if (isReturn && currentPlayer) {
        // لا نزيل الحالة إلا إذا ورد اسم اللاعب مع إشارة صريحة للعودة/الجاهزية.
        records.delete(arabic);
        changes++;
        console.log("تم إنهاء الحالة بعد خبر عودة صريح:", arabic);
        continue;
      }
      if (!type) continue;

      const nameInText = text.match(new RegExp(escaped, "i"));
      if (!nameInText) continue;
      const index = text.toLowerCase().indexOf(nameInText[0].toLowerCase());
      const context = text.slice(Math.max(0,index-220), Math.min(text.length,index+420));
      if (!(type === "suspension" ? SUSPENSION : INJURY).test(context)) continue;

      const existing = currentPlayer || {};
      const role = squad.squad.find(p => p.name === english)?.role || existing.role || "لاعب";
      records.set(arabic, {
        name: arabic,
        role,
        type,
        status: type === "suspension" ? "إيقاف مؤكد بحسب الخبر" : "مصاب — وفق آخر خبر منشور",
        reason: clean(context, 180),
        returnDate: "غير محدد",
        note: "آخر تحديث مستخرج من خبر منشور بتاريخ " + clean(item.publishedAt || item.date || "غير محدد", 40) + "؛ راجع المصدر للتفاصيل.",
        sourceUrl: item.url,
        sourceDate: item.publishedAt || item.date || ""
      });
      changes++;
    }
  }

  const players = [...records.values()];
  const serializedBefore = JSON.stringify(current.players);
  const serializedAfter = JSON.stringify(players);
  if (serializedBefore === serializedAfter) {
    console.log("تم فحص آخر الأخبار؛ لا يوجد تغيير مؤكد يمكن استخراجه آليًا.");
    return;
  }

  const updatedAt = new Date().toISOString();
  const output = {
    updatedAt,
    updatedLabel: new Intl.DateTimeFormat("ar-SA", {timeZone:"Asia/Riyadh",day:"numeric",month:"long",year:"numeric"}).format(new Date(updatedAt)),
    note: "تُفحص الأخبار تلقائيًا كل ساعتين. تُضاف الحالات عند وجود ذكر واضح للاعب والإصابة أو الإيقاف، ولا يُعتمد موعد عودة غير مؤكد.",
    players
  };
  fs.writeFileSync(FILE, JSON.stringify(output,null,2)+"\n","utf8");
  console.log("تم تحديث المركز. عدد الحالات:", players.length, "| تغييرات مرصودة:", changes);
}

main().catch(error => { console.error(error); process.exit(1); });
