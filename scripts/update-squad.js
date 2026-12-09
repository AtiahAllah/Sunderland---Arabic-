
const fs = require("fs");

const SOURCE = "https://www.safc.com/teams/Men";
const OUTPUT = "squad.json";

const positions = {
  goalkeeper: "حارس",
  defender: "مدافع",
  midfielder: "وسط",
  forward: "هجوم"
};

function cleanText(value) {
  return String(value || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

function findPlayers(data, results = []) {
  if (!data || typeof data !== "object") return results;

  if (Array.isArray(data)) {
    for (const item of data) findPlayers(item, results);
    return results;
  }

  const name =
    data.name ||
    data.playerName ||
    data.fullName ||
    data.displayName;

  const number =
    data.shirtNumber ??
    data.jerseyNumber ??
    data.squadNumber ??
    data.number;

  if (
    typeof name === "string" &&
    name.trim().split(/\s+/).length >= 2 &&
    Number(number) > 0 &&
    Number(number) < 100
  ) {
    const image =
      data.image?.url ||
      data.imageUrl ||
      data.photo?.url ||
      data.photo ||
      data.headshot?.url ||
      data.thumbnail?.url ||
      "";

    const positionText = String(
      data.position?.name ||
      data.position ||
      data.role ||
      ""
    ).toLowerCase();

    let role = "وسط";

    if (/goalkeeper|keeper|حارس/.test(positionText)) {
      role = positions.goalkeeper;
    } else if (/defen|back|مدافع/.test(positionText)) {
      role = positions.defender;
    } else if (/forward|striker|winger|attack|مهاجم/.test(positionText)) {
      role = positions.forward;
    }

    results.push({
      name: cleanText(name),
      number: Number(number),
      role,
      image: typeof image === "string" ? image : ""
    });
  }

  for (const value of Object.values(data)) {
    if (value && typeof value === "object") {
      findPlayers(value, results);
    }
  }

  return results;
}

function extractJsonScripts(html) {
  const results = [];

  const scripts = [
    ...html.matchAll(
      /<script\b([^>]*)>([\s\S]*?)<\/script>/gi
    )
  ];

  for (const match of scripts) {
    const attributes = match[1] || "";
    const content = match[2] || "";

    if (!content.trim()) continue;

    const isJson =
      /application\/(?:ld\+)?json/i.test(attributes) ||
      /__NEXT_DATA__|__NUXT__|player|squad/i.test(content);

    if (!isJson) continue;

    try {
      results.push(JSON.parse(content));
    } catch {
      const start = content.indexOf("{");
      const end = content.lastIndexOf("}");

      if (start !== -1 && end > start) {
        try {
          results.push(
            JSON.parse(content.slice(start, end + 1))
          );
        } catch {
          // تجاهل البيانات غير المكتملة
        }
      }
    }
  }

  return results;
}

function extractPlayersFromHtml(html) {
  const players = [];
  const seen = new Set();

  const patterns = [
    /<[^>]*class="[^"]*(?:player|squad)[^"]*"[^>]*>[\s\S]{0,2500}?<\/(?:div|article|li)>/gi,
    /<a\b[^>]*href="[^"]*\/players?\/[^"]*"[^>]*>[\s\S]{0,1500}?<\/a>/gi
  ];

  for (const pattern of patterns) {
    for (const match of html.matchAll(pattern)) {
      const block = match[0];

      const nameMatch =
        block.match(/alt=["']([^"']+)["']/i) ||
        block.match(/title=["']([^"']+)["']/i) ||
        block.match(/>([^<>]{5,80})<\/(?:h[1-6]|span|a|p)>/i);

      const numberMatch =
        block.match(/(?:shirt|squad)[-_ ]?number[^>]*>\s*(\d{1,2})/i) ||
        block.match(/#\s*(\d{1,2})\b/);

      if (!nameMatch || !numberMatch) continue;

      const name = cleanText(nameMatch[1]);
      const number = Number(numberMatch[1]);

      if (
        name.split(/\s+/).length < 2 ||
        number < 1 ||
        number > 99
      ) continue;

      const key = `${number}-${name.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const imageMatch = block.match(
        /(?:src|data-src)=["']([^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/i
      );

      players.push({
        name,
        number,
        role: "وسط",
        image: imageMatch
          ? new URL(imageMatch[1], SOURCE).href
          : ""
      });
    }
  }

  return players;
}

async function updateSquad() {
  console.log("جاري تحميل قائمة سندرلاند...");

  const response = await fetch(SOURCE, {
    headers: {
      "User-Agent": "Mozilla/5.0",
      "Accept": "text/html,application/xhtml+xml"
    }
  });

  if (!response.ok) {
    throw new Error("تعذر فتح صفحة سندرلاند الرسمية");
  }

  const html = await response.text();

  console.log("حجم الصفحة:", html.length);

  console.log("فحص أسماء معروفة:", {
    Simon: html.includes("Simon Moore"),
    Robin: html.includes("Robin Roefs"),
    Granit: html.includes("Granit Xhaka")
  });

  let players = [];

  const jsonData = extractJsonScripts(html);

  for (const data of jsonData) {
    players.push(...findPlayers(data));
  }

  console.log(
    "عدد اللاعبين المستخرجين من بيانات JSON:",
    players.length
  );

  if (players.length < 10) {
    const htmlPlayers = extractPlayersFromHtml(html);

    console.log(
      "عدد اللاعبين المستخرجين من HTML:",
      htmlPlayers.length
    );

    players.push(...htmlPlayers);
  }

  const unique = new Map();

  for (const player of players) {
    const key = `${player.number}-${player.name.toLowerCase()}`;
    if (!unique.has(key)) {
      unique.set(key, player);
    }
  }

  players = [...unique.values()];

  if (players.length < 10) {
    throw new Error(
      `فشل استخراج قائمة موثوقة. عدد اللاعبين: ${players.length}. لم يتم تغيير squad.json`
    );
  }

  players.sort((a, b) => a.number - b.number);

  // دمج القائمة الجديدة مع البيانات المحفوظة حتى لا تضيع
  // الجنسية وتاريخ الميلاد والقدم والطول والوزن وأي حقول أخرى.
  const existingData = fs.existsSync(OUTPUT)
    ? JSON.parse(fs.readFileSync(OUTPUT, "utf8"))
    : {};

  const existingPlayers = Array.isArray(existingData.squad)
    ? existingData.squad
    : [];

  function normalizeName(value) {
    return String(value || "")
      .normalize("NFD")
      .replace(/[\\u0300-\\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");
  }

  const existingByName = new Map(
    existingPlayers.map(player => [
      normalizeName(player.name),
      player
    ])
  );

  const mergedPlayers = players.map(player => {
    const previous = existingByName.get(
      normalizeName(player.name)
    ) || {};

    const officialImage = /^https?:\\/\\//i.test(player.image || "")
      ? player.image
      : "";

    return {
      ...previous,
      ...player,
      image: officialImage || previous.image || ""
    };
  });

  const output = {
    ...existingData,
    updatedAt: new Date().toISOString(),
    source: SOURCE,
    squad: mergedPlayers
  };

  fs.writeFileSync(
    OUTPUT,
    JSON.stringify(output, null, 2) + "\\n"
  );

  console.log(
    `تم تحديث قائمة الفريق: ${mergedPlayers.length} لاعب. ` +
    `تم الحفاظ على بيانات اللاعبين السابقة والحقول الإضافية.`
  );
}

updateSquad().catch(error => {
  console.error(error);
  process.exit(1);
});
