
const fs = require("fs");
const path = require("path");

const API_URL = "https://fantasy.premierleague.com/api/bootstrap-static/";

async function updatePlayerStats() {
  console.log("جاري تحميل بيانات البريميرليغ...");

  const response = await fetch(API_URL, {
    headers: {
      "User-Agent": "Sunderland-Arabic/1.0"
    }
  });

  if (!response.ok) {
    throw new Error(`فشل تحميل البيانات: ${response.status}`);
  }

  const data = await response.json();

  if (!Array.isArray(data.elements)) {
    throw new Error("بيانات اللاعبين غير موجودة.");
  }

  const squadPath = path.join(__dirname, "..", "squad.json");
  const outputPath = path.join(__dirname, "..", "player-stats.json");

  const squadData = JSON.parse(
    fs.readFileSync(squadPath, "utf8")
  );

  const players = {};

  for (const player of squadData.squad) {
    const match = data.elements.find(item => {
      const fullName = `${item.first_name} ${item.second_name}`;
      return fullName.toLowerCase() === player.name.toLowerCase();
    });

    if (!match) {
      console.log(`لم يتم العثور على: ${player.name}`);
      continue;
    }

    players[player.name] = {
      currentSeason: {
        appearances: match.minutes > 0 ? match.starts + match.subs : 0,
        starts: match.starts,
        minutes: match.minutes,
        goals: match.goals_scored,
        assists: match.assists,
        cleanSheets: match.clean_sheets,
        goalsConceded: match.goals_conceded,
        saves: match.saves
      }
    };
  }

  const output = {
    updatedAt: new Date().toISOString(),
    source: "Fantasy Premier League",
    season: "2026/2027",
    players
  };

  fs.writeFileSync(
    outputPath,
    JSON.stringify(output, null, 2) + "\n"
  );

  console.log(`تم تحديث بيانات ${Object.keys(players).length} لاعب.`);
}

updatePlayerStats().catch(error => {
  console.error(error);
  process.exit(1);
});
