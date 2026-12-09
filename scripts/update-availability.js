const fs = require("fs");

const API_KEY = process.env.GEMINI_API_KEY;
const MODEL = "gemini-3.8-flash";
const FILE = "availability.json";
const NEWS_FILE = "news.json";
const MAX_ITEMS = 35;

function fail(message) {
  console.error(message);
  process.exit(1);
}

function validUrl(value) {
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol);
  } catch {
    return false;
  }
}

function clean(value, max = 5000) {
  return String(value || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

async function main() {
  if (!API_KEY) fail("GEMINI_API_KEY غير موجود في GitHub Secrets");
  if (!fs.existsSync(FILE) || !fs.existsSync(NEWS_FILE)) {
    fail("ملف availability.json أو news.json غير موجود");
  }

  const current = JSON.parse(fs.readFileSync(FILE, "utf8"));
  const news = JSON.parse(fs.readFileSync(NEWS_FILE, "utf8"));
  if (!Array.isArray(current.players) || !Array.isArray(news)) {
    fail("صيغة ملفات البيانات غير صحيحة");
  }

  const relevant = news
    .filter(item => item && validUrl(item.url))
    .filter(item => {
      const text = [
        item.title, item.summary, item.titleAr, item.summaryAr,
        ...(Array.isArray(item.paragraphs) ? item.paragraphs : []),
        ...(Array.isArray(item.keyPoints) ? item.keyPoints : [])
      ].join(" ").toLowerCase();
      return /(injur|injured|fitness|ruled out|return to train|back in training|available|suspend|suspension|red card|ban|إصاب|مصاب|غياب|جاهز|عودة|تدريب|إيقاف|طرد|بطاقة حمراء|موقوف)/i.test(text);
    })
    .sort((a, b) => new Date(b.publishedAt || b.date || 0) - new Date(a.publishedAt || a.date || 0))
    .slice(0, MAX_ITEMS)
    .map(item => ({
      source: clean(item.source, 100),
      title: clean(item.title, 300),
      titleAr: clean(item.titleAr, 300),
      summary: clean(item.summary, 900),
      summaryAr: clean(item.summaryAr, 900),
      paragraphs: Array.isArray(item.paragraphs) ? item.paragraphs.map(p => clean(p, 1200)).slice(0, 8) : [],
      keyPoints: Array.isArray(item.keyPoints) ? item.keyPoints.map(p => clean(p, 300)).slice(0, 6) : [],
      publishedAt: item.publishedAt || item.date || "",
      url: item.url
    }));

  if (!relevant.length) {
    console.log("لا توجد أخبار إصابات أو إيقافات جديدة؛ تم الاحتفاظ بالحالات الحالية دون تغيير.");
    return;
  }

  const prompt = `
أنت محرر بيانات رياضية. حدّث سجل إصابات وإيقافات نادي Sunderland AFC اعتمادًا حصريًا على الأخبار المرفقة والسجل الحالي.
أعد JSON صالحًا فقط بالشكل:
{"players":[{"name":"الاسم بالعربية","role":"المركز إن كان معلومًا وإلا لاعب","type":"injury أو doubt أو suspension","status":"حالة عربية قصيرة","reason":"سبب مثبت في المصدر","returnDate":"موعد مؤكد فقط أو غير محدد","note":"معلومة موجزة مع تاريخ الخبر","sourceUrl":"رابط الخبر الذي يثبت الحالة","sourceDate":"تاريخ الخبر"}]}
قواعد إلزامية:
- لا تخترع إصابة أو إيقافًا أو اسم لاعب أو موعد عودة.
- أضف لاعبًا فقط إذا كان الخبر يثبت صراحة إصابة/غيابًا طبيًا أو إيقافًا/طردًا مرتبطًا بسندرلاند.
- حدّث حالة لاعب موجود إذا ورد تحديث صريح عن إصابته أو عودته أو إيقافه.
- احذف اللاعب من القائمة فقط إذا ورد صراحة أنه عاد وأصبح متاحًا، أو انتهى إيقافه/نفّذ العقوبة. لا تحذف حالة لمجرد عدم ذكرها في الأخبار.
- لا تعتبر الشك أو التقييم الطبي إصابة مؤكدة؛ استخدم doubt عند عدم وضوح الجاهزية.
- الطرد لا يعني تلقائيًا إيقافًا في المباراة التالية إلا إذا أكد المصدر العقوبة أو الإيقاف.
- لا تضع موعدًا تقديريًا على أنه مؤكد؛ اكتب "غير محدد" عند غياب تاريخ رسمي.
- احتفظ بكل الحالات الحالية التي لا يوجد في الأخبار دليل صريح على انتهائها.
- استخدم أسماء اللاعبين بالعربية كما في السجل، ولا تكرر اللاعب.
- إذا لم يوجد أي تحديث موثوق، أعد نفس السجل الحالي دون تغييرات.
السجل الحالي:
${JSON.stringify(current.players)}
الأخبار الحديثة:
${JSON.stringify(relevant)}
`;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${API_KEY}`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.1, responseMimeType: "application/json" }
    }),
    signal: AbortSignal.timeout(60000)
  });

  if (!response.ok) {
    const body = await response.text();
    fail("فشل Gemini: HTTP " + response.status + " " + body.slice(0, 1000));
  }

  const payload = await response.json();
  const raw = payload.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("") || "";
  if (!raw) fail("Gemini لم يُرجع بيانات");

  let parsed;
  try {
    parsed = JSON.parse(raw.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim());
  } catch {
    fail("استجابة Gemini ليست JSON صالحًا: " + raw.slice(0, 500));
  }

  if (!Array.isArray(parsed.players)) fail("لم تُرجع الاستجابة قائمة لاعبين");

  const allowed = new Set(["injury", "doubt", "suspension"]);
  const players = parsed.players.filter(p =>
    p && typeof p.name === "string" && p.name.trim() &&
    allowed.has(p.type) && typeof p.status === "string" &&
    typeof p.reason === "string" && validUrl(p.sourceUrl)
  ).map(p => ({
    name: clean(p.name, 100),
    role: clean(p.role || "لاعب", 60),
    type: p.type,
    status: clean(p.status, 100),
    reason: clean(p.reason, 180),
    returnDate: clean(p.returnDate || "غير محدد", 100),
    note: clean(p.note || "", 300),
    sourceUrl: p.sourceUrl,
    sourceDate: clean(p.sourceDate || "", 40)
  }));

  const previous = JSON.stringify(current.players);
  const next = JSON.stringify(players);
  const updatedAt = new Date().toISOString();

  // لا نغيّر وقت آخر تحديث إذا لم تتغير الحالات فعليًا.
  if (previous === next) {
    console.log("تم الفحص؛ لا يوجد تغيير موثق في حالات اللاعبين.");
    return;
  }

  const result = {
    updatedAt,
    updatedLabel: new Intl.DateTimeFormat("ar-SA", {
      timeZone: "Asia/Riyadh", day: "numeric", month: "long", year: "numeric"
    }).format(new Date(updatedAt)),
    note: "تُراجع الحالات تلقائيًا كل ساعتين اعتمادًا على أخبار سندرلاند المنشورة. المواعيد غير المؤكدة تظهر كغير محددة.",
    players
  };

  fs.writeFileSync(FILE, JSON.stringify(result, null, 2) + "\n", "utf8");
  console.log("تم تحديث مركز الغيابات. الحالات الحالية:", players.length);
  console.log("أضيف/عُدّل/أزيل:", Math.abs(players.length - current.players.length), "حالة صافيًا؛ راجع فروق Git قبل النشر.");
}

main().catch(error => fail(error.stack || error.message));
