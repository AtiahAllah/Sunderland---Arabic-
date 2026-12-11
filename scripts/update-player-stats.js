
const fs = require("fs");
const path = require("path");

const API_URL = "https://fantasy.premierleague.com/api/";
const SEASON = "2026/2027";

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function normalizeName(name) {
  return String(name || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

async function fetchJSON(url) {
  const response = await fetch(url, {
    headers: {
      "User-Agent": "Sunderland-Arabic/1.0"
    }
  });

  if (!response.ok) {
    throw new Error(`فشل تحميل ${url}: ${response.status}`);
  }

  return response.json();
}

async function updatePlayerStats() {
  console.log("جاري تحميل بيانات البريميرليغ...");

  const rootPath = path.join(__dirname, "..");
  const squadPath = path.join(rootPath, "squad.json");
  const outputPath = path.join(rootPath, "player-stats.json");

  const squadData = JSON.parse(
    fs.readFileSync(squadPath, "utf8")
  );

  if (!Array.isArray(squadData.squad)) {
    throw new Error("قائمة اللاعبين غير صحيحة.");
  }

  const oldData = fs.existsSync(outputPath)
    ? JSON.parse(fs.readFileSync(outputPath, "utf8"))
    : {};

  const players = {
    ...(oldData.players || {})
  };

  const data = await fetchJSON(
    API_URL + "bootstrap-static/"
  );

  if (!Array.isArray(data.elements)) {
    throw new Error("بيانات اللاعبين غير موجودة.");
  }

  let matchedCount = 0;
  let photoCount = 0;

  for (const player of squadData.squad) {
    const playerName = normalizeName(player.name);

    const match = data.elements.find(item => {
      const fullName = normalizeName(
        `${item.first_name} ${item.second_name}`
      );

      return fullName === playerName;
    });

    if (!match) {
      console.log(`لم يتم العثور على: ${player.name}`);
      continue;
    }

    console.log(`جاري تحديث: ${player.name}`);

    const playerCode = Number(match.code);
    if (Number.isFinite(playerCode) && playerCode > 0) {
      player.image = `https://premierleague-static-files.s3.amazonaws.com/premierleague25/photos/players/500x500/${playerCode}.png?__h=500&__w=500`;
      photoCount++;
    }

    await sleep(300);

    const summary = await fetchJSON(
      `${API_URL}element-summary/${match.id}/`
    );

    if (!Array.isArray(summary.history)) {
      throw new Error(
        `سجل مباريات ${player.name} غير صالح.`
      );
    }

    const appearances = summary.history.filter(
      game => Number(game.minutes) > 0
    ).length;

    players[player.name] = {
      currentSeason: {
        appearances,
        starts: Number(match.starts) || 0,
        minutes: Number(match.minutes) || 0,
        goals: Number(match.goals_scored) || 0,
        assists: Number(match.assists) || 0,
        cleanSheets: Number(match.clean_sheets) || 0,
        goalsConceded: Number(match.goals_conceded) || 0,
        saves: Number(match.saves) || 0
      }
    };

    matchedCount++;
  }

  if (matchedCount === 0) {
    throw new Error(
      "لم يتم العثور على أي لاعب. لم يتم تغيير الملف."
    );
  }

  const output = {
    updatedAt: new Date().toISOString(),
    source: "Fantasy Premier League API",
    season: SEASON,
    players
  };

  fs.writeFileSync(
    squadPath,
    JSON.stringify({ ...squadData, updatedAt: new Date().toISOString(), imageSource: 'Premier League official player photos', squad: squadData.squad }, null, 2) + "\n"
  );

  fs.writeFileSync(
    outputPath,
    JSON.stringify(output, null, 2) + "\n"
  );

  console.log(
    `اكتمل التحديث. تم تحديث ${matchedCount} لاعب، وتحديث ${photoCount} صورة رسمية من البريميرليغ.`
  );
}

updatePlayerStats().catch(error => {
  console.error("فشل تحديث الإحصائيات:", error);
  process.exit(1);
});
