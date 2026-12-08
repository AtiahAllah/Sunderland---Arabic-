
const fs = require("fs");

const SOURCE = "https://www.safc.com/teams/Men";
const OUTPUT = "squad.json";

const positions = {
  Goalkeepers: "حارس",
  Defenders: "مدافع",
  Midfielders: "وسط",
  Forwards: "هجوم"
};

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
    number !== undefined &&
    Number(number) > 0 &&
    Number(number) < 100
  ) {
    const image =
      data.image?.url ||
      data.imageUrl ||
      data.photo?.url ||
      data.photo ||
      data.headshot?.url ||
      "";

    const positionText = String(
      data.position?.name ||
      data.position ||
      data.role ||
      ""
    ).toLowerCase();

    let role = "وسط";

    if (/goalkeeper|keeper|حارس/.test(positionText)) {
      role = "حارس";
    } else if (/defen|back|مدافع/.test(positionText)) {
      role = "مدافع";
    } else if (/forward|striker|winger|attack|مهاجم/.test(positionText)) {
      role = "هجوم";
    }

    results.push({
      name: name.trim(),
      number: Number(number),
      role,
      image:
        typeof image === "string"
          ? image
          : ""
    });
  }

  for (const value of Object.values(data)) {
    if (value && typeof value === "object") {
      findPlayers(value, results);
    }
  }

  return results;
}

async function updateSquad() {
  console.log("جاري تحميل قائمة سندرلاند...");

  const response = await fetch(SOURCE, {
    headers: {
      "User-Agent": "Mozilla/5.0"
    }
  });

  if (!response.ok) {
    throw new Error("تعذر فتح صفحة سندرلاند الرسمية");
  }

  const html = await response.text();

  const scripts = [
    ...html.matchAll(
      /<script[^>]*>([\s\S]*?)<\/script>/gi
    )
  ];

  let players = [];

  for (const match of scripts) {
    const content = match[1];

    if (!content || !content.includes("{")) continue;

    try {
      const data = JSON.parse(content);
      players.push(...findPlayers(data));
    } catch {
      // تجاهل النصوص التي ليست JSON
    }
  }

  const unique = new Map();

  for (const player of players) {
    const key = player.number + "-" + player.name;
    unique.set(key, player);
  }

  players = [...unique.values()];

  if (players.length < 10) {
    throw new Error(
      "لم أتمكن من استخراج القائمة بشكل موثوق. لم يتم تغيير squad.json"
    );
  }

  players.sort((a, b) => a.number - b.number);

  const output = {
    updatedAt: new Date().toISOString(),
    source: SOURCE,
    squad: players
  };

  fs.writeFileSync(
    OUTPUT,
    JSON.stringify(output, null, 2) + "\n"
  );

  console.log(
    `تم تحديث قائمة الفريق: ${players.length} لاعب`
  );
}

updateSquad().catch(error => {
  console.error(error);
  process.exit(1);
});
